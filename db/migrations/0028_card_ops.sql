-- 0028 what a cardholder does (CARD_SPEC 3.1 to 3.9, 3.12, 3.13): card controls, the lost-card flow, holiday pause,
-- the spending PIN and recovery codes, rewards and redemptions, tiers and the numbered Vault cards, referral earnings,
-- disputes, concierge payments from the balance, and the reads behind every screen. New code: no CarmaCars row covers it.
--
-- One registry (app.holder_op) lists every operation, which surface may call it (web, bot) and whether it writes. The
-- web calls app.ch_get / app.ch_do with the session; the bot calls app.bot_get / app.bot_do with the Telegram user id.
-- The PIN is checked here (bcrypt through pgcrypto), only on the web: the bot never takes a PIN, it hands out a one-time
-- web link instead (app.web_confirm). Owner decisions (2026-11-20): points are never cashed out; each redemption has its
-- own value (statement 1x, concierge 1.25x, merch its own rate); points unlock at a minimum balance (2,000); no
-- provisional credit in a dispute; referral earnings are paid into the referrer's card balance within 2 weeks.

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_dispute_days', '120', 'Days after a purchase settles to open a dispute', 'card disputes', 'number', true),
  ('card_physical_usd', '15', 'Price of a physical replacement card (USD)', 'card tiers', 'number', true),
  ('card_address_purge_days', '90', 'Days after delivery that a shipping address is deleted', 'card security', 'number', false),
  ('card_referral_active_usd', '100', 'Settled spend before a referred person counts as active (USD)', 'card referral', 'number', true),
  ('card_referral_burst', '10', 'Referrals in one day that start a review', 'card referral', 'number', false),
  ('card_money_ops_per_10min', '5', 'Money actions one person may make in 10 minutes', 'card security', 'number', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ tables
create table pb.step_up (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade,
  purpose text not null check (purpose ~ '^[a-z_]{2,30}$'), ok boolean not null, via text not null check (via in ('web', 'bot')), at timestamptz not null default now()
);
create index step_up_holder on pb.step_up (cardholder_id, at desc);
create table pb.web_confirm (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder on delete cascade,
  op text not null, payload jsonb not null default '{}', expires_at timestamptz not null, used_at timestamptz, created_at timestamptz not null default now()
);
create index web_confirm_holder on pb.web_confirm (cardholder_id);
create table pb.recovery_code (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder on delete cascade,
  created_at timestamptz not null default now(), used_at timestamptz
);
create index recovery_code_holder on pb.recovery_code (cardholder_id);
create table pb.redemption (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade,
  kind text not null check (kind in ('statement_credit', 'concierge', 'merch')), points int not null check (points > 0), value_cents bigint not null check (value_cents >= 0),
  status text not null default 'done' check (status in ('done', 'undone', 'requested', 'fulfilled', 'cancelled')), undo_until timestamptz, ref_id text check (length(ref_id) <= 80),
  item text check (length(item) <= 120), created_at timestamptz not null default now()
);
create index redemption_holder on pb.redemption (cardholder_id, created_at desc);
create table pb.referral_earning (
  id bigint generated always as identity primary key, referrer_id uuid not null references pb.cardholder on delete cascade, referred_id uuid not null references pb.cardholder on delete cascade,
  tx_id uuid not null unique references pb.card_tx on delete cascade, spend_cents bigint not null, bps int not null, cents bigint not null check (cents >= 0),
  pay_after timestamptz not null, due_at timestamptz not null, status text not null default 'pending' check (status in ('pending', 'held', 'paid', 'void')),
  paid_at timestamptz, alerted_at timestamptz, note text check (length(note) <= 200), created_at timestamptz not null default now()
);
create index referral_earning_referrer on pb.referral_earning (referrer_id, created_at desc);
create index referral_earning_referred on pb.referral_earning (referred_id);
create index referral_earning_due on pb.referral_earning (due_at) where status in ('pending', 'held');
create table pb.dispute (
  id uuid primary key default gen_random_uuid(), number bigint generated always as identity unique, cardholder_id uuid not null references pb.cardholder on delete cascade,
  tx_id uuid not null references pb.card_tx on delete cascade, reason text not null check (reason in ('not_me', 'not_received', 'not_as_described', 'double_charge', 'wrong_amount', 'cancelled_subscription')),
  details text not null default '' check (length(details) <= 4000), amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'submitted' check (status in ('submitted', 'sent', 'merchant_response', 'won', 'lost', 'withdrawn')),
  issuer_dispute_id text unique check (length(issuer_dispute_id) <= 80), deadline_at timestamptz not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index dispute_holder on pb.dispute (cardholder_id, created_at desc);
create unique index dispute_one_open on pb.dispute (tx_id) where status in ('submitted', 'sent', 'merchant_response');
create table pb.dispute_event (
  id bigint generated always as identity primary key, dispute_id uuid not null references pb.dispute on delete cascade,
  status text not null, note text not null check (length(note) between 2 and 400), at timestamptz not null default now()
);
create index dispute_event_dispute on pb.dispute_event (dispute_id, at);
-- a physical card's delivery; the address is sealed by the server (AES-256-GCM) and deleted 90 days after delivery
create table pb.card_shipment (
  id uuid primary key default gen_random_uuid(), card_id uuid not null unique references pb.card on delete cascade,
  address_enc text check (address_enc ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'), status text not null default 'ordered' check (status in ('ordered', 'engraving', 'shipped', 'delivered')),
  tracking text check (length(tracking) <= 80), delivered_at timestamptz, purge_at timestamptz, created_at timestamptz not null default now()
);
insert into app.audit_tables values ('dispute'), ('redemption');

-- ------------------------------------------------------------------------------------------------ the PIN
create function app._via() returns text language sql stable set search_path = pg_catalog, public, pg_temp as $$ select coalesce(nullif(current_setting('app.via', true), ''), 'web') $$;
-- null: go on. Text: the refusal to show (a wrong try is counted and kept). Raises PB401 when the PIN must be asked
-- for: on the web the screen asks for it, in the bot the person gets a one-time web link.
create function app._pin_gate(c pb.cardholder, p jsonb, p_purpose text, p_cents bigint default null) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_tries int := app._setting_num('card_pin_tries', 3)::int; v_left int;
begin
  if p_cents is not null and p_cents <= app._setting_num('card_step_up_usd', 500) * 100 then return null; end if;
  if app._via() <> 'web' then raise exception 'This needs your PIN on the PiggyBank website.' using errcode = 'PB401'; end if;
  if c.pin_hash is null then return 'Set your 6-digit PIN in Settings first.'; end if;
  if c.pin_locked_until > now() then return 'Your PIN is locked after wrong tries. Try again after ' || to_char(c.pin_locked_until at time zone 'America/Toronto', 'HH24:MI') || ' (Toronto time).'; end if;
  if coalesce(p ->> 'pin', '') = '' then raise exception 'Enter your PIN to continue.' using errcode = 'PB401'; end if;
  if (p ->> 'pin') ~ '^[0-9]{6}$' and public.crypt(p ->> 'pin', c.pin_hash) = c.pin_hash then
    update pb.cardholder set pin_fails = 0 where id = c.id;
    insert into pb.step_up (cardholder_id, purpose, ok, via) values (c.id, p_purpose, true, 'web');
    return null;
  end if;
  insert into pb.step_up (cardholder_id, purpose, ok, via) values (c.id, p_purpose, false, 'web');
  update pb.cardholder set pin_fails = pin_fails + 1, pin_locked_until = case when pin_fails + 1 >= v_tries then now() + make_interval(mins => app._setting_num('card_pin_lock_min', 15)::int) end where id = c.id;
  v_left := v_tries - c.pin_fails - 1;
  if v_left <= 0 then
    update pb.cardholder set pin_fails = 0 where id = c.id;
    perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Your PIN was entered wrong ' || v_tries || ' times, so it is locked for ' || app._setting_num('card_pin_lock_min', 15) || ' minutes.'), 'pinlock:' || c.id || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
    return 'Wrong PIN. It is locked for ' || app._setting_num('card_pin_lock_min', 15) || ' minutes.';
  end if;
  return 'Wrong PIN. ' || v_left || case when v_left = 1 then ' try' else ' tries' end || ' left.';
end $$;
create function app._weak_pin(p text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p !~ '^[0-9]{6}$' or p ~ '^(.)\1{5}$' or p in ('123456', '654321', '012345', '543210', '123123', '121212', '112233', '000001', '111222', '159753')
$$;

-- ------------------------------------------------------------------------------------------------ tiers
create function app._spend_90d(p_holder uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = p_holder and kind in ('purchase', 'atm') and status = 'settled' and settled_at > now() - interval '90 days'
$$;
-- The tier the last 90 days of spend earn (Vault also needs a numbered card free, or the person already holds one).
create function app._tier_by_spend(p_holder uuid) returns text language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s bigint := app._spend_90d(p_holder); v pb.card_tier := app._tier('vault'); t pb.card_tier := app._tier('truffle');
begin
  if s >= v.qualify_spend_90d_cents and (exists (select 1 from pb.vault_unit where cardholder_id = p_holder) or exists (select 1 from pb.vault_unit where status = 'available')) then return 'vault'; end if;
  if s >= t.qualify_spend_90d_cents then return 'truffle'; end if;
  return 'piglet';
end $$;
create function app._tier_set(p_holder uuid, p_to text, p_reason text, p_source text, p_note text default null) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; t pb.card_tier := app._tier(p_to); u int;
begin
  select * into c from pb.cardholder where id = p_holder for update;
  if c.tier = p_to then return; end if;
  update pb.cardholder set tier = p_to, tier_source = p_source, tier_since = now(), tier_grace_until = null where id = p_holder;
  insert into pb.tier_change (cardholder_id, from_tier, to_tier, reason, note) values (p_holder, c.tier, p_to, p_reason, p_note);
  if p_to = 'vault' and not exists (select 1 from pb.vault_unit where cardholder_id = p_holder) then
    select number into u from pb.vault_unit where status = 'available' order by number limit 1 for update skip locked;
    if u is not null then update pb.vault_unit set cardholder_id = p_holder, status = 'reserved', reserved_at = now(), updated_at = now() where number = u; end if;
  end if;
  perform app._cev(p_holder, case when t.rank > (select rank from app._tier(c.tier)) then 'tier_up' else 'tier_down' end,
    jsonb_build_object('tier', t.name, 'rate', trim_scale(t.points_per_usd)::text), 'tier:' || p_holder || ':' || p_to || ':' || to_char(now(), 'YYYYMMDDHH24MISS'));
end $$;
-- After a purchase settles: upgrades apply at once; a referred person's spend earns their referrer money.
create or replace function app._after_spend(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_target text; r pb.cardholder; t pb.card_tier; v_cents bigint; v_day int;
begin
  select * into c from pb.cardholder where id = p_tx.cardholder_id;
  v_target := app._tier_by_spend(c.id);
  if (select rank from app._tier(v_target)) > (select rank from app._tier(c.tier)) then perform app._tier_set(c.id, v_target, 'spend', 'spend'); end if;
  if c.tier_grace_until is not null and (select rank from app._tier(v_target)) >= (select rank from app._tier(c.tier)) then update pb.cardholder set tier_grace_until = null where id = c.id; end if;
  -- the daily earn review: a review, never a block
  select coalesce(sum(pts), 0) into v_day from pb.points_lot where cardholder_id = c.id and source = 'spend' and state <> 'void' and created_at >= app._day_start();
  if v_day > app._setting_num('card_points_daily_review', 10000) then
    insert into pb.todo (title, url, source, dedupe) values ('Points review: high earning today', '/admin/cards?holder=' || c.id, 'card', 'earnday:' || c.id || ':' || to_char(now(), 'YYYYMMDD')) on conflict do nothing;
  end if;
  -- referral: active after the set spend; then every settled purchase earns the referrer their tier's share, in money
  if c.referred_by is null then return; end if;
  if c.referral_active_at is null and (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled') >= app._setting_num('card_referral_active_usd', 100) * 100 then
    update pb.cardholder set referral_active_at = now() where id = c.id returning * into c;
  end if;
  if c.referral_active_at is null or p_tx.kind <> 'purchase' then return; end if;
  select * into r from pb.cardholder where id = c.referred_by and status = 'active';
  if r.id is null then return; end if;
  t := app._tier(r.tier);
  v_cents := floor(p_tx.settled_cents * t.referral_bps / 10000.0)::bigint;
  if v_cents <= 0 then return; end if;
  insert into pb.referral_earning (referrer_id, referred_id, tx_id, spend_cents, bps, cents, pay_after, due_at)
  values (r.id, c.id, p_tx.id, p_tx.settled_cents, t.referral_bps, v_cents, now() + make_interval(days => app._setting_num('card_referral_pay_days', 7)::int),
          coalesce(p_tx.settled_at, now()) + make_interval(days => app._setting_num('card_referral_due_days', 14)::int)) on conflict (tx_id) do nothing;
end $$;
-- Pay what is due (net of refunds), and tell Finance about anything close to its due date that is not paid.
create function app._referral_pay() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.referral_earning; t pb.card_tx; v bigint; n int := 0; a int := 0;
begin
  for e in select * from pb.referral_earning where status = 'pending' and pay_after <= now() order by id for update skip locked loop
    select * into t from pb.card_tx where id = e.tx_id;
    v := floor(greatest(t.settled_cents - t.refunded_cents, 0) * e.bps / 10000.0)::bigint;
    if v <= 0 then update pb.referral_earning set status = 'void', note = 'Refunded' where id = e.id; continue; end if;
    perform app._post('ref:' || e.id, 'referral_paid', e.referrer_id, 'referral_earning', e.id::text, 'Referral earning',
      jsonb_build_array(jsonb_build_object('k', 'referrals', 'c', -v), jsonb_build_object('k', 'holder', 'h', e.referrer_id, 'c', v)));
    update pb.referral_earning set status = 'paid', paid_at = now(), cents = v where id = e.id;
    perform app._icmd('credit:ref:' || e.id, 'credit', e.referrer_id, null, jsonb_build_object('cents', v, 'memo', 'Referral earning'));
    n := n + 1;
  end loop;
  for e in select * from pb.referral_earning where status in ('pending', 'held') and alerted_at is null and due_at - make_interval(days => app._setting_num('card_referral_alert_days', 2)::int) <= now() loop
    insert into pb.todo (title, url, source, dedupe) values ('Finance: a referral earning of ' || app._usd(e.cents) || ' is due ' || to_char(e.due_at at time zone 'America/Toronto', 'Mon DD') || ' and not paid yet', '/admin/cards?view=referrals', 'finance', 'refdue:' || e.id) on conflict do nothing;
    update pb.referral_earning set alerted_at = now() where id = e.id; a := a + 1;
  end loop;
  -- every earning paid today is one notice per referrer
  return jsonb_build_object('paid', n, 'alerted', a);
end $$;
-- Buy a tier from the balance (the tier fee is a fee: paid by crypto, the 4% funding fee applies on the way in).
create or replace function app._tier_buy_from_balance(p_holder uuid, p_tier text, p_by text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; t pb.card_tier := app._tier(p_tier); v_bal bigint; u int;
begin
  select * into c from pb.cardholder where id = p_holder for update;
  if t.paid_price_cents is null then raise exception 'That tier cannot be bought.' using errcode = '22023'; end if;
  if (select rank from app._tier(c.tier)) >= t.rank and c.tier_source = 'paid' and c.tier_paid_until > now() then raise exception 'You already have this tier.' using errcode = '22023'; end if;
  if p_tier = 'vault' and not exists (select 1 from pb.vault_unit where cardholder_id = p_holder) and not exists (select 1 from pb.vault_unit where status = 'available') then
    raise exception 'All 100 Vault cards are taken. Join the waitlist on the tier page.' using errcode = '22023';
  end if;
  v_bal := app._bal_lock(p_holder);
  if v_bal < t.paid_price_cents then raise exception 'Your balance is %. % is needed. Top up first.', app._usd(v_bal), app._usd(t.paid_price_cents) using errcode = '22023'; end if;
  perform app._post('tier:' || p_holder || ':' || p_tier || ':' || to_char(now(), 'YYYYMMDDHH24MISS'), 'tier_bought', p_holder, 'tier', p_tier, t.name || ' upgrade',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', p_holder, 'c', -t.paid_price_cents), jsonb_build_object('k', 'tiers', 'c', t.paid_price_cents)));
  perform app._tier_set(p_holder, p_tier, 'paid', 'paid', 'Bought by ' || p_by);
  update pb.cardholder set tier_source = 'paid', tier = p_tier, tier_paid_until = greatest(coalesce(tier_paid_until, now()), now()) + make_interval(days => t.paid_term_days) where id = p_holder;
  select number into u from pb.vault_unit where cardholder_id = p_holder;
  return jsonb_build_object('ok', true, 'tier', t.name, 'paid', app._usd(t.paid_price_cents), 'vault_number', u, 'say', '🐷 You are ' || t.name || ' now. Paid ' || app._usd(t.paid_price_cents) || ' from your balance.');
end $$;
-- Nightly. Downgrades only at the quarterly review, with notice; paid terms never end early; points are never touched.
create function app._tier_review() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_target text; v_quarter boolean := extract(day from now() at time zone 'America/Toronto') = 1 and extract(month from now() at time zone 'America/Toronto')::int in (1, 4, 7, 10); n int := 0; v_t pb.card_tier;
begin
  update pb.cardholder set tier_source = 'spend' where tier_source = 'paid' and tier_paid_until < now();
  for c in select * from pb.cardholder where status = 'active' and tier <> 'piglet' loop
    v_target := app._tier_by_spend(c.id);
    if c.tier = 'vault' and v_target = 'piglet' then v_target := 'truffle'; end if;   -- a Vault card keeps Truffle earn
    if (select rank from app._tier(v_target)) >= (select rank from app._tier(c.tier)) or c.tier_source <> 'spend' then
      if c.tier_grace_until is not null then update pb.cardholder set tier_grace_until = null where id = c.id; end if;
      continue;
    end if;
    if c.tier_grace_until is null and v_quarter then
      update pb.cardholder set tier_grace_until = now() + make_interval(days => app._setting_num('card_downgrade_grace_days', 30)::int) where id = c.id;
      v_t := app._tier(c.tier);
      perform app._cev(c.id, 'tier_notice', jsonb_build_object('tier', v_t.name, 'next', (app._tier(v_target)).name, 'date', to_char(now() + make_interval(days => app._setting_num('card_downgrade_grace_days', 30)::int), 'Mon DD'),
        'needed', app._usd(greatest(v_t.qualify_spend_90d_cents - app._spend_90d(c.id), 0))), 'tiernotice:' || c.id || ':' || to_char(now(), 'YYYYMM'));
    elsif c.tier_grace_until is not null and c.tier_grace_until <= now() then
      perform app._tier_set(c.id, v_target, 'grace', 'spend'); n := n + 1;
    end if;
  end loop;
  return jsonb_build_object('downgraded', n);
end $$;

-- ------------------------------------------------------------------------------------------------ disputes
create or replace function app._dispute_event(p_tx pb.card_tx, p_type text, p_dispute text, p_amount bigint) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.dispute; v_status text; v_note text;
begin
  select * into d from pb.dispute where issuer_dispute_id = p_dispute or (issuer_dispute_id is null and tx_id = p_tx.id and status in ('submitted', 'sent', 'merchant_response')) order by created_at desc limit 1 for update;
  v_status := case p_type when 'chargeback.opened' then 'sent' when 'chargeback.representment' then 'merchant_response' when 'chargeback.won' then 'won' else 'lost' end;
  v_note := case v_status when 'sent' then 'Sent to the card network.' when 'merchant_response' then 'The merchant answered. The card network decides next.'
    when 'won' then app._usd(p_amount) || ' is back on your card.' else 'The card network decided for the merchant. The money stays with them.' end;
  if d.id is null then
    insert into pb.dispute (cardholder_id, tx_id, reason, amount_cents, status, issuer_dispute_id, deadline_at)
    values (p_tx.cardholder_id, p_tx.id, 'not_me', greatest(coalesce(p_amount, p_tx.settled_cents), 1), v_status, p_dispute, now()) returning * into d;
  else
    update pb.dispute set status = v_status, issuer_dispute_id = coalesce(issuer_dispute_id, p_dispute), updated_at = now() where id = d.id;
  end if;
  insert into pb.dispute_event (dispute_id, status, note) values (d.id, v_status, v_note);
  perform app._cev(p_tx.cardholder_id, 'dispute_update', jsonb_build_object('merchant', p_tx.merchant_name, 'amount', app._usd(d.amount_cents), 'status', replace(v_status, '_', ' '), 'detail', v_note), 'disp:' || d.id || ':' || v_status);
end $$;

-- ------------------------------------------------------------------------------------------------ helpers for operations
create function app._my_card(c pb.cardholder, p jsonb) returns pb.card language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card;
begin
  select * into k from pb.card where id = nullif(p ->> 'card', '')::uuid and cardholder_id = c.id for update;
  if k.id is null then raise exception 'That card was not found.' using errcode = 'P0002'; end if;
  return k;
end $$;
create function app._my_tx(c pb.cardholder, p jsonb) returns pb.card_tx language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx;
begin
  select * into t from pb.card_tx where id = nullif(coalesce(p ->> 'tx', p ->> 'id'), '')::uuid and cardholder_id = c.id;
  if t.id is null then raise exception 'That payment was not found.' using errcode = 'P0002'; end if;
  return t;
end $$;
create function app._card_json(k pb.card) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', k.id, 'kind', k.kind, 'design', k.design, 'colour', k.colour, 'nickname', k.nickname, 'last4', k.last4, 'label', app._card_label(k),
    'exp', case when k.exp_month is not null then lpad(k.exp_month::text, 2, '0') || '/' || right(k.exp_year::text, 2) end, 'status', k.status, 'frozen_by', k.frozen_by,
    'per_tx_usd', k.per_tx_cents / 100.0, 'daily_usd', k.daily_cents / 100.0, 'monthly_usd', k.monthly_cents / 100.0,
    'online', k.online, 'in_store', k.in_store, 'contactless', k.contactless, 'atm', k.atm, 'foreign', k.foreign_ok,
    'blocked_mccs', to_jsonb(k.blocked_mccs), 'blocked_merchants', to_jsonb(k.blocked_merchants), 'vault_number', k.vault_number, 'created_at', k.created_at,
    'spent_today', app._spent_since(k.id, app._day_start()), 'spent_month', app._spent_since(k.id, app._month_start()))
$$;
create function app._ctl_cmd(k pb.card) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._icmd('ctl:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'controls', k.cardholder_id, k.id, jsonb_build_object('online', k.online, 'in_store', k.in_store, 'contactless', k.contactless,
    'atm', k.atm, 'foreign', k.foreign_ok, 'blocked_mccs', to_jsonb(k.blocked_mccs), 'blocked_merchants', to_jsonb(k.blocked_merchants)));
end $$;
create function app._set_frozen(k pb.card, p_frozen boolean, p_by text) returns pb.card language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.card;
begin
  if p_frozen and k.status = 'active' then
    update pb.card set status = 'frozen', frozen_by = p_by where id = k.id returning * into v;
    perform app._icmd('freeze:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'freeze', k.cardholder_id, k.id, jsonb_build_object('reason', case when p_by in ('admin', 'system') then 'admin' else 'user' end));
  elsif not p_frozen and k.status = 'frozen' then
    update pb.card set status = 'active', frozen_by = null where id = k.id returning * into v;
    perform app._icmd('unfreeze:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'unfreeze', k.cardholder_id, k.id, '{}');
  else return k; end if;
  perform app._cev(k.cardholder_id, 'card_status', jsonb_build_object('card', app._card_label(v), 'status', case when p_frozen then 'frozen' else 'active again' end,
    'who', case p_by when 'admin' then 'PiggyBank' when 'system' then 'PiggyBank' when 'issuer' then 'The card issuer' else 'You' end, 'icon', case when p_frozen then '🧊' else '✅' end),
    'cst:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return v;
end $$;
create function app._new_card(c pb.cardholder, p_kind text, p_nickname text, p_colour text, p_replaces uuid default null) returns pb.card language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(c.tier); k pb.card; n int;
begin
  if p_kind = 'disposable' and not t.disposable then raise exception 'Single-use cards come with Truffle and Vault.' using errcode = '22023'; end if;
  if p_kind <> 'physical' then
    select count(*) into n from pb.card where cardholder_id = c.id and kind in ('virtual', 'disposable') and status <> 'terminated';
    if n >= t.virtual_max then raise exception '% includes % virtual cards. Delete one or move up a tier.', t.name, t.virtual_max using errcode = '22023'; end if;
  end if;
  if c.issuer_ref is null then perform app._icmd('ch:' || c.id, 'cardholder', c.id, null, jsonb_build_object('tier', c.tier)); end if;
  insert into pb.card (cardholder_id, kind, design, colour, nickname, replaces) values (c.id, p_kind, c.tier, coalesce(nullif(p_colour, ''), case c.tier when 'piglet' then 'pink' else 'black' end),
    left(coalesce(nullif(btrim(p_nickname), ''), case p_kind when 'disposable' then 'Single-use' when 'physical' then 'Physical' else 'Virtual' end), 30), p_replaces) returning * into k;
  perform app._icmd('issue:' || k.id, 'issue', c.id, k.id, jsonb_build_object('kind', p_kind, 'design', c.tier, 'tx', t.limit_tx_cents, 'day', t.limit_day_cents, 'month', t.limit_month_cents));
  return k;
end $$;
-- the account's first card, at sign-up (bot or web)
create function app._first_card(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder;
begin
  select * into c from pb.cardholder where id = p_holder;
  if not exists (select 1 from pb.card where cardholder_id = c.id) then perform app._new_card(c, 'virtual', 'Main card', null); end if;
end $$;
create function app._pts_value(p_pts bigint, p_mult numeric default 1) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select floor(p_pts * app._setting_num('card_point_value_cents', 0.5) * p_mult)::bigint
$$;
create function app._pts_ready(c pb.cardholder, p_pts int) returns text language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint := app._pts_available(c.id); v_min int := app._setting_num('card_points_min_redeem', 2000)::int;
begin
  if c.points_hold_reason is not null then return 'Your points are on review: ' || c.points_hold_reason; end if;
  if v < v_min then return 'Points unlock at ' || to_char(v_min, 'FM999,999,990') || '. You have ' || to_char(v, 'FM999,999,990') || '.'; end if;
  if p_pts is null or p_pts <= 0 then return 'Choose how many points to use.'; end if;
  if p_pts > v then return 'You have ' || to_char(v, 'FM999,999,990') || ' points to use.'; end if;
  return null;
end $$;
create function app._json_cents(p jsonb, p_key text) returns bigint language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when nullif(p ->> p_key, '') is null then null else round((p ->> p_key)::numeric * 100)::bigint end
$$;

-- ------------------------------------------------------------------------------------------------ reads
create function app._op_home(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(c.tier); n pb.card_tier; v_spend bigint := app._spend_90d(c.id); v_av bigint := app._pts_available(c.id);
begin
  select * into n from pb.card_tier x where x.rank = t.rank + 1 and x.effective_from <= now() order by x.version desc limit 1;
  return jsonb_build_object('balance_cents', app._bal(c.id), 'pending_cents', app._held(c.id), 'points_available', v_av, 'points_pending', app._pts_pending(c.id),
    'points_value_cents', app._pts_value(v_av), 'points_min', app._setting_num('card_points_min_redeem', 2000), 'tier', c.tier, 'tier_name', t.name, 'tier_rate', t.points_per_usd,
    'spend_90d_cents', v_spend, 'next_tier', n.key, 'next_tier_name', n.name, 'next_tier_cents', n.qualify_spend_90d_cents, 'grace_until', c.tier_grace_until,
    'cards', (select coalesce(jsonb_agg(app._card_json(k) order by k.created_at), '[]') from pb.card k where k.cardholder_id = c.id and k.status <> 'terminated'),
    'recent', (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]') from (select app._tx_json(t2) x from pb.card_tx t2 where t2.cardholder_id = c.id order by t2.auth_at desc limit 5) q),
    'open_cases', (select count(*) from pb.card_case where cardholder_id = c.id and status in ('open', 'waiting_on_you')), 'restricted', c.restricted_case is not null,
    'pause_until', c.pause_until, 'pin_set', c.pin_hash is not null, 'recovery_left', (select count(*) from pb.recovery_code where cardholder_id = c.id and used_at is null),
    'email', c.email, 'telegram', c.telegram_user_id is not null, 'low_balance_usd', c.low_balance_cents / 100.0, 'fee_bps', app._setting_num('card_fund_fee_bps', 400));
end $$;
create function app._tx_json(t pb.card_tx) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', t.id, 'at', t.auth_at, 'settled_at', t.settled_at, 'kind', t.kind, 'status', t.status, 'merchant', t.merchant_name, 'merchant_id', t.merchant_id, 'mcc', t.mcc,
    'category', app._mcc_cat(t.mcc), 'amount_cents', case when t.kind = 'refund' then t.amount_cents else -coalesce(t.settled_cents, t.amount_cents) end, 'currency', t.currency,
    'refunded_cents', t.refunded_cents, 'card', (select app._card_label(k) from pb.card k where k.id = t.card_id), 'card_id', t.card_id, 'country', t.country, 'channel', t.channel,
    'decline_code', t.decline_code, 'decline', case when t.decline_code is not null then app._decline_vars(t.decline_code, t.amount_cents - app._bal(t.cardholder_id)) end,
    'points', (select coalesce(sum(pts - clawed), 0) from pb.points_lot l where l.tx_id = t.id and l.source = 'spend' and l.state <> 'void'),
    'dispute', (select jsonb_build_object('id', d.id, 'status', d.status) from pb.dispute d where d.tx_id = t.id order by d.created_at desc limit 1),
    'dispute_until', case when t.status = 'settled' and t.kind = 'purchase' then t.settled_at + make_interval(days => app._setting_num('card_dispute_days', 120)::int) end)
$$;
create function app._op_cards(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('cards', (select coalesce(jsonb_agg(app._card_json(k) order by k.status = 'terminated', k.created_at desc), '[]') from pb.card k where k.cardholder_id = c.id and (k.status <> 'terminated' or k.terminated_at > now() - interval '30 days')),
    'tier', jsonb_build_object('name', t.name, 'virtual_max', t.virtual_max, 'disposable', t.disposable, 'tx_usd', t.limit_tx_cents / 100.0, 'day_usd', t.limit_day_cents / 100.0, 'month_usd', t.limit_month_cents / 100.0),
    'pause_until', c.pause_until, 'physical_usd', app._setting_num('card_physical_usd', 15))
  from app._tier(c.tier) t
$$;
-- p: {card, status, category, q, from, to, limit, offset}
create function app._op_txs(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with f as (select * from pb.card_tx t where t.cardholder_id = c.id
      and (nullif(p ->> 'card', '') is null or t.card_id = (p ->> 'card')::uuid) and (nullif(p ->> 'status', '') is null or t.status = p ->> 'status')
      and (nullif(p ->> 'category', '') is null or app._mcc_cat(t.mcc) = p ->> 'category') and (nullif(p ->> 'q', '') is null or t.merchant_name ilike '%' || replace(replace(p ->> 'q', '%', ''), '_', '') || '%')
      and (nullif(p ->> 'from', '') is null or t.auth_at >= (p ->> 'from')::date) and (nullif(p ->> 'to', '') is null or t.auth_at < (p ->> 'to')::date + 1))
  select jsonb_build_object('total', (select count(*) from f), 'rows', (select coalesce(jsonb_agg(app._tx_json(x) order by x.auth_at desc), '[]')
    from (select * from f order by auth_at desc limit least(greatest(coalesce((p ->> 'limit')::int, 50), 1), 500) offset greatest(coalesce((p ->> 'offset')::int, 0), 0)) x),
    'categories', (select coalesce(jsonb_agg(distinct app._mcc_cat(t.mcc)), '[]') from pb.card_tx t where t.cardholder_id = c.id))
$$;
create function app._op_tx(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._tx_json(app._my_tx(c, p))
$$;
-- This month by category, top merchants, the month before, recurring merchants, and the only fee anyone pays.
create function app._op_spend(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare m date := coalesce(nullif(p ->> 'month', '')::date, (now() at time zone 'America/Toronto')::date); v_from timestamptz; v_to timestamptz;
begin
  v_from := date_trunc('month', m)::timestamp at time zone 'America/Toronto'; v_to := (date_trunc('month', m) + interval '1 month')::timestamp at time zone 'America/Toronto';
  return jsonb_build_object('month', to_char(m, 'YYYY-MM'),
    'total_cents', (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to),
    'previous_cents', (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from - interval '1 month' and settled_at < v_from),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', cat, 'cents', s) order by s desc), '[]') from (select app._mcc_cat(mcc) cat, sum(settled_cents - refunded_cents) s from pb.card_tx
        where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to group by 1) q),
    'merchants', (select coalesce(jsonb_agg(jsonb_build_object('merchant', merchant_name, 'cents', s, 'count', n) order by s desc), '[]') from (select merchant_name, sum(settled_cents - refunded_cents) s, count(*) n from pb.card_tx
        where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to group by 1 order by 2 desc limit 5) q),
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('merchant', merchant_name, 'merchant_id', merchant_id, 'months', n, 'last_cents', last) order by merchant_name), '[]') from (
        select merchant_name, merchant_id, count(distinct date_trunc('month', settled_at)) n, (array_agg(settled_cents order by settled_at desc))[1] last from pb.card_tx
         where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at > now() - interval '100 days' and merchant_id is not null group by 1, 2 having count(distinct date_trunc('month', settled_at)) >= 2) q),
    'fees_year_cents', (select coalesce(sum(fee_cents), 0) from pb.fund_deposit where cardholder_id = c.id and status = 'credited' and credited_at >= date_trunc('year', now())));
end $$;
-- A month's statement: opening and closing balance, top-ups with fees, spend, refunds, points, and every line with the
-- balance after it. The server writes the PDF and the CSV from this.
create function app._op_statement(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare m date := coalesce(nullif(p ->> 'month', '')::date, (now() at time zone 'America/Toronto')::date); v_from timestamptz; v_to timestamptz; v_acct bigint;
begin
  v_from := date_trunc('month', m)::timestamp at time zone 'America/Toronto'; v_to := (date_trunc('month', m) + interval '1 month')::timestamp at time zone 'America/Toronto';
  select id into v_acct from pb.money_account where kind = 'holder' and cardholder_id = c.id;
  return jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'holder', coalesce(c.email, 'Telegram account'),
    'opening_cents', (select coalesce(sum(e.cents), 0) from pb.money_entry e join pb.money_txn x on x.id = e.txn_id where e.account_id = v_acct and x.at < v_from),
    'closing_cents', (select coalesce(sum(e.cents), 0) from pb.money_entry e join pb.money_txn x on x.id = e.txn_id where e.account_id = v_acct and x.at < v_to),
    'topups', (select coalesce(jsonb_agg(jsonb_build_object('at', d.credited_at, 'sent', trim_scale(d.amount)::text || ' ' || a.symbol, 'network', a.network_label, 'gross_cents', d.gross_cents, 'fee_cents', d.fee_cents, 'net_cents', d.net_cents) order by d.credited_at), '[]')
       from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.cardholder_id = c.id and d.status = 'credited' and d.credited_at >= v_from and d.credited_at < v_to and d.net_cents > 0),
    'points_earned', (select coalesce(sum(pts - clawed), 0) from pb.points_lot where cardholder_id = c.id and state <> 'void' and created_at >= v_from and created_at < v_to),
    'points_used', (select coalesce(-sum(delta), 0) from pb.points_move where cardholder_id = c.id and kind = 'redeem' and at >= v_from and at < v_to),
    'lines', (select coalesce(jsonb_agg(jsonb_build_object('at', l.at, 'memo', l.memo, 'kind', l.kind, 'cents', l.cents, 'balance_cents', l.run, 'tx', l.ref_id) order by l.id), '[]') from (
        select e.id, x.at, x.memo, x.kind, e.cents, x.ref_id, sum(e.cents) over (order by e.id) run from pb.money_entry e join pb.money_txn x on x.id = e.txn_id where e.account_id = v_acct) l
       where l.at >= v_from and l.at < v_to),
    'transactions', (select coalesce(jsonb_agg(app._tx_json(t) order by t.auth_at), '[]') from pb.card_tx t where t.cardholder_id = c.id and t.auth_at >= v_from and t.auth_at < v_to));
end $$;
create function app._op_rewards(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('available', app._pts_available(c.id), 'pending', app._pts_pending(c.id), 'value_cents', app._pts_value(app._pts_available(c.id)),
    'min', app._setting_num('card_points_min_redeem', 2000), 'point_cents', app._setting_num('card_point_value_cents', 0.5),
    'concierge_x', app._setting_num('card_concierge_multiplier', 1.25), 'merch_x', app._setting_num('card_merch_multiplier', 1), 'hold', c.points_hold_reason,
    'unlock_days', app._setting_num('card_points_unlock_days', 7), 'rate', (app._tier(c.tier)).points_per_usd,
    'lots', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'source', l.source, 'pts', l.pts - l.clawed, 'state', l.state, 'available_at', l.available_at, 'at', l.created_at,
        'merchant', (select merchant_name from pb.card_tx where id = l.tx_id)) order by l.created_at desc), '[]') from (select * from pb.points_lot where cardholder_id = c.id order by created_at desc limit 30) l),
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('delta', m.delta, 'kind', m.kind, 'at', m.at, 'note', m.note) order by m.at desc), '[]') from (select * from pb.points_move where cardholder_id = c.id order by at desc limit 30) m),
    'redemptions', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'points', r.points, 'value_cents', r.value_cents, 'status', r.status, 'undo_until', r.undo_until, 'at', r.created_at, 'item', r.item) order by r.created_at desc), '[]')
       from (select * from pb.redemption where cardholder_id = c.id order by created_at desc limit 20) r))
