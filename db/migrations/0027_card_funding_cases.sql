-- 0027 cases and funding (CARD_SPEC 3.7 and 3.12). New code: no CarmaCars row covers either.
-- Cases: when PiggyBank or the issuer restricts an account, the person sees a case card at once (what is restricted,
-- the reason category, what we need, the deadline, the case number). First human reply within 24 hours; a decision
-- within 5 business days or a written update; the remaining balance goes back unless a legal hold forbids it.
-- Funding: a quote with the 4% fee shown before the address (you send, fee, arrives), a 15-minute rate lock, a deposit
-- address per person and per asset, deposits through detected, confirming and credited, screened, held never taken.

-- ------------------------------------------------------------------------------------------------ cases
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_case_reply_hours', '24', 'First human reply on an account case within (hours)', 'card cases', 'number', true),
  ('card_case_decision_bdays', '5', 'Decision on an account case within (business days)', 'card cases', 'number', true)
on conflict (key) do nothing;

create table pb.card_case (
  id uuid primary key default gen_random_uuid(), number bigint generated always as identity unique, cardholder_id uuid not null references pb.cardholder on delete cascade,
  type text not null check (type in ('support', 'freeze', 'funds_review', 'dispute_help', 'recovery')),
  reason text not null check (reason in ('unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'support', 'other')),
  restricted text not null default 'Nothing is restricted.' check (length(restricted) between 3 and 300), needs text not null default 'Nothing yet. We will tell you here.' check (length(needs) between 3 and 500),
  priority text not null default 'p2' check (priority in ('p1', 'p2', 'p3')),
  status text not null default 'open' check (status in ('open', 'waiting_on_you', 'decided', 'closed')),
  first_reply_due timestamptz not null, decision_due timestamptz not null, first_reply_at timestamptz, decided_at timestamptz,
  decision text check (length(decision) <= 1000), outcome text check (outcome in ('restored', 'returned', 'legal_hold', 'resolved')),
  legal_hold boolean not null default false, return_cents bigint check (return_cents >= 0), return_status text not null default 'none' check (return_status in ('none', 'pending', 'paid')),
  assignee uuid references pb.staff on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), sla_alerted_at timestamptz
);
create index card_case_holder on pb.card_case (cardholder_id, created_at desc);
create index card_case_open on pb.card_case (status, first_reply_due) where status in ('open', 'waiting_on_you');
create index card_case_assignee on pb.card_case (assignee);
alter table pb.cardholder add constraint cardholder_restricted_case foreign key (restricted_case) references pb.card_case on delete set null;
create index cardholder_restricted on pb.cardholder (restricted_case);
create table pb.card_case_message (
  id bigint generated always as identity primary key, case_id uuid not null references pb.card_case on delete cascade,
  author text not null check (author in ('user', 'agent', 'system')), staff_id uuid references pb.staff on delete set null,
  body text not null check (length(body) between 1 and 4000), at timestamptz not null default now()
);
create index card_case_message_case on pb.card_case_message (case_id, at);
create index card_case_message_staff on pb.card_case_message (staff_id);
insert into app.audit_tables values ('card_case');

create function app._case_no(p bigint) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$ select 'PB-' || lpad(p::text, 6, '0') $$;
create function app._add_bdays(p_from timestamptz, p_days int) returns timestamptz language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v timestamptz := p_from; n int := 0;
begin
  while n < p_days loop
    v := v + interval '1 day';
    if extract(isodow from v at time zone 'America/Toronto') < 6 then n := n + 1; end if;
  end loop;
  return v;
end $$;
-- Open a case. With p_restrict the person's cards freeze at once (by PiggyBank) and stay frozen until the decision.
create function app._case_open(p_holder uuid, p_type text, p_reason text, p_restricted text, p_needs text, p_staff uuid, p_restrict boolean, p_first text default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card_case; c pb.card; v_tier pb.card_tier;
begin
  select app._tier(tier) into v_tier from pb.cardholder where id = p_holder;
  insert into pb.card_case (cardholder_id, type, reason, restricted, needs, priority, first_reply_due, decision_due, assignee)
  values (p_holder, p_type, p_reason, coalesce(nullif(p_restricted, ''), 'Nothing is restricted.'), coalesce(nullif(p_needs, ''), 'Nothing yet. We will tell you here.'),
          case when p_type in ('freeze', 'funds_review') then 'p1' else 'p2' end,
          now() + make_interval(hours => case when p_type in ('freeze', 'funds_review') then least(app._setting_num('card_case_reply_hours', 24)::int, v_tier.support_hours) else v_tier.support_hours end),
          app._add_bdays(now(), app._setting_num('card_case_decision_bdays', 5)::int), p_staff) returning * into k;
  if p_first is not null then insert into pb.card_case_message (case_id, author, body) values (k.id, 'user', left(p_first, 4000)); end if;
  insert into pb.card_case_message (case_id, author, body) values (k.id, 'system', 'Case opened. Reason: ' || replace(p_reason, '_', ' ') || '. ' || k.restricted || ' What we need: ' || k.needs);
  if p_restrict then
    update pb.cardholder set restricted_case = k.id where id = p_holder;
    for c in update pb.card set status = 'frozen', frozen_by = 'admin' where cardholder_id = p_holder and status = 'active' returning * loop
      perform app._icmd('freeze:' || c.id || ':' || k.id, 'freeze', p_holder, c.id, jsonb_build_object('reason', 'admin'));
    end loop;
  end if;
  perform app._audit_write('card_case_opened', 'card_case', k.id::text, jsonb_build_object('type', p_type, 'reason', p_reason, 'restrict', p_restrict));
  perform app._cev(p_holder, 'case_update', jsonb_build_object('case', app._case_no(k.number), 'status', 'opened',
    'detail', k.restricted || ' Reason: ' || replace(p_reason, '_', ' ') || '. A person replies by ' || to_char(k.first_reply_due at time zone 'America/Toronto', 'Mon DD HH24:MI') || ' (Toronto time). Decision by ' || to_char(k.decision_due at time zone 'America/Toronto', 'Mon DD') || '.'),
    'case:' || k.id || ':open', '[[{"t": "Open the case", "url": "/account/cases"}]]'::jsonb);
  perform app._bump('cases');
  return k.id;
end $$;

-- ------------------------------------------------------------------------------------------------ funding
create table pb.funding_asset (
  id text primary key check (id ~ '^[a-z0-9]{2,10}-[a-z0-9]{2,12}$'), symbol text not null check (symbol ~ '^[A-Z0-9]{2,10}$'),
  network text not null check (network ~ '^[a-z0-9]{2,12}$'), network_label text not null check (length(network_label) between 2 and 40),
  decimals int not null check (decimals between 0 and 18), min_deposit numeric(38, 18) not null check (min_deposit > 0), confirmations int not null check (confirmations between 1 and 1000),
  eta text not null check (length(eta) between 3 and 40), enabled boolean not null default true, memo boolean not null default false, maintenance text check (length(maintenance) <= 200),
  sort int not null default 100, check (not (memo and enabled))
);
insert into pb.funding_asset (id, symbol, network, network_label, decimals, min_deposit, confirmations, eta, enabled, memo, sort) values
  ('usdt-trc20', 'USDT', 'trc20', 'TRON (TRC20)', 6, 10, 20, 'about 2 minutes', true, false, 1),
  ('usdt-erc20', 'USDT', 'erc20', 'Ethereum (ERC20)', 6, 20, 12, 'about 3 minutes', true, false, 2),
  ('usdt-solana', 'USDT', 'solana', 'Solana', 6, 10, 32, 'under a minute', true, false, 3),
  ('usdt-ton', 'USDT', 'ton', 'TON', 6, 10, 1, 'under a minute', true, false, 4),
  ('usdc-erc20', 'USDC', 'erc20', 'Ethereum (ERC20)', 6, 20, 12, 'about 3 minutes', true, false, 5),
  ('usdc-solana', 'USDC', 'solana', 'Solana', 6, 10, 32, 'under a minute', true, false, 6),
  ('btc-bitcoin', 'BTC', 'bitcoin', 'Bitcoin', 8, 0.0002, 2, '10 to 60 minutes', true, false, 7),
  ('eth-erc20', 'ETH', 'erc20', 'Ethereum', 18, 0.005, 12, 'about 3 minutes', true, false, 8),
  ('sol-solana', 'SOL', 'solana', 'Solana', 9, 0.1, 32, 'under a minute', true, false, 9),
  ('trx-trc20', 'TRX', 'trc20', 'TRON', 6, 50, 20, 'about 2 minutes', true, false, 10),
  ('bnb-bep20', 'BNB', 'bep20', 'BNB Smart Chain', 18, 0.02, 15, 'about a minute', true, false, 11),
  ('ltc-litecoin', 'LTC', 'litecoin', 'Litecoin', 8, 0.1, 6, 'about 15 minutes', true, false, 12),
  ('doge-dogecoin', 'DOGE', 'dogecoin', 'Dogecoin', 8, 50, 40, 'about 40 minutes', true, false, 13),
  ('ton-ton', 'TON', 'ton', 'TON', 9, 3, 1, 'under a minute', true, false, 14),
  ('xrp-xrpl', 'XRP', 'xrpl', 'XRP Ledger (needs a memo, not offered)', 6, 10, 1, 'under a minute', false, true, 15);
insert into app.audit_tables values ('funding_asset');

create table pb.deposit_address (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade, asset_id text not null references pb.funding_asset,
  address text not null check (length(address) between 20 and 120 and address !~ '\s'), provider_ref text check (length(provider_ref) <= 80), created_at timestamptz not null default now(),
  unique (cardholder_id, asset_id), unique (asset_id, address)
);
create index deposit_address_asset on pb.deposit_address (asset_id);

create table pb.fund_quote (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade, asset_id text not null references pb.funding_asset,
  mode text not null check (mode in ('target_usd', 'send_amount')), purpose text not null default 'topup' check (purpose in ('topup', 'tier_truffle', 'tier_vault')),
  send_amount numeric(38, 18) not null check (send_amount > 0), rate numeric(30, 10) not null check (rate > 0), rate_source text not null check (length(rate_source) between 2 and 40),
  gross_cents bigint not null check (gross_cents > 0), fee_bps int not null check (fee_bps between 0 and 2000), fee_cents bigint not null check (fee_cents >= 0),
  net_cents bigint not null check (net_cents > 0), expires_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'confirmed', 'used', 'expired', 'cancelled')), created_at timestamptz not null default now(), confirmed_at timestamptz,
  check (gross_cents = fee_cents + net_cents)
);
create index fund_quote_holder on pb.fund_quote (cardholder_id, created_at desc);
create index fund_quote_asset on pb.fund_quote (asset_id);

