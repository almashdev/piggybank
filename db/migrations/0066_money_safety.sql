-- 0066 Money safety (REQ-075): what arrives is always credited or on a to-do list, and nothing is credited, earned or
-- taken twice. Fixes of the December security and cardholder reviews: H1 H2 H3 H4 H6 H7 M2 M3 M4 M5 M11 L4 L5 L6 L8
-- S3 S4, November finding 10, and B2 B7 B22 B23. What changed and why, one line each: docs/changes/0066_money_safety.md.
-- Tests: db/tests/66_money.sql.
--
-- Lock order for everything that moves a person's money: their cards by id, then their balance, then the rest
-- (app._money_lock). A payment being authorized takes its card, then the balance, so the two never wait on each other.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;
-- the same, for a longer part: from the first p_from up to (not with) the next p_to
create function pg_temp.cut_fn(p_sig regprocedure, p_from text, p_to text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig); a int; b int;
begin
  a := position(p_from in d);
  if a = 0 then raise exception 'the start was not found in %: %', p_sig, left(p_from, 120); end if;
  b := position(p_to in substr(d, a + length(p_from)));
  if b = 0 then raise exception 'the end was not found in %: %', p_sig, left(p_to, 120); end if;
  execute left(d, a - 1) || p_new || substr(d, a + length(p_from) + b - 1);
end $$;

