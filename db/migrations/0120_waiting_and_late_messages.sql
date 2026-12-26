-- 0120 (REQ-090): nobody waits without limit for an answer; an email or alert whose time is over is not sent; a person can be marked
-- "only a person writes to them"; a background job says when it last did something; an alert that can wait makes no sound.
-- See docs/changes/2026-12-26-0120_waiting_and_late_messages.md. Test: db/tests/99_zzz_waiting_and_late.sql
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

-- ------------------------------------------------------------------------------------------------ 1. too late to send
alter table pb.notification_outbox add column good_until timestamptz;
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, 'from_address, from_name, send_after)', 'from_address, from_name, send_after, good_until)');
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $a$coalesce((p ->> 'send_after')::timestamptz, now()))$a$, $a$coalesce((p ->> 'send_after')::timestamptz, now()), (p ->> 'good_until')::timestamptz)$a$);
create or replace function app.email_due(p_limit integer default 20) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_out jsonb;
begin
  -- "10 minutes are left to pay" an hour later is worse than no email
  update pb.notification_outbox set status = 'failed', last_error = left('Not sent: its time was over. ' || coalesce(last_error, ''), 300) where status = 'queued' and good_until <= now();
  with due as (select id from pb.notification_outbox where status = 'queued' and send_after <= now() order by (category = 'marketing'), send_after limit least(p_limit, 50) for update skip locked),
       upd as (update pb.notification_outbox o set attempts = attempts + 1 from due where o.id = due.id
               returning o.id, o.code, o.to_address, o.subject, o.html, o.body_text, o.category, o.attempts, case when o.from_address = app._licensee_from(o.business_id) then o.from_address end as from_address, o.from_name)
  select coalesce(jsonb_agg(to_jsonb(upd)), '[]') into v_out from upd;
  return v_out;
end $$;
create index notification_outbox_good_until on pb.notification_outbox (good_until) where status = 'queued' and good_until is not null;

-- an alert older than six hours is history: it stays in the portal and is not pushed (the same limit as a Telegram notice)
create or replace function app.push_due(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_out jsonb;
begin
  update pb.push_notice set status = 'failed' where status = 'queued' and created_at < now() - interval '6 hours';
  with due as (select n.id from pb.push_notice n where n.status = 'queued' and n.attempts < 3 order by n.id limit least(p_limit, 200) for update skip locked),
       upd as (update pb.push_notice n set attempts = attempts + 1 from due where n.id = due.id returning n.id, n.subscription_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', upd.id, 'endpoint', s.endpoint) order by upd.id), '[]') into v_out from upd join pb.push_subscription s on s.id = upd.subscription_id;
  return v_out;
end $$;
create or replace function app.native_push_due(p_limit integer default 50) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_out jsonb;
begin
  update pb.native_push_outbox set status = 'failed', error = left('Not sent: older than six hours. ' || coalesce(error, ''), 300) where status = 'queued' and created_at < now() - interval '6 hours';
  with due as (select o.id from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id
                where o.status = 'queued' and o.send_after <= now() and d.gone_at is null
                order by o.id limit least(greatest(coalesce(p_limit, 50), 1), 200) for update of o skip locked),
       u as (update pb.native_push_outbox o set attempts = o.attempts + 1, send_after = now() + interval '5 minutes' from due where o.id = due.id returning o.id, o.device_id, o.payload)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'token', d.token, 'platform', d.platform, 'payload', u.payload) order by u.id), '[]'::jsonb) into v_out
    from u join pb.native_push d on d.id = u.device_id;
  return v_out;
end $$;

