-- 0022 notification preferences for every user type, quiet hours, digests, and the communication fallbacks.
-- ported in shape from carmacars R48 (notification preferences: type x channel, quiet hours, instant/daily/weekly; locked
-- types; stale-text drop; "alerts stopped" notice). PiggyBank has no phone line: its channels are email, push and Telegram.
-- Locked, never switched off: security notices, anything about a price or a payment (quotes, payment received).

-- from the kit's patch-fn.sql.tmpl: stops the migration when the text to change is not found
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

alter table pb.notice_kind add column locked boolean not null default false;
update pb.notice_kind set locked = true where code in ('concierge_quote', 'concierge_quote_reminder', 'concierge_paid', 'cardholder_security_notice');
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked) values
  ('alerts_stopped', false, 'account', 'Alerts stopped on one of your devices', 'The browser dropped this device, so it no longer gets alerts. Turn them on again in Settings.', '/account/settings', null, false, false);

create table pb.notify_pref (
  cardholder_id uuid not null references pb.cardholder on delete cascade,
  topic   text not null check (topic in ('card', 'concierge', 'support', 'account')),
  channel text not null check (channel in ('email', 'push', 'telegram')),
  enabled boolean not null default true,
  primary key (cardholder_id, topic, channel)
);
create table pb.notify_setting (
  cardholder_id  uuid primary key references pb.cardholder on delete cascade,
  frequency      text not null default 'instant' check (frequency in ('instant', 'daily', 'weekly')),
  quiet_from     smallint check (quiet_from between 0 and 23),
  quiet_to       smallint check (quiet_to between 0 and 23),
  tz             text not null default 'America/Toronto' check (tz ~ '^[A-Za-z_]+/[A-Za-z_]+$'),
  last_digest_at timestamptz,
  updated_at     timestamptz not null default now(),
  check ((quiet_from is null) = (quiet_to is null))
);
-- staff: the same two controls, for push and the daily email (sign-in codes and invitations are never gated)
create table pb.staff_notify (
  staff_id   uuid primary key references pb.staff on delete cascade,
  push_on    boolean not null default true,
  email_on   boolean not null default true,
  quiet_from smallint check (quiet_from between 0 and 23),
  quiet_to   smallint check (quiet_to between 0 and 23),
  tz         text not null default 'America/Toronto' check (tz ~ '^[A-Za-z_]+/[A-Za-z_]+$'),
  updated_at timestamptz not null default now(),
  check ((quiet_from is null) = (quiet_to is null))
);
alter table pb.holder_notice add column held boolean not null default false;   -- waits for the digest email
create index holder_notice_held on pb.holder_notice (cardholder_id) where held;
insert into app.audit_tables values ('notify_setting'), ('staff_notify');

-- is this local hour inside the quiet window (which may wrap midnight)?
create function app._quiet_now(p_from int, p_to int, p_tz text, p_now timestamptz default now()) returns boolean language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare h int;
begin
  if p_from is null or p_to is null or p_from = p_to then return false; end if;
  h := extract(hour from p_now at time zone p_tz)::int;
  return case when p_from < p_to then h >= p_from and h < p_to else h >= p_from or h < p_to end;
exception when others then return false;
end $$;

-- May this kind of notice go out on this channel to this person right now? Locked kinds always may.
create function app._notify_allows(p_holder uuid, p_topic text, p_channel text, p_locked boolean) returns boolean language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.notify_setting;
begin
  if p_locked then return true; end if;
  if exists (select 1 from pb.notify_pref where cardholder_id = p_holder and topic = p_topic and channel = p_channel and not enabled) then return false; end if;
  if p_channel <> 'email' then
    select * into s from pb.notify_setting where cardholder_id = p_holder;
    if found and app._quiet_now(s.quiet_from, s.quiet_to, s.tz) then return false; end if;
  end if;
  return true;
end $$;

