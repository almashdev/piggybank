-- 0012 reaching people: the usage guard, website live chat with optional AI replies, email campaigns, site search and
-- web push.
-- ported in shape from carmacars 0080, 0221 and 0323 (usage guard: a daily ledger per meter, a ceiling, alerts in the
-- portal), 0060, 0370 and 0371 (live chat: one thread per visitor, staff replies, AI replies that hand over to a
-- person, auto close), 0510 and 2520 (marketing emails to people who agreed, each address once per campaign), 0561
-- and 0200 (site search and the staff search), 0300 and 0463 (push subscriptions and topics). What differs here: push
-- is sent without a payload (the service worker pulls the text with its own endpoint as the key, so nothing personal
-- passes through a push service), AI replies are off by default and counted against a daily ceiling, and nothing here
-- calls an outside service: the server's adapters do, each behind its own switch.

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

-- ------------------------------------------------------------------------------------------------ usage guard
create table pb.usage_day (day date not null, meter text not null check (meter ~ '^[a-z_]{2,30}$'), units bigint not null default 0, refused bigint not null default 0, primary key (day, meter));
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('usage_ai_daily_max', '500', 'AI replies a day (more are left to a person)', 'usage', 'number', false),
  ('usage_chat_daily_max', '3000', 'Website chat messages from visitors a day', 'usage', 'number', false),
  ('usage_campaign_daily_max', '2000', 'Campaign emails a day (the rest go the next day)', 'usage', 'number', false),
  ('usage_push_daily_max', '5000', 'Push notices a day', 'usage', 'number', false),
  ('usage_email_daily_max', '5000', 'All emails a day: an alert at this number (nothing is held back)', 'usage', 'number', false);
-- Count use of a metered thing and say whether it may go ahead. Over the day's ceiling it is refused and an urgent
-- alert is raised once that day; at 80 percent a normal alert is raised once. A meter with no ceiling always passes.
create function app._usage_allow(p_meter text, p_units int default 1) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_cap numeric := app._setting_num('usage_' || p_meter || '_daily_max', -1); v_now bigint; v_day date := (now() at time zone 'UTC')::date;
begin
  insert into pb.usage_day (day, meter) values (v_day, p_meter) on conflict do nothing;
  select units into v_now from pb.usage_day where day = v_day and meter = p_meter for update;
  if v_cap >= 0 and v_now + p_units > v_cap then
    update pb.usage_day set refused = refused + p_units where day = v_day and meter = p_meter;
    perform app._alert('usage_cap', 'urgent', 'A daily ceiling was reached: ' || replace(p_meter, '_', ' '), 'More is refused until tomorrow (UTC). Raise the ceiling in Settings, Usage, if this is expected.', '/admin/usage', 'usagecap:' || p_meter || ':' || v_day, true);
    return false;
  end if;
  update pb.usage_day set units = units + p_units where day = v_day and meter = p_meter;
  if v_cap > 0 and v_now < v_cap * 0.8 and v_now + p_units >= v_cap * 0.8 then
    perform app._alert('usage_warn', 'normal', 'A daily ceiling is 80 percent used: ' || replace(p_meter, '_', ' '), null, '/admin/usage', 'usagewarn:' || p_meter || ':' || v_day, true);
  end if;
  return true;
end $$;
create function app.usage_allow(p_meter text, p_units int default 1) returns boolean language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p_meter in ('ai', 'chat', 'campaign', 'push') and p_units between 1 and 100000 then app._usage_allow(p_meter, p_units) else false end;
$$;
-- Tick job: today's emails are counted from the outbox (the ledger of every send) and compared with the alert number.
create function app.job_usage() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (now() at time zone 'UTC')::date; n bigint; v_cap numeric := app._setting_num('usage_email_daily_max', -1);
begin
  select count(*) into n from pb.notification_outbox where status = 'sent' and sent_at >= v_day;
  insert into pb.usage_day as u (day, meter, units) values (v_day, 'email', n) on conflict (day, meter) do update set units = excluded.units;
  if v_cap > 0 and n >= v_cap then
    perform app._alert('usage_cap', 'urgent', 'Many emails went out today', n || ' emails so far. Check the outbox for a loop.', '/admin/usage', 'usagecap:email:' || v_day, true);
  end if;
  delete from pb.usage_day where day < v_day - 400;
  return n::int;