-- ------------------------------------------------------------------------------------------------ 2. alerts that can wait
-- Nobody tells us their time zone, so an alert that can wait arrives without a sound at any hour. Money, cards, replies and security ring.
alter table pb.notice_kind add column can_wait boolean not null default false;
-- locks-ok: about fifty rows, one short statement
update pb.notice_kind set can_wait = true where not urgent and (topic in ('rewards', 'news') or code in ('review_request', 'monthly_statement', 'alerts_stopped', 'wallet_ready', 'card_shipping'));
alter table pb.push_notice add column quiet boolean not null default false;
select pg_temp.patch_fn('app._push(uuid,text,text,text,text)'::regprocedure, 'p_url text)', 'p_url text, p_quiet boolean DEFAULT false)');
drop function app._push(uuid, text, text, text, text);
revoke all on function app._push(uuid, text, text, text, text, boolean) from public;
select pg_temp.patch_fn('app._push(uuid,text,text,text,text,boolean)'::regprocedure, $a$'tag', left(coalesce(p_topic, 'update'), 64))$a$, $a$'tag', left(coalesce(p_topic, 'update'), 64)) || case when p_quiet then '{"quiet": true}'::jsonb else '{}'::jsonb end$a$);
select pg_temp.patch_fn('app._push(uuid,text,text,text,text,boolean)'::regprocedure, '(subscription_id, topic, title, body, url) values (s.id, p_topic, left(p_title, 80), left(p_body, 200), p_url)', '(subscription_id, topic, title, body, url, quiet) values (s.id, p_topic, left(p_title, 80), left(p_body, 200), p_url, p_quiet)');
select pg_temp.patch_fn('app._cev(uuid,text,jsonb,text,jsonb)'::regprocedure, 'app._push(c.id, k.topic, v_title, v_body, k.link)', 'app._push(c.id, k.topic, v_title, v_body, k.link, k.can_wait)');
select pg_temp.patch_fn('app.notice_after_email(jsonb)'::regprocedure, 'app._push(c.id, k.topic, v_title, v_body, k.link)', 'app._push(c.id, k.topic, v_title, v_body, k.link, k.can_wait)');
select pg_temp.patch_fn('app.push_pull(text)'::regprocedure, 'returning n.id, n.title, n.body, n.url)', 'returning n.id, n.title, n.body, n.url, n.quiet)');
select pg_temp.patch_fn('app.push_pull(text)'::regprocedure, $a$'body', body, 'url', url)$a$, $a$'body', body, 'url', url, 'quiet', quiet)$a$);

-- ------------------------------------------------------------------------------------------------ 3. only a person writes to them
alter table pb.cardholder add column person_only boolean not null default false;
alter table pb.lead add column person_only boolean not null default false;
create function app._person_only(p_holder uuid, p_email citext, p_tg bigint, p_visitor text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.cardholder c where c.person_only and (c.id = p_holder or c.email = p_email or c.telegram_user_id = p_tg))
      or exists (select 1 from pb.lead l where l.person_only and (l.email = p_email or l.telegram_user_id = p_tg or l.visitor = p_visitor)) $$;
