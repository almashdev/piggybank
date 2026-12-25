-- 0091: rules about people: an agent sees only the person it answers, wrong passwords count per address, and erasing an
-- account takes the team's own notes about the person with it (REQ-050, REQ-076, REQ-083).
-- docs/changes/0091_people_rules.md
-- Test: db/tests/91_people_rules.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ================================================================ 1. agents: one person for each conversation
/** The person or conversation a door call is about, or null when it opens nobody's record: h: a cardholder, t: a Telegram chat,
 *  c: a website chat, l: a lead, s: a social message, everybody: a list of people. Only links that Telegram or the account itself
 *  proves count: a name or an email address that somebody typed into a form never makes two records one person. */
create function app._agent_about(p_name text, p jsonb) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_name in ('cardholder', 'card_holder', 'cardholder_reply') then 'h:' || lower(btrim(p ->> 'id'))
    when p_name = 'card_shipments' then 'h:' || lower(btrim(p ->> 'holder'))
    when p_name = 'card_cases' then coalesce('h:' || (select k.cardholder_id from pb.card_case k where k.id::text = lower(btrim(p ->> 'id'))), 'h:' || coalesce(nullif(lower(btrim(p ->> 'holder')), ''), '?'))
    when p_name = 'disputes' then coalesce('h:' || (select d.cardholder_id from pb.dispute d where d.id::text = lower(btrim(p ->> 'id'))), 'h:?')
    when p_name = 'reviews' then coalesce('h:' || (select v.cardholder_id from pb.review v where v.id::text = lower(btrim(p ->> 'id'))), 'h:?')
    when p_name in ('inbox_thread', 'inbox_reply', 'inbox_set_status', 'telegram_person') then
      coalesce('h:' || (select h.id from pb.cardholder h where h.telegram_user_id::text = btrim(p ->> 'chat_id')), 't:' || coalesce(btrim(p ->> 'chat_id'), '?'))
    when p_name in ('chat', 'chat_reply', 'chat_close') then 'c:' || lower(btrim(p ->> 'id'))
    when p_name in ('lead', 'lead_note', 'lead_set_status') then coalesce(
      (select coalesce('h:' || (select h.id from pb.cardholder h where h.telegram_user_id = l.telegram_user_id), 't:' || l.telegram_user_id) from pb.lead l where l.id::text = lower(btrim(p ->> 'id')) and l.telegram_user_id is not null),
      'l:' || lower(btrim(p ->> 'id')))
    when p_name in ('social_inbox', 'social_inbox_reply', 'social_inbox_close') then 's:' || lower(btrim(p ->> 'id'))
    when p_name = 'leads' then 'everybody'
  end
$$;
/** Whom the conversation of an item is with, in the words of app._agent_about; null when the item is no conversation. */
create function app._agent_with(e app.agent_item) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when e.source = 'inbox' then (select coalesce(case split_part(c, ':', 1) when 'tg' then app._agent_about('inbox_thread', jsonb_build_object('chat_id', i)) when 'chat' then app._agent_about('chat', jsonb_build_object('id', i))
      when 'support' then app._agent_about('cardholder', jsonb_build_object('id', i)) when 'lead' then app._agent_about('lead', jsonb_build_object('id', i)) when 'social' then app._agent_about('social_inbox', jsonb_build_object('id', i)) end, 'nobody')
    from (select split_part(coalesce(e.source_ref, ''), '@', 1) c, split_part(split_part(coalesce(e.source_ref, ''), '@', 1), ':', 2) i) x) end
$$;
/** Why this item may not make this call, or null. In a conversation: only the records of the person it is with. In any other
 *  item many records may be read, but then an answer to one person waits for a person of the team. */
create function app._agent_refusal(e app.agent_item, t app.agent_tool, a jsonb) returns text language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_about text := app._agent_about(t.name, a); v_with text := app._agent_with(e);
begin
  if v_about is null then return null; end if;
  if v_with is not null then
    if v_about <> v_with then return 'In this conversation you open and answer only the person who wrote it. If the question is about somebody else, hand back.'; end if;
  elsif t.body_key is not null and exists (select 1 from app.agent_call c join app.agent_tool m on m.role = t.role and m.tool = c.tool where c.item_id = e.id and c.state = 'read' and app._agent_about(m.name, c.args) <> v_about) then
    return 'You read about somebody else in this run, so a person sends this answer. Hand back with your draft.';
  end if;
  return null;
