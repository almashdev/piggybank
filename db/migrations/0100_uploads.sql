-- 0100 Files sent in the background, several at once (REQ-112). What was already stored for a key the device made, so a retry after a
-- lost answer stores nothing twice: the kit's sql/uploads.sql.tmpl without its table grant (here the server reaches tables only
-- through functions). The owner is the signed-in person, so nobody gets an answer kept for somebody else. A device keeps a file for
-- 7 days, so a key is kept for 14. A try with no answer after 5 minutes (the server stopped) may be taken over.
-- Files of one pick are one message to support and one notice about a dispute. Tests: db/tests/99_uploads.sql.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

create table app.upload_receipt (
  owner      text not null check (length(owner) between 1 and 160 and owner !~ '[@[:space:]]'),
  place      text not null check (place ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  key        uuid not null,
  tries      int not null default 1,
  claimed_at timestamptz not null default now(),
  answer     jsonb check (pg_column_size(answer) <= 8192),
  created_at timestamptz not null default now(),
  primary key (owner, place, key)
);
create index upload_receipt_created on app.upload_receipt (created_at);
alter table app.upload_receipt enable row level security;
revoke all on app.upload_receipt from public, anon, authenticated, service_role;

create function app.upload_claim(p_owner text, p_place text, p_key uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare r app.upload_receipt;
begin
  delete from app.upload_receipt where created_at < now() - interval '14 days';
  insert into app.upload_receipt as u (owner, place, key) values (p_owner, p_place, p_key)
    on conflict (owner, place, key) do update set tries = u.tries + 1, claimed_at = now()
      where u.answer is null and u.claimed_at < now() - interval '5 minutes'
    returning * into r;
  if found then return jsonb_build_object('state', 'new', 'try', r.tries); end if;
  select * into r from app.upload_receipt where owner = p_owner and place = p_place and key = p_key;
  if r.answer is null then return jsonb_build_object('state', 'busy'); end if;
  return jsonb_build_object('state', 'done', 'answer', r.answer);
end $$;
create function app.upload_done(p_owner text, p_place text, p_key uuid, p_answer jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v jsonb;
begin
  update app.upload_receipt set answer = coalesce(answer, p_answer) where owner = p_owner and place = p_place and key = p_key returning answer into v;
  return coalesce(v, p_answer);
end $$;
create function app.upload_release(p_owner text, p_place text, p_key uuid, p_try int) returns void language sql security definer set search_path = pg_catalog, pg_temp as $$
  delete from app.upload_receipt where owner = p_owner and place = p_place and key = p_key and answer is null and tries = p_try
$$;
revoke all on function app.upload_claim(text, text, uuid), app.upload_done(text, text, uuid, jsonb), app.upload_release(text, text, uuid, int) from public, anon, authenticated;
grant execute on function app.upload_claim(text, text, uuid), app.upload_done(text, text, uuid, jsonb), app.upload_release(text, text, uuid, int) to service_role;

-- One notice (push, Telegram, email) for the files a cardholder adds to a dispute within ten minutes. It was one a file.
select pg_temp.patch_fn('app._op_dispute_evidence_add(pb.cardholder, jsonb)'::regprocedure,
  $o$perform app._cev(c.id, 'dispute_update', jsonb_build_object('merchant', t.merchant_name, 'amount', app._usd(d.amount_cents), 'status', 'file received', 'detail', 'We added ' || e.label || ' to your dispute.'), 'dispev:' || e.id);$o$,
  $n$if not exists (select 1 from pb.dispute_evidence x where x.dispute_id = d.id and x.id <> e.id and x.created_at > now() - interval '10 minutes') then
    perform app._cev(c.id, 'dispute_update', jsonb_build_object('merchant', t.merchant_name, 'amount', app._usd(d.amount_cents), 'status', 'file received', 'detail', 'We added what you sent to your dispute.'), 'dispev:' || e.id);
  end if;$n$);
-- Photos of one pick stand in one message: same words, nothing written since, up to ten, within ten minutes.
select pg_temp.patch_fn('app._op_support_photo(pb.cardholder, jsonb)'::regprocedure,
  $o$  perform app.ch_support_send(current_setting('app.holder_sid')::uuid, coalesce(nullif(btrim(p ->> 'body'), ''), 'Photo'));
  select max(id) into v_msg from pb.support_message where cardholder_id = c.id and direction = 'in';$o$,
  $n$  perform pg_advisory_xact_lock(hashtextextended('support_photo:' || c.id, 0));
  select m.id into v_msg from (select * from pb.support_message where cardholder_id = c.id order by id desc limit 1) m
    where m.direction = 'in' and m.body = coalesce(nullif(btrim(p ->> 'body'), ''), 'Photo') and m.at > now() - interval '10 minutes'
      and (select count(*) from pb.support_photo f where f.message_id = m.id) between 1 and 9;
  if v_msg is null then
    perform app.ch_support_send(current_setting('app.holder_sid')::uuid, coalesce(nullif(btrim(p ->> 'body'), ''), 'Photo'));
    select max(id) into v_msg from pb.support_message where cardholder_id = c.id and direction = 'in';
  else
    perform app._bump('support');
  end if;$n$);
update app.schema_marker set version = 100, applied_at = now();
