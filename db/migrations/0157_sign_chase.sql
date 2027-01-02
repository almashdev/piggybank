-- 0157_sign_chase (REQ-003): a document that waits for a signature reminds the person by itself, and then the team is asked to call.
-- See docs/changes/2027-01-02-0157_sign_chase.md. Test: db/tests/92_sign_docs_chase.sql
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

insert into pb.setting (key, value, label, grp, kind, lo, hi, whole) values
  ('sign_chase_days', '3', 'Days a PDF waits for a signature before the person gets a reminder by itself: two reminders, then a To do to call them (0 stops it)', 'team', 'number', 0, 30, true);
alter table app.sign_doc_signer add column chased smallint not null default 0, add column chased_for timestamptz;
comment on column app.sign_doc_signer.chased is 'Reminders that went by themselves since the document was sent at chased_for; 3 = the team was asked to call';
alter table app.sign_doc_notice drop constraint sign_doc_notice_code_check;
alter table app.sign_doc_notice add constraint sign_doc_notice_code_check check (code in ('document_signed', 'document_withdrawn', 'staff_document_signed', 'document_reminder'));

create function app._sign_call_words(p_number text, p_name text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$
  select left(p_number || ': ' || p_name || ' has not signed after the reminders. Call them, or withdraw it.', 200) $$;
-- by day only. A reminder the team sent itself counts as the last word, and never more than 10 emails in all go to one person
create function app._sign_chase(p_now timestamptz) returns integer language plpgsql security definer set search_path = app, pg_temp as $$
declare r record; v_wait integer := app._setting_num('sign_chase_days', 3)::integer; v_days integer := greatest(1, least(coalesce(app.sign_doc_setting('link_days'), 14), 90)); v_done integer; n integer := 0;
begin
  -- the task to call is over once they signed, or the document was withdrawn or sent again
  update pb.todo t set done_at = now() where t.source = 'documents' and t.done_at is null and t.title like '% has not signed after the reminders. %' and not exists (
    select 1 from app.sign_doc_signer s join app.sign_doc d on d.id = s.doc_id where t.url = '/staff/documents/' || d.id and t.title = app._sign_call_words(d.number, s.name) and d.status = 'sent' and s.signed_at is null and s.chased_for = d.sent_at);
  if found then perform app._bump('todos'); end if;
  update pb.growth_job t set done_at = now() where t.key like 'sign:%' and t.done_at is null and t.title like '% has not signed after the reminders. %' and not exists (
    select 1 from app.sign_doc_signer s join app.sign_doc d on d.id = s.doc_id where t.url = '/staff/documents/' || d.id and t.title = app._sign_call_words(d.number, s.name) and d.status = 'sent' and s.signed_at is null and s.chased_for = d.sent_at);
  if v_wait < 1 or extract(hour from p_now at time zone 'America/Toronto') not between 9 and 17 then return 0; end if;
  for r in select s.id, s.name, s.told_count, s.chased, s.chased_for, d.id as doc_id, d.number, d.sent_at, d.desk from app.sign_doc_signer s join app.sign_doc d on d.id = s.doc_id
    where d.status = 'sent' and s.signed_at is null and s.email <> 'deleted@example.test' and coalesce(s.told_at, d.sent_at) <= p_now - make_interval(days => v_wait)
      -- a link that ended long ago stays ended: only the team sends that one again
      and s.link_until > p_now - make_interval(days => v_wait + 1) and (s.chased < 3 or s.chased_for is distinct from d.sent_at)
    order by s.told_at limit 20 for update of s, d skip locked
  loop
    v_done := case when r.chased_for is not distinct from r.sent_at then r.chased else 0 end;
    if v_done < 2 and r.told_count < 10 then
      update app.sign_doc_signer set link_hashes = case when link_until <= p_now then '{}' else link_hashes end where id = r.id;
      update app.sign_doc_signer set link_until = greatest(link_until, p_now + make_interval(days => least(v_days, v_wait + 1))), told_at = p_now, told_count = told_count + 1, chased = v_done + 1, chased_for = r.sent_at where id = r.id;
      insert into app.sign_doc_notice (doc_id, signer_id, code) values (r.doc_id, r.id, 'document_reminder');
      perform app.sign_doc_said(r.doc_id, r.number, 'reminder sent by itself', null);
    else
      update app.sign_doc_signer set chased = 3, chased_for = r.sent_at where id = r.id;
      perform app.sign_doc_todo(r.doc_id, app._sign_call_words(r.number, r.name), r.desk);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app._sign_chase(timestamptz), app._sign_call_words(text, text) from public, anon, authenticated;

select pg_temp.patch_fn('app.sign_notices_take(integer)'::regprocedure, $o$begin
  for n in select$o$, $n$begin
  begin perform app._sign_chase(now()); exception when others then raise warning 'reminders of documents: %', sqlerrm; end;
  for n in select$n$);
select pg_temp.patch_fn('app.sign_notices_take(integer)'::regprocedure, $o$      select * into s from app.sign_doc_signer where id = n.signer_id;$o$, $n$      select * into s from app.sign_doc_signer where id = n.signer_id;
      -- signed, withdrawn, sent again or deleted since: no reminder
      if n.code = 'document_reminder' and (d.status <> 'sent' or s.signed_at is not null or s.chased_for is distinct from d.sent_at or s.email = 'deleted@example.test') then update app.sign_doc_notice set sent_at = now() where id = n.id; continue; end if;$n$);
select pg_temp.patch_fn('app.sign_notices_take(integer)'::regprocedure, $o$when n.code = 'document_signed' then$o$, $n$when n.code in ('document_signed', 'document_reminder') then$n$);

update app.schema_marker set version = 157, applied_at = now();