end $$;
create function app._usage(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'today', coalesce((select jsonb_object_agg(meter, jsonb_build_object('units', units, 'refused', refused)) from pb.usage_day where day = (now() at time zone 'UTC')::date), '{}'),
    'caps', coalesce((select jsonb_object_agg(substring(key from '^usage_(.*)_daily_max$'), value) from pb.setting where key ~ '^usage_.*_daily_max$'), '{}'),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'meter', meter, 'units', units, 'refused', refused) order by day desc, meter) from pb.usage_day where day > (now() at time zone 'UTC')::date - 30), '[]'));
$$;

-- ------------------------------------------------------------------------------------------------ web push
create table pb.push_subscription (
  id uuid primary key default gen_random_uuid(), endpoint text not null unique check (length(endpoint) <= 1000
    and endpoint ~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/'),
  endpoint_hash text not null unique check (endpoint_hash ~ '^[0-9a-f]{64}$'), p256dh text check (length(p256dh) <= 200), auth text check (length(auth) <= 100),
  cardholder_id uuid references pb.cardholder on delete cascade, staff_id uuid references pb.staff on delete cascade,
  created_at timestamptz not null default now(), last_ok_at timestamptz, fails int not null default 0, gone_at timestamptz,
  check ((cardholder_id is null) <> (staff_id is null))
);
create index push_subscription_holder on pb.push_subscription (cardholder_id);
create index push_subscription_staff on pb.push_subscription (staff_id);
create table pb.push_notice (
  id bigint generated always as identity primary key, subscription_id uuid not null references pb.push_subscription on delete cascade,
  topic text not null check (topic ~ '^[a-z_]{2,30}$'), title text not null check (length(title) between 1 and 80), body text check (length(body) <= 200), url text not null check (url ~ '^/[^ ]*$'),
  created_at timestamptz not null default now(), status text not null default 'queued' check (status in ('queued', 'sent', 'failed')), attempts int not null default 0, sent_at timestamptz, pulled_at timestamptz
);
create index push_notice_subscription on pb.push_notice (subscription_id, id desc);
create index push_notice_queue on pb.push_notice (id) where status = 'queued';
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('push_on', 'false', 'Web push notices (needs the push keys on the server)', 'push', 'switch', true);

create function app._push_sub_save(p_endpoint text, p_hash text, p_p256dh text, p_auth text, p_holder uuid, p_staff uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app._setting_on('push_on') then raise exception 'Push notices are switched off.' using errcode = '22023'; end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)/' then
    raise exception 'That browser''s push service is not supported.' using errcode = '22023';
  end if;
  if (select count(*) from pb.push_subscription where gone_at is null and (cardholder_id = p_holder or staff_id = p_staff)) >= 5 then
    delete from pb.push_subscription where id = (select id from pb.push_subscription where cardholder_id = p_holder or staff_id = p_staff order by created_at limit 1);
  end if;
  insert into pb.push_subscription (endpoint, endpoint_hash, p256dh, auth, cardholder_id, staff_id) values (p_endpoint, p_hash, left(p_p256dh, 200), left(p_auth, 100), p_holder, p_staff)
  on conflict (endpoint) do update set cardholder_id = excluded.cardholder_id, staff_id = excluded.staff_id, p256dh = excluded.p256dh, auth = excluded.auth, gone_at = null, fails = 0;
  return true;
end $$;
create function app.ch_push_subscribe(p_sid uuid, p_endpoint text, p_hash text, p_p256dh text, p_auth text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if not app._rate('pushsub:' || c.id, 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  return app._push_sub_save(p_endpoint, p_hash, p_p256dh, p_auth, c.id, null);
end $$;
create function app.ch_push_unsubscribe(p_sid uuid, p_hash text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  delete from pb.push_subscription where cardholder_id = c.id and (p_hash is null or endpoint_hash = p_hash);
  return found;
end $$;
create function app._push_subscribe(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce((p ->> 'off')::boolean, false) then delete from pb.push_subscription where staff_id = p_staff and (p ->> 'hash' is null or endpoint_hash = p ->> 'hash');
  else perform app._push_sub_save(p ->> 'endpoint', p ->> 'hash', p ->> 'p256dh', p ->> 'auth', null, p_staff); end if;
  return jsonb_build_object('ok', true);
end $$;
-- Queue a notice for every live subscription of one cardholder, or of every active team member (p_holder null).
create function app._push(p_holder uuid, p_topic text, p_title text, p_body text, p_url text) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s record; n int := 0;
begin
  if not app._setting_on('push_on') then return 0; end if;
  for s in select x.id from pb.push_subscription x where x.gone_at is null
            and (p_holder is not null and x.cardholder_id = p_holder or p_holder is null and x.staff_id in (select id from pb.staff where status = 'active')) loop
    if not app._usage_allow('push') then exit; end if;
    insert into pb.push_notice (subscription_id, topic, title, body, url) values (s.id, p_topic, left(p_title, 80), left(p_body, 200), p_url);
    n := n + 1;
  end loop;
  return n;
end $$;
create function app.push_due(p_limit int default 50) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select n.id from pb.push_notice n where n.status = 'queued' and n.attempts < 3 order by n.id limit least(p_limit, 200) for update skip locked),
       upd as (update pb.push_notice n set attempts = attempts + 1 from due where n.id = due.id returning n.id, n.subscription_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', upd.id, 'endpoint', s.endpoint) order by upd.id), '[]') from upd join pb.push_subscription s on s.id = upd.subscription_id;
$$;
-- The push service's answer. "Gone" (the browser dropped the subscription) retires it; three failures fail the notice.
create function app.push_done(p_id bigint, p_ok boolean, p_gone boolean default false) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n pb.push_notice;
begin
  update pb.push_notice set status = case when p_ok then 'sent' when p_gone or attempts >= 3 then 'failed' else 'queued' end, sent_at = case when p_ok then now() end
   where id = p_id and status = 'queued' returning * into n;
  if not found then return false; end if;
  if p_ok then update pb.push_subscription set last_ok_at = now(), fails = 0 where id = n.subscription_id;
  elsif p_gone then update pb.push_subscription set gone_at = now() where id = n.subscription_id;
  else update pb.push_subscription set fails = fails + 1 where id = n.subscription_id; end if;
  return true;
end $$;
-- The service worker asks what to show, with the hash of its own endpoint as the key. Each notice is handed out once.
create function app.push_pull(p_hash text) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with got as (update pb.push_notice n set pulled_at = now() from pb.push_subscription s
                where s.id = n.subscription_id and s.endpoint_hash = p_hash and s.gone_at is null and n.pulled_at is null and n.status = 'sent' and n.created_at > now() - interval '2 days'
                returning n.id, n.title, n.body, n.url)
  select coalesce(jsonb_agg(jsonb_build_object('title', title, 'body', body, 'url', url) order by id), '[]') from (select * from got order by id desc limit 3) x;
$$;
create function app.ch_push_state(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return jsonb_build_object('on', app._setting_on('push_on'), 'devices', (select count(*) from pb.push_subscription where cardholder_id = c.id and gone_at is null));
end $$;
-- the moments a cardholder is told by push: a support reply, a price, a payment received
select pg_temp.patch_fn('app._cardholder_reply(uuid, jsonb)'::regprocedure,
  $a$  perform app._bump('support');$a$,
  $a$  perform app._push(c.id, 'support', 'PiggyBank support replied', left(v_body, 120), '/account');
  perform app._bump('support');$a$);
select pg_temp.patch_fn('app.biz_quote(uuid, uuid, numeric, text, text)'::regprocedure,
  $a$  perform app._bump('concierge');
  return jsonb_build_object('email'$a$,
  $a$  perform app._push(r.cardholder_id, 'concierge', 'Your price is ready', (select title from pb.offer where id = r.offer_id), '/account/concierge');
  perform app._bump('concierge');
  return jsonb_build_object('email'$a$);
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure,
  $a$    v_paid := true;$a$,
  $a$    v_paid := true;
    perform app._push(r.cardholder_id, 'concierge', 'Payment received', (select title from pb.offer where id = r.offer_id), '/account/concierge');$a$);
select pg_temp.patch_fn('app.ch_support_send(uuid, text)'::regprocedure,
  $a$  perform app._bump('support');$a$,
  $a$  perform app._push(null, 'support', 'A cardholder wrote to support', null, '/staff/cardholders/' || c.id);
  perform app._bump('support');$a$);

-- ------------------------------------------------------------------------------------------------ live chat
create table pb.chat (
  id uuid primary key default gen_random_uuid(), key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'), visitor text references pb.visitor on delete set null,
  status text not null default 'open' check (status in ('open', 'closed')), ai boolean not null default true, staff_id uuid references pb.staff on delete set null,
  path text, created_at timestamptz not null default now(), last_in_at timestamptz, last_out_at timestamptz, closed_at timestamptz
);
create index chat_visitor on pb.chat (visitor);
create index chat_staff on pb.chat (staff_id);
create index chat_last on pb.chat (last_in_at desc);
create table pb.chat_message (
  id bigint generated always as identity primary key, chat_id uuid not null references pb.chat on delete cascade, at timestamptz not null default now(),
  sender text not null check (sender in ('visitor', 'staff', 'ai', 'system')), body text not null check (length(body) between 1 and 2000), staff_id uuid references pb.staff on delete set null
);
create index chat_message_chat on pb.chat_message (chat_id, id);
create index chat_message_staff on pb.chat_message (staff_id);
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('chat_on', 'true', 'Website chat', 'chat', 'switch', true),
  ('chat_greeting', '"Hi. Ask us anything about the card. A person from our team answers here."', 'First line of the chat', 'chat', 'longtext', true),
  ('chat_ai_on', 'false', 'AI answers first and hands over to a person', 'chat', 'switch', false),
  ('chat_ai_mode', '"fake"', 'AI model: fake (built-in test model) or live', 'chat', 'text', false),
  ('chat_handoff_text', '"A person from our team will answer here. You can also open our Telegram bot for a faster reply."', 'Line shown when the chat is handed to a person', 'chat', 'longtext', false),
  ('chat_idle_close_minutes', '30', 'Close a chat after this many quiet minutes', 'chat', 'number', false);
insert into pb.signal_weight (kind, points, label) values ('chat_message', 20, 'Wrote in the website chat');

create function app._chat_needs_person(p_chat uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._todo('Reply in the website chat', '/staff/chat/' || p_chat, 'chat', 'chat:' || p_chat);
  perform app._alert('chat_message', 'normal', 'A visitor is waiting in the website chat', null, '/staff/chat/' || p_chat, 'chat:' || p_chat || ':' || to_char(now(), 'YYYYMMDDHH24'));
  perform app._push(null, 'chat', 'A visitor is waiting in the chat', null, '/staff/chat/' || p_chat);
end $$;
-- A visitor's message. The browser holds a random key (only its hash is here). 5 new chats an hour and 60 messages an
-- hour per address key, 20 messages in 10 minutes per chat, and the day's ceiling. Returns whether the AI should
-- answer now, with the last messages for it; otherwise a person is asked at once.
create function app.chat_send(p_key_hash text, p_body text, p_ip_key text, p_vid text default null, p_path text default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.chat; v_body text := trim(coalesce(p_body, '')); v_ai boolean; v_vid text := p_vid;
begin
  if not app._setting_on('chat_on') then raise exception 'The chat is closed right now. Open the Telegram bot instead.' using errcode = '22023'; end if;
  if length(v_body) < 1 or length(v_body) > 1000 then raise exception 'Write a message of up to 1000 characters.' using errcode = '22023'; end if;
  if not app._rate('chat-ip:' || coalesce(p_ip_key, '-'), 60, interval '1 hour') then raise exception 'Too many messages. Wait a little.' using errcode = '22023'; end if;
  select * into c from pb.chat where key_hash = p_key_hash for update;
  if not found then
    if not app._rate('chatnew-ip:' || coalesce(p_ip_key, '-'), 5, interval '1 hour') then raise exception 'Too many chats. Wait a little, or open the Telegram bot.' using errcode = '22023'; end if;
    if v_vid is not null and not exists (select 1 from pb.visitor where id = v_vid) then v_vid := null; end if;
    insert into pb.chat (key_hash, visitor, path) values (p_key_hash, v_vid, left(p_path, 500)) returning * into c;
  end if;
  if not app._rate('chat:' || c.id, 20, interval '10 minutes') then raise exception 'Too many messages. Wait a little.' using errcode = '22023'; end if;
  if not app._usage_allow('chat') then raise exception 'The chat is busy right now. Open the Telegram bot instead.' using errcode = '22023'; end if;
  insert into pb.chat_message (chat_id, sender, body) values (c.id, 'visitor', v_body);
  update pb.chat set status = 'open', closed_at = null, last_in_at = now(), ai = case when status = 'closed' then true else ai end where id = c.id returning * into c;
  if c.visitor is not null then perform app._signal(c.visitor, 'chat_message', coalesce(c.path, '/')); end if;
  v_ai := c.ai and app._setting_on('chat_ai_on') and app._usage_allow('ai');
  if not v_ai then
    if c.ai and not exists (select 1 from pb.chat_message where chat_id = c.id and sender = 'system') and app._setting_text('chat_handoff_text') is not null then
      insert into pb.chat_message (chat_id, sender, body) values (c.id, 'system', app._setting_text('chat_handoff_text'));
    end if;
    update pb.chat set ai = false where id = c.id;
    perform app._chat_needs_person(c.id);
  end if;
  perform app._bump('chat');
  return jsonb_build_object('chat_id', c.id, 'ai', v_ai, 'mode', case when app._setting_text('chat_ai_mode', 'fake') = 'live' then 'live' else 'fake' end,
    'history', (select coalesce(jsonb_agg(jsonb_build_object('sender', sender, 'body', body) order by id), '[]') from (select * from pb.chat_message where chat_id = c.id and sender <> 'system' order by id desc limit 8) h));
end $$;
-- The AI's answer, or its hand-over (no text, or a text the guardrails refused): a person is asked and the AI stays
-- out of this chat from then on.
create function app.chat_ai_reply(p_chat uuid, p_body text, p_handoff boolean) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.chat; v_body text := nullif(trim(coalesce(p_body, '')), '');
begin
  select * into c from pb.chat where id = p_chat and status = 'open' and ai for update;
  if not found then return false; end if;
  if v_body is not null then
    insert into pb.chat_message (chat_id, sender, body) values (c.id, 'ai', left(v_body, 2000));
    update pb.chat set last_out_at = now() where id = c.id;
  end if;
  if coalesce(p_handoff, false) or v_body is null then
    insert into pb.chat_message (chat_id, sender, body) values (c.id, 'system', coalesce(app._setting_text('chat_handoff_text'), 'A person from our team will answer here.'));
    update pb.chat set ai = false where id = c.id;
    perform app._chat_needs_person(c.id);
  end if;
  perform app._bump('chat');
  return true;
end $$;
create function app.chat_read(p_key_hash text, p_after bigint default 0) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('status', c.status, 'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'sender', m.sender, 'body', m.body) order by m.id)
      from pb.chat_message m where m.chat_id = c.id and m.id > coalesce(p_after, 0)), '[]'))
    from pb.chat c where c.key_hash = p_key_hash;
$$;
create function app._chats(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.waiting desc, x.last_in_at desc nulls last), '[]') from (
    select c.id, c.status, c.ai, c.path, c.created_at, c.last_in_at, (select s.name from pb.staff s where s.id = c.staff_id) as owner,
           (select m.body from pb.chat_message m where m.chat_id = c.id and m.sender = 'visitor' order by m.id desc limit 1) as last,
           (c.status = 'open' and not c.ai and coalesce((select m.sender from pb.chat_message m where m.chat_id = c.id and m.sender <> 'system' order by m.id desc limit 1), '') = 'visitor') as waiting
      from pb.chat c order by c.last_in_at desc nulls last limit 200) x;
$$;
create function app._chat_thread(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('chat', jsonb_build_object('id', c.id, 'status', c.status, 'ai', c.ai, 'path', c.path, 'created_at', c.created_at,
      'lead_id', (select l.id from pb.lead l where l.visitor = c.visitor order by l.created_at desc limit 1)),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'sender', m.sender, 'body', m.body, 'by', (select s.name from pb.staff s where s.id = m.staff_id)) order by m.id) from pb.chat_message m where m.chat_id = c.id), '[]'))
    from pb.chat c where c.id = (p ->> 'id')::uuid;
$$;
-- A person answers: the AI steps back for good, the to-do closes.
create function app._chat_reply(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := (p ->> 'id')::uuid; v_body text := trim(coalesce(p ->> 'body', ''));
begin
  if length(v_body) < 1 or length(v_body) > 2000 then raise exception 'Write a reply of up to 2000 characters.' using errcode = '22023'; end if;
  update pb.chat set ai = false, staff_id = coalesce(staff_id, p_staff), last_out_at = now(), status = 'open', closed_at = null where id = v_id;
  if not found then raise exception 'No such chat.' using errcode = 'P0002'; end if;
  insert into pb.chat_message (chat_id, sender, body, staff_id) values (v_id, 'staff', v_body, p_staff);
  perform app._todo_close('chat:' || v_id);
  perform app._bump('chat');
  return jsonb_build_object('ok', true);
end $$;
create function app._chat_close(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.chat set status = 'closed', closed_at = now() where id = (p ->> 'id')::uuid and status = 'open';
  perform app._todo_close('chat:' || (p ->> 'id'));
  perform app._bump('chat');
  return jsonb_build_object('ok', true);
end $$;
-- Tick job: a chat with nothing new for the set minutes closes itself, unless a visitor is still waiting for a person.
create function app.job_chat_auto_close() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  with done as (update pb.chat c set status = 'closed', closed_at = now()
     where c.status = 'open' and greatest(c.last_in_at, c.last_out_at, c.created_at) < now() - make_interval(mins => greatest(5, app._setting_num('chat_idle_close_minutes', 30)::int))
       and not exists (select 1 from pb.todo t where t.dedupe = 'chat:' || c.id and t.done_at is null) returning c.id)
  select count(*) into n from done;
  if n > 0 then perform app._bump('chat'); end if;
  delete from pb.chat where created_at < now() - interval '180 days';
  return n;
end $$;

-- ------------------------------------------------------------------------------------------------ campaigns
create table pb.campaign (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 2 and 80), subject text not null check (length(subject) between 5 and 90),
  heading text not null check (length(heading) between 3 and 120), body text not null check (length(body) between 20 and 4000),
  button_label text check (length(button_label) <= 40), button_path text check (button_path ~ '^/[^ ]*$'), audience text not null default 'all' check (audience in ('all', 'cardholders')),
  promo_code text references pb.promo_code, status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'cancelled')),
  created_by uuid references pb.staff, created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz
);
create index campaign_created_by on pb.campaign (created_by);
create index campaign_promo on pb.campaign (promo_code);
create table pb.campaign_send (campaign_id uuid not null references pb.campaign on delete cascade, email citext not null, at timestamptz not null default now(), primary key (campaign_id, email));
insert into app.audit_tables values ('campaign');
-- Who a campaign may reach: people who ticked the marketing box on a form, minus anyone who unsubscribed, bounced or
-- complained. "cardholders" narrows that to people with an active account.
create function app._campaign_audience(p_audience text) returns setof citext language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select distinct l.email from pb.lead l
   where l.email is not null and l.consent_marketing and l.status <> 'spam' and not exists (select 1 from pb.email_suppression s where s.address = l.email)
     and (p_audience <> 'cardholders' or exists (select 1 from pb.cardholder c where c.email = l.email and c.status = 'active'));
$$;
create function app._campaign_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_code text := nullif(upper(trim(p ->> 'promo_code')), '');
begin
  if not app._copy_ok(concat_ws(' ', p ->> 'subject', p ->> 'heading', p ->> 'body', p ->> 'button_label')) then
    raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023';
  end if;
  if (p ->> 'subject') ~ '[\u2014\u2013]' or (p ->> 'heading') ~ '[\u2014\u2013]' or (p ->> 'body') ~ '[\u2014\u2013]' then raise exception 'Use a comma or a full stop, not a long dash.' using errcode = '22023'; end if;
  if v_code is not null and not exists (select 1 from pb.promo_code where code = v_code) then raise exception 'No such promo code.' using errcode = '22023'; end if;
  if v_id is null then
    insert into pb.campaign (name, subject, heading, body, button_label, button_path, audience, promo_code, created_by)
    values (trim(p ->> 'name'), trim(p ->> 'subject'), trim(p ->> 'heading'), trim(p ->> 'body'), nullif(trim(p ->> 'button_label'), ''), nullif(trim(p ->> 'button_path'), ''), coalesce(nullif(p ->> 'audience', ''), 'all'), v_code, p_staff)
    returning id into v_id;
  else
    update pb.campaign set name = trim(p ->> 'name'), subject = trim(p ->> 'subject'), heading = trim(p ->> 'heading'), body = trim(p ->> 'body'), button_label = nullif(trim(p ->> 'button_label'), ''),
           button_path = nullif(trim(p ->> 'button_path'), ''), audience = coalesce(nullif(p ->> 'audience', ''), audience), promo_code = v_code where id = v_id and status = 'draft';
    if not found then raise exception 'Only a draft can be changed.' using errcode = '22023'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;
create function app._campaign_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p ->> 'to' = 'sending' then
    update pb.campaign set status = 'sending', started_at = now() where id = (p ->> 'id')::uuid and status = 'draft';
  elsif p ->> 'to' = 'cancelled' then
    update pb.campaign set status = 'cancelled', finished_at = now() where id = (p ->> 'id')::uuid and status in ('draft', 'sending');
  else raise exception 'Send or cancel.' using errcode = '22023'; end if;
  if not found then raise exception 'That campaign cannot change that way.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._campaigns(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'audience', jsonb_build_object('all', (select count(*) from app._campaign_audience('all')), 'cardholders', (select count(*) from app._campaign_audience('cardholders'))),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'subject', c.subject, 'heading', c.heading, 'body', c.body, 'button_label', c.button_label, 'button_path', c.button_path,
        'audience', c.audience, 'promo_code', c.promo_code, 'status', c.status, 'created_at', c.created_at, 'started_at', c.started_at, 'finished_at', c.finished_at,
        'queued', (select count(*) from pb.campaign_send s where s.campaign_id = c.id)) order by c.created_at desc) from pb.campaign c), '[]'));