create function app._money_lock(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform 1 from pb.card where cardholder_id = p_holder order by id for update;
  perform app._bal_lock(p_holder);
end $$;
create function app._money_todo(p_title text, p_holder uuid, p_dedupe text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._todo(p_title, '/admin/cards' || coalesce('?holder=' || p_holder, ''), 'finance', p_dedupe)
$$;
-- a balance may go below zero only because the card network or the issuer already moved the money: a person looks at it
create function app._below_zero(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._bal(p_holder) < 0 then perform app._money_todo('A cardholder balance is below zero: ' || app._usd(app._bal(p_holder)), p_holder, 'negbal:' || p_holder); end if;
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_hold_days', '7', 'Days the rest of a hold is kept after a payment settled in part', 'card money', 'number', false),
  ('card_auth_days', '30', 'Days before a payment that never settled is released', 'card money', 'number', false)
on conflict (key) do nothing;

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('fund_tier_missed', false, 'funding', '{net} is on your card, {tier} is not bought yet', '{why} Your money stays on your card.', '/account/tier',
   '⏳ {net} is on your card, but {tier} is not bought yet. {why} Your money stays on your card.', true, true, true);
insert into pb.decline_reason (code, reason, fix, action) values
  ('card_used', 'This single-use card was already used.', 'Make a new card in Cards and pay with that one.', 'unfreeze'),
  ('currency_unsupported', 'This payment came without a US dollar amount.', 'Ask the merchant to charge in US dollars, then try again.', 'support');

-- ------------------------------------------------------------------------------------------------ top-ups (H1 H2 H7 M2 M3 M11 B2 B7)
-- One row per output of a transfer: a transaction that pays two people, or one person twice, makes two. output_index is
-- null when the provider gives none. chain_hash: the transaction on chain when tx_hash is the provider's own id.
alter table pb.fund_deposit drop constraint fund_deposit_asset_id_tx_hash_key;
alter table pb.fund_deposit add column output_index int check (output_index >= 0), add column chain_hash text check (length(chain_hash) between 8 and 140),
  add column provider_id text check (length(provider_id) <= 80), add column live_rate_at timestamptz, add column told_rate numeric(30, 10),
  add column released_over text check (released_over in ('review', 'blocked'));   -- the verdict two Admins released it over
create unique index fund_deposit_once on pb.fund_deposit (asset_id, tx_hash, cardholder_id, output_index) nulls not distinct;
create unique index fund_deposit_output on pb.fund_deposit (asset_id, tx_hash, output_index) where output_index is not null;

create function app._screen_rank(p text) returns int language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p when 'blocked' then 3 when 'review' then 2 when 'clear' then 1 else 0 end
$$;

-- Why this person cannot buy this tier now, or null.
create function app._tier_refusal(c pb.cardholder, t pb.card_tier) returns text language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare n pb.card_tier := app._tier(c.tier);
begin
  if t.key is null or t.paid_price_cents is null then return 'That tier cannot be bought.'; end if;
  if n.rank > t.rank then return 'You have ' || n.name || ' already, which is above ' || t.name || '.'; end if;
  -- the same tier can be bought only to keep it: when it was earned by spend and is about to end
  if n.rank = t.rank and ((c.tier_source = 'paid' and c.tier_paid_until > now()) or c.tier_grace_until is null) then return 'You already have this tier.'; end if;
  if t.key = 'vault' and not exists (select 1 from pb.vault_unit where cardholder_id = c.id) and not exists (select 1 from pb.vault_unit where status = 'available') then return 'All 100 Vault cards are taken.'; end if;
  return null;
end $$;
create or replace function app._tier_buy_from_balance(p_holder uuid, p_tier text, p_by text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; t pb.card_tier := app._tier(p_tier); v_bal bigint; u int; e text;
begin
  perform app._money_lock(p_holder);
  select * into c from pb.cardholder where id = p_holder for update;
  e := app._tier_refusal(c, t);
  if e is not null then raise exception '%', e using errcode = '22023'; end if;
  v_bal := app._bal(p_holder);
  if v_bal < t.paid_price_cents then raise exception 'Your balance is %. % is needed. Top up first.', app._usd(v_bal), app._usd(t.paid_price_cents) using errcode = '22023'; end if;
  perform app._post('tier:' || p_holder || ':' || p_tier || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'tier_bought', p_holder, 'tier', p_tier, t.name || ' upgrade',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', p_holder, 'c', -t.paid_price_cents), jsonb_build_object('k', 'tiers', 'c', t.paid_price_cents)));
  perform app._tier_set(p_holder, p_tier, 'paid', 'paid', 'Bought by ' || p_by);
  -- the paid time starts now: time paid for one tier never becomes time of another
  update pb.cardholder set tier_source = 'paid', tier = p_tier, tier_grace_until = null, tier_paid_until = now() + make_interval(days => t.paid_term_days) where id = p_holder;
  select number into u from pb.vault_unit where cardholder_id = p_holder;
  -- two people can want the last number at once: the second one is refused here, and nothing is charged
  if p_tier = 'vault' and u is null then raise exception 'All 100 Vault cards are taken.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true, 'tier', t.name, 'paid', app._usd(t.paid_price_cents), 'vault_number', u, 'say', '🐷 You are ' || t.name || ' now. Paid ' || app._usd(t.paid_price_cents) || ' from your balance.');
end $$;
-- a quote for a tier that cannot be bought is refused before any coin is sent
select pg_temp.patch_fn('app._op_quote_new(pb.cardholder, jsonb)'::regprocedure,
  $a$  if v_purpose in ('tier_truffle', 'tier_vault') then v_mode$a$,
  $a$  if v_purpose in ('tier_truffle', 'tier_vault') and app._tier_refusal(c, app._tier(substr(v_purpose, 6))) is not null then raise exception '%', app._tier_refusal(c, app._tier(substr(v_purpose, 6))) using errcode = '22023'; end if;
  if v_purpose in ('tier_truffle', 'tier_vault') then v_mode$a$);

-- Credit a deposit, once: the fee from what arrived, the rest to the balance. With p_cap, only that much of the coin
-- gets p_rate (a locked quote); the rest gets p_over (today's rate). A tier the quote was made for is bought after the
-- money is on the balance and in its own block: when that fails the money stays, and the person and the team are told.
drop function app._fund_credit(uuid, numeric);
create function app._fund_credit(p_dep uuid, p_rate numeric, p_cap numeric default null, p_over numeric default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; a pb.funding_asset; q pb.fund_quote; v_bps int := app._setting_num('card_fund_fee_bps', 400)::int; v_gross bigint; v_fee bigint; v_net bigint; v_extra numeric := 0; v_all numeric; v_at numeric; v_why text; v_tier text;
begin
  perform app._money_lock((select cardholder_id from pb.fund_deposit where id = p_dep));
  select * into d from pb.fund_deposit where id = p_dep for update;
  if d.status in ('credited', 'refund_requested', 'refunded') then return jsonb_build_object('credited', false); end if;
  select * into a from pb.funding_asset where id = d.asset_id;
  -- dust from earlier deposits of the same asset joins this one
  select coalesce(sum(amount), 0) into v_extra from pb.fund_deposit where cardholder_id = d.cardholder_id and asset_id = d.asset_id and status = 'dust' and id <> d.id;
  v_all := d.amount + v_extra;
  v_at := least(v_all, coalesce(p_cap, v_all));   -- the part at p_rate
  v_gross := floor((v_at * p_rate + (v_all - v_at) * coalesce(p_over, p_rate)) * 100)::bigint; v_fee := round(v_gross * v_bps / 10000.0)::bigint; v_net := v_gross - v_fee;
  if v_net <= 0 then
    perform app._money_todo('A top-up is worth too little to credit: check deposit ' || left(d.id::text, 8), d.cardholder_id, 'fundzero:' || d.id);
    return jsonb_build_object('credited', false);
  end if;
  update pb.fund_deposit set status = 'credited', credited_at = now(), rate = round((v_at * p_rate + (v_all - v_at) * coalesce(p_over, p_rate)) / v_all, 10), gross_cents = v_gross, fee_cents = v_fee, net_cents = v_net where id = d.id;
  update pb.fund_deposit set status = 'credited', credited_at = now(), rate = p_rate, gross_cents = 0, fee_cents = 0, net_cents = 0 where cardholder_id = d.cardholder_id and asset_id = d.asset_id and status = 'dust' and id <> d.id;
  perform app._post('fund:' || d.id, 'topup', d.cardholder_id, 'fund_deposit', d.id::text, 'Top-up ' || a.symbol || ' on ' || a.network_label,
    jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -v_gross), jsonb_build_object('k', 'fees', 'c', v_fee), jsonb_build_object('k', 'holder', 'h', d.cardholder_id, 'c', v_net)));
  perform app._icmd('credit:' || d.id, 'credit', d.cardholder_id, null, jsonb_build_object('cents', v_net, 'memo', 'Top-up'));
  if d.quote_id is not null then update pb.fund_quote set status = 'used' where id = d.quote_id and status <> 'used' returning * into q; end if;
  perform app._cev(d.cardholder_id, 'fund_credited', jsonb_build_object('net', app._usd(v_net), 'sent', trim_scale(v_all)::text || ' ' || a.symbol, 'fee', app._usd(v_fee), 'balance', app._usd(app._bal(d.cardholder_id))),
    'fcred:' || d.id, '[[{"t": "Cards", "url": "/account/cards"}, {"t": "Rewards", "url": "/account/rewards"}]]'::jsonb);
  if q.purpose in ('tier_truffle', 'tier_vault') then
    v_tier := (app._tier(substr(q.purpose, 6))).name;
    begin
      perform app._tier_buy_from_balance(d.cardholder_id, substr(q.purpose, 6), 'crypto');
    exception when others then
      v_why := case when sqlstate = '22023' then sqlerrm else 'Something went wrong on our side and a person is looking at it.' end;
      perform app._cev(d.cardholder_id, 'fund_tier_missed', jsonb_build_object('net', app._usd(v_net), 'tier', v_tier, 'why', v_why), 'ftier:' || d.id, '[[{"t": "See tiers", "url": "/account/tier"}, {"t": "Top up", "url": "/account/topup"}]]'::jsonb);
      perform app._money_todo(v_tier || ' was paid for with crypto but not bought (the money is on the balance): ' || v_why, d.cardholder_id, 'ftier:' || d.id);
    end;
  end if;
  return jsonb_build_object('credited', true, 'net_cents', v_net, 'fee_cents', v_fee);
end $$;

-- Ask the person: the rate moved against them after the lock ran out. told_rate is the rate the question named.
create function app._fund_ask(p_dep uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; q pb.fund_quote; v_again boolean;
begin
  select * into d from pb.fund_deposit where id = p_dep;
  select * into q from pb.fund_quote where id = d.quote_id;
  v_again := d.told_rate is not null;
  update pb.fund_deposit set status = 'needs_ok', told_rate = d.live_rate where id = d.id;
  perform app._cev(d.cardholder_id, 'fund_rate_moved', jsonb_build_object('moved', round((q.rate - d.live_rate) / q.rate * 100, 2)::text || '%', 'net', app._usd(floor(d.amount * d.live_rate * 100 * (10000 - app._setting_num('card_fund_fee_bps', 400)) / 10000)::bigint)),
    'fmove:' || d.id || case when v_again then ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS') else '' end, jsonb_build_array(jsonb_build_array(jsonb_build_object('t', 'Credit it', 'op', 'deposit_accept', 'p', jsonb_build_object('id', d.id)),
      jsonb_build_object('t', 'Send it back', 'op', 'deposit_refund', 'p', jsonb_build_object('id', d.id)))));
end $$;

-- The provider reports a transfer to a deposit address. Idempotent per transfer output; each call may carry more
-- confirmations. p: {asset, address, tx_hash, amount, confirmations, screening, live_rate, from, provider, output_index,
-- chain_hash, provider_id, attention}. Until it is credited the worst screening verdict counts; a worse one after that
-- opens a case and freezes the cards. attention: the provider says something a person has to look at.
create or replace function app.fund_deposit_seen(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare ad pb.deposit_address; a pb.funding_asset; d pb.fund_deposit; q pb.fund_quote; v_live numeric := nullif(p ->> 'live_rate', '')::numeric; v_amt numeric := (p ->> 'amount')::numeric; v_hash text := p ->> 'tx_hash';
  v_idx int := nullif(p ->> 'output_index', '')::int; v_screen text := coalesce(nullif(p ->> 'screening', ''), 'pending'); v_worse boolean := false; v_dust numeric; v_cap numeric; v_case uuid; r jsonb;
begin
  if p ->> 'provider' = 'fake' and app._setting_text('issuer_mode', 'off') <> 'fake' then raise exception 'A test deposit is refused outside test mode.' using errcode = '42501'; end if;
  if length(coalesce(v_hash, '')) < 8 or v_amt is null or v_amt <= 0 then raise exception 'A deposit needs its transaction and an amount above zero.' using errcode = '22023'; end if;
  if v_hash ~* '^(0x)?[0-9a-f]{64}$' then v_hash := lower(v_hash); end if;   -- one spelling of a hash, whoever reports it
  select * into a from pb.funding_asset where id = p ->> 'asset';
  select * into ad from pb.deposit_address where asset_id = a.id and address = p ->> 'address';
  if ad.id is null then
    perform app._money_todo('A deposit of ' || trim_scale(v_amt) || ' ' || coalesce(p ->> 'asset', '?') || ' was reported for an address we do not know', null, 'fundaddr:' || md5(coalesce(p ->> 'asset', '') || v_hash || coalesce(v_idx, -1)));
    return jsonb_build_object('ok', false, 'why', 'unknown address');
  end if;
  if nullif(p ->> 'attention', '') is not null then perform app._money_todo('A top-up needs a person: ' || left(p ->> 'attention', 120), ad.cardholder_id, 'fundlook:' || v_hash); end if;
  perform pg_advisory_xact_lock(hashtextextended('fund:' || a.id || ':' || v_hash, 0));
  perform app._money_lock(ad.cardholder_id);

  -- the same output again: the same index, or the same amount when one of the two reports named no index
  select * into d from pb.fund_deposit where asset_id = a.id and cardholder_id = ad.cardholder_id and tx_hash in (v_hash, p ->> 'tx_hash', p ->> 'chain_hash')
     and (output_index is not distinct from v_idx or ((output_index is null or v_idx is null) and amount = v_amt)) order by output_index is not distinct from v_idx desc, created_at limit 1 for update;
  if d.id is null then
    if v_idx is null and exists (select 1 from pb.fund_deposit where asset_id = a.id and cardholder_id = ad.cardholder_id and tx_hash = v_hash) then
      perform app._money_todo('A transfer was reported again with another amount and no output number: check if a second top-up is missing', ad.cardholder_id, 'fundout:' || v_hash);
      return jsonb_build_object('ok', false, 'why', 'output not clear');
    end if;
    if v_idx is not null and exists (select 1 from pb.fund_deposit where asset_id = a.id and tx_hash = v_hash and output_index = v_idx) then
      perform app._money_todo('One output of a transfer was reported for two people: check who it belongs to', ad.cardholder_id, 'fundown:' || v_hash || ':' || v_idx);
      return jsonb_build_object('ok', false, 'why', 'output belongs to another account');
    end if;
    insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, output_index, chain_hash, provider_id, amount, confirmations, screening, live_rate, live_rate_at)
    values (ad.cardholder_id, a.id, v_hash, v_idx, nullif(p ->> 'chain_hash', ''), left(nullif(p ->> 'provider_id', ''), 80), v_amt, coalesce((p ->> 'confirmations')::int, 0), v_screen, v_live, case when v_live is not null then now() end) returning * into d;
  else
    if d.amount <> v_amt and d.status not in ('detected', 'confirming', 'dust') then perform app._money_todo('A top-up is now reported with another amount (' || trim_scale(d.amount) || ', then ' || trim_scale(v_amt) || ')', d.cardholder_id, 'fundamt:' || d.id); end if;
    if d.provider_id is not null and nullif(p ->> 'provider_id', '') <> d.provider_id then perform app._money_todo('One transfer came under two deposit ids: check if a second top-up is missing', d.cardholder_id, 'fundid:' || d.id); end if;
    v_worse := app._screen_rank(v_screen) > greatest(app._screen_rank(d.screening), app._screen_rank(d.released_over));
    update pb.fund_deposit set confirmations = greatest(confirmations, coalesce((p ->> 'confirmations')::int, 0)), screening = case when v_worse then v_screen else screening end,
           amount = case when status in ('detected', 'confirming', 'dust') then v_amt else amount end, output_index = coalesce(output_index, v_idx), chain_hash = coalesce(chain_hash, nullif(p ->> 'chain_hash', '')),
           provider_id = coalesce(provider_id, left(nullif(p ->> 'provider_id', ''), 80)), live_rate = coalesce(v_live, live_rate), live_rate_at = case when v_live is not null then now() else live_rate_at end
     where id = d.id returning * into d;
  end if;
  if nullif(p ->> 'from', '') is not null then perform app._signal(d.cardholder_id, 'wallet', p ->> 'from'); end if;

  if d.status in ('credited', 'refund_requested', 'refunded') then
    if v_worse and app._screen_rank(v_screen) >= 2 then
      perform app._money_todo('A top-up was flagged (' || v_screen || ') after it was ' || replace(d.status, '_', ' ') || ': look at the case', d.cardholder_id, 'fundlate:' || d.id);
      if not exists (select 1 from pb.card_case where id = d.case_id and status in ('open', 'waiting_on_you')) then
        v_case := app._case_open(d.cardholder_id, 'funds_review', 'funds_source', 'Your cards are frozen while we check an earlier top-up. Your balance is safe.', 'Nothing for now. If we need anything, we ask here.', null, true);
        update pb.fund_deposit set case_id = v_case where id = d.id;
      end if;
    end if;
    return jsonb_build_object('ok', true, 'status', d.status, 'id', d.id);
  end if;
  if d.status = 'held' or (d.status = 'needs_ok' and app._screen_rank(d.screening) < 2) then return jsonb_build_object('ok', true, 'status', d.status, 'id', d.id); end if;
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
  -- the locked rate covers the amount of the quote plus 1%; anything above it, and a late transfer, gets today's rate
  if q.id is not null and d.created_at <= q.expires_at then v_cap := q.send_amount * 1.01; end if;
  if v_live is null and (v_cap is null or d.amount + v_dust > v_cap) then
    -- no rate right now: the transfer is kept and tried again every minute (app.fund_waiting)
    update pb.fund_deposit set status = 'confirming' where id = d.id;
    return jsonb_build_object('ok', true, 'status', 'confirming', 'why', 'rate', 'id', d.id);
  end if;
  if v_cap is not null then r := app._fund_credit(d.id, q.rate, v_cap, v_live);
  elsif q.id is not null and (q.rate - v_live) / q.rate * 10000 > app._setting_num('card_rate_move_bps', 200) then
    perform app._fund_ask(d.id);
    return jsonb_build_object('ok', true, 'status', 'needs_ok', 'id', d.id);
  else r := app._fund_credit(d.id, v_live); end if;
  return jsonb_build_object('ok', true, 'status', 'credited', 'id', d.id) || r;
end $$;

-- What the server does each minute so that no transfer waits for a webhook that never comes: confirmed transfers with no
-- verdict or no rate yet are looked at again, and the coins a person is choosing on get today's rate.
create function app.fund_waiting() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record;
begin
  for r in select d.id, d.cardholder_id, d.screening from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.status = 'confirming' and d.confirmations >= a.confirmations and d.created_at < now() - interval '1 hour' loop
    perform app._money_todo('A confirmed top-up waits for its ' || case when r.screening = 'pending' then 'screening result' else 'rate' end || ' for more than an hour', r.cardholder_id, 'fundwait:' || r.id);
  end loop;
  return jsonb_build_object(
    'again', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('asset', d.asset_id, 'address', ad.address, 'tx_hash', d.tx_hash, 'amount', trim_scale(d.amount)::text, 'confirmations', d.confirmations, 'output_index', d.output_index) x
       from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id join pb.deposit_address ad on ad.cardholder_id = d.cardholder_id and ad.asset_id = d.asset_id
      where d.status = 'confirming' and d.confirmations >= a.confirmations order by d.created_at limit 20) q),
    'symbols', (select coalesce(jsonb_agg(distinct a.symbol), '[]') from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.status = 'needs_ok'));
end $$;
create function app.fund_rate_put(p_symbol text, p_rate numeric) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  if p_rate is null or p_rate <= 0 then raise exception 'A rate is above zero.' using errcode = '22023'; end if;
  update pb.fund_deposit d set live_rate = p_rate, live_rate_at = now() from pb.funding_asset a where a.id = d.asset_id and a.symbol = p_symbol and d.status = 'needs_ok';
  get diagnostics n = row_count;
  return n;
end $$;
-- "Credit it": at a rate of the last 5 minutes that the server read. When it fell again since the question, ask again.
create or replace function app._op_deposit_accept(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; r jsonb; v_say text;
begin
  select * into d from pb.fund_deposit where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id and status = 'needs_ok' for update;
  if d.id is null then return jsonb_build_object('ok', true, 'say', 'This top-up was already handled.'); end if;
  if d.live_rate is null or d.live_rate_at is null or d.live_rate_at < now() - interval '5 minutes' then raise exception 'We are getting today''s rate. Try again in a minute.' using errcode = '22023'; end if;
  if d.told_rate is not null and (d.told_rate - d.live_rate) / d.told_rate * 10000 > app._setting_num('card_rate_move_bps', 200) then
    perform app._fund_ask(d.id);
    v_say := 'The rate moved again. It is now worth ' || app._usd(floor(d.amount * d.live_rate * 100 * (10000 - app._setting_num('card_fund_fee_bps', 400)) / 10000)::bigint) || '. Choose Credit it again to take that, or send it back.';
    return jsonb_build_object('ok', false, 'error', v_say, 'say', v_say);
  end if;
  r := app._fund_credit(d.id, d.live_rate);
  return jsonb_build_object('ok', true, 'say', '✅ ' || app._usd((r ->> 'net_cents')::bigint) || ' is on your card, at today''s rate.') || r;
end $$;
-- a release by two Admins remembers the verdict it overrules, so the same verdict later is no news
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure, $a$update pb.fund_deposit set screening = 'clear' where id = d.id;$a$,
  $a$update pb.fund_deposit set released_over = case when screening in ('review', 'blocked') then screening end, screening = 'clear' where id = d.id;$a$);

-- ------------------------------------------------------------------------------------------------ tier changes reach the issuer (B23)
create function app._tier_cards(p_holder uuid, t pb.card_tier) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card;
begin
  -- a card on a screen takes the new design; a plastic one keeps the design it was made with
  update pb.card set design = t.key, colour = case when colour = 'pink' and t.key <> 'piglet' then 'black' else colour end where cardholder_id = p_holder and status <> 'terminated' and kind <> 'physical';
  for k in select * from pb.card where cardholder_id = p_holder and status <> 'terminated' order by id loop
    perform app._icmd('tier:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'limits', p_holder, k.id, jsonb_build_object('tx', least(coalesce(k.per_tx_cents, t.limit_tx_cents), t.limit_tx_cents),
      'day', least(coalesce(k.daily_cents, t.limit_day_cents), t.limit_day_cents), 'month', least(coalesce(k.monthly_cents, t.limit_month_cents), t.limit_month_cents), 'design', k.design));
  end loop;
end $$;
select pg_temp.patch_fn('app._tier_set(uuid, text, text, text, text)'::regprocedure, $a$  perform app._cev(p_holder, case when t.rank >$a$, $a$  perform app._tier_cards(p_holder, t);
  perform app._cev(p_holder, case when t.rank >$a$);

-- ------------------------------------------------------------------------------------------------ authorization (L6 L8)
create or replace function app._spent_since(p_card uuid, p_since timestamptz) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  -- settled in part: what settled and what is still held both count
  select coalesce(sum(coalesce(settled_cents + hold_cents, amount_cents)), 0) from pb.card_tx where card_id = p_card and kind in ('purchase', 'atm') and status in ('pending', 'settled') and auth_at >= p_since
$$;
select pg_temp.patch_fn('app._auth_check(pb.card, pb.cardholder, bigint, integer, text, text, text)'::regprocedure,
  $a$  if p_card.kind = 'disposable' and p_card.terminated_at is not null then return 'card_frozen'; end if;$a$,
  $a$  -- a single-use card: one payment, waiting or settled (a merchant's check of 0 does not use it up)
  if p_card.kind = 'disposable' and exists (select 1 from pb.card_tx where card_id = p_card.id and kind in ('purchase', 'atm') and status in ('pending', 'settled') and amount_cents > 0) then return 'card_used'; end if;$a$);
select pg_temp.patch_fn('app.card_auth_decide(jsonb)'::regprocedure, $a$coalesce(nullif(p ->> 'currency', ''), 'USD')$a$, $a$v_cur$a$);
select pg_temp.patch_fn('app.card_auth_decide(jsonb)'::regprocedure, $a$v_pts int;
begin$a$, $a$v_pts int; v_cur text := left(upper(coalesce(nullif(p ->> 'currency', ''), 'USD')), 3);
begin
  -- the balance is US dollars: another currency counts only by the dollar amount the issuer bills
  if v_cur <> 'USD' then
    if upper(p ->> 'billing_currency') = 'USD' and (p ->> 'billing_amount') ~ '^[0-9]{1,15}$' then v_amt := (p ->> 'billing_amount')::bigint; v_cur := 'USD'; else v_amt := 0; v_code := 'currency_unsupported'; end if;
  end if;$a$);
select pg_temp.cut_fn('app.card_auth_decide(jsonb)'::regprocedure, $a$v_code := app._auth_check($a$, $a$  insert into pb.card_tx$a$,
  $a$-- the same question asked twice at once: the second one waited for the card and gets the first one's answer
  select * into t from pb.card_tx where auth_id = p ->> 'auth_id';
  if found then return jsonb_build_object('approve', t.status <> 'declined', 'decline_code', t.decline_code, 'hold_id', t.id); end if;
  if v_code is null then v_code := app._auth_check(c, h, v_amt, v_mcc, nullif(p ->> 'merchant_id', ''), p ->> 'channel', nullif(p ->> 'country', '')); end if;
$a$);
select pg_temp.patch_fn('app._notify_decline(pb.card_tx)'::regprocedure, $a$jsonb_build_object('amount', app._usd(p_tx.amount_cents),$a$,
  $a$jsonb_build_object('amount', case when p_tx.currency = 'USD' then app._usd(p_tx.amount_cents) else 'a payment in ' || p_tx.currency end,$a$);

-- ------------------------------------------------------------------------------------------------ what comes back on a payment (M4 M5 S3)
alter table pb.card_tx add column charged_back_cents bigint not null default 0 check (charged_back_cents >= 0);
alter table pb.dispute add column won_cents bigint not null default 0 check (won_cents >= 0);   -- what this dispute put on the balance and is still there
alter table pb.points_lot add column moved_back int not null default 0 check (moved_back >= 0), add constraint points_lot_back check (clawed + moved_back <= pts);   -- taken back after the lot was usable (points_move)
alter table pb.referral_earning add column clawed_cents bigint not null default 0 check (clawed_cents >= 0), add column taken_cents bigint not null default 0;
alter table pb.cardholder add column referral_owed_cents bigint not null default 0;   -- paid for purchases that came back since: taken from later referral pay
-- what happened before this migration
update pb.dispute d set won_cents = e.cents from pb.money_txn x join pb.money_entry e on e.txn_id = x.id join pb.money_account a on a.id = e.account_id and a.kind = 'holder' where x.key = 'cbwon:' || d.issuer_dispute_id and e.cents > 0;
update pb.card_tx t set charged_back_cents = greatest(least(q.c, t.settled_cents - t.refunded_cents), 0) from (select tx_id, sum(won_cents) c from pb.dispute where won_cents > 0 group by 1) q where q.tx_id = t.id and t.settled_cents is not null;
update pb.points_lot l set moved_back = least(q.n, l.pts - l.clawed) from (select ref_id, sum(-delta)::int n from pb.points_move where kind = 'clawback' and ref_type = 'card_tx' group by 1) q where q.ref_id = l.tx_id::text and l.state = 'available';

-- Points follow what was really paid: each lot loses the share of the purchase that came back, and gets it again when a
-- won dispute is reversed. Returns the points taken now.
drop function app._claw(uuid, bigint, boolean);
create function app._points_sync(p_tx uuid) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.points_lot; t pb.card_tx; v int; b int; v_total int := 0;
begin
  select * into t from pb.card_tx where id = p_tx;
  for l in select * from pb.points_lot where tx_id = p_tx and state <> 'void' order by id for update loop
    v := case when coalesce(t.settled_cents, 0) > 0 then ceil(l.pts::numeric * least(t.refunded_cents + t.charged_back_cents, t.settled_cents) / t.settled_cents)::int else 0 end - l.clawed - l.moved_back;
    if v > 0 and l.state = 'available' then
      insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, note) values (l.cardholder_id, -v, 'clawback', 'card_tx', p_tx::text, 'Refund or chargeback');
      update pb.points_lot set moved_back = moved_back + v where id = l.id;
    elsif v > 0 then update pb.points_lot set clawed = clawed + v where id = l.id;
    elsif v < 0 then
      b := least(-v, l.moved_back);
      if b > 0 then insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, note) values (l.cardholder_id, b, 'adjust', 'card_tx', p_tx::text, 'A dispute decision was reversed'); end if;
      update pb.points_lot set moved_back = moved_back - b, clawed = clawed - (-v - b) where id = l.id;
    end if;
    v_total := v_total + greatest(v, 0);
  end loop;
  return v_total;
end $$;
-- Referral pay for a purchase that came back after it was paid out: owed, and taken from later referral pay first.
create function app._ref_sync(p_tx uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.referral_earning; t pb.card_tx; v_want bigint;
begin
  for e in select * from pb.referral_earning where tx_id = p_tx and status = 'paid' for update loop
    select * into t from pb.card_tx where id = p_tx;
    v_want := greatest(e.cents - floor(greatest(t.settled_cents - t.refunded_cents - t.charged_back_cents, 0) * e.bps / 10000.0)::bigint, 0);
    if v_want = e.clawed_cents then continue; end if;
    update pb.referral_earning set clawed_cents = v_want where id = e.id;
    update pb.cardholder set referral_owed_cents = referral_owed_cents + v_want - e.clawed_cents where id = e.referrer_id;
    if v_want > e.clawed_cents then
      perform app._cev(e.referrer_id, 'referral_update', jsonb_build_object('amount', app._usd(v_want - e.clawed_cents), 'status', 'taken back', 'detail', 'A purchase you earned on was refunded. This comes off your next referral pay; your card balance stays as it is.'), 'refclaw:' || e.id || ':' || v_want);
    end if;
  end loop;
end $$;
-- Give back up to p_cents on a payment: refunds and won disputes together never pass what was settled. A payment that
-- settled in parts counts as one: the named part first, then the others.
create function app._give_back(o pb.card_tx, p_cents bigint, p_dispute boolean, out given bigint, out pts int) language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.card_tx; v bigint; v_root uuid := coalesce(o.original_tx, o.id);
begin
  given := 0; pts := 0;
  for r in select * from pb.card_tx where (id = v_root or original_tx = v_root) and kind in ('purchase', 'atm') and status = 'settled' order by id = o.id desc, settled_at, id for update loop
    v := least(r.settled_cents - r.refunded_cents - r.charged_back_cents, p_cents - given);
    if v <= 0 then continue; end if;
    if p_dispute then update pb.card_tx set charged_back_cents = charged_back_cents + v where id = r.id; else update pb.card_tx set refunded_cents = refunded_cents + v where id = r.id; end if;
    pts := pts + app._points_sync(r.id);
    perform app._ref_sync(r.id);
    given := given + v;
  end loop;
end $$;
create function app._take_back(o pb.card_tx, p_cents bigint) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.card_tx; v bigint; v_left bigint := p_cents; v_root uuid := coalesce(o.original_tx, o.id);
begin
  for r in select * from pb.card_tx where (id = v_root or original_tx = v_root) and charged_back_cents > 0 order by id = o.id desc, settled_at, id for update loop
    v := least(r.charged_back_cents, v_left);
    if v <= 0 then exit; end if;
    update pb.card_tx set charged_back_cents = charged_back_cents - v where id = r.id;
    perform app._points_sync(r.id);
    perform app._ref_sync(r.id);
    v_left := v_left - v;
  end loop;
end $$;
select pg_temp.patch_fn('app._spend_90d(uuid)'::regprocedure, 'settled_cents - refunded_cents', 'settled_cents - refunded_cents - charged_back_cents');
select pg_temp.patch_fn('app._after_spend(pb.card_tx)'::regprocedure, 'settled_cents - refunded_cents', 'settled_cents - refunded_cents - charged_back_cents');
select pg_temp.patch_fn('app._referral_pay()'::regprocedure, 't.settled_cents - t.refunded_cents', 't.settled_cents - t.refunded_cents - t.charged_back_cents');
select pg_temp.patch_fn('app._referral_pay()'::regprocedure, $a$t pb.card_tx; v bigint;$a$, $a$t pb.card_tx; v bigint; v_take bigint;$a$);
select pg_temp.cut_fn('app._referral_pay()'::regprocedure, $a$    perform app._post('ref:' || e.id,$a$, $a$    n := n + 1;$a$,
  $a$    -- what is owed for purchases that came back is taken first
    perform app._bal_lock(e.referrer_id);
    select least(referral_owed_cents, v) into v_take from pb.cardholder where id = e.referrer_id for update;
    if v_take <> 0 then update pb.cardholder set referral_owed_cents = referral_owed_cents - v_take where id = e.referrer_id; end if;
    if v - v_take > 0 then
      perform app._post('ref:' || e.id, 'referral_paid', e.referrer_id, 'referral_earning', e.id::text, 'Referral earning',
        jsonb_build_array(jsonb_build_object('k', 'referrals', 'c', v_take - v), jsonb_build_object('k', 'holder', 'h', e.referrer_id, 'c', v - v_take)));
      perform app._icmd('credit:ref:' || e.id, 'credit', e.referrer_id, null, jsonb_build_object('cents', v - v_take, 'memo', 'Referral earning'));
    end if;
    update pb.referral_earning set status = 'paid', paid_at = now(), cents = v, taken_cents = v_take where id = e.id;
$a$);
select pg_temp.patch_fn('app._op_refer(pb.cardholder, jsonb)'::regprocedure, $a$'lifetime_cents', (select coalesce(sum(cents), 0)$a$, $a$'owed_back_cents', greatest(c.referral_owed_cents, 0), 'lifetime_cents', (select coalesce(sum(cents - clawed_cents), 0)$a$);
select pg_temp.patch_fn('app._tx_json(pb.card_tx)'::regprocedure, $a$sum(pts - clawed)$a$, $a$sum(pts - clawed - moved_back)$a$);

-- ------------------------------------------------------------------------------------------------ issuer events about money (H3 H4 M4 S3 B22)
create index card_tx_held on pb.card_tx (auth_at) where hold_cents > 0;
create function app._hold_release(t pb.card_tx, p_cents bigint, p_key text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n pb.card_tx;
begin
  if p_cents > 0 and app._post(p_key, 'card_release', t.cardholder_id, 'card_tx', t.id::text, 'Released: ' || t.merchant_name,
    jsonb_build_array(jsonb_build_object('k', 'hold', 'h', t.cardholder_id, 'c', -p_cents), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', p_cents))) is null then return; end if;
  update pb.card_tx set hold_cents = hold_cents - p_cents, status = case when status = 'pending' and hold_cents = p_cents then 'reversed' else status end where id = t.id returning * into n;
  if n.status = 'reversed' then update pb.points_lot set state = 'void' where tx_id = n.id and state = 'pending'; end if;
  perform app._cev(n.cardholder_id, 'card_reversal', jsonb_build_object('amount', app._usd(p_cents), 'merchant', n.merchant_name, 'balance', app._usd(app._bal(n.cardholder_id))), p_key);
end $$;
create function app._iev_reversed(e pb.issuer_event) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx;
begin
  select * into t from pb.card_tx where auth_id = e.payload ->> 'authId';
  if t.id is null then return 'wait'; end if;
  perform app._money_lock(t.cardholder_id);
  select * into t from pb.card_tx where id = t.id for update;
  if t.status = 'pending' or t.hold_cents > 0 then perform app._hold_release(t, least(coalesce(nullif(e.payload ->> 'amount', '')::bigint, t.hold_cents), t.hold_cents), 'rev:' || e.event_id); end if;
  return 'done';
end $$;
-- A payment settles. The first settlement of a waiting payment takes that payment's row; every other one (the next part
-- of a split payment, or one for a payment that was declined, released or never seen) is a payment of its own, posted in
-- full. A part leaves the rest of the hold in place until the issuer says it is the last one ("final"), releases it, or
-- card_hold_days pass; merchants that hold more than the price (card_preauth_mccs) and cash machines settle once.
create function app._iev_cleared(e pb.issuer_event) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p jsonb := e.payload; o pb.card_tx; t pb.card_tx; c pb.card; h pb.cardholder; v_amt bigint := (p ->> 'amount')::bigint; v_use bigint; v_rest bigint; v_pts int; v_tell boolean := false; v_was text;
begin
  if p ->> 'authId' is not null then select * into o from pb.card_tx where auth_id = p ->> 'authId'; end if;
  if o.id is null and p ->> 'authId' is not null and e.received_at > now() - interval '10 minutes' then return 'wait'; end if;
  select * into c from pb.card where case when o.id is not null then id = o.card_id else issuer_card_id = p ->> 'cardId' end;
  if o.id is null and c.id is null then raise exception 'cleared transaction for an unknown card'; end if;
  perform app._money_lock(coalesce(o.cardholder_id, c.cardholder_id));
  select * into t from pb.card_tx where issuer_tx_id = p ->> 'txId';
  if t.id is not null then
    if t.settled_cents <> v_amt then perform app._money_todo('A settled payment was sent again with another amount (' || app._usd(t.settled_cents) || ', then ' || app._usd(v_amt) || ')', t.cardholder_id, 'clearamt:' || (p ->> 'txId')); end if;
    return 'done';
  end if;
  if p ->> 'authId' is not null then select * into o from pb.card_tx where auth_id = p ->> 'authId' for update; end if;
  v_was := o.status;
  if v_was = 'pending' then t := o;
  else
    v_tell := v_was is distinct from 'settled';   -- no message was sent for this payment, or it said declined or released
    insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, original_tx, status, amount_cents, merchant_name, merchant_id, mcc, country, channel, auth_at, event_id)
    values (coalesce(o.cardholder_id, c.cardholder_id), c.id, case when o.id is null then p ->> 'authId' end, coalesce(o.kind, 'purchase'), o.id, 'pending', v_amt, coalesce(o.merchant_name, left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80)),
            coalesce(o.merchant_id, left(p #>> '{merchant,id}', 60)), coalesce(o.mcc, nullif(p ->> 'mcc', '')::int), o.country, o.channel, case when v_was = 'settled' then o.auth_at else now() end, e.id) returning * into t;
    if v_was = 'declined' then perform app._money_todo('A payment we declined was charged anyway: ' || app._usd(v_amt) || ' at ' || t.merchant_name || '. Ask the issuer', t.cardholder_id, 'forced:' || t.id); end if;
  end if;
  v_use := least(coalesce(o.hold_cents, 0), v_amt); v_rest := coalesce(o.hold_cents, 0) - v_use;
  if v_rest > 0 and not coalesce((p ->> 'final')::boolean, o.kind = 'atm' or coalesce(o.mcc = any (app._mcc_list('card_preauth_mccs')), false)) then v_rest := 0; end if;
  perform app._post('clear:' || (p ->> 'txId'), 'card_settle', t.cardholder_id, 'card_tx', t.id::text, 'Paid: ' || t.merchant_name,
    jsonb_build_array(jsonb_build_object('k', 'hold', 'h', t.cardholder_id, 'c', -v_use - v_rest), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_use + v_rest - v_amt), jsonb_build_object('k', 'network', 'c', v_amt)));
  update pb.card_tx set hold_cents = hold_cents - v_use - v_rest where id = o.id;
  update pb.card_tx set status = 'settled', settled_cents = v_amt, issuer_tx_id = p ->> 'txId', settled_at = coalesce((p ->> 'at')::timestamptz, now()) where id = t.id returning * into t;
  update pb.cardholder set last_spend_at = now() where id = t.cardholder_id returning * into h;
  -- points: only what settled counts, and the estimate made for the hold leaves the monthly cap first
  update pb.points_lot set pts = 0 where tx_id = t.id and source = 'spend' and state = 'pending';
  v_pts := app._earn_pts(h, v_amt, t.mcc);
  update pb.points_lot set pts = v_pts, state = case when v_pts > 0 then 'confirmed' else 'void' end, available_at = now() + make_interval(days => app._setting_num('card_points_unlock_days', 7)::int) where tx_id = t.id and source = 'spend' and state = 'pending';
  if not found and v_pts > 0 then
    insert into pb.points_lot (cardholder_id, source, tx_id, pts, state, available_at) values (h.id, 'spend', t.id, v_pts, 'confirmed', now() + make_interval(days => app._setting_num('card_points_unlock_days', 7)::int));
  end if;
  perform app._after_spend(t);
  if v_tell then perform app._notify_auth(t); end if;
  perform app._below_zero(t.cardholder_id);
  -- a single-use card ends after its first settled payment
  if c.kind = 'disposable' and c.status <> 'terminated' then
    update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = 'disposable_used' where id = c.id;
    perform app._icmd('term:' || c.id, 'terminate', c.cardholder_id, c.id, jsonb_build_object('reason', 'disposable_used'));
  end if;
  return 'done';
end $$;
create function app._iev_refund(e pb.issuer_event) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p jsonb := e.payload; o pb.card_tx; t pb.card_tx; c pb.card; v_amt bigint := (p ->> 'amount')::bigint; v_give bigint; v_pts int := 0;
begin
  select * into o from pb.card_tx where issuer_tx_id = p ->> 'originalTxId';
  if o.id is null and p ->> 'originalTxId' is not null and e.received_at > now() - interval '10 minutes' then return 'wait'; end if;
  select * into c from pb.card where case when o.id is not null then id = o.card_id else issuer_card_id = p ->> 'cardId' end;
  if o.id is null and c.id is null then raise exception 'refund for an unknown card'; end if;
  perform app._money_lock(coalesce(o.cardholder_id, c.cardholder_id));
  if exists (select 1 from pb.card_tx where issuer_tx_id = p ->> 'txId') then return 'done'; end if;
  if o.id is not null then
    select g.given, g.pts into v_give, v_pts from app._give_back(o, v_amt, false) g;
    if v_give < v_amt then
      perform app._money_todo('A refund of ' || app._usd(v_amt) || ' at ' || o.merchant_name || ' is more than was left of the payment: ' || app._usd(v_give) || ' was credited. Check the rest', o.cardholder_id, 'refundover:' || (p ->> 'txId'));
    end if;
  else
    v_give := v_amt;
    if p ->> 'originalTxId' is not null then perform app._money_todo('A refund of ' || app._usd(v_amt) || ' names a payment we do not know. It was credited: check it', c.cardholder_id, 'refundof:' || (p ->> 'txId')); end if;
  end if;
  if v_give <= 0 then return 'done'; end if;
  insert into pb.card_tx (cardholder_id, card_id, issuer_tx_id, kind, original_tx, status, amount_cents, settled_cents, merchant_name, merchant_id, mcc, settled_at, event_id)
  values (coalesce(o.cardholder_id, c.cardholder_id), c.id, p ->> 'txId', 'refund', o.id, 'settled', v_give, v_give, coalesce(o.merchant_name, left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80)), o.merchant_id, o.mcc, now(), e.id) returning * into t;
  perform app._post('refund:' || (p ->> 'txId'), 'card_refund', t.cardholder_id, 'card_tx', t.id::text, 'Refund: ' || t.merchant_name,
    jsonb_build_array(jsonb_build_object('k', 'network', 'c', -v_give), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_give)));
  if o.id is not null then perform app._merchant_loop(o); end if;
  perform app._cev(t.cardholder_id, 'card_refund', jsonb_build_object('amount', app._usd(v_give), 'merchant', t.merchant_name, 'balance', app._usd(app._bal(t.cardholder_id)), 'points', v_pts), 'refund:' || t.id);
  return 'done';
end $$;
create function app._iev_dispute(e pb.issuer_event) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p jsonb := e.payload; t pb.card_tx; d pb.dispute; v_amt bigint := (p ->> 'amount')::bigint; v_give bigint; v_id text := p ->> 'disputeId';
begin
  select * into t from pb.card_tx where issuer_tx_id = p ->> 'txId';
  if t.id is null then
    if e.received_at > now() - interval '10 minutes' then return 'wait'; end if;
    perform app._money_todo('A dispute update (' || replace(e.type, 'chargeback.', '') || ', ' || app._usd(v_amt) || ') names a payment we do not know', null, 'cbunknown:' || v_id || ':' || e.type);
    return 'done';
  end if;
  perform app._money_lock(t.cardholder_id);
  select * into d from pb.dispute where issuer_dispute_id = v_id for update;
  if e.type = 'chargeback.won' then
    if d.won_cents > 0 then return 'done'; end if;   -- already paid for this dispute
    select g.given into v_give from app._give_back(t, v_amt, true) g;
    if v_give < v_amt then
      perform app._money_todo('A dispute was won for ' || app._usd(v_amt) || ' at ' || t.merchant_name || ', more than was left of the payment: ' || app._usd(v_give) || ' was credited. Check the rest', t.cardholder_id, 'cbover:' || v_id);
    end if;
    if v_give > 0 then
      perform app._post('cbwon:' || v_id || case when exists (select 1 from pb.money_txn where key = 'cbwon:' || v_id) then ':' || e.event_id else '' end, 'chargeback_won', t.cardholder_id, 'card_tx', t.id::text, 'Dispute won: ' || t.merchant_name,
        jsonb_build_array(jsonb_build_object('k', 'network', 'c', -v_give), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_give)));
    end if;
    perform app._dispute_event(t, e.type, v_id, v_give);
    update pb.dispute set won_cents = v_give where issuer_dispute_id = v_id;
  elsif e.type = 'chargeback.lost' and d.won_cents > 0 then
    -- the network changed its mind after a win: the credit goes back
    perform app._post('cbrev:' || v_id || ':' || e.event_id, 'chargeback_reversed', t.cardholder_id, 'card_tx', t.id::text, 'Dispute decision reversed: ' || t.merchant_name,
      jsonb_build_array(jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', -d.won_cents), jsonb_build_object('k', 'network', 'c', d.won_cents)));
    perform app._take_back(t, d.won_cents);
    update pb.dispute set won_cents = 0 where id = d.id;
    perform app._dispute_event(t, e.type, v_id, -d.won_cents);
    perform app._money_todo('A won dispute was reversed: ' || app._usd(d.won_cents) || ' at ' || t.merchant_name || ' went back to the merchant. Check it with the issuer', t.cardholder_id, 'cbrev:' || v_id);
    perform app._below_zero(t.cardholder_id);
  elsif e.type = 'chargeback.opened' and d.status in ('won', 'lost') then return 'done';   -- a late notice: it is decided already
  elsif e.type in ('chargeback.opened', 'chargeback.representment') and exists (select 1 from pb.dispute x where x.tx_id = t.id and x.status in ('submitted', 'sent', 'merchant_response') and x.id is distinct from d.id and (d.id is not null or x.issuer_dispute_id is not null)) then
    perform app._money_todo('The issuer has two open disputes on one payment (' || t.merchant_name || '). Ask which one counts', t.cardholder_id, 'cbtwo:' || t.id);
  else perform app._dispute_event(t, e.type, v_id, v_amt); end if;
  return 'done';
end $$;
select pg_temp.cut_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $a$  when 'authorization.reversed' then$a$, $a$  when 'card.status_changed' then$a$,
  $a$  when 'authorization.reversed' then return app._iev_reversed(e);
  when 'transaction.cleared' then return app._iev_cleared(e);
  when 'transaction.refund' then return app._iev_refund(e);
  when 'chargeback.opened', 'chargeback.representment', 'chargeback.won', 'chargeback.lost' then return app._iev_dispute(e);
$a$);
-- declined at the issuer after we said yes: the hold goes back
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $a$if exists (select 1 from pb.card_tx where auth_id = p ->> 'authId') then return 'done'; end if;   -- decided here (JIT)$a$,
  $a$if exists (select 1 from pb.card_tx where auth_id = p ->> 'authId') then return case e.type when 'authorization.declined' then app._iev_reversed(e) else 'done' end; end if;   -- decided here (JIT)$a$);
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $a$ o pb.card_tx; v_amt bigint := nullif(p ->> 'amount', '')::bigint; v_hold bigint; v_extra bigint; v_pts int; v_r jsonb; v_d record;$a$,
  $a$ v_amt bigint := nullif(p ->> 'amount', '')::bigint; v_pts int;$a$);
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $a$    insert into pb.todo (title, url, source, dedupe) values (left(case when e.type = 'fee.charged'$a$,
  $a$    perform app._below_zero(h.id);
    insert into pb.todo (title, url, source, dedupe) values (left(case when e.type = 'fee.charged'$a$);
-- an event that waited an hour for one that never came goes to the team
select pg_temp.patch_fn('app.issuer_events_process(integer)'::regprocedure, $a$error = 'waiting for an earlier event' where id = e.id;$a$,
  $a$error = 'waiting for an earlier event' where id = e.id;
        if e.received_at < now() - interval '1 hour' then perform app._money_todo('An issuer event waited an hour for the payment it belongs to: ' || e.type, null, 'ievwait:' || e.id); end if;$a$);

select pg_temp.patch_fn('app._dispute_event(pb.card_tx, text, text, bigint)'::regprocedure, $a$order by created_at desc limit 1 for update;$a$, $a$order by issuer_dispute_id = p_dispute desc nulls last, created_at desc limit 1 for update;$a$);
select pg_temp.patch_fn('app._dispute_event(pb.card_tx, text, text, bigint)'::regprocedure, $a$when 'won' then app._usd(p_amount) || ' is back on your card.' else 'The card network decided for the merchant. The money stays with them.' end;$a$,
  $a$when 'won' then case when p_amount > 0 then app._usd(p_amount) || ' is back on your card.' else 'You won. The merchant had already paid this back, so there is nothing more to add.' end
    -- below zero: a win that was paid before is taken back
    else case when p_amount < 0 then 'The card network changed its decision, so ' || app._usd(-p_amount) || ' went back to the merchant.' else 'The card network decided for the merchant. The money stays with them.' end end;$a$);
select pg_temp.patch_fn('app._op_dispute_open(pb.cardholder, jsonb)'::regprocedure, $a$  if coalesce(p ->> 'reason', '') not in ('not_me'$a$,
  $a$  if t.settled_cents - t.refunded_cents - t.charged_back_cents <= 0 then raise exception 'This payment was already paid back to you in full.' using errcode = '22023'; end if;
  if coalesce(p ->> 'reason', '') not in ('not_me'$a$);
select pg_temp.patch_fn('app._op_dispute_open(pb.cardholder, jsonb)'::regprocedure, 't.settled_cents - t.refunded_cents), 1)', 't.settled_cents - t.refunded_cents - t.charged_back_cents), 1)');

-- holds nobody used: the rest of a payment settled in part, and payments that never settled (a late settlement still
-- posts in full, as a payment of its own)
create function app._hold_sweep() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; t pb.card_tx; n int := 0;
begin
  for r in select x.id, x.cardholder_id from pb.card_tx x where x.hold_cents > 0 and (
      (x.status = 'pending' and x.auth_at < now() - make_interval(days => app._setting_num('card_auth_days', 30)::int))
      or (x.status = 'settled' and greatest(x.settled_at, (select max(y.settled_at) from pb.card_tx y where y.original_tx = x.id and y.kind <> 'refund')) < now() - make_interval(days => app._setting_num('card_hold_days', 7)::int)))
    order by x.cardholder_id, x.auth_at limit 50 loop
    perform app._money_lock(r.cardholder_id);
    select * into t from pb.card_tx where id = r.id for update;
    if t.hold_cents > 0 then perform app._hold_release(t, t.hold_cents, 'holdend:' || t.id || ':' || t.hold_cents); n := n + 1; end if;
  end loop;
  return n;
end $$;
select pg_temp.patch_fn('app.card_tick()'::regprocedure, $a$  perform app._fund_expire();$a$, $a$  perform app._fund_expire();
  perform app._hold_sweep();$a$);

-- ------------------------------------------------------------------------------------------------ a returned balance is set aside at the decision (H6)
alter table pb.money_account drop constraint money_account_kind_check;
-- returning: balances set aside at a decision and not sent yet; returns: balances sent back
alter table pb.money_account add constraint money_account_kind_check check (kind in ('holder', 'hold', 'funding', 'fees', 'network', 'rewards', 'tiers', 'concierge', 'adjust', 'returning', 'returns', 'referrals'));
do $$
declare v text := (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'pb.card_approval'::regclass and conname = 'card_approval_kind_check');
begin   -- one more kind next to the ones that are there
  if position('''case_return''' in v) = 0 then
    alter table pb.card_approval drop constraint card_approval_kind_check;
    execute 'alter table pb.card_approval add constraint card_approval_kind_check ' || replace(v, 'ARRAY[', 'ARRAY[''case_return''::text, ');
  end if;
end $$;
create function app._return_set_aside(k pb.card_case, p_cents bigint, p_staff uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._post('retwait:' || k.id, 'balance_set_aside', k.cardholder_id, 'card_case', k.id::text, 'Balance set aside to send back',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', k.cardholder_id, 'c', -p_cents), jsonb_build_object('k', 'returning', 'c', p_cents)), p_staff) is not null then
    perform app._icmd('ret:' || k.id, 'debit', k.cardholder_id, null, jsonb_build_object('cents', p_cents, 'memo', 'Balance returned'));
  end if;
end $$;
select pg_temp.patch_fn('app._adm_card_case_decide(uuid, jsonb)'::regprocedure, $a$ v_ret bigint;$a$, $a$ v_ret bigint; v_ok bigint;$a$);
select pg_temp.patch_fn('app._adm_card_case_decide(uuid, jsonb)'::regprocedure, $a$  v_ret := case when v_out = 'returned' then app._bal(k.cardholder_id) end;$a$,
  $a$  if v_out = 'returned' then
    perform app._money_lock(k.cardholder_id);
    v_ret := greatest(app._bal(k.cardholder_id), 0);
    if v_ret > app._setting_num('card_two_person_usd', 250) * 100 then
      -- approved: a row another Admin decided for this very case (app._adm_card_approval_decide), never a value from the form
      select (a.payload ->> 'cents')::bigint into v_ok from pb.card_approval a where a.id = nullif(p ->> 'approval', '')::uuid and a.kind = 'case_return' and a.approved and a.payload ->> 'id' = k.id::text;
      if v_ok is null then
        if exists (select 1 from pb.card_approval a where a.kind = 'case_return' and a.decided_at is null and a.payload ->> 'id' = k.id::text) then raise exception 'This return already waits for a second Admin.' using errcode = '22023'; end if;
        return app._approval(p_staff, 'case_return', jsonb_build_object('id', k.id, 'outcome', 'returned', 'decision', p ->> 'decision', 'cents', v_ret), 'Send the balance of ' || app._usd(v_ret) || ' back for case ' || app._case_no(k.number));
      end if;
      if v_ret > v_ok then raise exception 'The balance is % now, more than the % asked for. Refuse this one and decide the case again.', app._usd(v_ret), app._usd(v_ok) using errcode = '22023'; end if;
    end if;
  end if;$a$);
select pg_temp.patch_fn('app._adm_card_case_decide(uuid, jsonb)'::regprocedure, $a$  if v_out = 'returned' and v_ret > 0 then
$a$, $a$  if v_out = 'returned' and v_ret > 0 then
    perform app._return_set_aside(k, v_ret, p_staff);
$a$);
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure, $a$  elsif a.kind = 'deposit_release' then$a$,
  $a$  elsif a.kind = 'case_return' then perform app._adm_card_case_decide(a.requested_by, a.payload || jsonb_build_object('approval', a.id));
  elsif a.kind = 'deposit_release' then$a$);
select pg_temp.cut_fn('app._adm_card_case_returned(uuid, jsonb)'::regprocedure, $a$  perform app._post('return:'$a$, $a$  update pb.card_case set return_status = 'paid'$a$,
  $a$  if not exists (select 1 from pb.money_txn where key = 'retwait:' || k.id) then   -- decided before the money was set aside at the decision
    perform app._money_lock(k.cardholder_id);
    if app._bal(k.cardholder_id) < k.return_cents then raise exception 'The balance is %, less than the % to send back. Check what was spent since the decision.', app._usd(app._bal(k.cardholder_id)), app._usd(k.return_cents) using errcode = '22023'; end if;
    perform app._return_set_aside(k, k.return_cents, p_staff);
  end if;
  perform app._post('return:' || k.id, 'balance_returned', k.cardholder_id, 'card_case', k.id::text, left('Balance returned: ' || (p ->> 'ref'), 200),
    jsonb_build_array(jsonb_build_object('k', 'returning', 'c', -k.return_cents), jsonb_build_object('k', 'returns', 'c', k.return_cents)), p_staff);
  if app._bal(k.cardholder_id) > 0 then perform app._money_todo(app._usd(app._bal(k.cardholder_id)) || ' came in after the balance of case ' || app._case_no(k.number) || ' was sent back', k.cardholder_id, 'retmore:' || k.id); end if;
$a$);

-- ------------------------------------------------------------------------------------------------ operations: previews and one at a time (L4 S4)
alter table app.holder_op add column preview boolean not null default false;   -- the operation answers a preview without doing anything
update app.holder_op set preview = true where op in ('redeem', 'tier_buy', 'concierge_pay', 'physical_order');
select pg_temp.patch_fn('app._holder_run(pb.cardholder, text, jsonb, text, boolean)'::regprocedure, $a$  perform set_config('app.via', p_via, true);$a$,
  $a$  if coalesce((p ->> 'preview')::boolean, false) and not o.preview then raise exception 'That action has no preview.' using errcode = '22023'; end if;
  perform set_config('app.via', p_via, true);$a$);
select pg_temp.patch_fn('app._holder_run(pb.cardholder, text, jsonb, text, boolean)'::regprocedure, $a$  execute format('select app.%I($1, $2)', o.fn)$a$,
  $a$  if o.money then perform app._money_lock(c.id); end if;   -- one money action of a person at a time
  execute format('select app.%I($1, $2)', o.fn)$a$);
select pg_temp.patch_fn('app.ch_confirm_get(uuid, text)'::regprocedure, $a$where op = w.op)$a$, $a$where op = w.op and preview)$a$);

-- ------------------------------------------------------------------------------------------------ concierge and licence transfers carry their time (November finding 10)
alter table pb.payment add column chain_at timestamptz;
select pg_temp.patch_fn('app.fake_chain_find(text, text, text)'::regprocedure, $a$'confirmations', confirmations)$a$, $a$'confirmations', confirmations, 'at', at)$a$);
drop function app.pay_match(text, text, text, numeric, int, numeric);
-- One transfer seen at a receiving address. A transfer already in the ledger keeps its target; a new one belongs to the
-- open quote, or else the open licence invoice, with exactly its amount on that route, made no later than the transfer
-- (2 minutes of clock difference are fine). Anything else, a transfer with no time too, is recorded once as unmatched
-- and opens a to-do for a person.
create function app.pay_match(p_token text, p_network text, p_txid text, p_amount numeric, p_confirmations int, p_fiat numeric default null, p_at timestamptz default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p pb.payment; v uuid; v_since timestamptz; v_lic boolean := false; v_amt numeric(20, 6) := round(p_amount, 6); r jsonb;
begin
  if coalesce(length(p_txid), 0) not between 8 and 120 then return jsonb_build_object('ok', false); end if;
  select * into p from pb.payment where txid = p_txid;
  if found then
    if p.request_id is not null then return app.pay_seen(p.request_id, p_txid, p_amount, p_confirmations, p_fiat) || jsonb_build_object('kind', 'request', 'request_id', p.request_id); end if;
    if p.licence_invoice_id is not null then return app._licence_seen(p.licence_invoice_id, p_txid, p_amount, p_confirmations); end if;
    update pb.payment set confirmations = greatest(confirmations, p_confirmations) where id = p.id;
    return jsonb_build_object('ok', true, 'kind', 'unmatched');
  end if;
  select id, quoted_at into v, v_since from pb.concierge_request where token = upper(p_token) and network = lower(p_network) and status = 'quoted' and pay_amount = v_amt;
  if v is null then select id, issued_at, true into v, v_since, v_lic from pb.licence_invoice where token = upper(p_token) and network = lower(p_network) and status = 'open' and pay_amount = v_amt; end if;
  if v is not null and p_at >= v_since - interval '2 minutes' then
    r := case when v_lic then app._licence_seen(v, p_txid, p_amount, p_confirmations) else app.pay_seen(v, p_txid, p_amount, p_confirmations, p_fiat) || jsonb_build_object('kind', 'request', 'request_id', v) end;
    update pb.payment set chain_at = p_at where txid = p_txid;
    return r;
  end if;
  insert into pb.payment (network, token, txid, amount, confirmations, fiat_value, status, chain_at) values (lower(p_network), upper(p_token), p_txid, v_amt, greatest(p_confirmations, 0), p_fiat, 'unmatched', p_at);
  perform app._todo(case when v is null then 'A payment arrived that matches no open quote or invoice' when p_at is null then 'A payment has the amount of an open quote or invoice but no time: check it'
    else 'A payment has the amount of an open quote or invoice but is older than it: check it' end, '/admin/concierge', 'payments', 'payunmatched:' || p_txid);
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'kind', 'unmatched');
end $$;

select app._lock_tables();
-- only what the server calls by name; app._grant_server() would reopen functions a later release closed on purpose
revoke all on all functions in schema app from public, anon, authenticated;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('_money_lock', '_money_todo', '_below_zero', '_screen_rank', '_tier_refusal', '_tier_buy_from_balance', '_fund_credit', '_fund_ask', '_op_deposit_accept',
    '_tier_cards', '_spent_since', '_points_sync', '_ref_sync', '_give_back', '_take_back', '_hold_release', '_iev_reversed', '_iev_cleared', '_iev_refund', '_iev_dispute', '_hold_sweep', '_return_set_aside') loop
    execute format('revoke all on function %s from service_role', f);
  end loop;
end $$;
grant execute on function app.fund_waiting(), app.fund_rate_put(text, numeric), app.pay_match(text, text, text, numeric, int, numeric, timestamptz) to service_role;
update app.schema_marker set version = 66, applied_at = now();
