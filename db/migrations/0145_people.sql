-- 0145 (REQ-003): "thanks" waits for nobody, one marketing email in two days, interview invites for the calendar and a reminder the day before,
-- a message a person of the team asks an agent to send goes out, and an email address is added to a lead that left none. See docs/changes/2027-01-02-0145_people.md. Test: db/tests/99_zzzzzzzzzza_people.sql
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

-- 1. A conversation that ends with "ok" or "thanks" waits for nobody: no To do, no alert, no red line on the desk, and no agent answers it. After a
--    question of ours an "ok" is an answer, so only a plain thank you or goodbye closes that one. A question before it still waits.
create function app._only_thanks(p_conv text) returns boolean
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id text := substr(p_conv, strpos(p_conv, ':') + 1); v_ours text; v_from bigint; v_theirs text[]; v_bye text := 'thanks|thank you|thank u|thx|ty|so much|a lot|very much|bye|goodbye|have a (good|great|nice) (day|night|one|evening|weekend)'; v_words text;
begin
  if p_conv like 'tg:%' then
    select m.id, m.body into v_from, v_ours from pb.tg_message m where m.chat_id = v_id::bigint and m.direction = 'out' and not m.auto order by m.id desc limit 1;
    select array_agg(m.body) into v_theirs from pb.tg_message m where m.chat_id = v_id::bigint and m.direction = 'in' and m.id > coalesce(v_from, 0);
  elsif p_conv like 'chat:%' then
    select m.id, m.body into v_from, v_ours from pb.chat_message m join pb.chat c on c.id = m.chat_id where c.id = v_id::uuid and (m.sender = 'staff' or c.ai and m.sender = 'ai') order by m.id desc limit 1;
    select array_agg(m.body) into v_theirs from pb.chat_message m where m.chat_id = v_id::uuid and m.sender = 'visitor' and m.id > coalesce(v_from, 0);
  elsif p_conv like 'support:%' then
    select m.id, m.body into v_from, v_ours from pb.support_message m where m.cardholder_id = v_id::uuid and m.direction = 'out' order by m.id desc limit 1;
    select array_agg(m.body) into v_theirs from pb.support_message m where m.cardholder_id = v_id::uuid and m.direction = 'in' and m.id > coalesce(v_from, 0);
  end if;
  if v_theirs is null then return false; end if;
  v_words := '^ *((' || v_bye || case when strpos(coalesce(v_ours, ''), '?') > 0 then '' else '|ok|okay|k|kk|alright|all right|great|perfect|cool|awesome|got it|sounds good|no problem|will do' end || ') *)+$';
  return not exists (select 1 from unnest(v_theirs) b where lower(regexp_replace(b, '[^[:alnum:]]+', ' ', 'g')) !~ v_words);
end $$;
revoke all on function app._only_thanks(text) from public, anon, authenticated, service_role;

select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$ group by c.chat_id, c.username, c.first_name$o$, $n$ group by c.chat_id, c.username, c.first_name having not app._only_thanks('tg:' || c.chat_id)$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$   group by c.id
$o$, $n$   group by c.id having not app._only_thanks('chat:' || c.id)
$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$   group by h.id
$o$, $n$   group by h.id having not app._only_thanks('support:' || h.id)
$n$);
select pg_temp.patch_fn('app._desk_threads(uuid, boolean)'::regprocedure, $o$ and not m.auto and m.at > c.last_in_at) as waiting) w$o$, $n$ and not m.auto and m.at > c.last_in_at) and not app._only_thanks('tg:' || c.chat_id) as waiting) w$n$);
select pg_temp.patch_fn('app._desk_threads(uuid, boolean)'::regprocedure, $o$then 'visitor' else '' end) = 'visitor' as waiting) w$o$, $n$then 'visitor' else '' end) = 'visitor' and not app._only_thanks('chat:' || c.id) as waiting) w$n$);
select pg_temp.patch_fn('app._desk_threads(uuid, boolean)'::regprocedure, $o$    from (select distinct on (m.cardholder_id) m.cardholder_id, m.body, m.at, m.direction from pb.support_message m order by m.cardholder_id, m.id desc) x$o$,
  $n$    from (select q.cardholder_id, q.body, q.at, case when q.direction = 'in' and app._only_thanks('support:' || q.cardholder_id) then 'closed' else q.direction end as direction
            from (select distinct on (m.cardholder_id) m.cardholder_id, m.body, m.at, m.direction from pb.support_message m order by m.cardholder_id, m.id desc) q) x$n$);