$$;
create function app._op_tier(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tier', c.tier, 'source', c.tier_source, 'since', c.tier_since, 'paid_until', c.tier_paid_until, 'grace_until', c.tier_grace_until, 'spend_90d_cents', app._spend_90d(c.id),
    'vault_left', (select count(*) from pb.vault_unit where status = 'available'), 'vault_free', (select coalesce(jsonb_agg(number order by number), '[]') from (select number from pb.vault_unit where status = 'available' order by number limit 100) q),
    'my_vault', (select jsonb_build_object('number', number, 'status', status) from pb.vault_unit where cardholder_id = c.id), 'balance_cents', app._bal(c.id), 'fee_bps', app._setting_num('card_fund_fee_bps', 400),
    'tiers', (select jsonb_agg(jsonb_build_object('key', t.key, 'name', t.name, 'rank', t.rank, 'design', t.design, 'rate', t.points_per_usd, 'cap', t.monthly_cap_pts, 'referral_bps', t.referral_bps,
        'day_usd', t.limit_day_cents / 100.0, 'month_usd', t.limit_month_cents / 100.0, 'qualify_cents', t.qualify_spend_90d_cents, 'price_cents', t.paid_price_cents, 'term_days', t.paid_term_days, 'one_time', t.paid_one_time,
        'virtual_max', t.virtual_max, 'disposable', t.disposable, 'support_hours', t.support_hours, 'perks', t.perks) order by t.rank)
      from (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc) t))