create table pb.fund_deposit (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade, asset_id text not null references pb.funding_asset,
  tx_hash text not null check (length(tx_hash) between 8 and 140), amount numeric(38, 18) not null check (amount > 0), confirmations int not null default 0,
  quote_id uuid references pb.fund_quote on delete set null, screening text not null default 'pending' check (screening in ('pending', 'clear', 'review', 'blocked')),
  status text not null default 'detected' check (status in ('detected', 'confirming', 'held', 'needs_ok', 'dust', 'credited', 'refund_requested', 'refunded')),
  rate numeric(30, 10), live_rate numeric(30, 10), gross_cents bigint, fee_cents bigint, net_cents bigint, case_id uuid references pb.card_case on delete set null,
  created_at timestamptz not null default now(), credited_at timestamptz, unique (asset_id, tx_hash)
);
create index fund_deposit_holder on pb.fund_deposit (cardholder_id, created_at desc);
create index fund_deposit_quote on pb.fund_deposit (quote_id);
create index fund_deposit_case on pb.fund_deposit (case_id);

-- The quote's numbers, the same way everywhere: target mode grosses up (send X / 0.96), send mode takes the fee on
-- what is sent. The fee has its own line; there is no spread on top of it.
create function app._fund_math(p_mode text, p_amount numeric, p_rate numeric, p_bps int, p_decimals int) returns jsonb language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v_gross bigint; v_fee bigint; v_net bigint; v_send numeric; v_unit numeric := power(10::numeric, -p_decimals);
begin
  if p_amount is null or p_amount <= 0 or p_rate is null or p_rate <= 0 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  if p_mode = 'target_usd' then
    v_net := round(p_amount * 100)::bigint;
    v_gross := ceil(v_net * 10000.0 / (10000 - p_bps))::bigint;
    v_send := ceil(v_gross / 100.0 / p_rate / v_unit) * v_unit;
    v_gross := floor(v_send * p_rate * 100)::bigint;
    if v_gross - v_net < ceil(v_gross * p_bps / 10000.0) then v_send := v_send + v_unit; v_gross := floor(v_send * p_rate * 100)::bigint; end if;
    v_fee := v_gross - v_net;
  else
    v_send := round(p_amount / v_unit) * v_unit;
    v_gross := floor(v_send * p_rate * 100)::bigint;
    v_fee := round(v_gross * p_bps / 10000.0)::bigint;
    v_net := v_gross - v_fee;
  end if;
  if v_net <= 0 then raise exception 'That amount is too small to top up.' using errcode = '22023'; end if;
  return jsonb_build_object('send', trim_scale(v_send), 'gross_cents', v_gross, 'fee_cents', v_fee, 'net_cents', v_net, 'fee_bps', p_bps);