end $$;
/** Search in a conversation: only the rows of the person it is with. */
create function app._agent_found(e app.agent_item, v jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app._agent_with(e) is null then v else (select coalesce(jsonb_agg(x.t order by x.n), '[]') from jsonb_array_elements(v) with ordinality x(t, n), lateral (select x.t ->> 'url' u) y
    where app._agent_with(e) = case
      when u like '/staff/cardholders/%' then 'h:' || substr(u, 20, 36)
      when u like '/staff/leads/%' then app._agent_about('lead', jsonb_build_object('id', substr(u, 14)))
      when u like '/staff/cases?id=%' then app._agent_about('card_cases', jsonb_build_object('id', substr(u, 17)))
      when u like '/staff/disputes?id=%' then app._agent_about('disputes', jsonb_build_object('id', substr(u, 20)))
      when u like '/staff/inbox?open=telegram:%' then app._agent_about('inbox_thread', jsonb_build_object('chat_id', split_part(u, ':', 2)))
      when u like '/staff/chat/%' then 'c:' || substr(u, 13) end) end
$$;
revoke all on function app._agent_about(text, jsonb), app._agent_with(app.agent_item), app._agent_refusal(app.agent_item, app.agent_tool, jsonb), app._agent_found(app.agent_item, jsonb) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._agent_call(app.agent_role, app.agent_item, text, jsonb, boolean)'::regprocedure, $o$  if v_err is null and v_write then$o$, $n$  if v_err is null then v_err := app._agent_refusal(e, t, a); end if;
  if v_err is null and v_write then$n$);
select pg_temp.patch_fn('app._agent_call(app.agent_role, app.agent_item, text, jsonb, boolean)'::regprocedure, $o$app._agent_door(r.staff_id, t.call, t.name, a) end;$o$,
  $n$app._agent_door(r.staff_id, t.call, t.name, a) end;
      if t.name = 'search' then v := app._agent_found(e, v); end if;$n$);

-- ================================================================ 2. team sign-in: wrong passwords count for one address, and higher for all together
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole, money) values
  ('signin_wrong_per_address', '5', 'Wrong team passwords from one address in 15 minutes before that address waits', 'team', 'number', 3, 20, true, false),
  ('signin_wrong_per_account', '40', 'Wrong passwords for one team account in 15 minutes, all addresses together, before the password waits', 'team', 'number', 20, 500, true, false);