$$;
create function app._op_refer(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('code', c.referral_code, 'bps', (app._tier(c.tier)).referral_bps, 'active_usd', app._setting_num('card_referral_active_usd', 100),
    'invited', (select count(*) from pb.cardholder where referred_by = c.id), 'active', (select count(*) from pb.cardholder where referred_by = c.id and referral_active_at is not null),
    'month_cents', (select coalesce(sum(cents), 0) from pb.referral_earning where referrer_id = c.id and status <> 'void' and created_at >= app._month_start()),
    'lifetime_cents', (select coalesce(sum(cents), 0) from pb.referral_earning where referrer_id = c.id and status = 'paid'),
    'pending_cents', (select coalesce(sum(cents), 0) from pb.referral_earning where referrer_id = c.id and status in ('pending', 'held')),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('alias', 'Pig #' || lpad(((('x' || substr(md5(r.id::text), 1, 7))::bit(28)::int) % 10000)::text, 4, '0'), 'active', r.referral_active_at is not null,
        'earned_cents', (select coalesce(sum(cents), 0) from pb.referral_earning where referred_id = r.id and referrer_id = c.id and status <> 'void')) order by r.created_at desc), '[]')
       from (select * from pb.cardholder where referred_by = c.id order by created_at desc limit 50) r),
    'payouts', (select coalesce(jsonb_agg(jsonb_build_object('cents', e.cents, 'status', e.status, 'due_at', e.due_at, 'paid_at', e.paid_at) order by e.created_at desc), '[]')
       from (select * from pb.referral_earning where referrer_id = c.id order by created_at desc limit 20) e))
