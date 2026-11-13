-- 0004 the Telegram inbox and the email outbox.
-- The inbox is new (no carmacars equivalent for Telegram); its shape follows carmacars 0118 (texts inbox: one thread
-- per person, staff replies, unanswered list). The outbox is ported from the kit's platform.sql.tmpl
-- (notification_outbox, email_suppression) and carmacars 0090 (outbox rules, bounces, unsubscribe).

create table pb.tg_chat (
  chat_id bigint primary key, username text, first_name text check (length(first_name) <= 120),
  lead_id uuid references pb.lead on delete set null, visitor text references pb.visitor on delete set null,
  status text not null default 'open' check (status in ('open', 'closed', 'blocked')),
  last_in_at timestamptz, last_out_at timestamptz, last_auto_reply_at timestamptz,
  created_at timestamptz not null default now()
);
create index tg_chat_lead on pb.tg_chat (lead_id);
create index tg_chat_visitor on pb.tg_chat (visitor);
create index tg_chat_last_in on pb.tg_chat (last_in_at desc);
create table pb.tg_message (
  id bigint generated always as identity primary key, chat_id bigint not null references pb.tg_chat on delete cascade,
  at timestamptz not null default now(), direction text not null check (direction in ('in', 'out')),
  body text not null check (length(body) between 1 and 4096), update_id bigint unique, tg_message_id bigint,
  staff_id uuid references pb.staff, auto boolean not null default false,
  send_status text check (send_status in ('queued', 'sent', 'failed')), attempts int not null default 0, error text
);
create index tg_message_chat on pb.tg_message (chat_id, at desc);
create index tg_message_queue on pb.tg_message (id) where send_status = 'queued';
create index tg_message_staff on pb.tg_message (staff_id);

create function app._tg_queue(p_chat bigint, p_body text, p_staff uuid default null, p_auto boolean default false) returns bigint language sql
security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.tg_message (chat_id, direction, body, staff_id, auto, send_status) values (p_chat, 'out', left(p_body, 4096), p_staff, p_auto, 'queued') returning id;
$$;