create index audit_log_signin_failed on pb.audit_log (target_id, at desc) where action = 'sign_in_failed';
/** Tells one person of the team about their own account: by email, and in Telegram when it is linked. Once for each dedupe. */
create function app._staff_tell(p_staff uuid, p_title text, p_detail text, p_url text, p_dedupe text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff;
begin
  select * into s from pb.staff where id = p_staff and status = 'active' and not app._agent_is(id);
  if s.id is null then return; end if;
  insert into pb.staff_mail (staff_id, code, vars, dedupe) values (s.id, 'staff_alert', jsonb_build_object('title', left(p_title, 120), 'detail', left(p_detail, 400), 'link', p_url), p_dedupe) on conflict (dedupe) do nothing;
  if not found then return; end if;
  if s.telegram_user_id is not null and s.totp_confirmed_at is not null then
    insert into pb.tg_chat (chat_id) values (s.telegram_user_id) on conflict (chat_id) do nothing;
    perform app._tg_queue(s.telegram_user_id, '🔔 ' || p_title || E'\n' || left(p_detail, 400), null, true);
  end if;
end $$;
revoke all on function app._staff_tell(uuid, text, text, text, text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app.signin_finish(uuid, boolean, text, text)'::regprocedure, $o$declare s pb.staff; v_sid uuid;$o$, $n$declare s pb.staff; v_sid uuid; v_max int := app._setting_num('signin_wrong_per_address', 5)::int; v_here int;$n$);
select pg_temp.patch_fn('app.signin_finish(uuid, boolean, text, text)'::regprocedure, $o$  if s.locked_until > now() then$o$,
  $n$  select count(*) into v_here from pb.audit_log where action = 'sign_in_failed' and target_id = p_staff::text and at > now() - interval '15 minutes' and ip_hash is not distinct from p_ip_hash and detail ->> 'reason' = 'password';
  -- the lock of the whole account does not hold where this person passed the second step in the last 30 days: strangers cannot keep them out there
  if v_here >= v_max or (s.locked_until > now() and not exists (select 1 from pb.session x where x.staff_id = p_staff and x.ip_hash = p_ip_hash and x.aal = 'aal2' and x.created_at > now() - interval '30 days')) then$n$);
select pg_temp.patch_fn('app.signin_finish(uuid, boolean, text, text)'::regprocedure, $o$    if not app._rate('pwfail:' || p_staff, 4, interval '15 minutes') then
      update pb.staff set locked_until = now() + interval '15 minutes' where id = p_staff;
    end if;$o$, $n$    if not coalesce(p_ok, false) then
      if v_here + 1 = v_max then
        perform app._staff_tell(p_staff, 'Wrong passwords for your team account', 'Somebody typed a wrong password ' || v_max || ' times from one address. That address waits 15 minutes. If it was not you, your account is still safe: sign in as usual and choose a new password.',
          '/sign-in', 'pwtell:' || p_staff || ':' || to_char(now(), 'YYYYMMDD'));
      end if;
      if not app._rate('pwfail:' || p_staff, app._setting_num('signin_wrong_per_account', 40)::int - 1, interval '15 minutes') then
        update pb.staff set locked_until = now() + interval '15 minutes' where id = p_staff;
        perform app._staff_tell(p_staff, 'Your password sign-in waits for 15 minutes', 'Many wrong passwords were typed for your account from several addresses. Where you are signed in, or signed in during the last 30 days, you can go on as usual. Anywhere else, wait 15 minutes.',
          '/sign-in', 'pwlock:' || p_staff || ':' || to_char(now(), 'YYYYMMDDHH24'));
        perform app._staff_alert('Team sign-in locked for 15 minutes', coalesce(s.name, 'A team member') || ' got many wrong passwords from several addresses. They can still sign in where they did before. If it goes on, ask them to choose a new password.',
          '/admin/staff', 'pwlock:' || p_staff || ':' || to_char(now(), 'YYYYMMDDHH24'));
      end if;
    end if;$n$);

-- ================================================================ 3. erasing an account: what the team wrote about the person goes too
/** The cardholder a request for a second Admin is about, or null. */
create function app._approval_holder(a pb.card_approval) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case a.kind when 'deposit_release' then (select d.cardholder_id from pb.fund_deposit d where d.id::text = a.payload ->> 'id')
    when 'case_return' then (select k.cardholder_id from pb.card_case k where k.id::text = a.payload ->> 'id')
    when 'concierge_refund' then (select q.cardholder_id from pb.concierge_request q where q.id::text = a.payload ->> 'id')
    when 'prize' then (select z.cardholder_id from pb.leaderboard_prize z where z.id::text = a.payload ->> 'id')
    when 'adjust' then nullif(a.payload ->> 'holder', '')::uuid end
$$;
revoke all on function app._approval_holder(pb.card_approval) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._adm_card_approvals(uuid, jsonb)'::regprocedure, $o$coalesce(a.payload ->> 'holder', (select d.cardholder_id::text from pb.fund_deposit d where a.kind = 'deposit_release' and d.id::text = a.payload ->> 'id'))$o$, $n$app._approval_holder(a)$n$);
select pg_temp.patch_fn('app._delete_blockers(uuid)'::regprocedure, $o$    -- only pay from before the day$o$, $n$    union all select 9, 'Our team still has to decide about money on this account.' where exists (select 1 from pb.card_approval a where a.decided_at is null and app._approval_holder(a) = p_holder)
    -- only pay from before the day$n$);
-- the audit log keeps the amounts and who decided, never the words about a person
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$when 'review' then array['body'] else$o$, $n$when 'review' then array['body'] when 'card_approval' then array['summary'] else$n$);
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$to_jsonb(old) - v_secret end;$o$, $n$(to_jsonb(old) - v_secret) #- '{payload,memo}' #- '{payload,decision}' end;$n$);
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$to_jsonb(new) - v_secret end;$o$, $n$(to_jsonb(new) - v_secret) #- '{payload,memo}' #- '{payload,decision}' end;$n$);
create or replace function app._money_frozen() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  -- one exception: the words of an entry, never its amount, owner or time, go on the day the account is erased
  if tg_table_name = 'money_txn' and tg_op = 'UPDATE' then
    if new.memo = 'Erased with the account.' and to_jsonb(new) - 'memo' = to_jsonb(old) - 'memo'
       and exists (select 1 from pb.cardholder c where c.id = old.cardholder_id and c.status = 'closed' and c.erased_at is null and c.delete_due_at <= now()) then return new; end if;
  end if;
  raise exception 'Money entries are never changed. Post a reversing entry.' using errcode = '42501';
end $$;
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$'%Telegram chat ' || c.telegram_user_id || '.%'];$o$, $n$'%Telegram chat ' || c.telegram_user_id || '.%', '%/staff/inbox/' || c.telegram_user_id || '"%'];$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$    delete from pb.activity where url like any (v_talk);$o$, $n$    delete from pb.activity where url like any (v_talk);
    delete from pb.push_notice where url like any (v_talk);
    delete from pb.native_push_outbox where payload::text like any (v_talk);
    delete from pb.staff_mail where vars::text like any (v_talk);$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$  -- the account itself