$$;
-- Tick job: the next addresses of the campaigns being sent. Each address gets a campaign once; the day's ceiling
-- holds the rest until tomorrow; a campaign with nobody left is marked sent.
create function app.campaign_batch(p_limit int default 50) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.campaign; e citext; v_out jsonb := '[]'; n int := 0; v_left boolean;
begin
  for c in select * from pb.campaign where status = 'sending' order by started_at for update skip locked loop
    v_left := false;
    for e in select a from app._campaign_audience(c.audience) a where not exists (select 1 from pb.campaign_send s where s.campaign_id = c.id and s.email = a) limit least(p_limit, 200) - n loop
      if not app._usage_allow('campaign') then v_left := true; exit; end if;
      insert into pb.campaign_send (campaign_id, email) values (c.id, e);
      v_out := v_out || jsonb_build_object('campaign_id', c.id, 'to', e, 'subject', c.subject, 'heading', c.heading, 'body', c.body, 'button_label', c.button_label, 'button_path', c.button_path, 'promo_code', c.promo_code);
      n := n + 1;
    end loop;
    if not v_left and not exists (select 1 from app._campaign_audience(c.audience) a where not exists (select 1 from pb.campaign_send s where s.campaign_id = c.id and s.email = a)) then
      update pb.campaign set status = 'sent', finished_at = now() where id = c.id;
    end if;
    exit when n >= least(p_limit, 200);
  end loop;
  return v_out;