-- What to do with the EMAIL of a cardholder notice: send it, skip it (switched off, the update stays in the portal) or hold it for the digest.
create function app.notice_route(p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.notice_kind; c pb.cardholder; s pb.notify_setting;
begin
  select * into k from pb.notice_kind where code = p ->> 'code';
  if k.code is null or k.locked then return jsonb_build_object('email', 'send'); end if;
  select * into c from pb.cardholder where email = lower(btrim(p ->> 'to')) and status = 'active' and deletion_requested_at is null;
  if c.id is null then return jsonb_build_object('email', 'send'); end if;
  if not app._notify_allows(c.id, k.topic, 'email', false) then return jsonb_build_object('email', 'skip'); end if;
  select * into s from pb.notify_setting where cardholder_id = c.id;
  if found and s.frequency <> 'instant' then return jsonb_build_object('email', 'hold'); end if;
  return jsonb_build_object('email', 'send');
end $$;

select pg_temp.patch_fn('app.notice_after_email(jsonb)'::regprocedure,
  $a$(cardholder_id, code, title, body, link, urgent, dedupe) values (c.id, k.code, v_title, v_body, k.link, k.urgent, nullif(p ->> 'dedupe', ''))$a$,
  $a$(cardholder_id, code, title, body, link, urgent, dedupe, held) values (c.id, k.code, v_title, v_body, k.link, k.urgent, nullif(p ->> 'dedupe', ''), (app.notice_route(p) ->> 'email') = 'hold')$a$);
select pg_temp.patch_fn('app.notice_after_email(jsonb)'::regprocedure,
  $a$  if k.push then perform$a$, $a$  if k.push and app._notify_allows(c.id, k.topic, 'push', k.locked) then perform$a$);
select pg_temp.patch_fn('app.notice_after_email(jsonb)'::regprocedure,
  $a$and c.telegram_user_id is not null then$a$, $a$and c.telegram_user_id is not null and app._notify_allows(c.id, k.topic, 'telegram', k.locked) then$a$);

-- the cardholder's own controls
create function app.ch_notify_get(p_sid uuid) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); s pb.notify_setting;
begin
  select * into s from pb.notify_setting where cardholder_id = c.id;
  return jsonb_build_object('frequency', coalesce(s.frequency, 'instant'), 'quiet_from', s.quiet_from, 'quiet_to', s.quiet_to, 'tz', coalesce(s.tz, 'America/Toronto'),
    'topics', (select jsonb_agg(jsonb_build_object('topic', t.topic, 'locked_note', t.locked_note,
        'email', coalesce((select enabled from pb.notify_pref where cardholder_id = c.id and topic = t.topic and channel = 'email'), true),
        'push', coalesce((select enabled from pb.notify_pref where cardholder_id = c.id and topic = t.topic and channel = 'push'), true),
        'telegram', coalesce((select enabled from pb.notify_pref where cardholder_id = c.id and topic = t.topic and channel = 'telegram'), true)) order by t.topic)
      from (select topic, case when bool_or(locked) then 'Security, price and payment notices always reach you.' end as locked_note from pb.notice_kind group by topic) t));
end $$;
-- p: {frequency, quiet_from, quiet_to, tz, prefs: {"<topic>.<channel>": true|false}}
create function app.ch_notify_set(p_sid uuid, p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); k text; v text; v_f smallint := nullif(p ->> 'quiet_from', '')::smallint; v_t smallint := nullif(p ->> 'quiet_to', '')::smallint;
begin
  if coalesce(p ->> 'frequency', 'instant') not in ('instant', 'daily', 'weekly') then raise exception 'Choose instant, daily or weekly.' using errcode = '22023'; end if;
  if (v_f is null) <> (v_t is null) then raise exception 'Set both ends of the quiet hours, or neither.' using errcode = '22023'; end if;
  if v_f not between 0 and 23 or v_t not between 0 and 23 then raise exception 'Hours are 0 to 23.' using errcode = '22023'; end if;
  insert into pb.notify_setting (cardholder_id, frequency, quiet_from, quiet_to, tz, updated_at) values (c.id, coalesce(p ->> 'frequency', 'instant'), v_f, v_t, coalesce(nullif(p ->> 'tz', ''), 'America/Toronto'), now())
  on conflict (cardholder_id) do update set frequency = excluded.frequency, quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, tz = excluded.tz, updated_at = now();
  for k, v in select key, value from jsonb_each_text(coalesce(p -> 'prefs', '{}'::jsonb)) loop
    if k !~ '^(card|concierge|support|account)\.(email|push|telegram)$' or v not in ('true', 'false') then raise exception 'That setting does not exist.' using errcode = '22023'; end if;
    insert into pb.notify_pref (cardholder_id, topic, channel, enabled) values (c.id, split_part(k, '.', 1), split_part(k, '.', 2), v::boolean)
    on conflict (cardholder_id, topic, channel) do update set enabled = excluded.enabled;
  end loop;
  return true;
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Hours are whole numbers from 0 to 23.' using errcode = '22023';
end $$;

-- the digest: people who chose daily or weekly get one email listing what was held; each held notice is listed once
create function app.notify_digest_due() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_out jsonb := '[]';
begin
  for r in select s.cardholder_id, c.email, count(*) n, (array_agg(n.title order by n.created_at desc))[1:5] titles from pb.notify_setting s
             join pb.cardholder c on c.id = s.cardholder_id join pb.holder_notice n on n.cardholder_id = s.cardholder_id and n.held
            where s.frequency <> 'instant' and (s.last_digest_at is null or s.last_digest_at < now() - case s.frequency when 'daily' then interval '23 hours' else interval '6 days 23 hours' end)
              and c.status = 'active' group by s.cardholder_id, c.email loop
    update pb.holder_notice set held = false where cardholder_id = r.cardholder_id and held;
    update pb.notify_setting set last_digest_at = now() where cardholder_id = r.cardholder_id;
    v_out := v_out || jsonb_build_array(jsonb_build_object('to', r.email, 'count', r.n, 'titles', array_to_string(r.titles, '; '), 'day', to_char(now() at time zone 'America/Toronto', 'YYYY-MM-DD')));
  end loop;
  return v_out;