$o$, $n$  -- what the team wrote about the person beside the money, and the counters that carry their number or address
  declare v_appr uuid[]; begin
    select coalesce(array_agg(a.id), '{}') into v_appr from pb.card_approval a where app._approval_holder(a) = c.id;
    delete from pb.todo where dedupe = any (select 'appr:' || x from unnest(v_appr) x);
    update pb.card_approval set summary = 'Erased with the account.', payload = payload - 'memo' - 'decision' where id = any (v_appr);
    update pb.money_txn set memo = 'Erased with the account.' where cardholder_id = c.id and kind in ('admin_adjust', 'issuer_adjust') and memo <> 'Erased with the account.';
    delete from app.rate_limit_hits where string_to_array(key, ':') && array_remove(array[c.telegram_user_id::text, lower(c.email::text), c.id::text], null);
  end;

  -- the account itself
$n$);

-- ================================================================ shared phones: what waits for one person never reaches the next
-- one phone may hold a cardholder and a team member side by side, so only the alerts of the person who left are taken away
create function app._phone_owner_changed() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name = 'push_subscription' then
    delete from pb.push_notice where subscription_id = old.id;
  else
    delete from pb.native_push_outbox where device_id = old.id
      and ((old.staff_id is not null and new.staff_id is distinct from old.staff_id and topic = 'staff')
        or (old.cardholder_id is not null and new.cardholder_id is distinct from old.cardholder_id and topic is distinct from 'staff'));
  end if;
  return null;
end $$;
revoke all on function app._phone_owner_changed() from public;
create trigger native_push_owner after update on pb.native_push for each row
  when (old.cardholder_id is distinct from new.cardholder_id or old.staff_id is distinct from new.staff_id) execute function app._phone_owner_changed();
create trigger push_subscription_owner after update on pb.push_subscription for each row
  when (old.cardholder_id is distinct from new.cardholder_id or old.staff_id is distinct from new.staff_id) execute function app._phone_owner_changed();
-- an alert is old by the time it was due, not by the time it was written
select pg_temp.patch_fn('app.native_push_done(jsonb)'::regprocedure, $o$delete from pb.native_push_outbox where created_at < now()$o$, $n$delete from pb.native_push_outbox where send_after < now()$n$);

update app.schema_marker set version = 91, applied_at = now();
