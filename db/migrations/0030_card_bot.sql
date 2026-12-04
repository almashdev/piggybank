-- 0030 the Telegram bot @piggybankcardsbot (CARD_SPEC 4): sign-up keyed to the Telegram user id, idempotent updates
-- and per-person rate limits, sign-in approved in the bot (Approve / Deny, never a code typed into the chat), the
-- one-time link from the bot to the website, recovery-code sign-in with a 48-hour money hold, and the admin commands for
-- team members whose Telegram account is linked and whose two-step sign-in is set up. New code: no CarmaCars row.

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

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('bot_updates_per_min', '30', 'Bot messages one person may send a minute', 'telegram', 'number', false),
  ('bot_logins_per_10min', '5', 'Sign-in approvals one person may get in 10 minutes', 'telegram', 'number', false),
  ('bot_official_handles', '"piggybankcardsbot"', 'Official Telegram handles (comma separated, without @), for /verify', 'telegram', 'text', true),
  ('card_recovery_hold_hours', '48', 'Hours money actions wait after a recovery-code sign-in', 'card security', 'number', false)
on conflict (key) do nothing;

alter table pb.staff add column telegram_user_id bigint unique;
create table pb.bot_update (update_id bigint primary key, at timestamptz not null default now());
create index bot_update_age on pb.bot_update (at);
create table pb.tg_web_login (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder on delete cascade,
  next text not null default '/account' check (next ~ '^/account[a-z0-9/_?=&-]*$'), expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
create index tg_web_login_holder on pb.tg_web_login (cardholder_id);

-- Every update first: a repeat of an update id is skipped, too many from one person get a "slow down".
create function app.bot_gate(p_update_id bigint, p_tg bigint) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint;
begin
  insert into pb.bot_update (update_id) values (p_update_id) on conflict do nothing returning update_id into v;
  if v is null then return jsonb_build_object('dup', true); end if;
  if not app._rate('botu:' || p_tg, app._setting_num('bot_updates_per_min', 30)::int, interval '1 minute') then
    perform app._audit_write('bot_rate_limited', 'telegram', right(p_tg::text, 4), '{}');
    return jsonb_build_object('dup', false, 'limited', true);
  end if;
  delete from pb.bot_update where at < now() - interval '1 day';
  return jsonb_build_object('dup', false, 'limited', false,
    'holder', exists (select 1 from pb.cardholder where telegram_user_id = p_tg and status = 'active'),
    'terms_ok', exists (select 1 from pb.cardholder where telegram_user_id = p_tg and status = 'active' and terms_accepted is not distinct from app._setting_text('terms_version', '1')),
    'admin', exists (select 1 from pb.staff where telegram_user_id = p_tg and status = 'active' and totp_confirmed_at is not null and role in ('admin', 'super_admin')),
    'staff', exists (select 1 from pb.staff where telegram_user_id = p_tg and status = 'active' and totp_confirmed_at is not null));
end $$;

create function app._ref_code() returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text;
begin
  loop
    v := lower(substr(translate(encode(gen_random_bytes(9), 'base64'), '+/=0O1lI', ''), 1, 8));
    exit when v ~ '^[a-z0-9]{8}$' and not exists (select 1 from pb.cardholder where referral_code = v);
  end loop;
  return v;
end $$;
-- /start [ref_code]: the account is keyed to the Telegram user id (the username can change). A referral is tied only
-- when the account is new, the code is someone else's, and the pair is not a loop. A burst of referrals is reviewed.
create function app.bot_start(p_tg bigint, p_username text, p_first_name text, p_ref text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; r pb.cardholder; v_new boolean := false;
begin
  if p_tg is null or p_tg <= 0 then raise exception 'A Telegram user is needed.' using errcode = '22023'; end if;
  select * into c from pb.cardholder where telegram_user_id = p_tg;
  if c.id is not null and c.status <> 'active' then return jsonb_build_object('closed', true); end if;
  if c.id is null then
    if not app._rate('botsignup', 500, interval '1 hour') then raise exception 'Sign-ups are busy. Try again in a few minutes.' using errcode = '22023'; end if;
    insert into pb.cardholder (telegram_user_id, telegram_username, referral_code) values (p_tg, left(nullif(p_username, ''), 64), app._ref_code()) returning * into c;
    v_new := true;
    if p_ref ~ '^[a-z0-9]{6,12}$' then
      select * into r from pb.cardholder where referral_code = p_ref and status = 'active' and id <> c.id;
      if r.id is not null and r.referred_by is distinct from c.id then
        update pb.cardholder set referred_by = r.id where id = c.id returning * into c;
        if (select count(*) from pb.cardholder where referred_by = r.id and created_at > now() - interval '1 day') > app._setting_num('card_referral_burst', 10) then
          insert into pb.todo (title, url, source, dedupe) values ('Referral review: many sign-ups on one code today', '/admin/cards?holder=' || r.id, 'card', 'refburst:' || r.id || ':' || to_char(now(), 'YYYYMMDD')) on conflict do nothing;
        end if;
      end if;
    end if;
    perform app._audit_write('cardholder_signup', 'cardholder', c.id::text, jsonb_build_object('by', 'telegram', 'referred', c.referred_by is not null));
  elsif p_username is not null and c.telegram_username is distinct from left(p_username, 64) then
    update pb.cardholder set telegram_username = left(p_username, 64) where id = c.id;
  end if;
  insert into pb.tg_chat (chat_id, username, first_name) values (p_tg, left(p_username, 64), left(p_first_name, 120)) on conflict (chat_id) do update set username = excluded.username;
  return jsonb_build_object('new', v_new, 'id', c.id, 'terms_ok', c.terms_accepted is not distinct from app._setting_text('terms_version', '1'), 'pin_set', c.pin_hash is not null, 'referral_code', c.referral_code,
    'has_card', exists (select 1 from pb.card where cardholder_id = c.id));
end $$;
-- The bot's "open the website" button: a one-time link, 10 minutes. Terms, PIN and recovery codes are done there.
create function app.bot_web_link(p_tg bigint, p_next text default '/account') returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg); v text := encode(gen_random_bytes(24), 'hex');
begin
  if not app._rate('botweb:' || c.id, 10, interval '10 minutes') then raise exception 'Too many links. Wait a few minutes.' using errcode = '22023'; end if;
  insert into pb.tg_web_login (token_hash, cardholder_id, next, expires_at) values (encode(public.digest(v, 'sha256'), 'hex'), c.id, case when p_next ~ '^/account[a-z0-9/_?=&-]*$' then p_next else '/account' end, now() + interval '10 minutes');
  return v;
end $$;
create function app.ch_tg_web_login(p_token_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.tg_web_login; v_sid uuid;
begin
  update pb.tg_web_login set used_at = now() where token_hash = p_token_hash and used_at is null and expires_at > now() returning * into t;
  if t.token_hash is null then return null; end if;
  if not exists (select 1 from pb.cardholder where id = t.cardholder_id and status = 'active') then return null; end if;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (t.cardholder_id, now() + interval '30 days') returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = t.cardholder_id;
  perform app._audit_write('cardholder_sign_in', 'cardholder', t.cardholder_id::text, jsonb_build_object('by', 'bot_link'));
  perform app._cev(t.cardholder_id, 'card_security', jsonb_build_object('what', 'A new web session was opened from your bot link.'), 'websess:' || v_sid);
  return jsonb_build_object('sid', v_sid, 'next', t.next);
end $$;
-- the first card comes once the terms are accepted (on the website)
select pg_temp.patch_fn('app.ch_terms_accept(uuid)'::regprocedure, $a$begin$a$, $a$begin
  perform app._first_card((app._ch_need(p_sid)).id);$a$);

-- Sign-in approved in the bot: the message shows the code the sign-in page shows, to compare, and two buttons.
select pg_temp.patch_fn('app.tg_account_start(text, bigint)'::regprocedure,
  $a$      update pb.cardholder_tg_token set tg_user_id = p_tg_user, cardholder_id = v_holder where token_hash = t.token_hash;
      v_say := 'To finish signing in, send the 6-digit code shown on the sign-in page. If you did not start a sign-in just now, ignore this message.';$a$,
  $a$      update pb.cardholder_tg_token set tg_user_id = p_tg_user, cardholder_id = v_holder where token_hash = t.token_hash;
      if not app._rate('botlogin:' || p_tg_user, app._setting_num('bot_logins_per_10min', 5)::int, interval '10 minutes') then
        v_say := 'Too many sign-in requests. Wait 10 minutes.';
      else
        insert into pb.tg_chat (chat_id) values (p_tg_user) on conflict (chat_id) do nothing;
        v_say := app._tg_queue(p_tg_user, '🔐 Sign in to PiggyBank on the web? Check that the page shows the code ' || t.code || '. If you did not start this, tap Deny.' || E'\n\nPiggyBank will never ask for your PIN, CVV or Telegram code.', null, true)::text;
        update pb.tg_message set buttons = jsonb_build_array(jsonb_build_array(
            jsonb_build_object('text', 'Approve', 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'login_approve', jsonb_build_object('t', t.token_hash), 120)),
            jsonb_build_object('text', 'Deny', 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'login_deny', jsonb_build_object('t', t.token_hash), 120))))
         where id = v_say::bigint;
        return jsonb_build_object('handled', true, 'say', 'approve');
      end if;$a$);
