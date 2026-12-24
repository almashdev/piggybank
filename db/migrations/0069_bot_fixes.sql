-- 0069: the Telegram bot, faults found by the audit of 2026-12-24 and the missing bot actions (REQ-079).
--   Quotes that always arrive, a most for one top-up, Cancel that cancels, buttons that die together, card numbers sent by
--   people masked, photos and files kept for the team, a receipt with a reply time, one top-up message through its stages,
--   concierge, alerts and a daily digest in the bot.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_topup_max_usd', '25000', 'Most for one top-up, in dollars', 'card', 'number', false),
  ('bot_receipt_gap_min', '30', 'Minutes before the bot confirms a support message again', 'bot', 'number', false),
  ('bot_digest_hour', '9', 'Hour of the day the bot digest goes out (the reader''s own time)', 'bot', 'number', false),
  ('tg_file_days', '180', 'Days a photo or file sent to the bot is kept', 'bot', 'number', false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- B5, B16: quotes
-- Eight decimals are enough for every coin (and never look like a card number); no quote above the most for one top-up.
select pg_temp.patch_fn('app._op_quote_new(pb.cardholder,jsonb)'::regprocedure, ', a.decimals);', ', least(a.decimals, 8));');
select pg_temp.patch_fn('app._op_quote_new(pb.cardholder,jsonb)'::regprocedure, '  m := app._fund_math(',
  '  if v_purpose = ''topup'' and v_amount * (case when v_mode = ''send_amount'' then coalesce(nullif(p ->> ''rate'', '''')::numeric, 0) else 1 end) > app._setting_num(''card_topup_max_usd'', 25000) then
    raise exception ''The most for one top-up is %.'', app._usd((app._setting_num(''card_topup_max_usd'', 25000) * 100)::bigint) using errcode = ''22023'';
  end if;
  m := app._fund_math(');

-- ---------------------------------------------------------------- B4 (bot part): safety actions work before new terms are accepted
do $$ begin
  if to_regprocedure('app._safety_op(text)') is null then
    create function app._safety_op(p_op text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $f$
      select p_op in ('card_freeze', 'lost_freeze', 'lost_gone', 'not_me', 'fraud_no', 'fraud_ok', 'threeds', 'login_approve', 'login_deny', 'support_open', 'support_tx', 'support_send', 'case_reply', 'sessions_end')
    $f$;
    revoke all on function app._safety_op(text) from public, anon, authenticated, service_role;
  end if;
  if position('_safety_op' in pg_get_functiondef('app.bot_do(bigint,text,jsonb)'::regprocedure)) = 0 then
    perform pg_temp.patch_fn('app.bot_do(bigint,text,jsonb)'::regprocedure, '''login_approve'', ''login_deny'')', '''login_approve'', ''login_deny'') and not app._safety_op(p_op)');
  end if;
end $$;

-- B1: a support case could not be opened (the tier row was read into one field), so asking about a payment failed in the bot too.
do $$ begin
  if position('select app._tier(tier) into v_tier' in pg_get_functiondef('app._case_open(uuid,text,text,text,text,uuid,boolean,text)'::regprocedure)) > 0 then
    perform pg_temp.patch_fn('app._case_open(uuid,text,text,text,text,uuid,boolean,text)'::regprocedure, 'select app._tier(tier) into v_tier from pb.cardholder where id = p_holder;',
      'select t.* into v_tier from pb.cardholder h cross join lateral app._tier(h.tier) t where h.id = p_holder;');
  end if;
end $$;