$$;
create function app._op_cases(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'number', app._case_no(k.number), 'type', k.type, 'reason', k.reason, 'restricted', k.restricted, 'needs', k.needs, 'status', k.status,
      'first_reply_due', k.first_reply_due, 'decision_due', k.decision_due, 'first_reply_at', k.first_reply_at, 'decision', k.decision, 'outcome', k.outcome, 'return_cents', k.return_cents,
      'return_status', k.return_status, 'created_at', k.created_at,
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('author', m.author, 'body', m.body, 'at', m.at, 'name', (select split_part(name, ' ', 1) from pb.staff where id = m.staff_id)) order by m.at), '[]') from pb.card_case_message m where m.case_id = k.id))
    order by k.created_at desc), '[]') from pb.card_case k where k.cardholder_id = c.id
$$;
create function app._op_disputes(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'reason', d.reason, 'status', d.status, 'amount_cents', d.amount_cents, 'deadline_at', d.deadline_at, 'created_at', d.created_at,
      'merchant', t.merchant_name, 'tx', t.id, 'events', (select coalesce(jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'at', e.at) order by e.at), '[]') from pb.dispute_event e where e.dispute_id = d.id))
    order by d.created_at desc), '[]') from pb.dispute d join pb.card_tx t on t.id = d.tx_id where d.cardholder_id = c.id
$$;
create function app._quote_json(q pb.fund_quote) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', q.id, 'asset', q.asset_id, 'symbol', a.symbol, 'network', a.network_label, 'mode', q.mode, 'purpose', q.purpose, 'send', trim_scale(q.send_amount), 'rate', trim_scale(q.rate),
    'rate_source', q.rate_source, 'gross_cents', q.gross_cents, 'fee_bps', q.fee_bps, 'fee_cents', q.fee_cents, 'net_cents', q.net_cents, 'expires_at', q.expires_at, 'status', case when q.status = 'open' and q.expires_at < now() then 'expired' else q.status end,
    'address', case when q.status = 'confirmed' then (select address from pb.deposit_address d where d.cardholder_id = q.cardholder_id and d.asset_id = q.asset_id) end, 'warning', 'Only send ' || a.symbol || ' on ' || a.network_label || '. Other networks mean lost funds.')
  from pb.funding_asset a where a.id = q.asset_id
$$;
create function app._op_funding(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('fee_bps', app._setting_num('card_fund_fee_bps', 400), 'lock_min', app._setting_num('card_quote_lock_min', 15),
    'assets', (select jsonb_agg(jsonb_build_object('id', a.id, 'symbol', a.symbol, 'network', a.network, 'network_label', a.network_label, 'decimals', a.decimals, 'min', trim_scale(a.min_deposit), 'confirmations', a.confirmations,
        'eta', a.eta, 'maintenance', a.maintenance, 'has_address', exists (select 1 from pb.deposit_address d where d.cardholder_id = c.id and d.asset_id = a.id)) order by a.sort) from pb.funding_asset a where a.enabled),
    'quotes', (select coalesce(jsonb_agg(app._quote_json(q) order by q.created_at desc), '[]') from (select * from pb.fund_quote where cardholder_id = c.id and status in ('open', 'confirmed') and created_at > now() - interval '1 day' order by created_at desc limit 5) q),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'asset', d.asset_id, 'symbol', a.symbol, 'network', a.network_label, 'amount', trim_scale(d.amount), 'confirmations', d.confirmations, 'needed', a.confirmations,
        'status', d.status, 'net_cents', d.net_cents, 'fee_cents', d.fee_cents, 'at', d.created_at, 'eta', a.eta) order by d.created_at desc), '[]')
       from (select * from pb.fund_deposit where cardholder_id = c.id order by created_at desc limit 10) d join pb.funding_asset a on a.id = d.asset_id))
