-- 0067: the cardholder account, faults found by the audit of 2026-12-24 (REQ-078).
--   Cases open for every tier; a lost card always ends; safety actions work before new terms are accepted; card notices
--   say who did it and come once; no new card while an account is restricted or paused; each points redemption is at
--   least the minimum; a concierge order paid from the balance uses only the points it needs and gets its invoice;
--   leaderboard prizes are prepared monthly, approved by an Admin and paid into the balance; deletion can be undone.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---------------------------------------------------------------- B1: a support case opens for every tier
select pg_temp.patch_fn('app._case_open(uuid,text,text,text,text,uuid,boolean,text)'::regprocedure,
  'select app._tier(tier) into v_tier from pb.cardholder where id = p_holder;',
  'select t.* into v_tier from pb.cardholder h cross join lateral app._tier(h.tier) t where h.id = p_holder;');

-- ---------------------------------------------------------------- B4: safety first, terms later
-- What a person may always do, also before they accept a new version of the terms. The web and the bot ask this one function.
create function app._safety_op(p_op text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_op in ('card_freeze', 'lost_freeze', 'lost_gone', 'not_me', 'fraud_no', 'fraud_ok', 'threeds', 'login_approve', 'login_deny', 'support_open', 'support_tx', 'support_send', 'case_reply', 'sessions_end')
$$;
revoke all on function app._safety_op(text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app.ch_do(uuid,text,jsonb)'::regprocedure, 'begin return app._holder_run(', 'begin perform set_config(''app.op'', p_op, true); return app._holder_run(');
select pg_temp.patch_fn('app._ch_live(uuid,boolean)'::regprocedure, 'if p_write and c.terms_accepted is distinct from',
  'if p_write and not coalesce(app._safety_op(current_setting(''app.op'', true)), false) and c.terms_accepted is distinct from');

-- ---------------------------------------------------------------- B3, B49: making and ending cards
select pg_temp.patch_fn('app._new_card(pb.cardholder,text,text,text,uuid)'::regprocedure, 'if p_kind <> ''physical'' then', 'if p_kind <> ''physical'' and p_replaces is null then');
select pg_temp.patch_fn('app._op_card_new(pb.cardholder,jsonb)'::regprocedure, '  k := app._new_card(',
  '  if c.restricted_case is not null then raise exception ''Your account is restricted, so no new card can be made yet. Open your case to see what happens next.'' using errcode = ''22023''; end if;
  if c.pause_until > now() then raise exception ''Your cards are paused. End the pause first, then make a new card.'' using errcode = ''22023''; end if;
  k := app._new_card(');
create or replace function app._op_lost_gone(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); v_why text := coalesce(nullif(p ->> 'reason', ''), 'lost'); v_new boolean := c.restricted_case is null;
begin
  if v_why not in ('lost', 'stolen', 'damaged') then raise exception 'Choose lost, stolen or damaged.' using errcode = '22023'; end if;
  if k.status <> 'terminated' then
    -- the card ends first, always; the replacement comes on top of the card count of the tier
    update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = v_why where id = k.id;
    perform app._icmd('term:' || k.id, 'terminate', c.id, k.id, jsonb_build_object('reason', case when v_why = 'stolen' then 'stolen' else 'lost' end));
    if v_new then perform app._new_card(c, 'virtual', 'Replacement', k.colour, k.id); end if;
    perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Card ' || app._card_label(k) || ' was ended as ' || v_why || case when v_new then '. A new virtual card is ready.' else '.' end), 'lost:' || k.id);
  end if;
  return jsonb_build_object('ok', true, 'say', '✅ The ' || v_why || ' card is ended for good' || case when v_new then ' and a new virtual card is ready' else '. A new card can be made once your case is decided' end || '. Check your recent payments and dispute any you do not know.',
    'recent', (select coalesce(jsonb_agg(app._tx_json(t) order by t.auth_at desc), '[]') from (select * from pb.card_tx where card_id = k.id and status in ('settled', 'pending') order by auth_at desc limit 10) t),
    'physical_usd', app._setting_num('card_physical_usd', 15));
end $$;
-- A card that becomes ready while the account is restricted or paused waits frozen, like the others.
create function app._card_wake() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare h pb.cardholder;
begin
  select * into h from pb.cardholder where id = new.cardholder_id;
  if h.restricted_case is not null or h.pause_until > now() then
    new.status := 'frozen'; new.frozen_by := case when h.restricted_case is not null then 'admin' else 'pause' end;
    perform app._icmd('freeze:' || new.id || ':wake', 'freeze', h.id, new.id, jsonb_build_object('reason', case when h.restricted_case is not null then 'admin' else 'user' end));
  end if;
  return new;
end $$;
revoke all on function app._card_wake() from public, anon, authenticated, service_role;
create trigger card_wake before update of status on pb.card for each row
  when (new.status = 'active' and old.status in ('pending_issue', 'pending_ship', 'shipped')) execute function app._card_wake();
alter table pb.decline_reason drop constraint decline_reason_action_check;
alter table pb.decline_reason add constraint decline_reason_action_check check (action in ('topup', 'unfreeze', 'limits', 'blocks', 'details', 'threeds', 'fraud', 'status', 'support', 'case', 'pause', 'allow'));
insert into pb.decline_reason (code, reason, fix, action) values
  ('account_restricted', 'Your account is restricted while we check it.', 'Open your case to see why and what happens next.', 'case'),
  ('account_paused', 'Your cards are paused.', 'End the pause in Cards, then try again.', 'pause');
select pg_temp.patch_fn('app._auth_check(pb.card,pb.cardholder,bigint,integer,text,text,text)'::regprocedure,
  '  if p_card.status <> ''active'' or p_holder.status <> ''active'' or p_holder.restricted_case is not null or (p_holder.pause_until is not null and p_holder.pause_until > now()) then return ''card_frozen''; end if;',
  '  if p_holder.restricted_case is not null then return ''account_restricted''; end if;
  if p_holder.pause_until > now() then return ''account_paused''; end if;
  if p_card.status <> ''active'' or p_holder.status <> ''active'' then return ''card_frozen''; end if;');
-- the issuer knows its own list of codes only: our two account codes reach it as a frozen card
select pg_temp.patch_fn('app.card_auth_decide(jsonb)'::regprocedure, 'return jsonb_build_object(''approve'', t.status <> ''declined'', ''decline_code'', t.decline_code, ''hold_id'', t.id);',
  'return jsonb_build_object(''approve'', t.status <> ''declined'', ''decline_code'', app._issuer_decline(t.decline_code), ''hold_id'', t.id);');
create function app._issuer_decline(p_code text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_code in ('account_restricted', 'account_paused') then 'card_frozen' else p_code end
$$;
revoke all on function app._issuer_decline(text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app.card_auth_decide(jsonb)'::regprocedure, 'return jsonb_build_object(''approve'', v_code is null, ''decline_code'', v_code, ''hold_id'', t.id);',
  'return jsonb_build_object(''approve'', v_code is null, ''decline_code'', app._issuer_decline(v_code), ''hold_id'', t.id);');
select pg_temp.patch_fn('app._notify_decline(pb.card_tx)'::regprocedure, '      when ''unfreeze'' then',
  '      when ''pause'' then ''[[{"t": "Open cards", "url": "/account/cards"}]]''::jsonb
      when ''case'' then ''[[{"t": "Open the case", "url": "/account/cases"}]]''::jsonb
      when ''unfreeze'' then');

-- ---------------------------------------------------------------- B45: decline help that leads somewhere
update pb.decline_reason set fix = 'Pay another way here. Support can tell you which kinds of shop work.' where code = 'mcc_blocked_program' and fix = 'See the list of supported shops on the fees page.';
update pb.decline_reason set fix = 'Ask support which billing ZIP code to type, then try again.', action = 'support' where code = 'avs_mismatch' and fix = 'Use the billing address shown in your card settings.';
update pb.decline_reason set fix = 'Try again and approve the check on your account page or in the bot.' where code = '3ds_failed' and fix = 'Try again and approve the check in the bot.';
update app.holder_op set web = true where op in ('fraud_ok', 'threeds');
select pg_temp.patch_fn('app._op_threeds(pb.cardholder,jsonb)'::regprocedure, 'If this was not you, tap /freeze.''', '''
    || case when app._via() = ''web'' then ''If this was not you, freeze the card in Cards.'' else ''If this was not you, tap /freeze.'' end');
-- B33: the web answers in web words
select pg_temp.patch_fn('app._op_not_me(pb.cardholder,jsonb)'::regprocedure, '''say'', ''🧊 Card frozen. When the payment settles you can dispute it for free from /tx. Get a new card with /newcard.''',
  '''say'', case when app._via() = ''web'' then ''🧊 Card frozen. When the payment settles you can dispute it for free on its page. Make a new card in Cards.''
    else ''🧊 Card frozen. When the payment settles you can dispute it for free from /tx. Get a new card with /newcard.'' end');

-- ---------------------------------------------------------------- B39: card notices in plain words, once
update pb.notice_kind set body = '{who} did this.', tg_body = '{icon} Card {card} is {status}. {who} did this.' where code = 'card_status';
update pb.notice_kind set body = 'Your points stay yours. You earn {earn} per dollar.' where code = 'tier_down';
update pb.notice_kind set body = 'You earn {earn} per dollar from now on.', tg_body = '🐷 You are {tier} now. You earn {earn} per dollar.' where code = 'tier_up';
select pg_temp.patch_fn('app._tier_set(uuid,text,text,text,text)'::regprocedure, '''rate'', trim_scale(t.points_per_usd)::text)',
  '''rate'', trim_scale(t.points_per_usd)::text, ''earn'', trim_scale(t.points_per_usd)::text || case when t.points_per_usd = 1 then '' point'' else '' points'' end)');
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('cards_status', false, 'card', '{count} cards are {status}', '{who} did this.', '/account/cards', '{icon} {count} cards are {status}. {who} did this.', true, true, true);
select pg_temp.patch_fn('app._set_frozen(pb.card,boolean,text)'::regprocedure, '  perform app._cev(k.cardholder_id, ''card_status''',
  '  if coalesce(current_setting(''app.cards_together'', true), '''') = ''on'' then return v; end if;   -- the caller sends one notice for all
  perform app._cev(k.cardholder_id, ''card_status''');
-- Freeze or wake several cards with one notice. Returns how many changed.
create function app._cards_set(p_holder uuid, p_frozen boolean, p_by text, p_card uuid default null) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ids uuid[]; k pb.card; n int;
begin
  select array_agg(id order by created_at) into v_ids from pb.card where cardholder_id = p_holder and (p_card is null or id = p_card)
     and case when p_frozen then status = 'active' else status = 'frozen' and frozen_by = 'pause' end;
  n := coalesce(cardinality(v_ids), 0);
  if n = 0 then return 0; end if;
  if n > 1 then perform set_config('app.cards_together', 'on', true); end if;
  for k in select * from pb.card where id = any (v_ids) order by created_at for update loop perform app._set_frozen(k, p_frozen, p_by); end loop;
  if n > 1 then
    perform set_config('app.cards_together', '', true);
    perform app._cev(p_holder, 'cards_status', jsonb_build_object('count', n, 'status', case when p_frozen then 'frozen' else 'active again' end, 'who', 'You', 'icon', case when p_frozen then '🧊' else '✅' end),
      'csts:' || p_holder || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  end if;
  return n;
end $$;
revoke all on function app._cards_set(uuid, boolean, text, uuid) from public, anon, authenticated, service_role;
create or replace function app._op_card_freeze(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int := app._cards_set(c.id, true, case when p ->> 'why' = 'lost' then 'lost' else 'user' end, nullif(p ->> 'card', '')::uuid);
begin
  return jsonb_build_object('ok', true, 'frozen', n, 'say', case when n = 0 then 'Nothing to freeze: no active card.' when n = 1 then '🧊 Card frozen. Payments stop now.' else '🧊 ' || n || ' cards frozen. Payments stop now.' end);
end $$;
create or replace function app._op_pause_set(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_days int := (p ->> 'days')::int;
begin
  if v_days is null or v_days < 1 or v_days > app._setting_num('card_pause_max_days', 90) then raise exception 'Pause for 1 to % days.', app._setting_num('card_pause_max_days', 90) using errcode = '22023'; end if;
  update pb.cardholder set pause_until = now() + make_interval(days => v_days) where id = c.id;
  perform app._cards_set(c.id, true, 'pause');
  return jsonb_build_object('ok', true, 'say', '🧊 Paused until ' || to_char((now() + make_interval(days => v_days)) at time zone 'America/Toronto', 'Mon DD') || '. Your cards wake up on their own then.');
end $$;
create or replace function app._pause_end(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder set pause_until = null where id = p_holder;
  perform app._cards_set(p_holder, false, 'user');
end $$;

-- ---------------------------------------------------------------- B51: days are Toronto days everywhere
select pg_temp.patch_fn('app._op_txs(pb.cardholder,jsonb)'::regprocedure, 't.auth_at >= (p ->> ''from'')::date)', 't.auth_at >= (p ->> ''from'')::date::timestamp at time zone ''America/Toronto'')');
select pg_temp.patch_fn('app._op_txs(pb.cardholder,jsonb)'::regprocedure, 't.auth_at < (p ->> ''to'')::date + 1)', 't.auth_at < ((p ->> ''to'')::date + 1)::timestamp at time zone ''America/Toronto'')');

-- ---------------------------------------------------------------- B55: every redemption is at least the minimum
select pg_temp.patch_fn('app._pts_ready(pb.cardholder,integer)'::regprocedure, '  if p_pts > v then return',
  '  if p_pts < v_min then return ''Each redemption is at least '' || to_char(v_min, ''FM999,999,990'') || '' points.''; end if;
  if p_pts > v then return');

-- B43: a concierge order from the balance, points at the concierge rate, or both. It closes the same way as an order
-- paid on chain: the invoice and the partner commission follow, and it is refused once a transfer was already seen.
create or replace function app._op_concierge_pay(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v_total bigint; v_pts int := coalesce(nullif(p ->> 'points', '')::int, 0); v_pv bigint := 0; v_cash bigint; v_need int; e text; v_red uuid;
  v_x numeric := app._setting_num('card_concierge_multiplier', 1.25); v_min int := app._setting_num('card_points_min_redeem', 2000)::int; v_title text;
begin
  select * into r from pb.concierge_request where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id for update;
  if r.id is null then raise exception 'That request was not found.' using errcode = 'P0002'; end if;
  if r.status <> 'quoted' or r.expires_at < now() then raise exception 'This quote is not open. Ask for a new one.' using errcode = '22023'; end if;
  if r.token not in ('USDT', 'USDC', 'DAI', 'PYUSD') then raise exception 'This quote is in %, so it is paid on chain only.', r.token using errcode = '22023'; end if;
  if exists (select 1 from pb.payment where request_id = r.id) then raise exception 'We already see a transfer for this order. Wait for it to confirm.' using errcode = '22023'; end if;
  v_total := round(r.amount * 100)::bigint; v_title := (select title from pb.offer where id = r.offer_id);
  if v_pts > 0 then
    -- never more points than the order needs
    v_need := ceil(v_total / (app._setting_num('card_point_value_cents', 0.5) * v_x))::int;
    if v_need < v_min then raise exception 'This order is worth fewer than % points, the least for one redemption. Pay it from your balance.', to_char(v_min, 'FM999,999,990') using errcode = '22023'; end if;
    v_pts := least(v_pts, v_need);
    e := app._pts_ready(c, v_pts);
    if e is not null then raise exception '%', e using errcode = '22023'; end if;
    v_pv := least(app._pts_value(v_pts, v_x), v_total);
  end if;
  v_cash := v_total - v_pv;
  if coalesce((p ->> 'preview')::boolean, false) then
    return jsonb_build_object('ok', true, 'preview', true, 'total_cents', v_total, 'points', v_pts, 'points_cents', v_pv, 'cash_cents', v_cash, 'say', 'Pay ' || app._usd(v_total) || ': ' || app._usd(v_cash) || ' from your balance' || case when v_pv > 0 then ' and ' || to_char(v_pts, 'FM999,999,990') || ' points (' || app._usd(v_pv) || ')' else '' end || '?');
  end if;
  e := app._pin_gate(c, p, 'concierge', v_total);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if app._bal_lock(c.id) < v_cash then raise exception 'Your balance is %. Top up % first.', app._usd(app._bal(c.id)), app._usd(v_cash - app._bal(c.id)) using errcode = '22023'; end if;
  if v_cash > 0 then perform app._post('cg:' || r.id, 'concierge_paid', c.id, 'concierge_request', r.id::text, 'Concierge order',
      jsonb_build_array(jsonb_build_object('k', 'holder', 'h', c.id, 'c', -v_cash), jsonb_build_object('k', 'concierge', 'c', v_cash))); 
    perform app._icmd('debit:cg:' || r.id, 'debit', c.id, null, jsonb_build_object('cents', v_cash, 'memo', 'Concierge order')); end if;
  if v_pv > 0 then
    insert into pb.redemption (cardholder_id, kind, points, value_cents, ref_id) values (c.id, 'concierge', v_pts, v_pv, r.id::text) returning id into v_red;
    insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values (c.id, -v_pts, 'redeem', 'redemption', v_red::text);
  end if;
  update pb.concierge_request set status = 'paid', paid_at = now(), paid_from = case when v_pv = 0 then 'balance' when v_cash = 0 then 'points' else 'mixed' end, paid_cents = v_cash, paid_points = nullif(v_pts, 0) where id = r.id;
  perform app._invoice_issue(r.id);
  perform app._referral_order(r.id);
  perform app._log('concierge_paid', 'A concierge order was paid', '/admin/concierge');
  perform app._cev(c.id, 'concierge_paid', jsonb_build_object('offer', v_title), 'cgpaid:' || r.id);
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'say', '✅ Paid ' || app._usd(v_total) || '. We are on it.');
end $$;

-- ---------------------------------------------------------------- B46: deletion asks twice and can be undone
create function app._op_delete_request(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if lower(btrim(coalesce(p ->> 'confirm', ''))) <> 'delete' then raise exception 'Type delete to ask for it.' using errcode = '22023'; end if;
  update pb.cardholder set deletion_requested_at = coalesce(deletion_requested_at, now()) where id = c.id;
  perform app._todo('Account deletion requested', '/staff/cardholders/' || c.id, 'privacy', 'delete:' || c.id);
  return jsonb_build_object('ok', true, 'say', 'Asked. A person checks open money and cases first, then closes the account. You can cancel until then.');
end $$;
create function app._op_delete_cancel(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if c.deletion_requested_at is null then return jsonb_build_object('ok', true, 'say', 'Nothing to cancel. Your account stays open.'); end if;
  update pb.cardholder set deletion_requested_at = null where id = c.id;
  perform app._todo_close('delete:' || c.id);
  return jsonb_build_object('ok', true, 'say', 'Cancelled. Your account stays open.');
end $$;
insert into app.holder_op (op, fn, kind, web, bot) values ('delete_request', '_op_delete_request', 'write', true, false), ('delete_cancel', '_op_delete_cancel', 'write', true, false);

-- ---------------------------------------------------------------- B42: leaderboard prizes
insert into pb.setting (key, value, label, grp, kind) values
  ('card_leaderboard_prizes_usd', '"799,250,250,250,250"', 'Leaderboard prizes in dollars for places 1, 2, 3 and so on (empty: no prizes)', 'card referral', 'text');
create table pb.leaderboard_prize (
  id uuid primary key default gen_random_uuid(), month date not null check (extract(day from month) = 1), cardholder_id uuid not null references pb.cardholder on delete cascade,
  place int not null check (place between 1 and 100), name text not null check (length(name) between 1 and 40), active int not null check (active >= 0), cents bigint not null check (cents > 0),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'declined', 'paid')), flag text check (length(flag) <= 300),
  decided_by uuid references pb.staff, decided_at timestamptz, paid_at timestamptz, created_at timestamptz not null default now(), unique (month, place), unique (month, cardholder_id)
);
alter table pb.leaderboard_prize enable row level security;
create index leaderboard_prize_holder on pb.leaderboard_prize (cardholder_id);
create index leaderboard_prize_staff on pb.leaderboard_prize (decided_by);
insert into app.audit_tables (table_name) values ('leaderboard_prize');
create function app._lb_prizes() returns bigint[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg((btrim(x)::numeric * 100)::bigint order by n), '{}') from regexp_split_to_table(app._setting_text('card_leaderboard_prizes_usd', ''), ',') with ordinality t (x, n) where btrim(x) ~ '^[0-9]{1,5}(\.[0-9]{1,2})?$' and btrim(x)::numeric > 0
$$;
-- The promise people read is made from the setting, so the words and the money cannot differ.
create function app._lb_prize_text() returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with p as (select c cents, n from unnest(app._lb_prizes()) with ordinality u (c, n)), g as (select cents, min(n) a, max(n) b from p group by cents)
  select case when count(*) = 0 then 'Points for the board, no cash prizes this month.'
    else 'Prizes this month: ' || string_agg(case when a = b then 'place ' || a else 'places ' || a || ' to ' || b end || ' ' || app._usd(cents), ', ' order by a) || '. After the month ends a person checks the list, then the money goes to the card balance.' end from g
$$;
select pg_temp.patch_fn('app._op_leaderboard(pb.cardholder,jsonb)'::regprocedure, '''Number 1 gets a free Vault upgrade while numbered cards last; numbers 2 to 5 get 50,000 points.''',
  'app._lb_prize_text(), ''won'', (select coalesce(jsonb_agg(jsonb_build_object(''month'', to_char(z.month, ''FMMonth YYYY''), ''place'', z.place, ''cents'', z.cents, ''status'', z.status) order by z.month desc), ''[]'') from pb.leaderboard_prize z where z.cardholder_id = c.id)');
-- Once a month: last month's places become a list that waits for an Admin; approved ones are paid by the next run.
create function app._lb_prize_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_month date := (date_trunc('month', now() at time zone 'America/Toronto') - interval '1 month')::date; v_key text := to_char(v_month, 'YYYY-MM'); v_prizes bigint[]; r pb.leaderboard_prize; n int := 0; v_paid int := 0;
begin
  if not exists (select 1 from pb.reminder where kind = 'lb_prizes' and key = v_key) then
    insert into pb.reminder (kind, key) values ('lb_prizes', v_key);
    v_prizes := app._lb_prizes();
    insert into pb.leaderboard_prize (month, cardholder_id, place, name, active, cents, flag)
    select v_month, (x ->> 'id')::uuid, (x ->> 'rank')::int, x ->> 'name', (x ->> 'active')::int, v_prizes[(x ->> 'rank')::int],
           (select left('Check: ' || count(*) || ' of the friends share signals with this account (' || string_agg(distinct m.s, ', ') || ')', 300) from (select app._self_ref_match((x ->> 'id')::uuid, f.id) s from pb.cardholder f where f.referred_by = (x ->> 'id')::uuid) m where m.s is not null having count(*) > 0)
      from jsonb_array_elements(app._leaderboard(v_month::timestamp at time zone 'America/Toronto')) x where (x ->> 'rank')::int <= cardinality(v_prizes);
    get diagnostics n = row_count;
    if n > 0 then perform app._staff_alert('Approve the leaderboard prizes for ' || to_char(v_month, 'FMMonth YYYY'), n || case when n = 1 then ' prize waits' else ' prizes wait' end || '. Nothing is paid until an Admin approves.', '/admin/cards?view=leaderboard', 'lbprize:' || v_key, 'admins'); end if;
  end if;
  for r in select z.* from pb.leaderboard_prize z join pb.cardholder h on h.id = z.cardholder_id where z.status = 'approved' and h.status = 'active' order by z.month, z.place for update of z skip locked loop
    perform app._post('lbp:' || r.id, 'leaderboard_prize', r.cardholder_id, 'leaderboard_prize', r.id::text, 'Leaderboard prize, ' || to_char(r.month, 'FMMonth YYYY'),
      jsonb_build_array(jsonb_build_object('k', 'referrals', 'c', -r.cents), jsonb_build_object('k', 'holder', 'h', r.cardholder_id, 'c', r.cents)), r.decided_by);
    perform app._icmd('credit:lbp:' || r.id, 'credit', r.cardholder_id, null, jsonb_build_object('cents', r.cents, 'memo', 'Leaderboard prize'));
    update pb.leaderboard_prize set status = 'paid', paid_at = now() where id = r.id;
    perform app._cev(r.cardholder_id, 'leaderboard_prize', jsonb_build_object('amount', app._usd(r.cents), 'place', r.place, 'month', to_char(r.month, 'FMMonth YYYY'), 'balance', app._usd(app._bal(r.cardholder_id))), 'lbp:' || r.id);
    v_paid := v_paid + 1;
  end loop;
  return jsonb_build_object('prepared', n, 'paid', v_paid);
end $$;
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('leaderboard_prize', false, 'rewards', 'You won {amount}', 'Place {place} on the {month} leaderboard. The prize is on your card. Balance {balance}.', '/account/referral', '🐷 Place {place} on the {month} leaderboard: {amount} is on your card. Balance {balance}.', true, true, true);
create function app._adm_card_prizes(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('text', app._lb_prize_text(), 'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'month', to_char(z.month, 'YYYY-MM'), 'place', z.place, 'name', z.name, 'active', z.active, 'cents', z.cents, 'status', z.status,
    'flag', z.flag, 'holder', z.cardholder_id, 'by', (select name from pb.staff where id = z.decided_by), 'decided_at', z.decided_at, 'paid_at', z.paid_at) order by z.month desc, z.place), '[]')
    from (select * from pb.leaderboard_prize order by month desc, place limit 100) z))
$$;
create function app._adm_card_prize_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.leaderboard_prize; v_ok boolean := (p ->> 'approve')::boolean;
begin
  if v_ok is null then raise exception 'Choose approve or decline.' using errcode = '22023'; end if;
  select * into r from pb.leaderboard_prize where id = nullif(p ->> 'id', '')::uuid for update;
  if r.id is null then raise exception 'That prize was not found.' using errcode = 'P0002'; end if;
  if r.status <> 'waiting' then raise exception 'This prize is already decided.' using errcode = '22023'; end if;
  update pb.leaderboard_prize set status = case when v_ok then 'approved' else 'declined' end, decided_by = p_staff, decided_at = now() where id = r.id;
  if not exists (select 1 from pb.leaderboard_prize where month = r.month and status = 'waiting') then perform app._todo_close('lbprize:' || to_char(r.month, 'YYYY-MM')); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function app._lb_prizes(), app._lb_prize_text(), app._lb_prize_tick(), app._adm_card_prizes(uuid, jsonb), app._adm_card_prize_decide(uuid, jsonb), app._op_delete_request(pb.cardholder, jsonb), app._op_delete_cancel(pb.cardholder, jsonb)
  from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('admin_read', 'card_prizes', '_adm_card_prizes'), ('admin_do', 'card_prize_decide', '_adm_card_prize_decide');
select pg_temp.patch_fn('app.card_tick()'::regprocedure, '  delete from pb.web_confirm where expires_at < now() - interval ''1 day'';',
  '  delete from pb.web_confirm where expires_at < now() - interval ''1 day'';
  v_ref := v_ref || jsonb_build_object(''prizes'', app._lb_prize_tick());');

select app._lock_tables();
select app.attach_audit();
update app.schema_marker set version = 67, applied_at = now();