-- One update from the bot webhook (the route has already checked Telegram's secret token header). Idempotent by
-- update_id. "/start <token>" ties the chat to the visit that clicked and makes one lead; any other text lands in the
-- inbox. Outside support hours one auto reply is sent at most every 12 hours.
create function app.tg_inbound(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_update bigint := (p ->> 'update_id')::bigint; v_chat bigint := (p ->> 'chat_id')::bigint; v_user bigint := (p ->> 'user_id')::bigint;
  v_text text := left(coalesce(p ->> 'text', ''), 4096); v_username text := nullif(left(p ->> 'username', 64), '');
  v_token text; t pb.tg_start; c pb.tg_chat; v_lead uuid; v_new_lead boolean := false; v_min int;
begin
  if v_update is null or v_chat is null or v_user is null or v_chat <> v_user or v_text = '' then return jsonb_build_object('ok', true, 'ignored', true); end if;
  if exists (select 1 from pb.tg_message where update_id = v_update) then return jsonb_build_object('ok', true, 'duplicate', true); end if;
  if not app._rate('tg:' || v_chat, 60, interval '1 minute') then return jsonb_build_object('ok', true, 'ignored', true); end if;
  insert into pb.tg_chat as x (chat_id, username, first_name) values (v_chat, v_username, nullif(left(p ->> 'first_name', 120), ''))
  on conflict (chat_id) do update set username = coalesce(excluded.username, x.username), first_name = coalesce(excluded.first_name, x.first_name)
  returning * into c;
  if c.status = 'blocked' then return jsonb_build_object('ok', true, 'ignored', true); end if;

  if v_text ~ '^/start(\s|$)' then
    v_token := nullif(trim(substr(v_text, 7)), '');
    if v_token is not null then
      update pb.tg_start set used_at = now() where token = v_token and used_at is null and created_at > now() - interval '7 days' returning * into t;
    end if;
    if t.visitor is not null and c.visitor is null then update pb.tg_chat set visitor = t.visitor where chat_id = v_chat; c.visitor := t.visitor; end if;
  end if;

  select id into v_lead from pb.lead where telegram_user_id = v_user;
  if v_lead is null then
    insert into pb.lead (name, telegram_user_id, telegram_username, source, form, path, visitor)
    values (c.first_name, v_user, v_username, 'telegram', 'bot', t.path, c.visitor) returning id into v_lead;
    v_new_lead := true;
    perform app._log('lead_new', 'New lead from the Telegram bot', '/staff/leads/' || v_lead);
  else
    update pb.lead set updated_at = now(), visitor = coalesce(visitor, c.visitor), telegram_username = coalesce(v_username, telegram_username) where id = v_lead;
  end if;
  update pb.tg_chat set lead_id = v_lead, last_in_at = now(), status = 'open' where chat_id = v_chat;
  insert into pb.tg_message (chat_id, direction, body, update_id, tg_message_id) values (v_chat, 'in', v_text, v_update, (p ->> 'message_id')::bigint);

  if v_text ~ '^/start(\s|$)' then
    if c.visitor is not null then perform app._signal(c.visitor, 'bot_start', coalesce(t.path, '/')); end if;
    perform app._tg_queue(v_chat, app._setting_text('bot_welcome', 'Welcome. Tell us what you need and a person will reply here.'), null, true);
  else
    if c.visitor is not null then perform app._signal(c.visitor, 'bot_message', '/'); end if;
    perform app._todo('Reply in Telegram: ' || coalesce('@' || v_username, c.first_name, 'new chat'), '/staff/inbox/' || v_chat, 'inbox', 'tg:' || v_chat);
    perform app._alert('tg_message', 'normal', 'New Telegram message', coalesce('@' || v_username, c.first_name, 'A visitor') || ' wrote in the bot.', '/staff/inbox/' || v_chat, 'tg:' || v_chat || ':' || to_char(now(), 'YYYYMMDDHH24'));
    v_min := extract(hour from now() at time zone 'UTC')::int * 60 + extract(minute from now() at time zone 'UTC')::int;
    if not (v_min >= app._setting_num('support_hours_from', 540) and v_min < app._setting_num('support_hours_until', 1260))
       and (c.last_auto_reply_at is null or c.last_auto_reply_at < now() - interval '12 hours')
       and app._setting_text('support_auto_reply') is not null then
      perform app._tg_queue(v_chat, app._setting_text('support_auto_reply'), null, true);
      update pb.tg_chat set last_auto_reply_at = now() where chat_id = v_chat;
    end if;
  end if;
  perform app._lead_rescore(v_lead);
  perform app._bump('inbox', 'leads');
  return jsonb_build_object('ok', true, 'lead_id', v_lead, 'new_lead', v_new_lead, 'linked_visit', c.visitor is not null);
end $$;

-- The sender (tick, and right after a webhook): queued bot messages, oldest first, and their results.
create function app.tg_outbox_due(p_limit int default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select id from pb.tg_message where send_status = 'queued' and attempts < 5 order by id limit least(p_limit, 50) for update skip locked),
       upd as (update pb.tg_message m set attempts = attempts + 1 from due where m.id = due.id returning m.id, m.chat_id, m.body)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'chat_id', chat_id, 'body', body) order by id), '[]') from upd;
$$;
create function app.tg_outbox_done(p_id bigint, p_ok boolean, p_tg_message_id bigint default null, p_error text default null) returns boolean language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare m pb.tg_message;
begin
  update pb.tg_message set send_status = case when p_ok then 'sent' when attempts >= 5 or p_error like 'blocked%' then 'failed' else 'queued' end,
         tg_message_id = coalesce(p_tg_message_id, tg_message_id), error = left(p_error, 300)
   where id = p_id and send_status = 'queued' returning * into m;
  if not found then return false; end if;
  if p_ok then update pb.tg_chat set last_out_at = now() where chat_id = m.chat_id; end if;
  if p_error like 'blocked%' then update pb.tg_chat set status = 'closed' where chat_id = m.chat_id; end if;
  perform app._bump('inbox');
  return true;