create function app._op_login_approve(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder_tg_token set approved_at = now() where token_hash = p ->> 't' and kind = 'login' and tg_user_id = c.telegram_user_id and used_at is null and approved_at is null and expires_at > now();
  if not found then return jsonb_build_object('ok', false, 'say', 'This sign-in has run out. Start again on the website.'); end if;
  return jsonb_build_object('ok', true, 'say', '✅ Approved. Go back to the sign-in page.');
end $$;
create function app._op_login_deny(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder_tg_token set used_at = now() where token_hash = p ->> 't' and kind = 'login' and tg_user_id = c.telegram_user_id and used_at is null;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'You denied a web sign-in.'), 'deny:' || (p ->> 't'));
  return jsonb_build_object('ok', true, 'say', '⛔ Denied. Nobody was signed in.');
end $$;
insert into app.holder_op (op, fn, kind, web, bot, money) values
  ('login_approve', '_op_login_approve', 'write', false, true, false), ('login_deny', '_op_login_deny', 'write', false, true, false);
-- the bot's own buttons work before the terms are accepted (signing in is how a person gets to the terms)
select pg_temp.patch_fn('app.bot_do(bigint, text, jsonb)'::regprocedure,
  $a$if c.terms_accepted is distinct from$a$, $a$if p_op not in ('login_approve', 'login_deny') and c.terms_accepted is distinct from$a$);