select pg_temp.patch_fn('app._chats(uuid, jsonb)'::regprocedure, $o$limit 1), '') = 'visitor') as waiting$o$, $n$limit 1), '') = 'visitor' and not app._only_thanks('chat:' || c.id)) as waiting$n$);
select pg_temp.patch_fn('app._cardholders(uuid, jsonb)'::regprocedure, $o$where o.cardholder_id = c.id and o.direction = 'out' and o.id > m.id)) as waiting$o$, $n$where o.cardholder_id = c.id and o.direction = 'out' and o.id > m.id) and not app._only_thanks('support:' || c.id)) as waiting$n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$where o.cardholder_id = m.cardholder_id and o.id > m.id)),$o$, $n$where o.cardholder_id = m.cardholder_id and o.id > m.id) and not app._only_thanks('support:' || m.cardholder_id)),$n$);
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, $o$    perform app._todo('Reply in Telegram: ' || coalesce('@' || v_username, c.first_name, 'new chat'), '/staff/inbox/' || v_chat, 'inbox', 'tg:' || v_chat);
    perform app._alert('tg_message', 'normal', 'New Telegram message', coalesce('@' || v_username, c.first_name, 'A visitor') || ' wrote in the bot.', '/staff/inbox/' || v_chat, 'tg:' || v_chat || ':' || to_char(now(), 'YYYYMMDDHH24'));$o$, $n$    if not app._only_thanks('tg:' || v_chat) then
      perform app._todo('Reply in Telegram: ' || coalesce('@' || v_username, c.first_name, 'new chat'), '/staff/inbox/' || v_chat, 'inbox', 'tg:' || v_chat);
      perform app._alert('tg_message', 'normal', 'New Telegram message', coalesce('@' || v_username, c.first_name, 'A visitor') || ' wrote in the bot.', '/staff/inbox/' || v_chat, 'tg:' || v_chat || ':' || to_char(now(), 'YYYYMMDDHH24'));
    end if;$n$);
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, $o$       and (c.last_auto_reply_at is null$o$, $n$       and not app._only_thanks('tg:' || v_chat) and (c.last_auto_reply_at is null$n$);
select pg_temp.patch_fn('app.chat_send(text, text, text, text, text)'::regprocedure, $o$    perform app._chat_needs_person(c.id);$o$, $n$    if not app._only_thanks('chat:' || c.id) then perform app._chat_needs_person(c.id); end if;$n$);
select pg_temp.patch_fn('app.ch_support_send(uuid, text)'::regprocedure, $o$  perform app._todo('Reply to a cardholder'$o$, $n$  if app._only_thanks('support:' || c.id) then perform app._bump('support'); return true; end if;
  perform app._todo('Reply to a cardholder'$n$);

-- an agent may still close a conversation that ends with thanks
select pg_temp.patch_fn('app._agent_may(text, text, jsonb)'::regprocedure, $o$if v_wait.conv is null and e.source = 'inbox' and not app._agent_only_held(e) then raise exception 'Somebody already answered this conversation.$o$,
  $n$if v_wait.conv is null and e.source = 'inbox' and not app._agent_only_held(e) and not (p_name in ('chat_close', 'inbox_set_status') and app._only_thanks(v_pre || ':' || v_id)) then raise exception 'Somebody already answered this conversation.$n$);

-- 2. Nobody gets two marketing emails in two days. A campaign waits for the people who had another one and goes on by itself; when its holiday is
--    over, or its promo code has ended, the rest is dropped. A greeting is for one day only, so the email of it is skipped (its points stay).
create function app._marketing_lately(p_email citext, p_campaign uuid, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.notification_outbox o where o.to_address = p_email and o.category = 'marketing' and o.status in ('queued', 'sent') and o.created_at > p_now - interval '48 hours')
      or exists (select 1 from pb.campaign_send s where s.email = p_email and s.campaign_id is distinct from p_campaign and s.at > p_now - interval '48 hours')
$$;
revoke all on function app._marketing_lately(citext, uuid, timestamptz) from public, anon, authenticated, service_role;
create index if not exists notification_outbox_marketing on pb.notification_outbox (to_address, created_at) where category = 'marketing';
create index if not exists campaign_send_email on pb.campaign_send (email, at);
select pg_temp.patch_fn('app.campaign_batch(integer)'::regprocedure, $o$where s.campaign_id = c.id and s.email = a) limit least$o$, $n$where s.campaign_id = c.id and s.email = a) and not app._marketing_lately(a, c.id) limit least$n$);
select pg_temp.patch_fn('app.campaign_batch(integer)'::regprocedure, $o$    v_left := false;$o$, $n$    if c.holiday_on < app._today() or c.started_at < now() - interval '14 days'
       or exists (select 1 from pb.promo_code k where k.code = c.promo_code and k.business_id is null) and not exists (select 1 from pb.promo_code k where k.code = c.promo_code and k.business_id is null and k.active and coalesce(k.expires_at, 'infinity') > now()) then
      update pb.campaign set status = 'sent', finished_at = now() where id = c.id;   -- its time is over: who was held back does not get it late
      continue;
    end if;
    v_left := false;$n$);
select pg_temp.patch_fn('app.greeting_next(integer, timestamptz)'::regprocedure, $o$    -- one whose email keeps failing goes behind the others$o$, $n$    if app._marketing_lately(w.email, null, p_now) then
      update pb.greeting_send set status = 'skipped', reason = 'had another email from us in the last two days', at = p_now where run_id = w.run_id and email = w.email;
      continue;
    end if;
    -- one whose email keeps failing goes behind the others$n$);

-- 3. An invite for the calendar goes with the email, and the applicant hears once more the day before
alter table pb.notification_outbox add column calendar text check (calendar like 'BEGIN:VCALENDAR%' and length(calendar) <= 8000);
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $o$from_address, from_name, send_after, good_until)$o$, $n$from_address, from_name, send_after, good_until, calendar)$n$);
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $o$now()), (p ->> 'good_until')::timestamptz)$o$, $n$now()), (p ->> 'good_until')::timestamptz, p ->> 'calendar')$n$);
select pg_temp.patch_fn('app.email_due(integer)'::regprocedure, $o$ end as from_address, o.from_name)$o$, $n$ end as from_address, o.from_name, o.calendar)$n$);
select pg_temp.patch_fn('app._interview_result(uuid, jsonb)'::regprocedure, $o$'at', i.starts_at, 'cancelled'$o$, $n$'at', i.starts_at, 'minutes', i.minutes, 'place', i.place, 'cancelled'$n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$  v_out := v_out || app._business_waiting(now());$o$, $n$  v_out := v_out || app._business_waiting(now());
  -- an interview tomorrow. One that was planned or moved in the last 12 hours was only just told
  for r in select i.id, a.email, a.name, j.title, i.starts_at, i.minutes, i.place from pb.interview i join pb.job_application a on a.id = i.application_id join pb.job_posting j on j.id = a.posting_id
            where i.status = 'planned' and i.starts_at > now() and i.starts_at < now() + interval '24 hours' and i.updated_at < now() - interval '12 hours' loop
    insert into pb.reminder (kind, key) values ('interview', r.id || ':' || extract(epoch from r.starts_at)::bigint) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'interview_reminder', 'to', r.email, 'vars', jsonb_build_object('name', r.name, 'role', r.title, 'when', to_char(r.starts_at at time zone 'America/Toronto', 'FMMonth FMDD, FMHH12:MI am') || ', Toronto time', 'minutes', r.minutes, 'place', r.place),
      'dedupe', 'remind:interview:' || r.id || ':' || extract(epoch from r.starts_at)::bigint); end if;
  end loop;$n$);