-- ---------------------------------------------------------------- B13, B17: buttons
-- Buttons made in one call belong together: a press on one ends the others. Cancel can carry the action that undoes the offer.
alter table pb.bot_nonce add column grp text;
alter table pb.bot_nonce alter column grp set default pg_current_xact_id()::text;
create index bot_nonce_grp on pb.bot_nonce (grp) where used_at is null;
create or replace function app.bot_callback(p_tg bigint, p_nonce text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n pb.bot_nonce;
begin
  update pb.bot_nonce set used_at = now() where nonce = p_nonce and tg_user = p_tg and used_at is null and expires_at > now() returning * into n;
  if n.nonce is null then
    return jsonb_build_object('ok', false, 'stale', true, 'used', exists (select 1 from pb.bot_nonce where nonce = p_nonce and tg_user = p_tg and used_at is not null), 'say', 'This button has expired. Start again.');
  end if;
  update pb.bot_nonce set used_at = now() where tg_user = p_tg and used_at is null and grp = n.grp;
  if n.op = 'cancel' then
    if n.payload ? 'op' then return app.bot_do(p_tg, n.payload ->> 'op', coalesce(n.payload -> 'p', '{}')) || jsonb_build_object('op', 'cancel'); end if;
    return jsonb_build_object('ok', true, 'op', 'cancel', 'say', 'Cancelled. Nothing changed.');
  end if;
  if n.op = 'admin_broadcast' then
    return app._broadcast_new((app._bot_staff(p_tg, true)).id, n.payload ->> 'body', n.payload ->> 'audience', 'bot') || jsonb_build_object('say', '⏳ Sent to a second Admin for approval. It goes out once approved.');
  end if;
  if n.op = 'admin_freeze' then
    return app._adm_card_freeze_holder((app._bot_staff(p_tg, false)).id, n.payload) || jsonb_build_object('say', '🧊 Frozen. The cardholder sees the case now.');
  end if;
  return app.bot_do(p_tg, n.op, n.payload) || jsonb_build_object('op', n.op, 'in', n.payload);
end $$;
-- Many one-tap buttons for one message. Money actions still need bot_prepare (a summary first); undoing one does not.
create function app.bot_menu(p_tg bigint, p_items jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg); i jsonb; v text; v_out jsonb := '[]'; o app.holder_op;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12 then raise exception 'Too many buttons.' using errcode = '22023'; end if;
  for i in select * from jsonb_array_elements(p_items) loop
    v := case when i ->> 'op' = 'cancel' then i -> 'p' ->> 'op' else i ->> 'op' end;
    if v is not null then
      select * into o from app.holder_op where op = v and bot and kind = 'write';
      if o.op is null or (o.money and o.op <> 'redeem_undo') then raise exception 'That action is not available.' using errcode = '42883'; end if;
    end if;
    v_out := v_out || to_jsonb(app._nonce(p_tg, c.id, i ->> 'op', coalesce(i -> 'p', '{}') - 'pin' - 'preview', 600));
  end loop;
  return v_out;
end $$;

-- What the person is about to type (an amount, a name, a note), for 15 minutes. One at a time.
create table pb.bot_state (
  tg_user bigint primary key, expects text not null check (expects ~ '^[a-z_]{2,30}$'), payload jsonb not null default '{}', expires_at timestamptz not null
);
create function app.bot_expect(p_tg bigint, p_expects text, p jsonb default '{}') returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_expects is null then delete from pb.bot_state where tg_user = p_tg; return; end if;
  insert into pb.bot_state (tg_user, expects, payload, expires_at) values (p_tg, p_expects, coalesce(p, '{}'), now() + interval '15 minutes')
    on conflict (tg_user) do update set expects = excluded.expects, payload = excluded.payload, expires_at = excluded.expires_at;
end $$;
-- Read with the update itself (bot_gate), and gone with it: any other message or button ends the wait.
create function app._bot_expected(p_tg bigint) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with d as (delete from pb.bot_state where tg_user = p_tg returning *) select jsonb_build_object('expects', expects, 'p', payload) from d where expires_at > now()
$$;
revoke all on function app._bot_expected(bigint) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app.bot_gate(bigint,bigint)'::regprocedure, 'return jsonb_build_object(''dup'', false, ''limited'', false,', 'return jsonb_build_object(''dup'', false, ''limited'', false, ''expected'', app._bot_expected(p_tg),');

-- B31: a menu may carry several signed links, and a link opened by a browser that is signed in needs no second session.
select pg_temp.patch_fn('app.bot_web_link(bigint,text)'::regprocedure, ', 10, interval ''10 minutes'')', ', 60, interval ''10 minutes'')');
create function app.ch_tg_web_peek(p_token_hash text) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select cardholder_id from pb.tg_web_login where token_hash = p_token_hash and created_at > now() - interval '1 day'
$$;

-- ---------------------------------------------------------------- B19: card numbers, CVV and PINs people send are never kept
create function app._mask_cards(p_text text) returns text language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v text := p_text; m text; g text[]; a int; b int; d text; s int; n int; i int;
begin
  -- a run of digits in groups split by one space or dash; the groups are tried together and apart (a CVV may follow the number)
  for m in select distinct x[1] from regexp_matches(p_text, '(?<![0-9A-Za-z.])([0-9](?:[ -]?[0-9]){12,})(?![0-9A-Za-z])', 'g') x loop
    g := regexp_split_to_array(m, '[ -]'); a := 1;
    while a <= cardinality(g) loop
      d := ''; b := a;
      while b <= cardinality(g) loop
        d := d || g[b];
        exit when length(d) > 19 or (b > a and greatest(length(g[a]), length(g[b])) >= 13);
        if length(d) >= 13 then
          s := 0;
          for i in 0 .. length(d) - 1 loop
            n := substr(d, length(d) - i, 1)::int;
            if i % 2 = 1 then n := n * 2; if n > 9 then n := n - 9; end if; end if;
            s := s + n;
          end loop;
          if s % 10 = 0 then v := regexp_replace(v, array_to_string(g[a:b], '[ -]'), '[card number hidden]', 'g'); a := b; exit; end if;
        end if;
        b := b + 1;
      end loop;
      a := a + 1;
    end loop;
  end loop;
  return regexp_replace(v, '\m(cvv2?|cvc2?|pin|security code)(\W{0,3}(?:is|code|number)?\W{0,3})[0-9]{3,6}\M', '\1\2[hidden]', 'gi');
end $$;
revoke all on function app._mask_cards(text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, 'left(coalesce(p ->> ''text'', ''''), 4096)', 'left(app._mask_cards(left(coalesce(p ->> ''text'', ''''), 4096)), 4096)');

-- ---------------------------------------------------------------- B20: one greeting, one receipt
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, '    perform app._tg_queue(v_chat, app._setting_text(''bot_welcome'', ''Welcome. Tell us what you need and a person will reply here.''), null, true);',
  '    if coalesce((p ->> ''welcome'')::boolean, true) then perform app._tg_queue(v_chat, app._setting_text(''bot_welcome'', ''Welcome. Tell us what you need and a person will reply here.''), null, true); end if;');
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, '       and app._setting_text(''support_auto_reply'') is not null',
  '       and not coalesce((p ->> ''receipt'')::boolean, false) and app._setting_text(''support_auto_reply'') is not null');
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, '''linked_visit'', c.visitor is not null)', '''linked_visit'', c.visitor is not null, ''welcome'', app._setting_text(''bot_welcome''))');
alter table pb.tg_chat add column last_receipt_at timestamptz;
-- What the bot answers to a support message: when a person replies at the latest. Null while a conversation is going on.
create function app.bot_receipt(p_chat bigint) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.tg_chat; v_hours int; v_min int := extract(hour from now() at time zone 'UTC')::int * 60 + extract(minute from now() at time zone 'UTC')::int; v text := '🛟 We have your message.';
begin
  select * into t from pb.tg_chat where chat_id = p_chat for update;
  if t.chat_id is null or t.status = 'blocked' or t.last_receipt_at > now() - make_interval(mins => app._setting_num('bot_receipt_gap_min', 30)::int) or app._person_replied(t.lead_id, t.visitor) then return null; end if;
  update pb.tg_chat set last_receipt_at = now() where chat_id = p_chat;
  if not (v_min >= app._setting_num('support_hours_from', 540) and v_min < app._setting_num('support_hours_until', 1260)) and app._setting_text('support_auto_reply') is not null then
    v := '🛟 ' || app._setting_text('support_auto_reply');
    update pb.tg_chat set last_auto_reply_at = now() where chat_id = p_chat;
  end if;
  select (app._tier(h.tier)).support_hours into v_hours from pb.cardholder h where h.telegram_user_id = p_chat and h.status = 'active';
  return v || E'\nA person replies in this chat by ' || to_char((now() + make_interval(hours => coalesce(v_hours, app._setting_num('card_case_reply_hours', 24)::int))) at time zone 'America/Toronto', 'Mon DD HH24:MI') || ' (Toronto time) at the latest.';
