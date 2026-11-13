-- 0010 the rest of the cardholder account: an optional password, change of email, sign-in through the Telegram bot,
-- read-only "view as" for Admins, and the reminders engine.
-- ported in shape from carmacars 0036 (password sign-in, view-as), 0721 (security notices), 0742 (change own email),
-- 0091 (sign-in by a second channel with a code), 0325 and 2425 (view as matches the person's own portal, read only),
-- 2590 (reminders: each step once per person and subject, by a dedupe key). What differs here: the email link stays the
-- way in and the way back in (there is no separate password reset), Telegram sign-in goes through this brand's own bot
-- (no third-party script on the page), and a view-as session is made read only by the database itself: its
-- transaction is switched to read only, so no function can write whatever the page does.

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

alter table pb.cardholder add column password_hash text check (password_hash ~ '^scrypt\$'), add column password_set_at timestamptz,
  add column pw_locked_until timestamptz, add column telegram_user_id bigint unique;
alter table pb.cardholder_session add column view_as_staff uuid references pb.staff;
create index cardholder_session_view_as on pb.cardholder_session (view_as_staff);
create table pb.cardholder_email_change (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder on delete cascade,
  new_email citext not null check (new_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'), created_at timestamptz not null default now(), expires_at timestamptz not null, used_at timestamptz
);
create index cardholder_email_change_holder on pb.cardholder_email_change (cardholder_id);
-- One row per "connect Telegram" or "sign in with Telegram" try. The bot sees the token; the browser holds a second
-- secret (only its hash is here) and shows a 6-digit code the person sends to the bot.
create table pb.cardholder_tg_token (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), kind text not null check (kind in ('link', 'login')),
  cardholder_id uuid references pb.cardholder on delete cascade, browser_hash text check (browser_hash ~ '^[0-9a-f]{64}$'), code text check (code ~ '^[0-9]{6}$'),
  tg_user_id bigint, tries int not null default 0, approved_at timestamptz, created_at timestamptz not null default now(), expires_at timestamptz not null, used_at timestamptz,
  check (kind = 'link' and cardholder_id is not null or kind = 'login' and browser_hash is not null and code is not null)
);
create index cardholder_tg_token_holder on pb.cardholder_tg_token (cardholder_id);
create index cardholder_tg_token_user on pb.cardholder_tg_token (tg_user_id) where used_at is null;
create unique index cardholder_tg_token_browser on pb.cardholder_tg_token (browser_hash) where browser_hash is not null;
-- What was already sent: one row per reminder kind and subject, so nothing is ever sent twice.
create table pb.reminder (kind text not null, key text not null, at timestamptz not null default now(), primary key (kind, key));

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('account_password_on', 'true', 'Cardholders may set a password (the email link always works)', 'account', 'switch', true),
  ('telegram_login_on', 'true', 'Cardholders may sign in through the Telegram bot (needs the bot name in Telegram settings)', 'account', 'switch', true),
  ('view_as_minutes', '30', 'Minutes an Admin may view a cardholder account, read only', 'account', 'number', false),
  ('reminders_on', 'true', 'Send reminders and the daily team summary', 'reminders', 'switch', false),
  ('remind_quote_minutes', '15', 'Remind a cardholder this many minutes before a quote runs out', 'reminders', 'number', false),
  ('remind_business_hours', '4', 'Remind a business after a request has waited this many hours', 'reminders', 'number', false),
  ('remind_support_hours', '4', 'Alert the team after a support message has waited this many hours', 'reminders', 'number', false),
  ('digest_on', 'true', 'Daily team summary by email', 'reminders', 'switch', false),
  ('digest_hour_utc', '8', 'Hour (UTC) the daily team summary goes out', 'reminders', 'number', false);

-- ------------------------------------------------------------------------------------------------ view as (read only)
-- A view-as session belongs to the Admin who opened it. Every cardholder function starts in app._ch, and there the
-- transaction is switched to read only for such a session: a write anywhere after it fails in the database.
select pg_temp.patch_fn('app._ch(uuid)'::regprocedure,
  $a$  return c;$a$,
  $a$  if s.view_as_staff is not null then perform set_config('transaction_read_only', 'on', true); end if;
  return c;$a$);
select pg_temp.patch_fn('app.ch_session(uuid)'::regprocedure,
  $a$'deletion_requested', c.deletion_requested_at is not null);$a$,
  $a$'deletion_requested', c.deletion_requested_at is not null, 'has_password', c.password_hash is not null, 'telegram', c.telegram_user_id is not null,
    'view_as', exists (select 1 from pb.cardholder_session where id = p_sid and view_as_staff is not null));$a$);