revoke all on function app._person_only(uuid, citext, bigint, text) from public;
-- the same for a conversation as the agents name it: tg:, chat:, support:, lead:
create function app._person_only_conv(p_conv text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(case split_part(p_conv, ':', 1)
    when 'tg' then app._person_only(null, null, split_part(p_conv, ':', 2)::bigint, null)
    when 'chat' then (select app._person_only(null, null, null, c.visitor) from pb.chat c where c.id::text = split_part(p_conv, ':', 2))
    when 'support' then (select app._person_only(c.id, c.email, c.telegram_user_id, null) from pb.cardholder c where c.id::text = split_part(p_conv, ':', 2))
    when 'lead' then (select l.person_only or app._person_only(null, l.email, l.telegram_user_id, l.visitor) from pb.lead l where l.id::text = split_part(p_conv, ':', 2)) end, false) $$;
revoke all on function app._person_only_conv(text) from public;
-- the switch of the team: it holds for the account and for the lead of the same person
create function app._person_only_set(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on boolean := coalesce((p ->> 'on')::boolean, false); v_email citext; v_tg bigint; v_id uuid := (p ->> 'id')::uuid;
begin
  if p ->> 'kind' = 'lead' then update pb.lead set person_only = v_on where id = v_id returning email, telegram_user_id into v_email, v_tg;
  elsif p ->> 'kind' = 'cardholder' then update pb.cardholder set person_only = v_on where id = v_id and erased_at is null returning email, telegram_user_id into v_email, v_tg;
  else raise exception 'Choose a lead or a cardholder.' using errcode = '22023'; end if;
  if not found then raise exception 'That person was not found.' using errcode = 'P0002'; end if;
  update pb.lead set person_only = v_on where (email = v_email or telegram_user_id = v_tg) and person_only <> v_on;
  update pb.cardholder set person_only = v_on where (email = v_email or telegram_user_id = v_tg) and person_only <> v_on and erased_at is null;
  perform app._log('person_only', case when v_on then 'Only a person writes to them now' else 'Automatic messages are on again' end, case p ->> 'kind' when 'lead' then '/staff/leads/' else '/staff/cardholders/' end || v_id);
  perform app._bump('leads', 'support');
  return jsonb_build_object('ok', true);
end $$;
revoke all on function app._person_only_set(uuid, jsonb) from public;
insert into app.door_entry (call, name, fn) values ('staff_do', 'person_only_set', '_person_only_set');
select pg_temp.patch_fn('app._lead_json(pb.lead)'::regprocedure, $a$'is_test', l.is_test)$a$, $a$'is_test', l.is_test, 'person_only', l.person_only)$a$);
select pg_temp.patch_fn('app._desk_person(uuid,jsonb)'::regprocedure, $a$'status', h.status, 'tier', h.tier,$a$, $a$'status', h.status, 'person_only', h.person_only, 'tier', h.tier,$a$);
select pg_temp.patch_fn('app._cardholder_get(uuid,jsonb)'::regprocedure, $a$'terms_accepted', c.terms_accepted,$a$, $a$'person_only', c.person_only, 'terms_accepted', c.terms_accepted,$a$);
-- who obeys it: the agents, the automatic answers of the bot and the chat, campaigns, greetings, broadcasts, review asks, and every notice that is
-- not about security, a payment or a card (those are locked and always go). A colleague's own answer is told as before.
select pg_temp.patch_fn('app._agent_work(text)'::regprocedure, 'where case when k.pre = ''chat''', 'where not app._person_only_conv(w.conv) and case when k.pre = ''chat''');
do $$
declare d text; f regprocedure;
begin
  select p.oid::regprocedure into strict f from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = '_agent_may';
  perform pg_temp.patch_fn(f, $a$select * into v_wait from app._agent_waits(v_pre || ':' || v_id);$a$, $a$select * into v_wait from app._agent_waits(v_pre || ':' || v_id);
    if app._person_only_conv(v_pre || ':' || v_id) then raise exception 'Only a person writes to them. Do not answer: hand back.' using errcode = 'P0001'; end if;$a$);