end $$;
-- What the bot answered by itself, kept in the chat the team reads.
create function app.tg_note_out(p_chat bigint, p_body text, p_tg_message_id bigint default null) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.tg_message (chat_id, direction, body, auto, send_status, tg_message_id) select p_chat, 'out', left(p_body, 4096), true, 'sent', p_tg_message_id where exists (select 1 from pb.tg_chat where chat_id = p_chat)
$$;

-- ---------------------------------------------------------------- B18: photos and files, and answers that stay in their thread
create table pb.tg_file (
  id uuid primary key default gen_random_uuid(), message_id bigint not null references pb.tg_message on delete cascade,
  storage_key text not null check (length(storage_key) between 5 and 200), name text not null check (length(name) between 1 and 80), content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  bytes int not null check (bytes > 0), sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), created_at timestamptz not null default now()
);
create index tg_file_message on pb.tg_file (message_id);
create index tg_file_age on pb.tg_file (created_at);
create function app.tg_file_add(p jsonb) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint; v_id uuid;
begin
  select id into v from pb.tg_message where update_id = (p ->> 'update_id')::bigint and direction = 'in';
  if v is null then return null; end if;   -- a blocked chat: nothing is kept
  insert into pb.tg_file (message_id, storage_key, name, content_type, bytes, sha256) values (v, p ->> 'key', left(coalesce(nullif(btrim(p ->> 'name'), ''), 'file'), 80), p ->> 'type', (p ->> 'bytes')::int, p ->> 'sha256') returning id into v_id;
  return v_id;