$$;
create function app._op_quote(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._quote_json(q) from pb.fund_quote q where q.id = nullif(p ->> 'id', '')::uuid and q.cardholder_id = c.id
$$;
create function app._op_security(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('pin_set', c.pin_hash is not null, 'pin_locked_until', c.pin_locked_until, 'recovery_left', (select count(*) from pb.recovery_code where cardholder_id = c.id and used_at is null),
    'last_sign_in_at', c.last_sign_in_at, 'money_out_hold_until', c.money_out_hold_until, 'telegram', c.telegram_user_id is not null, 'email', c.email, 'low_balance_usd', c.low_balance_cents / 100.0,
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'created_at', s.created_at, 'last_seen_at', s.last_seen_at) order by s.last_seen_at desc), '[]') from pb.cardholder_session s
       where s.cardholder_id = c.id and s.revoked_at is null and s.expires_at > now() and s.view_as_staff is null),
    'reveals', (select coalesce(jsonb_agg(jsonb_build_object('ok', ok, 'at', at) order by at desc), '[]') from (select * from pb.step_up where cardholder_id = c.id and purpose = 'reveal' order by at desc limit 10) r))
$$;

-- ------------------------------------------------------------------------------------------------ card controls
create function app._op_card_freeze(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card; n int := 0;
begin
  for k in select * from pb.card where cardholder_id = c.id and status = 'active' and (nullif(p ->> 'card', '') is null or id = (p ->> 'card')::uuid) for update loop
    perform app._set_frozen(k, true, case when p ->> 'why' = 'lost' then 'lost' else 'user' end); n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'frozen', n, 'say', case when n = 0 then 'Nothing to freeze: no active card.' when n = 1 then '🧊 Card frozen. Payments stop now.' else '🧊 ' || n || ' cards frozen. Payments stop now.' end);
end $$;
create function app._op_card_unfreeze(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); e text;
begin
  if k.status <> 'frozen' then return jsonb_build_object('ok', true, 'say', 'This card is not frozen.'); end if;
  if k.frozen_by in ('admin', 'issuer', 'system') or c.restricted_case is not null then raise exception 'PiggyBank or the issuer froze this card. Open your case to see why and what happens next.' using errcode = '22023'; end if;
  if k.frozen_by = 'pause' then raise exception 'Your cards are paused. End the pause instead.' using errcode = '22023'; end if;
  e := app._pin_gate(c, p, 'unfreeze');
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  perform app._set_frozen(k, false, 'user');
  return jsonb_build_object('ok', true, 'say', '✅ Card unfrozen.');
end $$;
create function app._op_card_rename(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p);
begin
  update pb.card set nickname = left(coalesce(nullif(btrim(p ->> 'nickname'), ''), nickname), 30), colour = coalesce(nullif(p ->> 'colour', ''), colour) where id = k.id;
  return jsonb_build_object('ok', true, 'say', 'Saved.');