end $$;

-- Credit a deposit at a rate: the fee from what arrived, the rest to the balance. Once.
create function app._fund_credit(p_dep uuid, p_rate numeric) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; a pb.funding_asset; q pb.fund_quote; v_bps int := app._setting_num('card_fund_fee_bps', 400)::int; v_gross bigint; v_fee bigint; v_net bigint; v_extra numeric := 0;
begin
  select * into d from pb.fund_deposit where id = p_dep for update;
  if d.status = 'credited' then return jsonb_build_object('credited', false); end if;
  select * into a from pb.funding_asset where id = d.asset_id;
  -- dust from earlier deposits of the same asset joins this one
  select coalesce(sum(amount), 0) into v_extra from pb.fund_deposit where cardholder_id = d.cardholder_id and asset_id = d.asset_id and status = 'dust' and id <> d.id;
  v_gross := floor((d.amount + v_extra) * p_rate * 100)::bigint; v_fee := round(v_gross * v_bps / 10000.0)::bigint; v_net := v_gross - v_fee;
  if v_net <= 0 then return jsonb_build_object('credited', false); end if;
  update pb.fund_deposit set status = 'credited', credited_at = now(), rate = p_rate, gross_cents = v_gross, fee_cents = v_fee, net_cents = v_net where id = d.id;
  update pb.fund_deposit set status = 'credited', credited_at = now(), rate = p_rate, gross_cents = 0, fee_cents = 0, net_cents = 0 where cardholder_id = d.cardholder_id and asset_id = d.asset_id and status = 'dust' and id <> d.id;
  perform app._post('fund:' || d.id, 'topup', d.cardholder_id, 'fund_deposit', d.id::text, 'Top-up ' || a.symbol || ' on ' || a.network_label,
    jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -v_gross), jsonb_build_object('k', 'fees', 'c', v_fee), jsonb_build_object('k', 'holder', 'h', d.cardholder_id, 'c', v_net)));
  perform app._icmd('credit:' || d.id, 'credit', d.cardholder_id, null, jsonb_build_object('cents', v_net, 'memo', 'Top-up'));
  if d.quote_id is not null then update pb.fund_quote set status = 'used' where id = d.quote_id returning * into q; end if;
  perform app._cev(d.cardholder_id, 'fund_credited', jsonb_build_object('net', app._usd(v_net), 'sent', trim_scale(d.amount + v_extra)::text || ' ' || a.symbol, 'fee', app._usd(v_fee), 'balance', app._usd(app._bal(d.cardholder_id))),
    'fcred:' || d.id, '[[{"t": "Cards", "url": "/account/cards"}, {"t": "Rewards", "url": "/account/rewards"}]]'::jsonb);
  -- a quote made to pay for a tier buys it now, from the balance it just funded
  if q.purpose in ('tier_truffle', 'tier_vault') then perform app._tier_buy_from_balance(d.cardholder_id, substr(q.purpose, 6), 'crypto'); end if;
  return jsonb_build_object('credited', true, 'net_cents', v_net, 'fee_cents', v_fee);