end $$;
create function app.tg_files_due(p_limit int default 100) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'key', storage_key)), '[]') from (select id, storage_key from pb.tg_file where created_at < now() - make_interval(days => app._setting_num('tg_file_days', 180)::int) order by created_at limit least(p_limit, 500)) x
$$;
create function app.tg_file_gone(p_id uuid) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$ delete from pb.tg_file where id = p_id $$;
create function app._inbox_file(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('key', storage_key, 'name', name, 'type', content_type) from pb.tg_file where id = nullif(p ->> 'id', '')::uuid
$$;
revoke all on function app._inbox_file(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('staff_read', 'inbox_file', '_inbox_file');
select pg_temp.patch_fn('app._inbox_thread(uuid,jsonb)'::regprocedure, 'm.send_status, m.error,',
  'm.send_status, m.error, (select jsonb_agg(jsonb_build_object(''id'', f.id, ''name'', f.name, ''type'', f.content_type) order by f.created_at) from pb.tg_file f where f.message_id = m.id) as files,');
alter table pb.tg_message add column reply_to_id bigint;
create function app._tg_reply_thread() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  select tg_message_id into new.reply_to_id from pb.tg_message where chat_id = new.chat_id and direction = 'in' and tg_message_id is not null order by id desc limit 1;
  return new;
end $$;
revoke all on function app._tg_reply_thread() from public, anon, authenticated, service_role;
create trigger tg_reply_thread before insert on pb.tg_message for each row when (new.direction = 'out' and new.staff_id is not null and new.reply_to_id is null) execute function app._tg_reply_thread();
select pg_temp.patch_fn('app.tg_outbox_due(integer)'::regprocedure, 'm.buttons, m.edit_message_id)', 'm.buttons, m.edit_message_id, m.reply_to_id)');
select pg_temp.patch_fn('app.tg_outbox_due(integer)'::regprocedure, '''edit'', edit_message_id)', '''edit'', edit_message_id, ''reply_to'', reply_to_id)');
-- An answer to a case message in Telegram goes to that case.
create function app.bot_case_reply(p_tg bigint, p_no text, p_body text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg); v uuid;
begin
  select id into v from pb.card_case where cardholder_id = c.id and app._case_no(number) = upper(btrim(p_no));
  return app.bot_do(p_tg, 'case_reply', jsonb_build_object('id', v, 'body', app._mask_cards(p_body)));
end $$;

-- ---------------------------------------------------------------- one top-up message through its stages
alter table pb.fund_quote add column bot_chat_id bigint, add column bot_message_id bigint;
create function app.bot_track(p_tg bigint, p_quote uuid, p_message bigint) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg);
begin update pb.fund_quote set bot_chat_id = p_tg, bot_message_id = p_message where id = p_quote and cardholder_id = c.id and p_message > 0; end $$;
create function app._fund_track() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare q pb.fund_quote; a pb.funding_asset; v text; v_id bigint;
begin
  if tg_op = 'UPDATE' and new.status = old.status and new.confirmations = old.confirmations and new.quote_id is not distinct from old.quote_id then return null; end if;
  select * into q from pb.fund_quote where id = new.quote_id and bot_message_id is not null;
  if q.id is null then return null; end if;
  select * into a from pb.funding_asset where id = new.asset_id;
  v := trim_scale(new.amount)::text || ' ' || a.symbol || ' on ' || a.network_label;
  v := case
    when new.status in ('detected', 'confirming') then '⏳ Step 2 of 3: your transfer is on its way' || E'\n' || v || E'\n' || least(new.confirmations, a.confirmations) || ' of ' || a.confirmations || ' confirmations, ' || a.eta || '.'
    when new.status = 'credited' then '✅ Step 3 of 3: ' || app._usd(new.net_cents) || ' is on your card' || E'\n' || v || E'\nFee ' || app._usd(new.fee_cents)
    when new.status = 'held' then '⏳ Your transfer is safe and on hold while we check it' || E'\n' || v || E'\nA person answers in your case.'
    when new.status = 'needs_ok' then '⏳ Your transfer arrived after the rate lock' || E'\n' || v || E'\nChoose below: credit it at the new rate, or send it back.'
    when new.status = 'dust' then '⏳ Your transfer arrived and is under the least amount' || E'\n' || v || E'\nIt joins your next ' || a.symbol || ' transfer.'
    when new.status in ('refund_requested', 'refunded') then '⏳ Your transfer goes back to you' || E'\n' || v end;
  if v is null then return null; end if;
  delete from pb.tg_message where chat_id = q.bot_chat_id and edit_message_id = q.bot_message_id and send_status = 'queued';
  v_id := app._tg_queue(q.bot_chat_id, v, null, true);
  update pb.tg_message set edit_message_id = q.bot_message_id where id = v_id;
  perform set_config('app.bot_quiet', 'fund_detected', true);   -- the message above says it; no second one
  return null;
end $$;
revoke all on function app._fund_track() from public, anon, authenticated, service_role;
create trigger fund_track after insert or update of status, confirmations, quote_id on pb.fund_deposit for each row execute function app._fund_track();
-- The bot stays quiet about what its own answer already says (the web, email and push still get the notice).
create function app._bot_quiet(p_code text) returns boolean language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(current_setting('app.bot_quiet', true), '') = p_code
      or (app._via() = 'bot' and p_code in ('card_status', 'cards_status', 'points_redeemed', 'concierge_paid', 'dispute_update', 'tier_up'))
$$;
revoke all on function app._bot_quiet(text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._cev(uuid,text,jsonb,text,jsonb)'::regprocedure, 'if k.bot and k.tg_body is not null and ', 'if k.bot and k.tg_body is not null and not app._bot_quiet(k.code) and ');
-- For the first step of a top-up: the last one to repeat, and the most.
create function app._op_topup_start(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('max_usd', app._setting_num('card_topup_max_usd', 25000), 'fee_bps', app._setting_num('card_fund_fee_bps', 400), 'last',
    (select jsonb_build_object('asset', a.id, 'symbol', a.symbol, 'network', a.network_label, 'usd', round(q.net_cents / 100.0, 2)) from pb.fund_quote q join pb.funding_asset a on a.id = q.asset_id
      where q.cardholder_id = c.id and q.status = 'used' and q.purpose = 'topup' and a.enabled and a.maintenance is null order by q.created_at desc limit 1))
$$;

-- ---------------------------------------------------------------- concierge in the bot
-- The web functions take a session; the bot makes one for the length of the call, so every rule stays in one place.
create function app._as_session(p_holder uuid) returns uuid language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.cardholder_session (cardholder_id, expires_at) values (p_holder, now() + interval '1 minute') returning id
$$;
create function app._op_concierge(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('offers', coalesce((select jsonb_agg(x) from (select x from jsonb_array_elements(app.concierge_offers(null) -> 'offers') x limit 12) q), '[]'),
    'points', app._pts_available(c.id), 'min', app._setting_num('card_points_min_redeem', 2000), 'balance_cents', app._bal(c.id), 'x', app._setting_num('card_concierge_multiplier', 1.25), 'point_cents', app._setting_num('card_point_value_cents', 0.5),
    'requests', coalesce((select jsonb_agg(app._cg_json(r, true) order by r.created_at desc) from (select * from pb.concierge_request where cardholder_id = c.id and (status in ('requested', 'quoted') or created_at > now() - interval '30 days') order by created_at desc limit 6) r), '[]'))
$$;
create function app._op_concierge_ask(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s uuid := app._as_session(c.id); v uuid;
begin
  v := app.cg_request(s, nullif(p ->> 'offer', '')::uuid, app._mask_cards(p ->> 'note'));
  delete from pb.cardholder_session where id = s;
  return jsonb_build_object('ok', true, 'id', v, 'say', '🛎 Asked. The price comes here as soon as it is ready, before you pay anything.');
end $$;
create function app._op_concierge_cancel(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s uuid := app._as_session(c.id); v boolean;
begin
  v := app.cg_cancel(s, nullif(p ->> 'id', '')::uuid);
  delete from pb.cardholder_session where id = s;
  if not v then raise exception 'This request is already closed.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'say', 'Request cancelled. Nothing was charged.');
end $$;
-- A price that is ready goes to the chat, with buttons that open it there.
create function app._cg_quoted_bot() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_offer text; v_id bigint; v text;
begin
  select * into c from pb.cardholder where id = new.cardholder_id and status = 'active';
  if c.telegram_user_id is null then return null; end if;
  select title into v_offer from pb.offer where id = new.offer_id;
  v := app._usd(round(new.amount * 100)::bigint);
  insert into pb.tg_chat (chat_id) values (c.telegram_user_id) on conflict (chat_id) do nothing;
  v_id := app._tg_queue(c.telegram_user_id, '🛎 ' || v || ' for ' || v_offer || E'\nThe price is held until ' || to_char(new.expires_at at time zone 'America/Toronto', 'Mon DD HH24:MI') || ' (Toronto time).', null, true);
  update pb.tg_message set notice_code = 'concierge_quote', buttons = jsonb_build_array(jsonb_build_array(jsonb_build_object('text', 'See and pay', 'data', 'c:/cg ' || new.id))) where id = v_id;
  if c.email is null then   -- with an email the notice is made with the email
    insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent, dedupe) values (c.id, 'concierge_quote', 'Your concierge quote is ready', left(v_offer || ': ' || v, 300), '/account/concierge', false, 'cgquote:' || new.id || ':' || new.quoted_at) on conflict (dedupe) do nothing;
  end if;
  return null;
end $$;
create trigger cg_quoted_bot after update of status on pb.concierge_request for each row when (new.status = 'quoted' and old.status <> 'quoted') execute function app._cg_quoted_bot();

-- ---------------------------------------------------------------- alerts and the daily digest in the bot
alter table pb.notify_setting add column bot_digest boolean not null default false, add column bot_digest_on date;
create function app._op_alerts(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('low_cents', c.low_balance_cents, 'quiet_from', s.quiet_from, 'quiet_to', s.quiet_to, 'digest', coalesce(s.bot_digest, false),
    'topics', (select jsonb_agg(jsonb_build_object('topic', t.topic, 'on', coalesce((select enabled from pb.notify_pref where cardholder_id = c.id and topic = t.topic and channel = 'telegram'), true)) order by t.topic)
      from (select distinct topic from pb.notice_kind where bot and not locked) t))
  from (select 1) one left join pb.notify_setting s on s.cardholder_id = c.id
$$;
create function app._op_alerts_set(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_f smallint := nullif(p ->> 'quiet_from', '')::smallint; v_t smallint := nullif(p ->> 'quiet_to', '')::smallint;
begin
  if p ? 'topic' then
    if not exists (select 1 from pb.notice_kind where topic = p ->> 'topic' and bot and not locked) then raise exception 'That alert is always on.' using errcode = '22023'; end if;
    insert into pb.notify_pref (cardholder_id, topic, channel, enabled) values (c.id, p ->> 'topic', 'telegram', (p ->> 'on')::boolean) on conflict (cardholder_id, topic, channel) do update set enabled = excluded.enabled;
  end if;
  if p ?| array['digest', 'quiet_from'] then insert into pb.notify_setting (cardholder_id) values (c.id) on conflict (cardholder_id) do nothing; end if;
  if p ? 'digest' then update pb.notify_setting set bot_digest = (p ->> 'digest')::boolean, updated_at = now() where cardholder_id = c.id; end if;
  if p ? 'quiet_from' then
    if (v_f is null) <> (v_t is null) or v_f not between 0 and 23 or v_t not between 0 and 23 then raise exception 'Quiet hours are two hours from 0 to 23, like 22 to 8.' using errcode = '22023'; end if;
    update pb.notify_setting set quiet_from = v_f, quiet_to = v_t, updated_at = now() where cardholder_id = c.id;
  end if;
  return jsonb_build_object('ok', true, 'say', 'Saved.');
end $$;
-- Once a day, at the digest hour where the person lives: yesterday in two lines. A day with nothing in it sends nothing.
create function app.job_bot_digest() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_day date; v_from timestamptz; v_to timestamptz; v_n int; v_spent bigint; v_in bigint; n int := 0; v_id bigint;
begin
  for r in select c.id, c.telegram_user_id tg, s.tz from pb.notify_setting s join pb.cardholder c on c.id = s.cardholder_id where s.bot_digest and c.status = 'active' and c.telegram_user_id is not null
      and extract(hour from now() at time zone s.tz) >= app._setting_num('bot_digest_hour', 9) and s.bot_digest_on is distinct from (now() at time zone s.tz)::date order by c.id limit 500 for update of s skip locked loop
    update pb.notify_setting set bot_digest_on = (now() at time zone r.tz)::date where cardholder_id = r.id;
    v_day := (now() at time zone r.tz)::date - 1; v_from := v_day::timestamp at time zone r.tz; v_to := (v_day + 1)::timestamp at time zone r.tz;
    select count(*), coalesce(sum(coalesce(settled_cents, amount_cents)), 0) into v_n, v_spent from pb.card_tx where cardholder_id = r.id and kind in ('purchase', 'atm') and status in ('pending', 'settled') and auth_at >= v_from and auth_at < v_to;
    select coalesce(sum(net_cents), 0) into v_in from pb.fund_deposit where cardholder_id = r.id and status = 'credited' and credited_at >= v_from and credited_at < v_to;
    if v_n = 0 and v_in = 0 then continue; end if;
    insert into pb.tg_chat (chat_id) values (r.tg) on conflict (chat_id) do nothing;
    v_id := app._tg_queue(r.tg, '🐷 Yesterday: ' || app._usd(v_spent) || ' over ' || v_n || case when v_n = 1 then ' payment' else ' payments' end || case when v_in > 0 then ' · topped up ' || app._usd(v_in) else '' end
      || E'\nBalance ' || app._usd(app._bal(r.id)) || ' · ' || to_char(app._pts_available(r.id), 'FM999,999,990') || ' points ready', null, true);
    update pb.tg_message set buttons = '[[{"text": "Payments", "data": "c:/tx"}, {"text": "Digest off", "data": "c:/alerts digest off"}]]' where id = v_id;
    n := n + 1;
  end loop;
  return n;
end $$;

insert into app.holder_op (op, fn, kind, web, bot) values ('topup_start', '_op_topup_start', 'read', false, true), ('concierge', '_op_concierge', 'read', false, true), ('concierge_ask', '_op_concierge_ask', 'write', false, true),
  ('concierge_cancel', '_op_concierge_cancel', 'write', false, true), ('alerts', '_op_alerts', 'read', false, true), ('alerts_set', '_op_alerts_set', 'write', false, true);
revoke all on function app._as_session(uuid), app._cg_quoted_bot(), app._op_topup_start(pb.cardholder, jsonb), app._op_concierge(pb.cardholder, jsonb), app._op_concierge_ask(pb.cardholder, jsonb),
  app._op_concierge_cancel(pb.cardholder, jsonb), app._op_alerts(pb.cardholder, jsonb), app._op_alerts_set(pb.cardholder, jsonb) from public, anon, authenticated, service_role;
revoke all on function app.bot_menu(bigint, jsonb), app.bot_expect(bigint, text, jsonb), app.ch_tg_web_peek(text), app.bot_receipt(bigint), app.tg_note_out(bigint, text, bigint), app.tg_file_add(jsonb),
  app.tg_files_due(int), app.tg_file_gone(uuid), app.bot_case_reply(bigint, text, text), app.bot_track(bigint, uuid, bigint), app.job_bot_digest() from public, anon, authenticated;

select app._lock_tables();
select app.attach_audit();
-- by name: app._grant_server() would open functions that 0059 closed to the server
grant execute on function app.bot_menu(bigint, jsonb), app.bot_expect(bigint, text, jsonb), app.ch_tg_web_peek(text), app.bot_receipt(bigint), app.tg_note_out(bigint, text, bigint), app.tg_file_add(jsonb),
  app.tg_files_due(int), app.tg_file_gone(uuid), app.bot_case_reply(bigint, text, text), app.bot_track(bigint, uuid, bigint), app.job_bot_digest() to service_role;
update app.schema_marker set version = 69, applied_at = now();