-- the form takes 6000 letters of notes and the table refused more than 4000
alter table pb.interview drop constraint interview_notes_check, add constraint interview_notes_check check (length(notes) <= 6000);

-- 4. A person of the team asks an agent to write to a lead: that message goes out, once for each request. The limits that stop an agent from writing
--    by itself (four messages, a day between them, no cardholders) are not for it. Who stopped our messages is still left alone.
select pg_temp.patch_fn('app._lead_answer(uuid, jsonb)'::regprocedure, $o$v_subject text; v_foot text;$o$, $n$v_subject text; v_foot text; v_asked timestamptz;$n$);
select pg_temp.patch_fn('app._lead_answer(uuid, jsonb)'::regprocedure, $o$  if v_n >= 4 then$o$, $n$  select e.created_at into v_asked from app.agent_item e where e.id::text = current_setting('app.agent_item', true) and e.status = 'running' and e.source = 'staff';
  if v_last > v_asked then raise exception 'We wrote to them after this was asked. Send nothing more and finish as done.' using errcode = 'P0001'; end if;
  if v_asked is not null and v_n > 0 and app._setting_text('postal_address') is null then raise exception 'The postal address is missing in Settings. Do not write: hand back.' using errcode = 'P0001'; end if;
  if v_n >= 4 and v_asked is null then$n$);