-- Recovery: when the Telegram account is lost, one recovery code signs in on the web; money waits 48 hours and the
-- person links a new Telegram account from Settings. Limited per address and per code.
create function app.ch_recovery_sign_in(p_code_hash text, p_ip_key text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.recovery_code; v_sid uuid;
begin
  if not app._rate('chrec-ip:' || coalesce(p_ip_key, '-'), 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  update pb.recovery_code set used_at = now() where code_hash = p_code_hash and used_at is null returning * into r;
  if r.code_hash is null or not exists (select 1 from pb.cardholder where id = r.cardholder_id and status = 'active') then return null; end if;
  update pb.cardholder set money_out_hold_until = now() + make_interval(hours => app._setting_num('card_recovery_hold_hours', 48)::int), last_sign_in_at = now() where id = r.cardholder_id;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (r.cardholder_id, now() + interval '1 day') returning id into v_sid;
  perform app._audit_write('cardholder_recovery_sign_in', 'cardholder', r.cardholder_id::text, '{}');
  perform app._cev(r.cardholder_id, 'card_security', jsonb_build_object('what', 'A recovery code was used to sign in. Money actions wait 48 hours.'), 'recuse:' || r.code_hash);
  return v_sid;
end $$;
-- money actions wait after a recovery sign-in
select pg_temp.patch_fn('app._pin_gate(pb.cardholder, jsonb, text, bigint)'::regprocedure,
  $a$  if p_cents is not null and p_cents <= app._setting_num('card_step_up_usd', 500) * 100 then return null; end if;$a$,
  $a$  if p_cents is not null and c.money_out_hold_until > now() then return 'After a recovery sign-in, money actions wait until ' || to_char(c.money_out_hold_until at time zone 'America/Toronto', 'Mon DD HH24:MI') || ' (Toronto time).'; end if;
  if p_cents is not null and p_cents <= app._setting_num('card_step_up_usd', 500) * 100 then return null; end if;$a$);

-- the web sign-in page's view of a bot-first account (no email yet) and the extras the new screens show
select pg_temp.patch_fn('app.ch_session(uuid)'::regprocedure, $a$'telegram', c.telegram_user_id is not null,$a$,
  $a$'telegram', c.telegram_user_id is not null, 'telegram_username', c.telegram_username, 'tier', c.tier, 'pin_set', c.pin_hash is not null,$a$);

-- One-tap buttons for actions that need no summary first (freeze, a new card, a pause): a single-use nonce for the
-- action and one for Cancel, 10 minutes. Money actions use bot_prepare (summary first, 60 seconds).
create function app.bot_buttons(p_tg bigint, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg); o app.holder_op;
begin
  select * into o from app.holder_op where op = p_op and bot and kind = 'write';
  if o.op is null or o.money then raise exception 'That action is not available.' using errcode = '42883'; end if;
  return jsonb_build_object('confirm', app._nonce(p_tg, c.id, p_op, coalesce(p, '{}') - 'pin' - 'preview', 600), 'cancel', app._nonce(p_tg, c.id, 'cancel', '{}', 600));
end $$;

-- ------------------------------------------------------------------------------------------------ admin commands
-- Only for an active team member whose Telegram account is linked here and whose two-step sign-in is set up. Reads
-- answer at once; /a_freeze asks to confirm (single-use button); anything that moves money is web Admin only.
create function app._bot_staff(p_tg bigint, p_admin boolean) returns pb.staff language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff;
begin
  select * into s from pb.staff where telegram_user_id = p_tg and status = 'active' and totp_confirmed_at is not null and (not p_admin or role in ('admin', 'super_admin'));
  if s.id is null then raise exception 'That command is for the PiggyBank team.' using errcode = '42501'; end if;
  perform app._act(s.id, null);
  return s;
end $$;
create function app.bot_admin(p_tg bigint, p_cmd text, p_args text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff := app._bot_staff(p_tg, p_cmd in ('a_freeze', 'a_incident', 'a_stats')); c pb.cardholder; t pb.card_tx; v jsonb; a text[] := regexp_split_to_array(btrim(coalesce(p_args, '')), '\s+'); k pb.card_case; v_inc uuid;
begin
  perform app._audit_write('bot_admin_' || p_cmd, 'telegram', right(p_tg::text, 4), jsonb_build_object('args', left(p_args, 80)));
  case p_cmd
  when 'a_user' then
    select * into c from pb.cardholder where id::text like lower(a[1]) || '%' or telegram_username = ltrim(a[1], '@') or referral_code = lower(a[1]) order by created_at desc limit 1;
    if c.id is null then return jsonb_build_object('say', 'No cardholder matches.'); end if;
    return jsonb_build_object('say', 'Cardholder ' || left(c.id::text, 8) || E'\nTier ' || c.tier || ' · Balance ' || app._usd(app._bal(c.id)) || ' · Pending ' || app._usd(app._held(c.id)) ||
      E'\nCards ' || (select count(*) from pb.card where cardholder_id = c.id and status <> 'terminated') || ' · Open cases ' || (select count(*) from pb.card_case where cardholder_id = c.id and status in ('open', 'waiting_on_you')) ||
      case when c.restricted_case is not null then E'\nRestricted' else '' end, 'holder', c.id);
  when 'a_tx' then
    select * into t from pb.card_tx where id::text like lower(a[1]) || '%' or auth_id = a[1] or issuer_tx_id = a[1] limit 1;
    if t.id is null then return jsonb_build_object('say', 'No transaction matches.'); end if;
    return jsonb_build_object('say', app._usd(t.amount_cents) || ' at ' || t.merchant_name || ' · ' || t.status || coalesce(' · ' || t.decline_code, '') || ' · MCC ' || coalesce(t.mcc::text, '?') ||
      E'\nEvent: ' || coalesce((select left(e.type || ' ' || e.payload::text, 600) from pb.issuer_event e where e.id = t.event_id), 'decided here (JIT)'));
  when 'a_stats' then
    v := app._adm_card_overview(s.id, '{}');
    return jsonb_build_object('say', 'Today: ' || (v ->> 'signups_today') || ' sign-ups · top-ups ' || app._usd((v ->> 'topups_today_cents')::bigint) || ' · volume ' || app._usd((v ->> 'volume_today_cents')::bigint) ||
      ' · approvals ' || coalesce(v ->> 'approval_pct', '0') || '%' || E'\nTop declines: ' || coalesce((select string_agg((x ->> 'code') || ' ' || (x ->> 'n'), ', ') from jsonb_array_elements(v -> 'declines') x), 'none') ||
      E'\nOpen cases ' || (v ->> 'cases_open') || ' (late ' || (v ->> 'cases_late') || ')');
  when 'a_freeze' then
    select * into c from pb.cardholder where id::text like lower(a[1]) || '%' or telegram_username = ltrim(a[1], '@') limit 1;
    if c.id is null or coalesce(a[2], '') not in ('unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other') then
      return jsonb_build_object('say', 'Use: /a_freeze <cardholder> <unusual_activity|funds_source|issuer_request|legal_order|chargeback_abuse|other>');
    end if;
    return jsonb_build_object('say', 'Freeze every card of ' || left(c.id::text, 8) || ' (' || a[2] || ')? They see a case at once.',
      'confirm', app._nonce(p_tg, null, 'admin_freeze', jsonb_build_object('holder', c.id, 'reason', a[2]), 60), 'cancel', app._nonce(p_tg, null, 'cancel', '{}', 60));
  when 'a_incident' then
    if a[1] = 'open' and exists (select 1 from pb.status_component where key = a[2]) then
      v_inc := app._incident(a[2], array_to_string(a[3:], ' '), 'minor', array_to_string(a[3:], ' '), s.id, false);
      return jsonb_build_object('say', 'Incident opened on ' || a[2] || '.', 'incident', v_inc);
    elsif a[1] in ('update', 'resolve') then
      select id into v_inc from pb.incident where component = a[2] and status <> 'resolved' order by started_at desc limit 1;
      if v_inc is null then return jsonb_build_object('say', 'No open incident on ' || coalesce(a[2], '?') || '.'); end if;
      perform app._incident_update(v_inc, case when a[1] = 'resolve' then 'resolved' else 'monitoring' end, coalesce(nullif(array_to_string(a[3:], ' '), ''), 'Update.'), s.id);
      return jsonb_build_object('say', 'Incident ' || case when a[1] = 'resolve' then 'resolved' else 'updated' end || '.');
    end if;
    return jsonb_build_object('say', 'Use: /a_incident open|update|resolve <component> <text>');
  when 'a_case' then
    select * into k from pb.card_case where number::text = ltrim(upper(a[1]), 'PB-0') or id::text like lower(a[1]) || '%' limit 1;
    if k.id is null then return jsonb_build_object('say', 'No case matches.'); end if;
    if array_length(a, 1) > 1 then perform app._adm_card_case_reply(s.id, jsonb_build_object('id', k.id, 'body', array_to_string(a[2:], ' '))); return jsonb_build_object('say', 'Reply sent on ' || app._case_no(k.number) || '.'); end if;
    return jsonb_build_object('say', app._case_no(k.number) || ' · ' || k.type || ' · ' || k.reason || ' · ' || k.status || E'\nFirst reply due ' || to_char(k.first_reply_due at time zone 'America/Toronto', 'Mon DD HH24:MI') ||
      E'\nLast: ' || coalesce((select left(body, 300) from pb.card_case_message where case_id = k.id order by at desc limit 1), ''));
  else
    return jsonb_build_object('say', 'Team commands: /a_user, /a_tx, /a_freeze, /a_stats, /a_incident, /a_case. Unfreezing, refunds and balance changes are in the web Admin.');
  end case;
end $$;
-- an admin button (from /a_freeze); the nonce has no cardholder and an admin_ op
select pg_temp.patch_fn('app.bot_callback(bigint, text)'::regprocedure,
  $a$  -- the other button of the same pair stops working too$a$,
  $a$  if n.op = 'admin_freeze' then
    return app._adm_card_freeze_holder((app._bot_staff(p_tg, false)).id, n.payload) || jsonb_build_object('say', '🧊 Frozen. The cardholder sees the case now.');
  end if;
  -- the other button of the same pair stops working too$a$);

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 30, applied_at = now();