end $$;
-- filled in by 0028 (tiers)
create function app._tier_buy_from_balance(p_holder uuid, p_tier text, p_by text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$ begin return '{}'; end $$;

-- The funding watcher (or the provider's webhook) reports a transfer to a deposit address. Idempotent per transfer;
-- each call may carry more confirmations. p: {asset, address, tx_hash, amount, confirmations, screening, live_rate}
create function app.fund_deposit_seen(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare ad pb.deposit_address; a pb.funding_asset; d pb.fund_deposit; q pb.fund_quote; v_live numeric := nullif(p ->> 'live_rate', '')::numeric; v_rate numeric; v_moved numeric; v_dust numeric; v_case uuid; r jsonb;
begin
  if p ->> 'provider' = 'fake' and app._setting_text('issuer_mode', 'off') <> 'fake' then raise exception 'A test deposit is refused outside test mode.' using errcode = '42501'; end if;
  select * into a from pb.funding_asset where id = p ->> 'asset';
  select * into ad from pb.deposit_address where asset_id = a.id and address = p ->> 'address';
  if ad.id is null then return jsonb_build_object('ok', false, 'why', 'unknown address'); end if;
  insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, confirmations, screening, live_rate)
  values (ad.cardholder_id, a.id, p ->> 'tx_hash', (p ->> 'amount')::numeric, coalesce((p ->> 'confirmations')::int, 0), coalesce(nullif(p ->> 'screening', ''), 'pending'), v_live)
  on conflict (asset_id, tx_hash) do update set confirmations = greatest(pb.fund_deposit.confirmations, excluded.confirmations),
     screening = case when pb.fund_deposit.screening = 'pending' then excluded.screening else pb.fund_deposit.screening end, live_rate = coalesce(excluded.live_rate, pb.fund_deposit.live_rate)
  returning * into d;
  if d.status in ('credited', 'held', 'needs_ok', 'refund_requested', 'refunded') then return jsonb_build_object('ok', true, 'status', d.status, 'id', d.id); end if;
  -- the quote: the newest confirmed one on this asset made before the transfer was seen
  select * into q from pb.fund_quote where cardholder_id = d.cardholder_id and asset_id = a.id and status = 'confirmed' and created_at <= d.created_at order by created_at desc limit 1;
  if d.quote_id is null and q.id is not null then update pb.fund_deposit set quote_id = q.id where id = d.id returning * into d; end if;
  perform app._cev(d.cardholder_id, 'fund_detected', jsonb_build_object('sent', trim_scale(d.amount)::text || ' ' || a.symbol, 'confirmations', least(d.confirmations, a.confirmations), 'needed', a.confirmations, 'eta', a.eta), 'fdet:' || d.id);
  if d.screening in ('review', 'blocked') then
    v_case := app._case_open(d.cardholder_id, 'funds_review', 'funds_source', 'This deposit is on hold. Your card and the rest of your balance work as normal.',
      'Nothing for now. If we need anything, we ask here. Held funds are never taken: they are credited or sent back.', null, false);
    update pb.fund_deposit set status = 'held', case_id = v_case where id = d.id;
    perform app._cev(d.cardholder_id, 'fund_held', jsonb_build_object('sent', trim_scale(d.amount)::text || ' ' || a.symbol, 'case', (select app._case_no(number) from pb.card_case where id = v_case)), 'fheld:' || d.id);
    return jsonb_build_object('ok', true, 'status', 'held', 'id', d.id);
  end if;
  if d.confirmations < a.confirmations or d.screening = 'pending' then update pb.fund_deposit set status = 'confirming' where id = d.id; return jsonb_build_object('ok', true, 'status', 'confirming', 'id', d.id); end if;
  select coalesce(sum(amount), 0) into v_dust from pb.fund_deposit where cardholder_id = d.cardholder_id and asset_id = a.id and status = 'dust' and id <> d.id;
  if d.amount + v_dust < a.min_deposit then update pb.fund_deposit set status = 'dust' where id = d.id; return jsonb_build_object('ok', true, 'status', 'dust', 'id', d.id); end if;
  if q.id is not null and d.created_at <= q.expires_at then v_rate := q.rate;
  else
    if v_live is null then raise exception 'A live rate is needed for a deposit without a locked quote.' using errcode = '22023'; end if;
    v_rate := v_live;
    if q.id is not null then
      v_moved := (q.rate - v_live) / q.rate * 10000;
      if v_moved > app._setting_num('card_rate_move_bps', 200) then
        update pb.fund_deposit set status = 'needs_ok' where id = d.id;
        perform app._cev(d.cardholder_id, 'fund_rate_moved', jsonb_build_object('moved', round(v_moved / 100, 2)::text || '%', 'net', app._usd(floor(d.amount * v_live * 100 * (10000 - app._setting_num('card_fund_fee_bps', 400)) / 10000)::bigint)),
          'fmove:' || d.id, jsonb_build_array(jsonb_build_array(jsonb_build_object('t', 'Credit it', 'op', 'deposit_accept', 'p', jsonb_build_object('id', d.id)),
            jsonb_build_object('t', 'Send it back', 'op', 'deposit_refund', 'p', jsonb_build_object('id', d.id)))));
        return jsonb_build_object('ok', true, 'status', 'needs_ok', 'id', d.id);
      end if;
    end if;
  end if;
  r := app._fund_credit(d.id, v_rate);
  return jsonb_build_object('ok', true, 'status', 'credited', 'id', d.id) || r;
end $$;
-- quotes not used in time expire (a transfer that arrives later is credited at the live rate, see above)
create function app._fund_expire() returns int language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with x as (update pb.fund_quote set status = 'expired' where status in ('open') and expires_at < now() returning 1) select count(*)::int from x
$$;
-- the watcher's work list: every address with a quote confirmed in the last day, or a deposit still confirming
create function app.fund_watch_list() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('asset', ad.asset_id, 'address', ad.address)), '[]') from pb.deposit_address ad
   where exists (select 1 from pb.fund_quote q where q.cardholder_id = ad.cardholder_id and q.asset_id = ad.asset_id and q.status = 'confirmed' and q.created_at > now() - interval '1 day')
      or exists (select 1 from pb.fund_deposit d where d.cardholder_id = ad.cardholder_id and d.asset_id = ad.asset_id and d.status in ('detected', 'confirming'))
$$;
-- the address the provider made for this person and asset
create function app.fund_address_put(p_holder uuid, p_asset text, p_address text, p_ref text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.deposit_address (cardholder_id, asset_id, address, provider_ref) values (p_holder, p_asset, p_address, p_ref) on conflict (cardholder_id, asset_id) do nothing;
  return true;
end $$;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 27, applied_at = now();
