-- R5 part 1: how a cardholder hears from us. Every cardholder email (the default, always) is also saved as an update in
-- the cardholder portal and sent as a push notice to their subscribed devices. A notice marked urgent (a concierge
-- payment window about to close, a security change) also goes as a Telegram message from the bot, when the cardholder
-- linked Telegram and has an open chat with the bot. PiggyBank has no phone line, so Telegram is its urgent channel.

create table pb.notice_kind (
  code      text primary key check (code ~ '^[a-z][a-z0-9_]{2,59}$'),
  urgent    boolean not null default false,
  topic     text not null check (topic in ('card', 'concierge', 'support', 'account')),
  title     text not null check (length(title) between 3 and 80),
  body      text not null check (length(body) between 3 and 300),
  link      text not null check (link ~ '^/[a-z0-9/_-]*$'),
  tg_body   text check (tg_body is null or length(tg_body) between 10 and 600),
  push      boolean not null default true,   -- false: the flow that sends this email already sends its own push notice
  check (tg_body is null or urgent)
);
alter table pb.notice_kind enable row level security;
revoke all on pb.notice_kind from public;

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push) values
  ('concierge_quote', false, 'concierge', 'Your concierge quote is ready', '{offer}: pay {amount} on {network} to confirm it.', '/account/concierge', null, false),
  ('concierge_quote_reminder', true, 'concierge', 'Your concierge quote closes soon', '{offer}: the payment window closes in {minutes} minutes.', '/account/concierge',
     'Your concierge quote for {offer} closes in {minutes} minutes. Open your PiggyBank account to pay it, or ask us here for a new one.', true),
  ('concierge_paid', false, 'concierge', 'Payment received', 'We received your payment for {offer}. We are on it.', '/account/concierge', null, false),
  ('cardholder_support_reply', false, 'support', 'New reply from support', 'Our team answered your message.', '/account', null, false),
  ('cardholder_security_notice', true, 'account', 'Security change on your account', '{what}', '/account/settings',
     'Security notice from PiggyBank: {what} If this was not you, reply here and we will lock your account right away.', true),
  ('review_request', false, 'concierge', 'How did we do?', 'Tell us how your concierge order went. It takes a minute.', '/account/concierge', null, true);

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('notify_tg_urgent', 'true', 'Send urgent notices (payment window closing, security change) as a Telegram message too', 'notify', 'switch', false),
  ('notify_tg_per_day', '3', 'Most automatic Telegram messages one cardholder gets in a day', 'notify', 'number', false),
  ('notice_keep_days', '365', 'Days a cardholder''s updates are kept in the portal', 'notify', 'number', false)
on conflict (key) do nothing;

create table pb.holder_notice (
  id            bigint generated always as identity primary key,
  cardholder_id uuid not null references pb.cardholder on delete cascade,
  code          text not null references pb.notice_kind,
  title         text not null,
  body          text not null,
  link          text not null,
  urgent        boolean not null default false,
  dedupe        text unique,
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);
create index holder_notice_holder on pb.holder_notice (cardholder_id, created_at desc);
create index holder_notice_code on pb.holder_notice (code);
alter table pb.holder_notice enable row level security;
revoke all on pb.holder_notice from public;
-- which automatic Telegram message came from which notice (for the daily cap)
alter table pb.tg_message add column notice_code text references pb.notice_kind;
create index tg_message_notice on pb.tg_message (notice_code);

create function app._fill(p_tpl text, p_vars jsonb) returns text language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v text := p_tpl; k text; x text;
begin
  if v is null then return null; end if;
  for k, x in select key, value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) loop v := replace(v, '{' || k || '}', coalesce(x, '')); end loop;
  return btrim(regexp_replace(regexp_replace(v, '\{[a-z_]+\}', '', 'g'), '\s{2,}', ' ', 'g'));
end $$;

-- Called right after a cardholder email is queued (src/server/mail.ts): the update in the portal, the push notice and,
-- when urgent, the Telegram message. A repeat of the same dedupe key adds nothing.
create function app.notice_after_email(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.notice_kind; c pb.cardholder; v_vars jsonb := coalesce(p -> 'vars', '{}'::jsonb); v_id bigint; v_title text; v_body text; v_chat bigint; v_tg boolean := false;
begin
  select * into k from pb.notice_kind where code = p ->> 'code';
  if k.code is null then return jsonb_build_object('notice', false); end if;
  select * into c from pb.cardholder where email = lower(btrim(p ->> 'to')) and status = 'active' and deletion_requested_at is null;
  if c.id is null then return jsonb_build_object('notice', false); end if;
  v_title := left(app._fill(k.title, v_vars), 80); v_body := left(coalesce(nullif(app._fill(k.body, v_vars), ''), k.title), 300);
  insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent, dedupe) values (c.id, k.code, v_title, v_body, k.link, k.urgent, nullif(p ->> 'dedupe', ''))
    on conflict (dedupe) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('notice', false, 'repeat', true); end if;
  if k.push then perform app._push(c.id, k.topic, v_title, v_body, k.link); end if;
  if k.urgent and k.tg_body is not null and app._setting_on('notify_tg_urgent') and c.telegram_user_id is not null then
    select chat_id into v_chat from pb.tg_chat where chat_id = c.telegram_user_id and status = 'open';
    if v_chat is not null and (select count(*) from pb.tg_message where chat_id = v_chat and notice_code is not null and at > now() - interval '1 day') < app._setting_num('notify_tg_per_day', 3) then
      v_id := app._tg_queue(v_chat, app._fill(k.tg_body, v_vars), null, true);
      update pb.tg_message set notice_code = k.code where id = v_id;
      v_tg := true;
    end if;
  end if;
  return jsonb_build_object('notice', true, 'telegram', v_tg);
end $$;

-- The cardholder's updates, newest first, with the unread count (by session, like every other cardholder call).
create function app.ch_notices(p_sid uuid, p_limit int default 30) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return jsonb_build_object('unread', (select count(*) from pb.holder_notice where cardholder_id = c.id and read_at is null),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link, 'urgent', n.urgent, 'at', n.created_at, 'read', n.read_at is not null) order by n.created_at desc), '[]'::jsonb)
      from (select * from pb.holder_notice where cardholder_id = c.id order by created_at desc limit least(greatest(p_limit, 1), 100)) n));
end $$;
create function app.ch_notices_read(p_sid uuid) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); n int;
begin
  update pb.holder_notice set read_at = now() where cardholder_id = c.id and read_at is null;
  get diagnostics n = row_count;
  return n;
end $$;
create function app.holder_notices_purge() returns int language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with d as (delete from pb.holder_notice where created_at < now() - make_interval(days => app._setting_num('notice_keep_days', 365)::int) returning 1) select count(*)::int from d;
$$;

revoke all on function app._fill(text, jsonb) from public;
select app._grant_server();
update app.schema_marker set version = 19, applied_at = now();