-- the card copy is never shown in a view-as session: staff pages hold no card data
select pg_temp.patch_fn('app.ch_snapshot_get(uuid)'::regprocedure,
  $a$begin
  return$a$,
  $a$begin
  if exists (select 1 from pb.cardholder_session where id = p_sid and view_as_staff is not null) then raise exception 'Card data is not shown in a read-only view.' using errcode = '42501'; end if;
  return$a$);
create function app._view_as_start(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_sid uuid; v_id uuid := (p ->> 'id')::uuid;
begin
  if not exists (select 1 from pb.cardholder where id = v_id and status = 'active') then raise exception 'No such active cardholder.' using errcode = 'P0002'; end if;
  update pb.cardholder_session set revoked_at = now() where view_as_staff = p_staff and revoked_at is null;
  insert into pb.cardholder_session (cardholder_id, expires_at, view_as_staff)
  values (v_id, now() + make_interval(mins => greatest(1, least(app._setting_num('view_as_minutes', 30)::int, 240))), p_staff) returning id into v_sid;
  perform app._audit_write('view_as_start', 'cardholder', v_id::text, '{}');
  perform app._log('view_as', 'Opened a cardholder account, read only', '/staff/cardholders/' || v_id);
  return jsonb_build_object('sid', v_sid);
end $$;
create function app._view_as_exit(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_holder uuid;
begin
  update pb.cardholder_session set revoked_at = now() where view_as_staff = p_staff and revoked_at is null
     and (nullif(p ->> 'sid', '') is null or id = (p ->> 'sid')::uuid) returning cardholder_id into v_holder;
  return jsonb_build_object('cardholder_id', v_holder);
end $$;

-- ------------------------------------------------------------------------------------------------ password
create function app.account_options() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('password', app._setting_on('account_password_on'),
    'telegram', app._setting_on('telegram_login_on') and coalesce(app._setting_text('telegram_bot'), '') ~ '^[A-Za-z0-9_]{5,32}$',
    'bot', app._setting_text('telegram_bot'));
$$;
-- Set or change the password (the server hashes it; only the hash arrives). Every other session of the person ends.
create function app.ch_password_set(p_sid uuid, p_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if not app._setting_on('account_password_on') then raise exception 'Passwords are switched off. Sign in with the email link.' using errcode = '22023'; end if;
  if p_hash is null or p_hash !~ '^scrypt\$' then raise exception 'That password cannot be used.' using errcode = '22023'; end if;
  if not app._rate('chpwset:' || c.id, 5, interval '1 hour') then raise exception 'Too many changes. Wait an hour.' using errcode = '22023'; end if;
  update pb.cardholder set password_hash = p_hash, password_set_at = now(), pw_locked_until = null where id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and id <> p_sid and revoked_at is null;
  perform app._audit_write('cardholder_password_set', 'cardholder', c.id::text, jsonb_build_object('changed', c.password_hash is not null));
  return jsonb_build_object('email', c.email, 'changed', c.password_hash is not null);
end $$;
create function app.ch_password_remove(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  update pb.cardholder set password_hash = null, password_set_at = null, pw_locked_until = null where id = c.id;
  perform app._audit_write('cardholder_password_removed', 'cardholder', c.id::text, '{}');
  return true;
end $$;
-- Password sign-in step 1: the stored hash. 20 tries an hour per address key. An unknown email, or an account with no
-- password, returns no hash (the server then burns the same time, so the answer looks the same).
create function app.ch_pw_start(p_email text, p_ip_key text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder;
begin
  if app.issuer_state() ->> 'mode' = 'off' or not app._setting_on('account_password_on') then return jsonb_build_object('error', 'closed'); end if;
  if not app._rate('chpw-ip:' || coalesce(p_ip_key, '-'), 20, interval '1 hour') then return jsonb_build_object('error', 'rate_limited'); end if;
  select * into c from pb.cardholder where email = lower(trim(p_email))::citext and status = 'active' and password_hash is not null;
  if not found then return jsonb_build_object('id', null); end if;
  return jsonb_build_object('id', c.id, 'password_hash', c.password_hash);
end $$;
-- Step 2: the result of the check. 5 wrong in 15 minutes locks password sign-in for 15 minutes (the email link still works).
create function app.ch_pw_finish(p_id uuid, p_ok boolean) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_sid uuid;
begin
  select * into c from pb.cardholder where id = p_id and status = 'active' for update;
  if not found then return null; end if;
  if c.pw_locked_until > now() then
    perform app._audit_write('cardholder_sign_in_failed', 'cardholder', c.id::text, jsonb_build_object('reason', 'locked'));
    return null;
  end if;
  if not coalesce(p_ok, false) then
    if not app._rate('chpwfail:' || c.id, 4, interval '15 minutes') then update pb.cardholder set pw_locked_until = now() + interval '15 minutes' where id = c.id; end if;
    perform app._audit_write('cardholder_sign_in_failed', 'cardholder', c.id::text, jsonb_build_object('reason', 'password'));
    return null;
  end if;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (c.id, now() + interval '30 days') returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = c.id;
  perform app._audit_write('cardholder_sign_in', 'cardholder', c.id::text, jsonb_build_object('by', 'password'));
  return v_sid;
end $$;

-- ------------------------------------------------------------------------------------------------ change of email
-- Step 1: a confirmation link goes to the NEW address and a notice to the old one. The answer is the same whether or
-- not the new address is in use, so nobody learns who has an account.
create function app.ch_email_change_start(p_sid uuid, p_new text, p_token_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); v_new citext := lower(trim(p_new))::citext;
begin
  if v_new !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(v_new) > 254 then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if v_new = c.email then raise exception 'That is already your email address.' using errcode = '22023'; end if;
  if not app._rate('chemail:' || c.id, 3, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  delete from pb.cardholder_email_change where cardholder_id = c.id and used_at is null;
  insert into pb.cardholder_email_change (token_hash, cardholder_id, new_email, expires_at) values (p_token_hash, c.id, v_new, now() + interval '60 minutes');
  return jsonb_build_object('old', c.email, 'new', v_new);
end $$;
-- Step 2: the link, used once within the hour. An address that belongs to another real account is refused; a row
-- that only exists because somebody once typed the address (never signed in, nothing attached) gives way.
create function app.ch_email_change_finish(p_token_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.cardholder_email_change; c pb.cardholder; o pb.cardholder;
begin
  update pb.cardholder_email_change set used_at = now() where token_hash = p_token_hash and used_at is null and expires_at > now() returning * into e;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into c from pb.cardholder where id = e.cardholder_id and status = 'active' for update;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into o from pb.cardholder where email = e.new_email;
  if found then
    if o.last_sign_in_at is not null or o.password_hash is not null or o.status <> 'active'
       or exists (select 1 from pb.business_member where cardholder_id = o.id) or exists (select 1 from pb.concierge_request where cardholder_id = o.id)
       or exists (select 1 from pb.support_message where cardholder_id = o.id) then
      return jsonb_build_object('ok', false, 'taken', true);
    end if;
    delete from pb.cardholder where id = o.id;
  end if;
  update pb.cardholder set email = e.new_email, is_test = e.new_email like '%@example.test' where id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null;
  perform app._audit_write('cardholder_email_changed', 'cardholder', c.id::text, '{}');
  return jsonb_build_object('ok', true, 'old', c.email, 'new', e.new_email);
end $$;

-- ------------------------------------------------------------------------------------------------ Telegram sign-in
-- Connect: a signed-in cardholder gets a link to the bot; pressing Start there ties that Telegram account to theirs.
create function app.ch_tg_link_start(p_sid uuid, p_token_hash text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if not (app.account_options() ->> 'telegram')::boolean then raise exception 'Telegram sign-in is not available right now.' using errcode = '22023'; end if;
  if not app._rate('chtglink:' || c.id, 5, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  insert into pb.cardholder_tg_token (token_hash, kind, cardholder_id, expires_at) values (p_token_hash, 'link', c.id, now() + interval '10 minutes');
  return true;
end $$;
create function app.ch_tg_unlink(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  update pb.cardholder set telegram_user_id = null where id = c.id;
  perform app._audit_write('cardholder_telegram_removed', 'cardholder', c.id::text, '{}');
  return true;
end $$;
-- Sign in: the browser keeps a secret and shows a 6-digit code; the bot link carries a second token.
create function app.ch_tg_login_start(p_token_hash text, p_browser_hash text, p_code text, p_ip_key text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.issuer_state() ->> 'mode' = 'off' or not (app.account_options() ->> 'telegram')::boolean then raise exception 'Telegram sign-in is not available right now.' using errcode = '22023'; end if;
  if not app._rate('chtglogin-ip:' || coalesce(p_ip_key, '-'), 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour, or use the email link.' using errcode = '22023'; end if;
  insert into pb.cardholder_tg_token (token_hash, kind, browser_hash, code, expires_at) values (p_token_hash, 'login', p_browser_hash, p_code, now() + interval '10 minutes');
  return true;
end $$;
-- The bot received "/start link_<token>" or "/start login_<token>" (the webhook checked Telegram's secret first).
-- Returns what the bot should say; the reply is queued here.
create function app.tg_account_start(p_token_hash text, p_tg_user bigint) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.cardholder_tg_token; v_say text; v_holder uuid;
begin
  if p_tg_user is null or not app._rate('tgacct:' || p_tg_user, 20, interval '1 hour') then return jsonb_build_object('handled', true); end if;
  select * into t from pb.cardholder_tg_token where token_hash = p_token_hash and used_at is null and expires_at > now() for update;
  if not found then
    v_say := 'That link has run out. Start again from the PiggyBank website.';
  elsif t.kind = 'link' then
    if exists (select 1 from pb.cardholder where telegram_user_id = p_tg_user and id <> t.cardholder_id) then
      v_say := 'This Telegram account is already connected to another PiggyBank account.';
    else
      update pb.cardholder set telegram_user_id = p_tg_user where id = t.cardholder_id and status = 'active';
      perform app._audit_write('cardholder_telegram_connected', 'cardholder', t.cardholder_id::text, '{}');
      v_say := 'Connected. You can now sign in to your PiggyBank account through this bot.';
    end if;
    update pb.cardholder_tg_token set used_at = now(), tg_user_id = p_tg_user where token_hash = t.token_hash;
  else
    select id into v_holder from pb.cardholder where telegram_user_id = p_tg_user and status = 'active';
    if v_holder is null then
      update pb.cardholder_tg_token set used_at = now(), tg_user_id = p_tg_user where token_hash = t.token_hash;
      v_say := 'No PiggyBank account is connected to this Telegram account yet. Sign in with the email link first, then connect Telegram on your account page.';
    elsif t.tg_user_id is not null and t.tg_user_id <> p_tg_user then
      v_say := 'That link has run out. Start again from the PiggyBank website.';
    else
      update pb.cardholder_tg_token set tg_user_id = p_tg_user, cardholder_id = v_holder where token_hash = t.token_hash;
      v_say := 'To finish signing in, send the 6-digit code shown on the sign-in page. If you did not start a sign-in just now, ignore this message.';
    end if;
  end if;
  insert into pb.tg_chat (chat_id) values (p_tg_user) on conflict (chat_id) do nothing;
  perform app._tg_queue(p_tg_user, v_say, null, true);
  return jsonb_build_object('handled', true, 'say', v_say);
end $$;
-- A 6-digit message from someone with a sign-in waiting. Five tries. Anything else is not handled here (it goes to the inbox).
create function app.tg_account_code(p_tg_user bigint, p_code text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.cardholder_tg_token; v_say text;
begin
  select * into t from pb.cardholder_tg_token where kind = 'login' and tg_user_id = p_tg_user and used_at is null and approved_at is null and expires_at > now()
   order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('handled', false); end if;
  if t.code = p_code and t.tries < 5 then
    update pb.cardholder_tg_token set approved_at = now() where token_hash = t.token_hash;
    v_say := 'Confirmed. Go back to the sign-in page and press Continue.';
  elsif t.tries >= 4 then
    update pb.cardholder_tg_token set used_at = now(), tries = tries + 1 where token_hash = t.token_hash;
    v_say := 'Too many tries. Start again from the PiggyBank website.';
  else
    update pb.cardholder_tg_token set tries = tries + 1 where token_hash = t.token_hash;
    v_say := 'That code does not match. Check the sign-in page and send it again.';
  end if;
  perform app._tg_queue(p_tg_user, v_say, null, true);
  return jsonb_build_object('handled', true, 'say', v_say);
end $$;
-- The browser that started the sign-in finishes it, once, after the bot confirmed the code.
create function app.ch_tg_login_finish(p_browser_hash text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.cardholder_tg_token; v_sid uuid;
begin
  update pb.cardholder_tg_token set used_at = now() where browser_hash = p_browser_hash and kind = 'login' and approved_at is not null and used_at is null and expires_at > now() returning * into t;
  if not found then return null; end if;
  if not exists (select 1 from pb.cardholder where id = t.cardholder_id and status = 'active' and telegram_user_id = t.tg_user_id) then return null; end if;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (t.cardholder_id, now() + interval '30 days') returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = t.cardholder_id;
  perform app._audit_write('cardholder_sign_in', 'cardholder', t.cardholder_id::text, jsonb_build_object('by', 'telegram'));
  return v_sid;
end $$;

-- ------------------------------------------------------------------------------------------------ reminders
-- The tick asks what is due. Each row returned is recorded first, so it is returned once: `code` is the email to send,
-- `to` the address, `vars` its values. Team alerts are raised here directly.
create function app.reminders_due() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_out jsonb := '[]'; v_day text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD'); v_counts jsonb;
begin
  if not app._setting_on('reminders_on') then return v_out; end if;
  -- a quote about to run out, with nothing seen on the network yet
  for r in select q.id, c.email, o.title, greatest(1, ceil(extract(epoch from q.expires_at - now()) / 60))::int as mins
             from pb.concierge_request q join pb.cardholder c on c.id = q.cardholder_id join pb.offer o on o.id = q.offer_id
            where q.status = 'quoted' and q.expires_at > now() and q.expires_at < now() + make_interval(mins => app._setting_num('remind_quote_minutes', 15)::int)
              and c.status = 'active' and not exists (select 1 from pb.payment p where p.request_id = q.id) loop
    insert into pb.reminder (kind, key) values ('quote_expiring', r.id::text) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'concierge_quote_reminder', 'to', r.email, 'vars', jsonb_build_object('offer', r.title, 'minutes', r.mins), 'dedupe', 'remind:quote:' || r.id); end if;
  end loop;
  -- a request a business has not answered
  for r in select q.id, c.email, o.title, b.name from pb.concierge_request q join pb.offer o on o.id = q.offer_id join pb.business b on b.id = q.business_id
             join pb.business_member m on m.business_id = q.business_id join pb.cardholder c on c.id = m.cardholder_id
            where q.status = 'requested' and b.status = 'active' and c.status = 'active'
              and q.created_at < now() - make_interval(hours => app._setting_num('remind_business_hours', 4)::int) loop
    insert into pb.reminder (kind, key) values ('business_waiting', r.id || ':' || r.email) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'business_request_waiting', 'to', r.email, 'vars', jsonb_build_object('offer', r.title, 'business', r.name), 'dedupe', 'remind:biz:' || r.id || ':' || r.email); end if;
  end loop;
  -- a support message nobody answered: an urgent alert for the team, once per message
  for r in select m.id, m.cardholder_id from pb.support_message m
            where m.direction = 'in' and m.at < now() - make_interval(hours => app._setting_num('remind_support_hours', 4)::int) and m.at > now() - interval '14 days'
              and not exists (select 1 from pb.support_message o where o.cardholder_id = m.cardholder_id and o.id > m.id) loop
    insert into pb.reminder (kind, key) values ('support_waiting', r.id::text) on conflict do nothing;
    if found then perform app._alert('support_waiting', 'urgent', 'A cardholder is still waiting for a reply', null, '/staff/cardholders/' || r.cardholder_id, 'supportwait:' || r.id); end if;
  end loop;
  -- the daily team summary, once per person and day, only when something is open
  if app._setting_on('digest_on') and extract(hour from now() at time zone 'UTC')::int >= app._setting_num('digest_hour_utc', 8)::int then
    v_counts := jsonb_build_object(
      'todos', (select count(*) from pb.todo where done_at is null and (snoozed_until is null or snoozed_until < now())),
      'leads', (select count(*) from pb.lead where status = 'new' and owner_id is null),
      'support', (select count(distinct m.cardholder_id) from pb.support_message m where m.direction = 'in' and not exists (select 1 from pb.support_message o where o.cardholder_id = m.cardholder_id and o.id > m.id)),
      'requests', (select count(*) from pb.concierge_request where status = 'requested'));
    if (v_counts ->> 'todos')::int + (v_counts ->> 'leads')::int + (v_counts ->> 'support')::int + (v_counts ->> 'requests')::int > 0 then
      for r in select email from pb.staff where status = 'active' loop
        insert into pb.reminder (kind, key) values ('staff_digest', v_day || ':' || r.email) on conflict do nothing;
        if found then v_out := v_out || jsonb_build_object('code', 'staff_daily_digest', 'to', r.email, 'vars', v_counts, 'dedupe', 'digest:' || v_day || ':' || r.email); end if;
      end loop;
    end if;
  end if;
  return v_out;
end $$;

-- the daily purge also clears links and reminder records that ran out long ago
select pg_temp.patch_fn('app.job_purge()'::regprocedure,
  $a$  delete from pb.tg_start where$a$,
  $a$  delete from pb.cardholder_login where expires_at < now() - interval '7 days';
  delete from pb.cardholder_email_change where expires_at < now() - interval '7 days';
  delete from pb.cardholder_tg_token where expires_at < now() - interval '7 days';
  delete from pb.cardholder_session where view_as_staff is not null and expires_at < now() - interval '7 days';
  delete from pb.reminder where at < now() - interval '90 days';
  delete from pb.tg_start where$a$);

insert into app.door_entry (call, name, fn) values ('admin_do', 'view_as_start', '_view_as_start'), ('staff_do', 'view_as_exit', '_view_as_exit');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 10, applied_at = now();