end $$;
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, 'and not app._person_replied(v_lead, c.visitor) then', 'and not app._person_replied(v_lead, c.visitor) and not app._person_only(null, null, v_user, c.visitor) then');
select pg_temp.patch_fn('app.chat_send(text,text,text,text,text)'::regprocedure, 'v_ai := c.ai and app._setting_on(''chat_ai_on'')', 'v_ai := c.ai and app._setting_on(''chat_ai_on'') and not app._person_only(null, null, null, c.visitor)');
select pg_temp.patch_fn('app._campaign_audience(text)'::regprocedure, 'l.status <> ''spam''', 'l.status <> ''spam'' and not app._person_only(null, l.email, null, null)');
select pg_temp.patch_fn('app._greeting_may(citext)'::regprocedure, 'select exists (select 1 from pb.lead l', 'select not app._person_only(null, p_email, null, null) and exists (select 1 from pb.lead l');
select pg_temp.patch_fn('app._bc_audience(text)'::regprocedure, 'and not c.is_test', 'and not c.is_test and not c.person_only');
select pg_temp.patch_fn('app.review_asks_due()'::regprocedure, 'c.status = ''active''', 'c.status = ''active'' and not c.person_only');
select pg_temp.patch_fn('app._notify_allows(uuid,text,text,boolean)'::regprocedure, 'if p_locked then return true; end if;', 'if p_locked then return true; end if;
  if p_topic <> ''support'' and exists (select 1 from pb.cardholder where id = p_holder and person_only) then return false; end if;');

-- ------------------------------------------------------------------------------------------------ 4. a person who waits for an answer
insert into pb.setting (key, value, label, grp, kind, is_public, lo, hi, whole) values
  ('remind_waiting_minutes', '60', 'Alert the team after a message, chat or contact form has waited this many minutes for an answer', 'reminders', 'number', false, 10, 1440, true);
update pb.setting set label = 'Email the Admins after it has waited this many hours, and again every day until it is answered' where key = 'remind_support_hours';
-- a message that waits for weeks still waits: the agents keep their own limit of 14 days in _agent_work
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, 'interval ''14 days''', 'interval ''90 days''');
select pg_temp.patch_fn('app._alert_event(text)'::regprocedure, '''chat_message'', ''tg_message'')', '''chat_message'', ''tg_message'', ''chat_waiting'', ''waiting'')');
select pg_temp.patch_fn('app._alert_opened_all(uuid,text)'::regprocedure, '''support_waiting'')', '''support_waiting'', ''chat_waiting'')');
-- the old alert (support messages only, once, 14 days) gives way to the sweep below
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $a$  -- a support message nobody answered: an urgent alert for the team, once per message
  for r in select m.id, m.cardholder_id from pb.support_message m
            where m.direction = 'in' and m.at < now() - make_interval(hours => app._setting_num('remind_support_hours', 4)::int) and m.at > now() - interval '14 days'
              and not exists (select 1 from pb.support_message o where o.cardholder_id = m.cardholder_id and o.id > m.id) loop
    insert into pb.reminder (kind, key) values ('support_waiting', r.id::text) on conflict do nothing;
    if found then perform app._alert('support_waiting', 'urgent', 'A cardholder is still waiting for a reply', null, '/staff/cardholders/' || r.cardholder_id, 'supportwait:' || r.id); end if;
  end loop;