end $$;

-- staff controls through the door (own settings only)
create function app._staff_notify_get(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select to_jsonb(x) - 'staff_id' - 'updated_at' from pb.staff_notify x where staff_id = p_staff), jsonb_build_object('push_on', true, 'email_on', true, 'quiet_from', null, 'quiet_to', null, 'tz', 'America/Toronto'));
$$;
create function app._staff_notify_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_f smallint := nullif(p ->> 'quiet_from', '')::smallint; v_t smallint := nullif(p ->> 'quiet_to', '')::smallint;
begin
  if (v_f is null) <> (v_t is null) then raise exception 'Set both ends of the quiet hours, or neither.' using errcode = '22023'; end if;
  insert into pb.staff_notify (staff_id, push_on, email_on, quiet_from, quiet_to, tz, updated_at) values (p_staff, coalesce((p ->> 'push_on')::boolean, true), coalesce((p ->> 'email_on')::boolean, true), v_f, v_t, coalesce(nullif(p ->> 'tz', ''), 'America/Toronto'), now())
  on conflict (staff_id) do update set push_on = excluded.push_on, email_on = excluded.email_on, quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to, tz = excluded.tz, updated_at = now();
  return jsonb_build_object('ok', true);
exception when invalid_text_representation or check_violation or numeric_value_out_of_range then raise exception 'Hours are whole numbers from 0 to 23.' using errcode = '22023';
end $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'notify_prefs', '_staff_notify_get'), ('staff_do', 'notify_prefs_set', '_staff_notify_set');

-- staff push respects each person's choice and quiet hours
select pg_temp.patch_fn('app._push(uuid, text, text, text, text)'::regprocedure,
  $a$and (p_holder is not null and x.cardholder_id = p_holder or p_holder is null and x.staff_id in (select id from pb.staff where status = 'active')) loop$a$,
  $a$and (p_holder is not null and x.cardholder_id = p_holder or p_holder is null and x.staff_id in (select id from pb.staff st where st.status = 'active'
              and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz))))) loop$a$);

-- comms fallbacks
-- 1. Stale-text drop: an automatic Telegram notice older than 6 hours is dropped, not sent late (the email and the portal already carry it).
select pg_temp.patch_fn('app.tg_outbox_due(integer)'::regprocedure,
  $a$  with due as (select id from pb.tg_message where send_status = 'queued'$a$,
  $a$  with stale as (update pb.tg_message set send_status = 'failed', error = 'dropped: too old to send' where send_status = 'queued' and notice_code is not null and at < now() - interval '6 hours' returning id),
       due as (select id from pb.tg_message where send_status = 'queued' and id not in (select id from stale)$a$);
-- 2. Telegram fails for good (blocked bot, five tries): a to-do tells the team; the same news is already in the portal and in the email.
select pg_temp.patch_fn('app.tg_outbox_done(bigint, boolean, bigint, text)'::regprocedure,
  $a$  perform app._bump('inbox');$a$,
  $a$  if not p_ok and m.notice_code is not null and exists (select 1 from pb.tg_message where id = p_id and send_status = 'failed') then
    insert into pb.todo (title, url, source, dedupe) select 'A Telegram notice could not be delivered; the update is in the cardholder''s portal and email', '/staff/cardholders', 'comms', 'tgfail:' || p_id on conflict do nothing;
  end if;
  perform app._bump('inbox');$a$);
-- 3. "Alerts stopped": when a cardholder's last push device is dropped, they get an update in the portal (and an email through the normal queue by the server) telling them to turn alerts on again.
select pg_temp.patch_fn('app.push_done(bigint, boolean, boolean)'::regprocedure,
  $a$  elsif p_gone then update pb.push_subscription set gone_at = now() where id = n.subscription_id;$a$,
  $a$  elsif p_gone then
    update pb.push_subscription set gone_at = now() where id = n.subscription_id;
    insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent, dedupe)
      select s.cardholder_id, k.code, k.title, k.body, k.link, false, 'alertstop:' || s.cardholder_id || ':' || to_char(now(), 'YYYYMMDD')
        from pb.push_subscription s, pb.notice_kind k
       where s.id = n.subscription_id and s.cardholder_id is not null and k.code = 'alerts_stopped'
         and not exists (select 1 from pb.push_subscription o where o.cardholder_id = s.cardholder_id and o.gone_at is null and o.id <> s.id)
      on conflict (dedupe) do nothing;$a$);

revoke all on function app._quiet_now(int, int, text, timestamptz), app._notify_allows(uuid, text, text, boolean) from public;
select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 22, applied_at = now();