end $$;

-- ------------------------------------------------------------------------------------------------ search
-- What visitors searched for (the words only, by day), so the team sees what the site does not answer yet.
create table pb.search_query (day date not null, q text not null check (length(q) between 2 and 80), n int not null default 1, hits int not null default 0, primary key (day, q));
-- One site search: 30 a minute per address key. Returns false when over the limit (the page then shows nothing).
create function app.search_log(p_q text, p_hits int, p_ip_key text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_q text := left(lower(regexp_replace(trim(coalesce(p_q, '')), '\s+', ' ', 'g')), 80);
begin
  if not app._rate('search:' || coalesce(p_ip_key, '-'), 30, interval '1 minute') then return false; end if;
  -- anything that looks like an email address or a long number is not kept
  if length(v_q) >= 2 and v_q !~ '@' and v_q !~ '[0-9]{6,}' then
    insert into pb.search_query as s (day, q, hits) values (current_date, v_q, greatest(p_hits, 0)) on conflict (day, q) do update set n = s.n + 1, hits = excluded.hits;
  end if;
  return true;
end $$;
create function app._search_terms(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('q', q, 'n', n, 'hits', hits) order by n desc, q), '[]')
    from (select q, sum(n) as n, min(hits) as hits from pb.search_query where day > current_date - 30 group by q order by sum(n) desc limit 100) x;