$a$, '');
-- Every five minutes. After the first limit: the To do is on the list again and the team gets an urgent alert, once for each wait. After the
-- second: one email to the Admins for everybody who waits, and again every day. A colleague who ticks the To do off says no answer is needed.
create function app.waiting_sweep(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare w record; v_url text; v_code text; n integer := 0; v_new integer := 0; v_late integer := 0; v_lines text := '';
  v_first interval := make_interval(mins => app._setting_num('remind_waiting_minutes', 60)::int);
  v_second interval := make_interval(hours => app._setting_num('remind_support_hours', 4)::int);
begin
  if not pg_try_advisory_xact_lock(hashtext('app.waiting_sweep')) then return 0; end if;
  for w in select x.*, split_part(x.conv, ':', 1) as pre from app._agent_waits() x where x.since < p_now - least(v_first, v_second) order by x.since loop
    continue when exists (select 1 from pb.todo t where t.dedupe = w.conv and t.done_at > w.since and t.done_by is not null and not app._agent_is(t.done_by))
              and not exists (select 1 from pb.todo t where t.dedupe = w.conv and t.done_at is null);
    v_url := case w.pre when 'tg' then '/staff/inbox/' when 'chat' then '/staff/chat/' when 'support' then '/staff/cardholders/' else '/staff/leads/' end || w.id;
    v_code := case w.pre when 'support' then 'support_waiting' when 'lead' then 'lead_waiting' else 'chat_waiting' end;
    if w.since < p_now - v_first then
      insert into pb.reminder (kind, key) values ('waiting', w.conv || '@' || extract(epoch from w.since)::bigint) on conflict do nothing;
      if found then
        n := n + 1;
        update pb.todo set snoozed_until = null where dedupe = w.conv and done_at is null;
        perform app._todo(case w.pre when 'tg' then 'Reply in Telegram: ' || w.who when 'chat' then 'Reply in the website chat' when 'support' then 'Reply to a cardholder' else 'Answer the question of a lead' end, v_url,
          case w.pre when 'tg' then 'inbox' else w.pre end, w.conv);
        perform app._alert(v_code, 'urgent', upper(left(w.who, 1)) || substr(w.who, 2) || ' still waits for an answer', null, v_url, 'waiting:' || w.conv || ':' || extract(epoch from w.since)::bigint);
        perform app._push_staff(app._alert_event(v_code), 'alerts', 'Somebody still waits for an answer', null, v_url);
      end if;
    end if;
    if w.since < p_now - v_second then
      v_late := v_late + 1;
      insert into pb.reminder (kind, key) values ('waiting_late', w.conv || '@' || extract(epoch from w.since)::bigint) on conflict do nothing;
      if found then v_new := v_new + 1; end if;
      if v_late <= 5 then v_lines := v_lines || case when v_late > 1 then ', ' else '' end || w.who || ' (' || case when p_now - w.since < interval '48 hours' then (extract(epoch from p_now - w.since) / 3600)::int || ' hours' else extract(day from p_now - w.since)::int || ' days' end || ')'; end if;
    end if;
  end loop;
  if v_late = 0 or v_new > 0 or not exists (select 1 from pb.reminder where kind = 'waiting_mail' and at > p_now - interval '1 day') then
    update pb.todo set done_at = p_now where dedupe like 'waiting:%' and done_at is null;
    if v_late > 0 then
      insert into pb.reminder (kind, key, at) values ('waiting_mail', to_char(p_now, 'YYYYMMDDHH24MISS'), p_now) on conflict do nothing;
      perform app._staff_alert(case when v_late = 1 then '1 person waits too long for an answer' else v_late || ' people wait too long for an answer' end, 'Longest first: ' || v_lines || case when v_late > 5 then ' and ' || v_late - 5 || ' more' else '' end || '.',
        '/staff/inbox', 'waiting:' || to_char(p_now, 'YYYYMMDDHH24MISS'), 'admins');
      n := n + 1;
    end if;
  end if;
  return n;
end $$;
revoke all on function app.waiting_sweep(timestamptz) from public;
grant execute on function app.waiting_sweep(timestamptz) to service_role;

-- ------------------------------------------------------------------------------------------------ 5. what a job did
alter table pb.job_run add column did integer;
create index job_run_did on pb.job_run (job, id desc) where did > 0;
drop function app.job_record(text, boolean, integer, text);
create function app.job_record(p_job text, p_ok boolean, p_ms integer, p_error text default null, p_did integer default null) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_prev boolean;
begin
  select ok into v_prev from pb.job_run where job = p_job order by id desc limit 1;
  insert into pb.job_run (job, ok, ms, error, did) values (left(p_job, 60), p_ok, p_ms, left(p_error, 500), p_did);
  delete from pb.job_run where job = p_job and at < now() - interval '14 days';
  if not p_ok and coalesce(v_prev, true) then
    -- a queue that fails, empties and fails again is one fault an hour, not one a minute
    perform app._alert('job_failed', 'urgent', 'A background job failed: ' || p_job, left(p_error, 300), '/admin/health', 'job:' || p_job || ':' || to_char(now(), 'YYYYMMDDHH24'), true);
    return jsonb_build_object('alert', 'failed');
  elsif p_ok and v_prev = false then
    return jsonb_build_object('alert', 'recovered');
  end if;
  return jsonb_build_object('alert', null);
end $$;
revoke all on function app.job_record(text, boolean, integer, text, integer) from public;
grant execute on function app.job_record(text, boolean, integer, text, integer) to service_role;
select pg_temp.patch_fn('app._health(uuid,jsonb)'::regprocedure, '(select distinct on (job) job, at, ok, ms, error from pb.job_run order by job, id desc) x)',
  '(select q.*, d.at as worked_at, d.did from (select distinct on (job) job, at, ok, ms, error from pb.job_run order by job, id desc) q left join lateral (select r.at, r.did from pb.job_run r where r.job = q.job and r.did > 0 order by r.id desc limit 1) d on true) x)');

update app.schema_marker set version = 120, applied_at = now();