select pg_temp.patch_fn('app._lead_answer(uuid, jsonb)'::regprocedure, $o$interval '19 hours' and not v_hold then$o$, $n$interval '19 hours' and not v_hold and v_asked is null then$n$);
select pg_temp.patch_fn('app._lead_answer(uuid, jsonb)'::regprocedure, $o$  if v_n > 0 and not app._agent_follow_ok(l) then$o$, $n$  if v_n > 0 and v_asked is null and not app._agent_follow_ok(l) then$n$);

-- 5. Somebody who wrote in Telegram says their email address later: the team adds it on the lead's page. An address that is there stays.
create function app._lead_email_add(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead; v_email text := lower(btrim(coalesce(p ->> 'email', '')));
begin
  if length(v_email) > 254 or v_email !~ '^[^@\s<>,;"]+@[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$' or v_email ~ '\.\.' then raise exception 'That email address does not look right. Check it and type it again.' using errcode = '22023'; end if;
  select * into l from pb.lead where id = (p ->> 'id')::uuid for update;
  if l.id is null then raise exception 'That lead was not found.' using errcode = 'P0002'; end if;
  if l.email = v_email::citext then return jsonb_build_object('ok', true, 'again', true); end if;
  if l.email is not null then raise exception 'This lead has an email address already. Load the page again.' using errcode = '22023'; end if;
  if not app.email_may_send(v_email, 'transactional') then raise exception 'Email to this address does not arrive. Check the spelling, or ask for another one.' using errcode = '22023'; end if;
  begin
    update pb.lead set email = v_email, updated_at = now() where id = l.id;
  exception when unique_violation then raise exception 'Another open lead has this address already. Open that one instead.' using errcode = '22023'; end;
  insert into pb.lead_note (lead_id, staff_id, body) values (l.id, p_staff, 'Added the email address.');
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
revoke all on function app._lead_email_add(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('staff_do', 'lead_email_add', '_lead_email_add');

update app.schema_marker set version = 145, applied_at = now();