end $$;
-- Limits in USD; empty means the tier's limit. Raising any limit asks for the PIN; lowering does not.
create function app._op_card_limits(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); t pb.card_tier := app._tier(c.tier); v_tx bigint := app._json_cents(p, 'per_tx_usd'); v_d bigint := app._json_cents(p, 'daily_usd'); v_m bigint := app._json_cents(p, 'monthly_usd'); e text;
begin
  if v_tx > t.limit_tx_cents or v_d > t.limit_day_cents or v_m > t.limit_month_cents then raise exception '% limits are % a payment, % a day and % a month.', t.name, app._usd(t.limit_tx_cents), app._usd(t.limit_day_cents), app._usd(t.limit_month_cents) using errcode = '22023'; end if;
  if v_tx <= 0 or v_d <= 0 or v_m <= 0 then raise exception 'Limits are above zero, or empty for the tier limit.' using errcode = '22023'; end if;
  if coalesce(v_tx, t.limit_tx_cents) > coalesce(k.per_tx_cents, t.limit_tx_cents) or coalesce(v_d, t.limit_day_cents) > coalesce(k.daily_cents, t.limit_day_cents) or coalesce(v_m, t.limit_month_cents) > coalesce(k.monthly_cents, t.limit_month_cents) then
    e := app._pin_gate(c, p, 'limits');
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  end if;
  update pb.card set per_tx_cents = v_tx, daily_cents = v_d, monthly_cents = v_m where id = k.id returning * into k;
  perform app._icmd('lim:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'limits', c.id, k.id, jsonb_build_object('tx', coalesce(v_tx, t.limit_tx_cents), 'day', coalesce(v_d, t.limit_day_cents), 'month', coalesce(v_m, t.limit_month_cents)));
  return jsonb_build_object('ok', true, 'say', 'Limits saved.');
end $$;
-- p: {card, online, in_store, contactless, atm, foreign} (booleans; missing keeps), {preset, on} or {mcc, on}
create function app._op_card_controls(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); v_mccs int[];
begin
  v_mccs := case p ->> 'preset' when 'gambling' then array[7995, 7800, 7801, 7802] when 'adult' then array[5967, 7273, 7841] when 'crypto' then array[6051, 6211]
    when 'subscriptions' then array[5968, 4899, 5815, 5816, 5817, 5818] else case when p ? 'mcc' then array[(p ->> 'mcc')::int] end end;
  update pb.card set online = coalesce((p ->> 'online')::boolean, online), in_store = coalesce((p ->> 'in_store')::boolean, in_store), contactless = coalesce((p ->> 'contactless')::boolean, contactless),
         atm = coalesce((p ->> 'atm')::boolean, atm), foreign_ok = coalesce((p ->> 'foreign')::boolean, foreign_ok),
         blocked_mccs = case when v_mccs is null then blocked_mccs when coalesce((p ->> 'on')::boolean, true) then (select array_agg(distinct x order by x) from unnest(blocked_mccs || v_mccs) x)
                             else coalesce((select array_agg(x order by x) from unnest(blocked_mccs) x where x <> all (v_mccs)), '{}') end
   where id = k.id returning * into k;
  perform app._ctl_cmd(k);
  return jsonb_build_object('ok', true, 'say', 'Controls saved.', 'card', app._card_json(k));
end $$;
-- Block (or unblock) one merchant, by a payment or by its id. Undo is the unblock, offered for 10 minutes on screen.
create function app._op_merchant_block(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx; v_mid text := nullif(p ->> 'merchant_id', ''); k pb.card; v_on boolean := coalesce((p ->> 'on')::boolean, true); v_name text;
begin
  if p ? 'tx' then t := app._my_tx(c, p); v_mid := t.merchant_id; v_name := t.merchant_name; end if;
  if v_mid is null then raise exception 'This merchant cannot be told apart, so it cannot be blocked. Block its kind of shop instead.' using errcode = '22023'; end if;
  for k in update pb.card set blocked_merchants = case when v_on then (select array_agg(distinct x) from unnest(blocked_merchants || v_mid) x) else array_remove(blocked_merchants, v_mid) end
            where cardholder_id = c.id and status <> 'terminated' and (t.card_id is null or nullif(p ->> 'all', '') is not null or id = t.card_id) returning * loop
    perform app._ctl_cmd(k);
  end loop;
  return jsonb_build_object('ok', true, 'merchant_id', v_mid, 'say', case when v_on then '⛔ ' || coalesce(v_name, 'That merchant') || ' is blocked on your card.' else '✅ Unblocked.' end);
end $$;
create function app._op_card_new(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card;
begin
  if coalesce(p ->> 'kind', 'virtual') not in ('virtual', 'disposable') then raise exception 'Choose a virtual or a single-use card.' using errcode = '22023'; end if;
  k := app._new_card(c, coalesce(p ->> 'kind', 'virtual'), p ->> 'nickname', p ->> 'colour');
  return jsonb_build_object('ok', true, 'card', app._card_json(k), 'say', '✅ Your new ' || case k.kind when 'disposable' then 'single-use' else 'virtual' end || ' card is on its way. It shows up in Cards in a few seconds.');
end $$;
-- Ending a virtual card is type-to-confirm on screen: the word "terminate" has to come with it.
create function app._op_card_delete(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p);
begin
  if lower(coalesce(p ->> 'confirm', '')) <> 'terminate' then raise exception 'Type terminate to end this card.' using errcode = '22023'; end if;
  if k.kind = 'physical' then raise exception 'A physical card is ended through the lost card steps.' using errcode = '22023'; end if;
  if k.status = 'terminated' then return jsonb_build_object('ok', true, 'say', 'This card is already ended.'); end if;
  update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = 'closed' where id = k.id;
  perform app._icmd('term:' || k.id, 'terminate', c.id, k.id, jsonb_build_object('reason', 'closed'));
  return jsonb_build_object('ok', true, 'say', 'Card ' || app._card_label(k) || ' is ended.');
end $$;
-- Lost card: freeze now (no PIN), then found it (unfreeze, PIN) or it is gone (end it, a new virtual card at once,
-- the recent payments to check, and a physical replacement offered).
create function app._op_lost_gone(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); n pb.card;
begin
  if k.status <> 'terminated' then
    update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = coalesce(nullif(p ->> 'reason', ''), 'lost') where id = k.id;
    perform app._icmd('term:' || k.id, 'terminate', c.id, k.id, jsonb_build_object('reason', case when p ->> 'reason' = 'stolen' then 'stolen' else 'lost' end));
    n := app._new_card(c, 'virtual', 'Replacement', k.colour, k.id);
    perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Card ' || app._card_label(k) || ' was ended as lost. A new virtual card is ready.'), 'lost:' || k.id);
  end if;
  return jsonb_build_object('ok', true, 'say', '✅ The lost card is ended for good and a new virtual card is ready. Check your recent payments below and dispute any you do not know.',
    'recent', (select coalesce(jsonb_agg(app._tx_json(t) order by t.auth_at desc), '[]') from (select * from pb.card_tx where card_id = k.id and status in ('settled', 'pending') order by auth_at desc limit 10) t),
    'physical_usd', app._setting_num('card_physical_usd', 15));
end $$;
create function app._op_pause_set(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_days int := (p ->> 'days')::int; k pb.card;
begin
  if v_days is null or v_days < 1 or v_days > app._setting_num('card_pause_max_days', 90) then raise exception 'Pause for 1 to % days.', app._setting_num('card_pause_max_days', 90) using errcode = '22023'; end if;
  update pb.cardholder set pause_until = now() + make_interval(days => v_days) where id = c.id;
  for k in select * from pb.card where cardholder_id = c.id and status = 'active' for update loop perform app._set_frozen(k, true, 'pause'); end loop;
  return jsonb_build_object('ok', true, 'say', '🧊 Paused until ' || to_char(now() + make_interval(days => v_days), 'Mon DD') || '. Your cards wake up on their own then.');
end $$;
create function app._pause_end(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card;
begin
  update pb.cardholder set pause_until = null where id = p_holder;
  for k in select * from pb.card where cardholder_id = p_holder and status = 'frozen' and frozen_by = 'pause' for update loop perform app._set_frozen(k, false, 'user'); end loop;
end $$;
create function app._op_pause_end(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e text := app._pin_gate(c, p, 'unfreeze');
begin
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  perform app._pause_end(c.id);
  return jsonb_build_object('ok', true, 'say', '✅ Pause ended. Your cards work again.');
end $$;
create function app._op_low_balance(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint := app._json_cents(p, 'usd');
begin
  if v is null or v < 0 or v > 100000000 then raise exception 'Enter an amount in dollars (0 turns the alert off).' using errcode = '22023'; end if;
  update pb.cardholder set low_balance_cents = v, low_balance_sent_at = null where id = c.id;
  return jsonb_build_object('ok', true, 'say', case when v = 0 then 'Low balance alert off.' else 'We tell you when your balance goes under ' || app._usd(v) || '.' end);
end $$;
-- the spending PIN: set once with no PIN, changed with the old one
create function app._op_pin_set(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e text;
begin
  if app._via() <> 'web' then raise exception 'Set your PIN on the PiggyBank website, never in a chat.' using errcode = 'PB401'; end if;
  if app._weak_pin(coalesce(p ->> 'new_pin', '')) then raise exception 'Choose 6 digits that are not all the same or in a row.' using errcode = '22023'; end if;
  if c.pin_hash is not null then e := app._pin_gate(c, p, 'pin_change'); if e is not null then return jsonb_build_object('ok', false, 'error', e); end if; end if;
  update pb.cardholder set pin_hash = public.crypt(p ->> 'new_pin', public.gen_salt('bf', 8)), pin_set_at = now(), pin_fails = 0, pin_locked_until = null where id = c.id;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', case when c.pin_hash is null then 'Your spending PIN is set.' else 'Your spending PIN was changed.' end), 'pin:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true, 'say', 'PIN saved.');
end $$;
-- Ten one-time recovery codes, shown once; only their hashes are kept. New codes replace the old ones.
create function app._op_recovery_new(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e text; v text[] := '{}'; x text; i int;
begin
  if c.pin_hash is not null then e := app._pin_gate(c, p, 'recovery'); if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  elsif app._via() <> 'web' then raise exception 'Recovery codes are shown on the PiggyBank website only.' using errcode = 'PB401'; end if;
  delete from pb.recovery_code where cardholder_id = c.id;
  for i in 1..10 loop
    x := substr(encode(gen_random_bytes(8), 'hex'), 1, 5) || '-' || substr(encode(gen_random_bytes(8), 'hex'), 1, 5);
    insert into pb.recovery_code (code_hash, cardholder_id) values (encode(public.digest(x, 'sha256'), 'hex'), c.id);
    v := v || x;
  end loop;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'New recovery codes were made. The old ones no longer work.'), 'rec:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true, 'codes', to_jsonb(v));
end $$;
create function app._op_sessions_end(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null and view_as_staff is null and id::text <> coalesce(current_setting('app.holder_sid', true), '');
  get diagnostics n = row_count;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'You signed out ' || n || ' other web sessions.'), 'sess:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true, 'say', 'Signed out everywhere else (' || n || ').');
end $$;
-- Card details: the PIN, the rate limit, then the issuer's own secure view (the number never comes here). The server
-- asks the issuer for a display session once this returns ok, and the bot gets a "revealed" alert.
create function app._op_reveal(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); e text;
begin
  if k.status not in ('active', 'frozen') or k.issuer_card_id is null then raise exception 'This card has no details to show.' using errcode = '22023'; end if;
  if (select count(*) from pb.step_up where cardholder_id = c.id and purpose = 'reveal' and ok and at > now() - interval '1 hour') >= app._setting_num('card_reveal_per_hour', 5) then
    raise exception 'You viewed card details % times in the last hour. Try again later.', app._setting_num('card_reveal_per_hour', 5) using errcode = '22023';
  end if;
  e := app._pin_gate(c, p, 'reveal');
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Card ' || app._card_label(k) || ' details were viewed at ' || to_char(now() at time zone 'America/Toronto', 'HH24:MI') || '.'), 'reveal:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true, 'card_ref', k.issuer_card_id, 'seconds', app._setting_num('card_reveal_seconds', 60), 'label', app._card_label(k));
end $$;

-- ------------------------------------------------------------------------------------------------ funding operations
-- The server passes the rate it read from its rate provider (never a number from the browser).
create function app._op_quote_new(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a pb.funding_asset; m jsonb; q pb.fund_quote; v_purpose text := coalesce(nullif(p ->> 'purpose', ''), 'topup'); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_mode text := coalesce(nullif(p ->> 'mode', ''), 'target_usd');
begin
  select * into a from pb.funding_asset where id = p ->> 'asset' and enabled;
  if a.id is null then raise exception 'That coin or network is not offered.' using errcode = '22023'; end if;
  if a.maintenance is not null then raise exception '% on % is paused: %', a.symbol, a.network_label, a.maintenance using errcode = '22023'; end if;
  if v_purpose in ('tier_truffle', 'tier_vault') then v_mode := 'target_usd'; v_amount := (app._tier(substr(v_purpose, 6))).paid_price_cents / 100.0; end if;
  m := app._fund_math(v_mode, v_amount, nullif(p ->> 'rate', '')::numeric, app._setting_num('card_fund_fee_bps', 400)::int, a.decimals);
  if (m ->> 'send')::numeric < a.min_deposit then raise exception 'The least you can send is % %.', trim_scale(a.min_deposit), a.symbol using errcode = '22023'; end if;
  update pb.fund_quote set status = 'cancelled' where cardholder_id = c.id and asset_id = a.id and status = 'open';
  insert into pb.fund_quote (cardholder_id, asset_id, mode, purpose, send_amount, rate, rate_source, gross_cents, fee_bps, fee_cents, net_cents, expires_at)
  values (c.id, a.id, v_mode, v_purpose, (m ->> 'send')::numeric, (p ->> 'rate')::numeric, left(coalesce(nullif(p ->> 'rate_source', ''), 'rate provider'), 40), (m ->> 'gross_cents')::bigint,
          (m ->> 'fee_bps')::int, (m ->> 'fee_cents')::bigint, (m ->> 'net_cents')::bigint, now() + make_interval(mins => app._setting_num('card_quote_lock_min', 15)::int)) returning * into q;
  return jsonb_build_object('ok', true, 'quote', app._quote_json(q));
end $$;
create function app._op_quote_confirm(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare q pb.fund_quote;
begin
  select * into q from pb.fund_quote where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id for update;
  if q.id is null then raise exception 'That quote was not found.' using errcode = 'P0002'; end if;
  if q.status = 'confirmed' then return jsonb_build_object('ok', true, 'quote', app._quote_json(q)); end if;
  if q.status <> 'open' or q.expires_at < now() then raise exception 'This rate lock ran out. Get a new quote.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.deposit_address where cardholder_id = c.id and asset_id = q.asset_id) then raise exception 'Your deposit address is not ready yet. Try again in a moment.' using errcode = '22023'; end if;
  update pb.fund_quote set status = 'confirmed', confirmed_at = now() where id = q.id returning * into q;
  return jsonb_build_object('ok', true, 'quote', app._quote_json(q));
end $$;
create function app._op_quote_cancel(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.fund_quote set status = 'cancelled' where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and status in ('open', 'confirmed')
     and not exists (select 1 from pb.fund_deposit d where d.quote_id = pb.fund_quote.id);
  return jsonb_build_object('ok', true, 'say', 'Quote cancelled. Nothing was sent.');
end $$;
create function app._op_deposit_accept(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; r jsonb;
begin
  select * into d from pb.fund_deposit where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and status = 'needs_ok';
  if d.id is null then return jsonb_build_object('ok', true, 'say', 'This top-up was already handled.'); end if;
  r := app._fund_credit(d.id, d.live_rate);
  return jsonb_build_object('ok', true, 'say', '✅ Credited at today''s rate.') || r;
end $$;
create function app._op_deposit_refund(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; v uuid;
begin
  select * into d from pb.fund_deposit where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and status = 'needs_ok' for update;
  if d.id is null then return jsonb_build_object('ok', true, 'say', 'This top-up was already handled.'); end if;
  v := app._case_open(c.id, 'support', 'support', 'Nothing is restricted.', 'Reply with the wallet address to send it back to (the same network).', null, false, 'Please send my top-up back.');
  update pb.fund_deposit set status = 'refund_requested', case_id = v where id = d.id;
  return jsonb_build_object('ok', true, 'say', 'We will send it back. Reply in your case with the address to use.');
end $$;

-- ------------------------------------------------------------------------------------------------ rewards
create function app._op_redeem(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_pts int := nullif(p ->> 'points', '')::int; v_cents bigint; e text; r pb.redemption;
begin
  e := app._pts_ready(c, v_pts);
  if e is not null then raise exception '%', e using errcode = '22023'; end if;
  v_cents := app._pts_value(v_pts);
  if v_cents <= 0 then raise exception 'That is too few points for a cent of credit.' using errcode = '22023'; end if;
  if coalesce((p ->> 'preview')::boolean, false) then return jsonb_build_object('ok', true, 'preview', true, 'points', v_pts, 'value_cents', v_cents, 'say', 'Redeem ' || to_char(v_pts, 'FM999,999,990') || ' points for ' || app._usd(v_cents) || ' on your card?'); end if;
  e := app._pin_gate(c, p, 'redeem', v_cents);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  insert into pb.redemption (cardholder_id, kind, points, value_cents, undo_until) values (c.id, 'statement_credit', v_pts, v_cents, now() + make_interval(mins => app._setting_num('card_redeem_undo_min', 10)::int)) returning * into r;
  insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values (c.id, -v_pts, 'redeem', 'redemption', r.id::text);
  perform app._post('redeem:' || r.id, 'points_credit', c.id, 'redemption', r.id::text, 'Points as statement credit',
    jsonb_build_array(jsonb_build_object('k', 'rewards', 'c', -v_cents), jsonb_build_object('k', 'holder', 'h', c.id, 'c', v_cents)));
  perform app._icmd('credit:' || r.id, 'credit', c.id, null, jsonb_build_object('cents', v_cents, 'memo', 'Points'));
  perform app._cev(c.id, 'points_redeemed', jsonb_build_object('points', to_char(v_pts, 'FM999,999,990'), 'value', app._usd(v_cents), 'where', 'on your card'), 'red:' || r.id);
  return jsonb_build_object('ok', true, 'id', r.id, 'undo_until', r.undo_until, 'value_cents', v_cents, 'say', '✅ Redeemed ' || to_char(v_pts, 'FM999,999,990') || ' pts → ' || app._usd(v_cents) || ' on card');
end $$;
create function app._op_redeem_undo(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.redemption;
begin
  select * into r from pb.redemption where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and kind = 'statement_credit' for update;
  if r.id is null or r.status <> 'done' then raise exception 'That redemption cannot be undone.' using errcode = '22023'; end if;
  if r.undo_until < now() then raise exception 'The 10 minutes to undo have passed.' using errcode = '22023'; end if;
  if app._bal_lock(c.id) < r.value_cents then raise exception 'Part of the credit was already spent, so it cannot be undone.' using errcode = '22023'; end if;
  update pb.redemption set status = 'undone' where id = r.id;
  insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values (c.id, r.points, 'redeem_undo', 'redemption', r.id::text);
  perform app._post('undo:' || r.id, 'points_credit_undo', c.id, 'redemption', r.id::text, 'Statement credit undone',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', c.id, 'c', -r.value_cents), jsonb_build_object('k', 'rewards', 'c', r.value_cents)));
  perform app._icmd('debit:' || r.id, 'debit', c.id, null, jsonb_build_object('cents', r.value_cents, 'memo', 'Points undone'));
  return jsonb_build_object('ok', true, 'say', 'Undone. Your points are back.');
end $$;
-- Merch: points at the merch rate; the team sends the item (no shop on this site).
create function app._op_redeem_merch(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_pts int := nullif(p ->> 'points', '')::int; e text := app._pts_ready(c, v_pts); r pb.redemption;
begin
  if e is not null then raise exception '%', e using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'item'), '')) < 2 then raise exception 'Name the item you want.' using errcode = '22023'; end if;
  insert into pb.redemption (cardholder_id, kind, points, value_cents, status, item) values (c.id, 'merch', v_pts, app._pts_value(v_pts, app._setting_num('card_merch_multiplier', 1)), 'requested', left(btrim(p ->> 'item'), 120)) returning * into r;
  insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values (c.id, -v_pts, 'redeem', 'redemption', r.id::text);
  insert into pb.todo (title, url, source, dedupe) values ('Merch to send: ' || r.item, '/admin/cards?view=redemptions', 'card', 'merch:' || r.id) on conflict do nothing;
  perform app._cev(c.id, 'points_redeemed', jsonb_build_object('points', to_char(v_pts, 'FM999,999,990'), 'value', app._usd(r.value_cents), 'where', 'for ' || r.item), 'red:' || r.id);
  return jsonb_build_object('ok', true, 'say', '✅ Requested. We will message you when it ships.');
end $$;

-- ------------------------------------------------------------------------------------------------ tiers, Vault
create function app._op_tier_buy(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p ->> 'tier'); e text; u int := nullif(p ->> 'number', '')::int;
begin
  if t.key is null or t.paid_price_cents is null then raise exception 'That tier cannot be bought.' using errcode = '22023'; end if;
  if coalesce((p ->> 'preview')::boolean, false) then
    return jsonb_build_object('ok', true, 'preview', true, 'say', t.name || ': ' || app._usd(t.paid_price_cents) || case when t.paid_one_time then ' once, with 12 months of ' || t.name else ' a year' end || ', paid from your balance (' || app._usd(app._bal(c.id)) || ').');
  end if;
  e := app._pin_gate(c, p, 'tier', t.paid_price_cents);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if u is not null and t.key = 'vault' then
    update pb.vault_unit set cardholder_id = c.id, status = 'reserved', reserved_at = now(), updated_at = now() where number = u and status = 'available';
    if not found then raise exception 'Number % is taken. Pick another.', lpad(u::text, 3, '0') using errcode = '22023'; end if;
  end if;
  return app._tier_buy_from_balance(c.id, t.key, app._via());
end $$;

-- ------------------------------------------------------------------------------------------------ disputes, cases
create function app._op_dispute_open(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx := app._my_tx(c, p); d pb.dispute; k pb.card;
begin
  if t.kind <> 'purchase' or t.status <> 'settled' then raise exception 'Only a settled purchase can be disputed. A pending one usually drops off on its own.' using errcode = '22023'; end if;
  if t.settled_at + make_interval(days => app._setting_num('card_dispute_days', 120)::int) < now() then raise exception 'The time to dispute this payment ended on %.', to_char(t.settled_at + make_interval(days => app._setting_num('card_dispute_days', 120)::int), 'Mon DD YYYY') using errcode = '22023'; end if;
  if coalesce(p ->> 'reason', '') not in ('not_me', 'not_received', 'not_as_described', 'double_charge', 'wrong_amount', 'cancelled_subscription') then raise exception 'Choose a reason.' using errcode = '22023'; end if;
  if exists (select 1 from pb.dispute where tx_id = t.id and status in ('submitted', 'sent', 'merchant_response')) then raise exception 'This payment already has an open dispute.' using errcode = '22023'; end if;
  insert into pb.dispute (cardholder_id, tx_id, reason, details, amount_cents, deadline_at) values (c.id, t.id, p ->> 'reason', left(coalesce(p ->> 'details', ''), 4000),
    greatest(coalesce(app._json_cents(p, 'amount_usd'), t.settled_cents - t.refunded_cents), 1), t.settled_at + make_interval(days => app._setting_num('card_dispute_days', 120)::int)) returning * into d;
  insert into pb.dispute_event (dispute_id, status, note) values (d.id, 'submitted', 'Dispute received. Disputes are free. The money comes back only if the dispute is won; there is no credit while it is open.');
  perform app._icmd('disp:' || d.id, 'dispute', c.id, t.card_id, jsonb_build_object('tx', t.issuer_tx_id, 'reason', d.reason, 'amount', d.amount_cents));
  if d.reason = 'not_me' then
    select * into k from pb.card where id = t.card_id for update;
    if k.status = 'active' then perform app._set_frozen(k, true, 'user'); end if;
  end if;
  perform app._cev(c.id, 'dispute_update', jsonb_build_object('merchant', t.merchant_name, 'amount', app._usd(d.amount_cents), 'status', 'received',
    'detail', 'Free, always. The money comes back only if you win; there is no credit while it is open.' || case when d.reason = 'not_me' then ' We froze the card. Get a new one in Cards.' else '' end), 'disp:' || d.id || ':open');
  return jsonb_build_object('ok', true, 'id', d.id, 'frozen', d.reason = 'not_me', 'say', '📋 Dispute received. It is free. The money comes back only if the dispute is won.' || case when d.reason = 'not_me' then ' We froze the card; get a new one in Cards.' else '' end);
end $$;
create function app._op_dispute_withdraw(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.dispute;
begin
  update pb.dispute set status = 'withdrawn', updated_at = now() where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and status = 'submitted' returning * into d;
  if d.id is null then raise exception 'Only a dispute not yet sent to the card network can be withdrawn here. Message support for the others.' using errcode = '22023'; end if;
  insert into pb.dispute_event (dispute_id, status, note) values (d.id, 'withdrawn', 'You withdrew the dispute.');
  return jsonb_build_object('ok', true, 'say', 'Dispute withdrawn.');
end $$;
create function app._op_case_reply(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card_case;
begin
  select * into k from pb.card_case where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id;
  if k.id is null then raise exception 'That case was not found.' using errcode = 'P0002'; end if;
  if k.status = 'closed' then raise exception 'This case is closed. Message support to open a new one.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'body'), '')) = 0 then raise exception 'Write a message first.' using errcode = '22023'; end if;
  insert into pb.card_case_message (case_id, author, body) values (k.id, 'user', left(btrim(p ->> 'body'), 4000));
  update pb.card_case set status = case when status = 'waiting_on_you' then 'open' else status end, updated_at = now() where id = k.id;
  perform app._bump('cases');
  return jsonb_build_object('ok', true, 'say', 'Sent. A person replies here.');
end $$;
create function app._op_support_open(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid; t pb.card_tx; v_ctx text := '';
begin
  if nullif(p ->> 'tx', '') is not null then t := app._my_tx(c, p); v_ctx := ' (about ' || app._usd(t.amount_cents) || ' at ' || t.merchant_name || ', ' || coalesce(t.decline_code, t.status) || ')'; end if;
  v := app._case_open(c.id, 'support', 'support', 'Nothing is restricted.', 'Nothing yet. A person replies here.', null, false, left(coalesce(nullif(btrim(p ->> 'body'), ''), 'I need help') || v_ctx, 4000));
  return jsonb_build_object('ok', true, 'id', v, 'say', '🛟 A person replies within ' || (app._tier(c.tier)).support_hours || ' hours. You can add more in Cases.');
end $$;

-- ------------------------------------------------------------------------------------------------ bot buttons
create function app._op_threeds(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare x pb.threeds;
begin
  update pb.threeds set answer = coalesce((p ->> 'approve')::boolean, false), answered_at = now() where challenge_id = p ->> 'id' and cardholder_id = c.id and answer is null and expires_at > now() returning * into x;
  if x.challenge_id is null then return jsonb_build_object('ok', false, 'say', 'This check has closed. Try the payment again.'); end if;
  perform app._icmd('3ds:' || x.challenge_id, 'threeds', c.id, x.card_id, jsonb_build_object('challenge', x.challenge_id, 'approve', x.answer));
  return jsonb_build_object('ok', true, 'say', case when x.answer then '✅ Approved ' || app._usd(x.amount_cents) || ' at ' || x.merchant_name || '.' else '⛔ Declined ' || app._usd(x.amount_cents) || ' at ' || x.merchant_name || '. If this was not you, tap /freeze.' end);
end $$;
create function app._op_not_me(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx := app._my_tx(c, p); k pb.card;
begin
  select * into k from pb.card where id = t.card_id for update;
  if k.status = 'active' then perform app._set_frozen(k, true, 'user'); end if;
  return jsonb_build_object('ok', true, 'say', '🧊 Card frozen. When the payment settles you can dispute it for free from /tx. Get a new card with /newcard.', 'tx', t.id);
end $$;
create function app._op_fraud_ok(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx := app._my_tx(c, p);
begin
  perform app._audit_write('card_fraud_confirmed_by_holder', 'card_tx', t.id::text, '{}');
  return jsonb_build_object('ok', true, 'say', '✅ Thanks. Try the payment again now.');
end $$;
create function app._op_support_tx(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('ok', true, 'say', '🛟 Tell us what happened in one message here and a person replies. Use /support any time.')
$$;

-- ------------------------------------------------------------------------------------------------ concierge from the balance
-- Pay a quoted concierge request from the card balance, with points at the concierge rate if wanted. A money action:
-- the PIN above the threshold. Refunded to the balance if fulfilment fails (staff, 0031).
alter table pb.concierge_request add column paid_from text check (paid_from in ('crypto', 'balance', 'points', 'mixed')), add column paid_cents bigint, add column paid_points int;
create function app._op_concierge_pay(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v_total bigint; v_pts int := coalesce(nullif(p ->> 'points', '')::int, 0); v_pv bigint := 0; v_cash bigint; e text; v_red uuid;
begin
  select * into r from pb.concierge_request where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id for update;
  if r.id is null then raise exception 'That request was not found.' using errcode = 'P0002'; end if;
  if r.status <> 'quoted' or r.expires_at < now() then raise exception 'This quote is not open. Ask for a new one.' using errcode = '22023'; end if;
  v_total := round(r.amount * 100)::bigint;
  if v_pts > 0 then
    e := app._pts_ready(c, v_pts);
    if e is not null then raise exception '%', e using errcode = '22023'; end if;
    v_pv := least(app._pts_value(v_pts, app._setting_num('card_concierge_multiplier', 1.25)), v_total);
  end if;
  v_cash := v_total - v_pv;
  if coalesce((p ->> 'preview')::boolean, false) then
    return jsonb_build_object('ok', true, 'preview', true, 'total_cents', v_total, 'points_cents', v_pv, 'cash_cents', v_cash, 'say', 'Pay ' || app._usd(v_total) || ': ' || app._usd(v_cash) || ' from your balance' || case when v_pv > 0 then ' and ' || to_char(v_pts, 'FM999,999,990') || ' points (' || app._usd(v_pv) || ')' else '' end || '?');
  end if;
  e := app._pin_gate(c, p, 'concierge', v_total);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if app._bal_lock(c.id) < v_cash then raise exception 'Your balance is %. Top up % first.', app._usd(app._bal(c.id)), app._usd(v_cash - app._bal(c.id)) using errcode = '22023'; end if;
  if v_cash > 0 then perform app._post('cg:' || r.id, 'concierge_paid', c.id, 'concierge_request', r.id::text, 'Concierge order',
      jsonb_build_array(jsonb_build_object('k', 'holder', 'h', c.id, 'c', -v_cash), jsonb_build_object('k', 'concierge', 'c', v_cash))); end if;
  if v_pv > 0 then
    insert into pb.redemption (cardholder_id, kind, points, value_cents, ref_id) values (c.id, 'concierge', v_pts, v_pv, r.id::text) returning id into v_red;
    insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id) values (c.id, -v_pts, 'redeem', 'redemption', v_red::text);
  end if;
  update pb.concierge_request set status = 'paid', paid_at = now(), paid_from = case when v_pv = 0 then 'balance' when v_cash = 0 then 'points' else 'mixed' end, paid_cents = v_cash, paid_points = nullif(v_pts, 0) where id = r.id;
  perform app._cev(c.id, 'concierge_paid', jsonb_build_object('offer', (select title from pb.offer where id = r.offer_id)), 'cgpaid:' || r.id);
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'say', '✅ Paid ' || app._usd(v_total) || '. We are on it.');
end $$;

-- ------------------------------------------------------------------------------------------------ the registry and the doors
create table app.holder_op (
  op text primary key check (op ~ '^[a-z][a-z0-9_]{1,40}$'), fn text not null check (fn ~ '^_op_[a-z0-9_]{2,40}$'),
  kind text not null check (kind in ('read', 'write')), web boolean not null default true, bot boolean not null default true, money boolean not null default false
);
insert into app.holder_op (op, fn, kind, web, bot, money) values
  ('home', '_op_home', 'read', true, true, false), ('cards', '_op_cards', 'read', true, true, false), ('txs', '_op_txs', 'read', true, true, false), ('tx', '_op_tx', 'read', true, true, false),
  ('spend', '_op_spend', 'read', true, true, false), ('statement', '_op_statement', 'read', true, true, false), ('rewards', '_op_rewards', 'read', true, true, false),
  ('tier', '_op_tier', 'read', true, true, false), ('refer', '_op_refer', 'read', true, true, false), ('cases', '_op_cases', 'read', true, true, false),
  ('disputes', '_op_disputes', 'read', true, true, false), ('funding', '_op_funding', 'read', true, true, false), ('quote', '_op_quote', 'read', true, true, false),
  ('security', '_op_security', 'read', true, false, false),
  ('card_freeze', '_op_card_freeze', 'write', true, true, false), ('card_unfreeze', '_op_card_unfreeze', 'write', true, true, false),
  ('card_rename', '_op_card_rename', 'write', true, true, false), ('card_limits', '_op_card_limits', 'write', true, true, false),
  ('card_controls', '_op_card_controls', 'write', true, true, false), ('merchant_block', '_op_merchant_block', 'write', true, true, false), ('block_merchant', '_op_merchant_block', 'write', true, true, false),
  ('card_new', '_op_card_new', 'write', true, true, false), ('card_delete', '_op_card_delete', 'write', true, false, false),
  ('lost_freeze', '_op_card_freeze', 'write', true, true, false), ('lost_found', '_op_card_unfreeze', 'write', true, true, false), ('lost_gone', '_op_lost_gone', 'write', true, true, false),
  ('pause_set', '_op_pause_set', 'write', true, true, false), ('pause_end', '_op_pause_end', 'write', true, true, false), ('low_balance', '_op_low_balance', 'write', true, true, false),
  ('pin_set', '_op_pin_set', 'write', true, false, false), ('recovery_new', '_op_recovery_new', 'write', true, false, false), ('sessions_end', '_op_sessions_end', 'write', true, true, false),
  ('reveal', '_op_reveal', 'write', true, false, false),
  ('quote_new', '_op_quote_new', 'write', true, true, false), ('quote_confirm', '_op_quote_confirm', 'write', true, true, false), ('quote_cancel', '_op_quote_cancel', 'write', true, true, false),
  ('deposit_accept', '_op_deposit_accept', 'write', true, true, true), ('deposit_refund', '_op_deposit_refund', 'write', true, true, false),
  ('redeem', '_op_redeem', 'write', true, true, true), ('redeem_undo', '_op_redeem_undo', 'write', true, true, true), ('redeem_merch', '_op_redeem_merch', 'write', true, false, true),
  ('tier_buy', '_op_tier_buy', 'write', true, true, true), ('concierge_pay', '_op_concierge_pay', 'write', true, true, true),
  ('dispute_open', '_op_dispute_open', 'write', true, true, false), ('dispute_withdraw', '_op_dispute_withdraw', 'write', true, true, false),
  ('case_reply', '_op_case_reply', 'write', true, true, false), ('support_open', '_op_support_open', 'write', true, true, false),
  ('threeds', '_op_threeds', 'write', false, true, false), ('not_me', '_op_not_me', 'write', true, true, false), ('fraud_ok', '_op_fraud_ok', 'write', false, true, false),
  ('fraud_no', '_op_not_me', 'write', false, true, false), ('support_tx', '_op_support_tx', 'write', false, true, false);

create function app._holder_run(c pb.cardholder, p_op text, p jsonb, p_via text, p_write boolean) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o app.holder_op; v jsonb;
begin
  select * into o from app.holder_op where op = p_op;
  if o.op is null or (p_via = 'web' and not o.web) or (p_via = 'bot' and not o.bot) or (o.kind = 'write') <> p_write then raise exception 'That action is not available.' using errcode = '42883'; end if;
  perform set_config('app.via', p_via, true);
  if p_write then
    if not app._rate('hop:' || c.id, 60, interval '1 minute') then raise exception 'Slow down a little and try again in a minute.' using errcode = '22023'; end if;
    if o.money and not coalesce((p ->> 'preview')::boolean, false) and not app._rate('hmoney:' || c.id, app._setting_num('card_money_ops_per_10min', 5)::int, interval '10 minutes') then
      raise exception 'That is a lot of money actions in a short time. Wait 10 minutes and try again.' using errcode = '22023';
    end if;
  end if;
  execute format('select app.%I($1, $2)', o.fn) into v using c, coalesce(p, '{}');
  if p_write and not coalesce((p ->> 'preview')::boolean, false) then
    perform app._audit_write('holder_' || p_op, 'cardholder', c.id::text, jsonb_build_object('via', p_via, 'keys', (select coalesce(jsonb_agg(k), '[]') from jsonb_object_keys(coalesce(p, '{}') - 'pin' - 'new_pin') k), 'ok', coalesce(v ->> 'ok', 'true')));
  end if;
  return v;
end $$;
create function app._ch_live(p_sid uuid, p_write boolean) returns pb.cardholder language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if p_write and exists (select 1 from pb.cardholder_session where id = p_sid and view_as_staff is not null) then raise exception 'This is a read-only view. Nothing was changed.' using errcode = '25006'; end if;
  if p_write and c.terms_accepted is distinct from app._setting_text('terms_version', '1') then raise exception 'Accept the cardholder terms first.' using errcode = '42501'; end if;
  perform set_config('app.holder_sid', p_sid::text, true);
  return c;
end $$;
create function app.ch_get(p_sid uuid, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin return app._holder_run(app._ch_live(p_sid, false), p_op, p, 'web', false); end $$;
create function app.ch_do(p_sid uuid, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin return app._holder_run(app._ch_live(p_sid, true), p_op, p, 'web', true); end $$;
-- the page behind a bot's "confirm on the web" link: what it will do, then the PIN
create function app.ch_confirm_get(p_sid uuid, p_token_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_live(p_sid, false); w pb.web_confirm; v jsonb;
begin
  select * into w from pb.web_confirm where token_hash = p_token_hash and cardholder_id = c.id and used_at is null and expires_at > now();
  if w.token_hash is null then return null; end if;
  begin
    perform set_config('app.via', 'web', true);
    execute format('select app.%I($1, $2)', (select fn from app.holder_op where op = w.op)) into v using c, w.payload || '{"preview": true}'::jsonb;
  exception when others then v := null;
  end;
  return jsonb_build_object('op', w.op, 'payload', w.payload - 'pin', 'summary', coalesce(v ->> 'say', replace(w.op, '_', ' ')), 'expires_at', w.expires_at);
end $$;
create function app.ch_confirm_run(p_sid uuid, p_token_hash text, p_pin text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_live(p_sid, true); w pb.web_confirm; v jsonb;
begin
  select * into w from pb.web_confirm where token_hash = p_token_hash and cardholder_id = c.id and used_at is null and expires_at > now() for update;
  if w.token_hash is null then raise exception 'This link has run out. Start again in the bot.' using errcode = '22023'; end if;
  v := app._holder_run(c, w.op, (w.payload - 'preview') || jsonb_build_object('pin', p_pin), 'web', true);
  if coalesce((v ->> 'ok')::boolean, true) then update pb.web_confirm set used_at = now() where token_hash = w.token_hash; end if;
  return v;
end $$;

-- the bot: by the Telegram user id the webhook proved
create function app._bot_holder(p_tg bigint) returns pb.cardholder language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder;
begin
  select * into c from pb.cardholder where telegram_user_id = p_tg and status = 'active';
  if c.id is null then raise exception 'No PiggyBank account is linked to this Telegram account. Tap /start to open one.' using errcode = '42501'; end if;
  return c;
end $$;
create function app._web_link(c pb.cardholder, p_op text, p jsonb) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := encode(gen_random_bytes(18), 'hex');
begin
  insert into pb.web_confirm (token_hash, cardholder_id, op, payload, expires_at) values (encode(public.digest(v, 'sha256'), 'hex'), c.id, p_op, coalesce(p, '{}') - 'pin' - 'preview', now() + interval '10 minutes');
  return v;
end $$;
create function app.bot_get(p_tg bigint, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin return app._holder_run(app._bot_holder(p_tg), p_op, p, 'bot', false); end $$;
create function app.bot_do(p_tg bigint, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg);
begin
  if c.terms_accepted is distinct from app._setting_text('terms_version', '1') then raise exception 'Accept the cardholder terms first: tap /start.' using errcode = '42501'; end if;
  begin
    return app._holder_run(c, p_op, p, 'bot', true);
  exception when sqlstate 'PB401' then
    return jsonb_build_object('ok', false, 'needs_web', true, 'token', app._web_link(c, p_op, p), 'say', '🔐 This needs your PIN. Open the secure link (it works once, for 10 minutes).');
  end;
end $$;
-- Two steps for money in the bot: the summary with Confirm and Cancel buttons; each button works once, for 60 seconds.
create function app.bot_prepare(p_tg bigint, p_op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._bot_holder(p_tg); v jsonb;
begin
  v := app._holder_run(c, p_op, coalesce(p, '{}') || '{"preview": true}'::jsonb, 'bot', true);
  if not coalesce((v ->> 'ok')::boolean, false) then return v; end if;
  return v || jsonb_build_object('confirm', app._nonce(p_tg, c.id, p_op, coalesce(p, '{}') - 'preview', 60), 'cancel', app._nonce(p_tg, c.id, 'cancel', '{}', 60));
end $$;
-- A button press. The callback carries only the nonce: what it does was fixed when the button was made.
create function app.bot_callback(p_tg bigint, p_nonce text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n pb.bot_nonce;
begin
  update pb.bot_nonce set used_at = now() where nonce = p_nonce and tg_user = p_tg and used_at is null and expires_at > now() returning * into n;
  if n.nonce is null then return jsonb_build_object('ok', false, 'stale', true, 'say', 'This button has expired. Start again.'); end if;
  if n.op = 'cancel' then update pb.bot_nonce set used_at = now() where tg_user = p_tg and used_at is null and created_at >= n.created_at - interval '1 second' and created_at <= n.created_at + interval '1 second'; return jsonb_build_object('ok', true, 'say', 'Cancelled. Nothing changed.'); end if;
  -- the other button of the same pair stops working too
  update pb.bot_nonce set used_at = now() where tg_user = p_tg and used_at is null and op = 'cancel' and created_at between n.created_at - interval '1 second' and n.created_at + interval '1 second';
  return app.bot_do(p_tg, n.op, n.payload) || jsonb_build_object('op', n.op);
end $$;

revoke all on function app._via(), app._weak_pin(text), app._json_cents(jsonb, text) from public;
select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 28, applied_at = now();