end $$;

create function app._inbox(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.unanswered desc, x.last_in_at desc nulls last), '[]') from (
    select c.chat_id::text as chat_id, c.username, c.first_name, c.status, c.lead_id, c.last_in_at, c.last_out_at,
           c.status = 'open' and c.last_in_at is not null and not exists (
             select 1 from pb.tg_message m where m.chat_id = c.chat_id and m.direction = 'out' and not m.auto and m.at > c.last_in_at) as unanswered,
           (select left(m.body, 140) from pb.tg_message m where m.chat_id = c.chat_id order by m.id desc limit 1) as last_body
      from pb.tg_chat c where coalesce(p ->> 'show', 'open') = 'all' or c.status = 'open'
     order by c.last_in_at desc nulls last limit 200) x;
$$;
create function app._inbox_thread(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('chat', jsonb_build_object('chat_id', c.chat_id::text, 'username', c.username, 'first_name', c.first_name, 'status', c.status, 'lead_id', c.lead_id),
    'messages', coalesce((select jsonb_agg(x order by x.id) from (select m.id, m.at, m.direction, m.body, m.auto, m.send_status, m.error,
        (select s.name from pb.staff s where s.id = m.staff_id) as by from pb.tg_message m where m.chat_id = c.chat_id order by m.id desc limit 200) x), '[]'))
    from pb.tg_chat c where c.chat_id = (p ->> 'chat_id')::bigint;
$$;
-- A staff reply: queued for the bot, the to-do closes, the lead moves from new to contacted and gets an owner.
create function app._inbox_reply(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.tg_chat; v_id bigint; v_body text := trim(coalesce(p ->> 'body', ''));
begin
  select * into c from pb.tg_chat where chat_id = (p ->> 'chat_id')::bigint for update;
  if not found then raise exception 'No such chat.' using errcode = 'P0002'; end if;
  if c.status = 'blocked' then raise exception 'This chat is blocked.' using errcode = '22023'; end if;
  if length(v_body) < 1 or length(v_body) > 4096 then raise exception 'Write a reply of up to 4096 characters.' using errcode = '22023'; end if;
  v_id := app._tg_queue(c.chat_id, v_body, p_staff);
  perform app._todo_close('tg:' || c.chat_id);
  update pb.lead set status = case when status = 'new' then 'contacted' else status end, owner_id = coalesce(owner_id, p_staff),
         claimed_at = coalesce(claimed_at, now()), updated_at = now() where id = c.lead_id;
  perform app._todo_close('lead:' || c.lead_id);
  perform app._log('tg_reply', 'Replied in Telegram', '/staff/inbox/' || c.chat_id);
  perform app._bump('inbox', 'leads');
  return jsonb_build_object('id', v_id);
end $$;
create function app._inbox_set_status(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p ->> 'status' not in ('open', 'closed', 'blocked') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  update pb.tg_chat set status = p ->> 'status' where chat_id = (p ->> 'chat_id')::bigint;
  if found and p ->> 'status' <> 'open' then perform app._todo_close('tg:' || (p ->> 'chat_id')); end if;
  perform app._bump('inbox');
  return jsonb_build_object('ok', found);
end $$;

-- ------------------------------------------------------------------------------------------------ email
create table pb.notification_outbox (
  id uuid primary key default gen_random_uuid(), code text not null, to_address citext not null,
  subject text not null check (length(subject) between 1 and 200), html text not null, body_text text not null,
  category text not null check (category in ('transactional', 'marketing', 'staff')),
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'suppressed')),
  attempts int not null default 0, send_after timestamptz not null default now(), dedupe text unique,
  provider text, message_id text, last_error text, created_at timestamptz not null default now(), sent_at timestamptz
);
create index notification_outbox_due on pb.notification_outbox (send_after) where status = 'queued';
create index notification_outbox_message on pb.notification_outbox (message_id);
create table pb.email_suppression (
  address citext primary key, reason text not null check (reason in ('bounce', 'complaint', 'unsubscribe')),
  created_at timestamptz not null default now()
);

-- Queue one rendered email. A suppressed address is recorded as suppressed, never sent; marketing needs consent.
create function app.email_queue(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_to citext := lower(trim(p ->> 'to'))::citext; v_status text := 'queued'; v_id uuid; v_cat text := p ->> 'category';
begin
  if v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Bad address.' using errcode = '22023'; end if;
  if exists (select 1 from pb.email_suppression s where s.address = v_to and (s.reason <> 'unsubscribe' or v_cat = 'marketing')) then v_status := 'suppressed'; end if;
  if v_cat = 'marketing' and not exists (select 1 from pb.lead l where l.email = v_to and l.consent_marketing) then v_status := 'suppressed'; end if;
  insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, status, dedupe, send_after)
  values (p ->> 'code', v_to, p ->> 'subject', p ->> 'html', p ->> 'text', v_cat, v_status, p ->> 'dedupe', coalesce((p ->> 'send_after')::timestamptz, now()))
  on conflict (dedupe) do nothing returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', case when v_id is null then 'duplicate' else v_status end);
end $$;
create function app.email_due(p_limit int default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select id from pb.notification_outbox where status = 'queued' and send_after <= now() order by send_after limit least(p_limit, 50) for update skip locked),
       upd as (update pb.notification_outbox o set attempts = attempts + 1 from due where o.id = due.id
               returning o.id, o.code, o.to_address, o.subject, o.html, o.body_text, o.category, o.attempts)
  select coalesce(jsonb_agg(to_jsonb(upd)), '[]') from upd;
$$;
-- The result of a send. A failure retries with a growing wait up to 6 attempts.
create function app.email_done(p_id uuid, p_ok boolean, p_provider text default null, p_message_id text default null, p_error text default null) returns boolean language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.notification_outbox set
    status = case when p_ok then 'sent' when attempts >= 6 then 'failed' else 'queued' end,
    send_after = case when p_ok then send_after else now() + make_interval(mins => (5 * power(3, least(attempts, 6) - 1))::int) end,
    provider = p_provider, message_id = coalesce(p_message_id, message_id), last_error = left(p_error, 300), sent_at = case when p_ok then now() end
   where id = p_id and status = 'queued';
  return found;
end $$;
-- A bounce or complaint from the provider webhook, or an unsubscribe link (the route checked the signature first).
create function app.email_suppress(p_address text, p_reason text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_reason not in ('bounce', 'complaint', 'unsubscribe') or p_address !~ '^[^@\s]+@[^@\s]+$' then return false; end if;
  insert into pb.email_suppression (address, reason) values (lower(p_address)::citext, p_reason)
  on conflict (address) do update set reason = case when pb.email_suppression.reason = 'unsubscribe' then excluded.reason else pb.email_suppression.reason end;
  if p_reason in ('unsubscribe', 'complaint') then
    update pb.lead set consent_marketing = false where email = lower(p_address)::citext;
    insert into pb.consent (subject, channel, status, source) values (lower(p_address), 'email', 'withdrawn', p_reason);
  end if;
  return true;
end $$;
create function app._emails(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'rows', coalesce((select jsonb_agg(x order by x.created_at desc) from (select id, code, category, status, attempts, provider, last_error, created_at, sent_at,
        regexp_replace(to_address::text, '^(.).*(@.*)$', '\1***\2') as to_masked from pb.notification_outbox order by created_at desc limit 200) x), '[]'),
    'suppressed', (select count(*) from pb.email_suppression));
$$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'inbox', '_inbox'), ('staff_read', 'inbox_thread', '_inbox_thread'), ('staff_do', 'inbox_reply', '_inbox_reply'),
  ('staff_do', 'inbox_set_status', '_inbox_set_status'), ('admin_read', 'emails', '_emails');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 4, applied_at = now();