$$;
-- The staff search: leads, cardholders, concierge requests, invoices and chats by a name, an email, a number or an id.
create function app._staff_search(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_q text := trim(coalesce(p ->> 'q', '')); v_like text;
begin
  if length(v_q) < 2 then return '[]'::jsonb; end if;
  v_like := '%' || replace(replace(replace(lower(left(v_q, 80)), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return coalesce((select jsonb_agg(x) from (
    (select 'Lead' as kind, coalesce(name, email::text, '@' || telegram_username, 'Telegram lead') as title, status as note, '/staff/leads/' || id as url from pb.lead
      where lower(coalesce(name, '')) like v_like or lower(coalesce(email::text, '')) like v_like or lower(coalesce(telegram_username, '')) like v_like order by created_at desc limit 20)
    union all (select 'Cardholder', email::text, status, '/staff/cardholders/' || id from pb.cardholder where lower(email::text) like v_like or id::text = lower(v_q) order by created_at desc limit 20)
    union all (select 'Invoice', i.number, i.seller, '/staff/cardholders/' || i.cardholder_id from pb.invoice i where lower(i.number) like v_like or lower(i.buyer_email::text) like v_like order by i.issued_at desc limit 20)
    union all (select 'Concierge request', o.title, q.status, '/staff/cardholders/' || q.cardholder_id from pb.concierge_request q join pb.offer o on o.id = q.offer_id
      where q.id::text = lower(v_q) or lower(o.title) like v_like or lower(coalesce(q.note, '')) like v_like order by q.created_at desc limit 20)
    union all (select 'Chat', left(m.body, 80), c.status, '/staff/chat/' || c.id from pb.chat_message m join pb.chat c on c.id = m.chat_id where m.sender = 'visitor' and lower(m.body) like v_like order by m.id desc limit 20)
  ) x), '[]');
end $$;

select pg_temp.patch_fn('app.job_purge()'::regprocedure,
  $a$  delete from pb.tg_start where$a$,
  $a$  delete from pb.search_query where day < current_date - 180;
  delete from pb.push_notice where created_at < now() - interval '30 days';
  delete from pb.push_subscription where gone_at < now() - interval '30 days';
  delete from pb.tg_start where$a$);

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'usage', '_usage'), ('staff_do', 'push_subscribe', '_push_subscribe'),
  ('staff_read', 'chats', '_chats'), ('staff_read', 'chat', '_chat_thread'), ('staff_do', 'chat_reply', '_chat_reply'), ('staff_do', 'chat_close', '_chat_close'),
  ('admin_read', 'campaigns', '_campaigns'), ('admin_do', 'campaign_save', '_campaign_save'), ('admin_do', 'campaign_set', '_campaign_set'),
  ('admin_read', 'search_terms', '_search_terms'), ('staff_read', 'search', '_staff_search');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 12, applied_at = now();
