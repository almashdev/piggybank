-- 0047 Phone alerts for the native app (REQ-070). The notices a cardholder already gets in the portal (support reply, price
-- ready, payment received, every catalogue notice that has the phone channel on) are also a phone alert on each phone that
-- turned alerts on (pb.native_push, 0023), through the existing gate app._push. The words are the notice title only: the body
-- is a fixed line, so no message text, name or amount passes through Firebase. The minute tick sends what is due
-- (src/server/jobs.ts, src/lib/push/fcm.ts) and records the outcome; a removed app forgets its phone. Without the Firebase key
-- in production the queue waits (docs/apps/native-publish.md).
alter table pb.native_push add column fails int not null default 0, add column last_sent_at timestamptz;

create table pb.native_push_outbox (
  id          bigint generated always as identity primary key,
  device_id   uuid not null references pb.native_push on delete cascade,
  topic       text,
  payload     jsonb not null,
  status      text not null default 'queued' check (status in ('queued', 'sent', 'failed')),
  attempts    int not null default 0,
  send_after  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  error       text
);
create index native_push_outbox_due on pb.native_push_outbox (send_after) where status = 'queued';
create index native_push_outbox_device on pb.native_push_outbox (device_id);

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- every cardholder notice that reaches the browser push gate also reaches their phones (title only)
select pg_temp.patch_fn('app._push(uuid, text, text, text, text)'::regprocedure,
  $a$if not app._setting_on('push_on') then return 0; end if;$a$,
  $a$if p_holder is not null then
    insert into pb.native_push_outbox (device_id, topic, payload)
      select d.id, p_topic, jsonb_build_object('title', left(p_title, 80), 'body', 'Open PiggyBank to read it.', 'url', coalesce(p_url, '/account'), 'tag', left(coalesce(p_topic, 'update'), 64))
        from pb.native_push d where d.cardholder_id = p_holder and d.gone_at is null;
  end if;
  if not app._setting_on('push_on') then return 0; end if;$a$);

-- a test alert for the signed-in cardholder's phones (the Settings screen button)
create function app.ch_native_push_test(p_sid uuid) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); n int;
begin
  insert into pb.native_push_outbox (device_id, topic, payload)
    select d.id, 'test', jsonb_build_object('title', 'PiggyBank alerts are on', 'body', 'This is how an update to your card will reach you.', 'url', '/account', 'tag', 'test')
      from pb.native_push d where d.cardholder_id = c.id and d.gone_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- the sender's side (the minute tick): up to p_limit due alerts, each tried again after five minutes unless answered
create function app.native_push_due(p_limit int default 50) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select o.id from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id
                where o.status = 'queued' and o.send_after <= now() and d.gone_at is null
                order by o.id limit least(greatest(coalesce(p_limit, 50), 1), 200) for update of o skip locked),
       u as (update pb.native_push_outbox o set attempts = o.attempts + 1, send_after = now() + interval '5 minutes' from due where o.id = due.id returning o.id, o.device_id, o.payload)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'token', d.token, 'platform', d.platform, 'payload', u.payload) order by u.id), '[]'::jsonb)
    from u join pb.native_push d on d.id = u.device_id;
$$;

-- the answers: sent, gone (the app was removed: the phone is retired), refused (three in a row retire it) or retry (up to five tries)
create function app.native_push_done(p jsonb) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r jsonb; o pb.native_push_outbox; n int := 0;
begin
  for r in select * from jsonb_array_elements(coalesce(p -> 'results', '[]'::jsonb)) loop
    select * into o from pb.native_push_outbox where id = (r ->> 'id')::bigint and status = 'queued';
    continue when o.id is null;
    if r ->> 'outcome' = 'sent' then
      update pb.native_push_outbox set status = 'sent', sent_at = now(), error = null where id = o.id;
      update pb.native_push set last_sent_at = now(), fails = 0 where id = o.device_id;
    elsif r ->> 'outcome' = 'gone' then
      update pb.native_push set gone_at = now() where id = o.device_id;
      update pb.native_push_outbox set status = 'failed', error = 'phone gone' where id = o.id;
    elsif r ->> 'outcome' = 'refused' then
      update pb.native_push_outbox set status = 'failed', error = left(r ->> 'error', 300) where id = o.id;
      update pb.native_push set fails = fails + 1, gone_at = case when fails + 1 >= 3 then now() end where id = o.device_id;
    else
      update pb.native_push_outbox set status = case when o.attempts >= 5 then 'failed' else 'queued' end, error = left(r ->> 'error', 300) where id = o.id;
    end if;
    n := n + 1;
  end loop;
  delete from pb.native_push_outbox where created_at < now() - interval '14 days';
  return n;
end $$;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 47, applied_at = now();
