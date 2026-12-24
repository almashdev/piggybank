-- 0068: the cardholder account, what was missing (REQ-078).
--   Physical card activation, "Will it work?", allow once, merchant-locked cards, blocks by kind of shop with names and
--   undo, subscriptions (price rises, block, allowed in a pause), one support thread with photos, wrong-network
--   recovery, the Vault waitlist and number choice, paid tier renewal, concierge details and re-order, a code for every
--   account and referral notices, spending by month, statements for a month or a year, a notify-me switch for phone wallets.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---------------------------------------------------------------- new columns, tables, notices, reasons
alter table pb.card add column lock_on boolean not null default false, add column lock_merchant_id text check (length(lock_merchant_id) <= 60), add column lock_merchant_name text check (length(lock_merchant_name) <= 80),
  add column lock_until timestamptz, add column blocked_cats text[] not null default '{}' check (cardinality(blocked_cats) <= 20);
alter table pb.cardholder add column vault_pref int check (vault_pref between 1 and 999), add column wallet_notify boolean not null default false;
alter table pb.concierge_request add column category text check (category in ('travel', 'stay', 'tickets', 'dining', 'shopping', 'other')), add column date_from date, add column date_to date,
  add column budget_usd numeric(12, 2) check (budget_usd > 0), add column reorder_of uuid references pb.concierge_request on delete set null, add constraint concierge_request_dates check (date_to is null or date_from is null or date_to >= date_from);
create index concierge_request_reorder on pb.concierge_request (reorder_of);
create table pb.card_pass (
  id uuid primary key default gen_random_uuid(), card_id uuid not null references pb.card on delete cascade, cardholder_id uuid not null references pb.cardholder on delete cascade, tx_id uuid not null references pb.card_tx on delete cascade,
  merchant_id text, merchant_name text not null, mcc int, max_cents bigint not null check (max_cents > 0), expires_at timestamptz not null, used_tx uuid references pb.card_tx on delete set null, closed_at timestamptz, created_at timestamptz not null default now()
);
create index card_pass_card on pb.card_pass (card_id, expires_at desc);
create index card_pass_holder on pb.card_pass (cardholder_id);
create index card_pass_tx on pb.card_pass (tx_id);
create index card_pass_used on pb.card_pass (used_tx);
create table pb.sub_allow (cardholder_id uuid not null references pb.cardholder on delete cascade, merchant_id text not null check (length(merchant_id) <= 60), merchant_name text not null, created_at timestamptz not null default now(), primary key (cardholder_id, merchant_id));
create table pb.vault_waitlist (cardholder_id uuid primary key references pb.cardholder on delete cascade, joined_at timestamptz not null default now(), told_at timestamptz);
create table pb.support_photo (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade, message_id bigint not null references pb.support_message on delete cascade,
  storage_key text not null unique check (storage_key ~ '^support/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$'), content_type text not null check (content_type in ('image/jpeg', 'image/png', 'application/pdf')),
  bytes int not null check (bytes between 1 and 26214400), sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), created_at timestamptz not null default now()
);
create index support_photo_message on pb.support_photo (message_id);
create index support_photo_holder on pb.support_photo (cardholder_id);
alter table pb.card_pass enable row level security;
alter table pb.sub_allow enable row level security;
alter table pb.vault_waitlist enable row level security;
alter table pb.support_photo enable row level security;
insert into app.audit_tables (table_name) values ('card_pass'), ('sub_allow');
alter table pb.issuer_cmd drop constraint issuer_cmd_op_check;
alter table pb.issuer_cmd add constraint issuer_cmd_op_check check (op in ('cardholder', 'issue', 'freeze', 'unfreeze', 'terminate', 'limits', 'controls', 'credit', 'debit', 'threeds', 'dispute', 'ship', 'activate'));
insert into pb.setting (key, value, label, grp, kind) values
  ('card_wallets_on', 'false', 'Apple Pay and Google Pay are live (people who asked get one message)', 'card', 'switch'),
  ('card_allow_once_min', '10', 'Minutes a cardholder can allow one declined payment', 'card', 'number');
insert into pb.decline_reason (code, reason, fix, action) values
  ('merchant_locked', 'This card is locked to another shop.', 'Pay with another card, or remove the lock in Cards.', 'blocks'),
  ('lock_ended', 'This card passed its end date.', 'Change the date in Cards, or pay with another card.', 'blocks');
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('tier_renewal', false, 'rewards', 'Your {tier} year ends on {date}', 'Renew for {price} from your balance, or spend {needed} more to keep it.', '/account/tier', '⏳ Your {tier} year ends on {date}. Renew it for {price} on the tier page, or spend {needed} more to keep it.', true, true, true),
  ('referral_joined', false, 'rewards', 'A friend joined with your code', '{alias} is in. You earn from their card spend once they have spent {active}.', '/account/referral', '🐷 A friend joined with your code: {alias}. You earn from their card spend once they have spent {active}.', true, false, true),
  ('referral_paid', false, 'rewards', '{amount} from your friends', 'Your referral earnings of {day} are on your card. Balance {balance}.', '/account/referral', '🐷 {amount} from your friends is on your card, for {day}. Balance {balance}.', true, true, true),
  ('subscription_change', false, 'transactions', '{merchant} went up to {amount}', 'It was {before} last time. You can block it in Subscriptions.', '/account/subscriptions', '⏳ {merchant} went up from {before} to {amount}. You can block it in Subscriptions on the website.', true, false, true),
  ('vault_free', false, 'rewards', 'A Vault number is free', 'You are on the waitlist. Pick a number on the tier page while it is free.', '/account/tier', '🐷 A Vault number is free. You are on the waitlist: pick yours on the tier page.', true, false, true),
  ('wallet_ready', false, 'card', 'Apple Pay and Google Pay are here', 'Open Cards to add your card to your phone.', '/account/cards', '✅ Apple Pay and Google Pay are here. Open Cards to add your card to your phone.', true, false, true);

-- ---------------------------------------------------------------- physical card activation
create function app._op_card_activate(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); s pb.card_shipment; e text;
begin
  select * into s from pb.card_shipment where card_id = k.id;
  if k.kind <> 'physical' then raise exception 'Only a physical card is activated.' using errcode = '22023'; end if;
  if k.status in ('active', 'frozen') then return jsonb_build_object('ok', true, 'say', 'This card is already active.'); end if;
  if k.status = 'terminated' then raise exception 'This card has ended.' using errcode = '22023'; end if;
  if k.issuer_card_id is null or (k.status <> 'shipped' and coalesce(s.status, '') not in ('shipped', 'delivered')) then raise exception 'This card is not sent yet. Activate it when it arrives.' using errcode = '22023'; end if;
  if coalesce((p ->> 'have_it')::boolean, false) is not true then raise exception 'Tick that you hold the card in your hand.' using errcode = '22023'; end if;
  e := app._pin_gate(c, p, 'activate');
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  perform app._icmd('activate:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'activate', c.id, k.id, '{}');
  return jsonb_build_object('ok', true, 'say', '✅ Your card is being activated. It is ready in a few seconds.');
end $$;
select pg_temp.patch_fn('app.issuer_cmd_done(bigint,boolean,jsonb,text)'::regprocedure, '  elsif m.op = ''issue'' then',
  '  elsif m.op = ''activate'' then
    update pb.card set status = ''active'', activated_at = now() where id = m.card_id and kind = ''physical'' and status in (''pending_ship'', ''shipped'') returning * into k;
    if k.id is not null then
      if k.vault_number is not null then update pb.vault_unit set status = ''activated'', updated_at = now() where number = k.vault_number; end if;
      update pb.card_shipment set status = ''delivered'', delivered_at = coalesce(delivered_at, now()), updated_at = now(), purge_at = now() + make_interval(days => app._setting_num(''card_address_purge_days'', 90)::int) where card_id = k.id and status = ''shipped'';
      perform app._cev(k.cardholder_id, ''card_shipping'', jsonb_build_object(''card'', app._card_label(k), ''status'', ''activated'', ''detail'', ''It is ready to use.''), ''act:'' || k.id);
    end if;
  elsif m.op = ''issue'' then');
-- the issuer's own "shipped" and "delivered" move the order too (the order said "we are making your card" for ever, with no way to activate); a late one never undoes an active card
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, 'update pb.card set status = case e.type when ''card.shipped'' then ''shipped'' when ''card.activated''',
$r$update pb.card_shipment set status = replace(e.type, 'card.', ''), tracking = coalesce(left(nullif(btrim(p ->> 'tracking'), ''), 80), tracking), updated_at = now(),
           shipped_at = coalesce(shipped_at, now()), delivered_at = case when e.type = 'card.delivered' then now() else delivered_at end, purge_at = case when e.type = 'card.delivered' then now() + make_interval(days => app._setting_num('card_address_purge_days', 90)::int) else purge_at end
     where card_id = c.id and (e.type = 'card.shipped' and status in ('ordered', 'engraving') or e.type = 'card.delivered' and status in ('ordered', 'engraving', 'shipped'));
    update pb.card set status = case when e.type = 'card.shipped' and status in ('pending_issue', 'pending_ship') then 'shipped' when e.type = 'card.shipped' then status when e.type = 'card.activated'$r$);
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, '    perform app._cev(c.cardholder_id, ''card_shipping''',
  '    if e.type = ''card.activated'' and c.status = ''active'' then return ''done''; end if;   -- the person already heard
    perform app._cev(c.cardholder_id, ''card_shipping''');

-- ---------------------------------------------------------------- the authorization check: allow once, locks, kinds of shop, subscriptions in a pause
create function app._pass_of(p_card uuid, p_merchant text, p_mcc int, p_amount bigint) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select id from pb.card_pass where card_id = p_card and used_tx is null and closed_at is null and expires_at > now() and p_amount <= max_cents
     and case when merchant_id is not null then merchant_id = p_merchant else p_merchant is null and mcc is not distinct from p_mcc end order by expires_at desc limit 1
$$;
do $$
declare f regprocedure := 'app._auth_check(pb.card,pb.cardholder,bigint,integer,text,text,text)'::regprocedure;
begin
  perform pg_temp.patch_fn(f, 'declare t pb.card_tier := app._tier(p_holder.tier);', 'declare t pb.card_tier := app._tier(p_holder.tier); v_pass boolean := app._pass_of(p_card.id, p_merchant, p_mcc, p_amount) is not null;');
  perform pg_temp.patch_fn(f, 'if p_holder.pause_until > now() then return ''account_paused''; end if;',
    'if p_holder.pause_until > now() and not exists (select 1 from pb.sub_allow a where a.cardholder_id = p_holder.id and a.merchant_id = p_merchant) then return ''account_paused''; end if;');
  perform pg_temp.patch_fn(f, '  if (p_channel = ''online'' and not p_card.online)', '  if p_card.lock_until <= now() then return ''lock_ended''; end if;
  if p_card.lock_on and p_card.lock_merchant_id is not null and p_merchant is distinct from p_card.lock_merchant_id then return ''merchant_locked''; end if;
  if v_pass then null; elsif (p_channel = ''online'' and not p_card.online)');
  perform pg_temp.patch_fn(f, 'if p_mcc = any (p_card.blocked_mccs) then', 'if not v_pass and (p_mcc = any (p_card.blocked_mccs) or (p_mcc is not null and app._mcc_cat(p_mcc) = any (p_card.blocked_cats))) then');
  perform pg_temp.patch_fn(f, 'if p_merchant is not null and p_merchant = any', 'if not v_pass and p_merchant is not null and p_merchant = any');
  perform pg_temp.patch_fn(f, 'coalesce(p_card.per_tx_cents, t.limit_tx_cents)', 'coalesce(case when not v_pass then p_card.per_tx_cents end, t.limit_tx_cents)');
  perform pg_temp.patch_fn(f, 'coalesce(p_card.daily_cents, t.limit_day_cents)', 'coalesce(case when not v_pass then p_card.daily_cents end, t.limit_day_cents)');
  perform pg_temp.patch_fn(f, 'coalesce(p_card.monthly_cents, t.limit_month_cents)', 'coalesce(case when not v_pass then p_card.monthly_cents end, t.limit_month_cents)');
end $$;
create or replace function app._issuer_decline(p_code text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_code in ('account_restricted', 'account_paused', 'lock_ended') then 'card_frozen' when p_code = 'merchant_locked' then 'merchant_blocked' else p_code end
$$;
-- the kinds of shop a card blocks, as the codes an issuer knows
create function app._card_mccs(k pb.card) returns int[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(distinct m order by m), '{}') from (select unnest(k.blocked_mccs) m union all select m from generate_series(1, 9999) m where cardinality(k.blocked_cats) > 0 and app._mcc_cat(m) = any (k.blocked_cats)) q
$$;
select pg_temp.patch_fn('app._ctl_cmd(pb.card)'::regprocedure, '''blocked_mccs'', to_jsonb(k.blocked_mccs)', '''blocked_mccs'', to_jsonb(app._card_mccs(k))');
create function app._lim_cmd(k pb.card, p_open boolean default false) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._icmd('lim:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), 'limits', k.cardholder_id, k.id, jsonb_build_object('tx', coalesce(case when not p_open then k.per_tx_cents end, t.limit_tx_cents),
    'day', coalesce(case when not p_open then k.daily_cents end, t.limit_day_cents), 'month', coalesce(case when not p_open then k.monthly_cents end, t.limit_month_cents)))
    from pb.cardholder h cross join lateral app._tier(h.tier) t where h.id = k.cardholder_id
$$;
-- Allow once: a payment one of the person's own rules stopped may pass one time, at that shop, up to that amount.
create function app._op_allow_once(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tx := app._my_tx(c, p); k pb.card; v_code text; e text; v_min int := app._setting_num('card_allow_once_min', 10)::int; o pb.card;
begin
  select * into k from pb.card where id = t.card_id for update;
  if t.status <> 'declined' or t.decline_code not in ('mcc_blocked_user', 'merchant_blocked', 'limit_exceeded', 'channel_disabled') then raise exception 'Only a payment stopped by your own card settings can be allowed once.' using errcode = '22023'; end if;
  if k.status is distinct from 'active' then raise exception 'This card is not active, so nothing can be allowed on it.' using errcode = '22023'; end if;
  if t.auth_at < now() - interval '1 day' then raise exception 'This payment is too old. Try it again at the shop first.' using errcode = '22023'; end if;
  -- the check without the person's own rules must pass; if not, say what is really in the way
  o := k; o.online := true; o.in_store := true; o.contactless := true; o.atm := true; o.foreign_ok := true; o.blocked_mccs := '{}'; o.blocked_cats := '{}'; o.blocked_merchants := '{}'; o.per_tx_cents := null; o.daily_cents := null; o.monthly_cents := null;
  v_code := app._auth_check(o, c, t.amount_cents, t.mcc, t.merchant_id, t.channel, t.country);
  if v_code is not null then raise exception '% %', app._decline_vars(v_code, t.amount_cents - app._bal(c.id)) ->> 'reason', app._decline_vars(v_code, t.amount_cents - app._bal(c.id)) ->> 'fix' using errcode = '22023'; end if;
  e := app._pin_gate(c, p, 'allow_once');
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  update pb.card_pass set closed_at = now() where card_id = k.id and used_tx is null and closed_at is null;
  insert into pb.card_pass (card_id, cardholder_id, tx_id, merchant_id, merchant_name, mcc, max_cents, expires_at) values (k.id, c.id, t.id, t.merchant_id, t.merchant_name, t.mcc, greatest(t.amount_cents, 1), now() + make_interval(mins => v_min));
  -- the issuer holds a copy of the person's rules: it opens for these minutes and closes on use or in the next tick
  o.online := k.online or t.channel = 'online'; o.in_store := k.in_store or t.channel in ('pos', 'contactless'); o.contactless := k.contactless or t.channel = 'contactless'; o.atm := k.atm or t.channel = 'atm';
  o.foreign_ok := k.foreign_ok or coalesce(t.country <> app._setting_text('card_home_country', 'US'), false);
  if t.decline_code in ('mcc_blocked_user') then null; else o.blocked_mccs := k.blocked_mccs; o.blocked_cats := k.blocked_cats; end if;
  o.blocked_merchants := array_remove(k.blocked_merchants, t.merchant_id);
  perform app._ctl_cmd(o);
  if t.decline_code = 'limit_exceeded' then perform app._lim_cmd(k, true); end if;
  return jsonb_build_object('ok', true, 'minutes', v_min, 'say', '✅ Allowed once: ' || app._usd(t.amount_cents) || ' at ' || t.merchant_name || '. Pay again within ' || v_min || ' minutes.');
end $$;
create function app._pass_close(p_id uuid, p_tx uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare x pb.card_pass; k pb.card;
begin
  update pb.card_pass set used_tx = p_tx, closed_at = now() where id = p_id and closed_at is null returning * into x;
  if x.id is null then return; end if;
  select * into k from pb.card where id = x.card_id;
  if k.status = 'terminated' then return; end if;
  perform app._ctl_cmd(k); perform app._lim_cmd(k);
end $$;
-- after an approval: the pass is used up, and a locked card belongs to the first shop that took it
create function app._auth_passed(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid := app._pass_of(p_tx.card_id, p_tx.merchant_id, p_tx.mcc, p_tx.amount_cents);
begin
  if v is not null then perform app._pass_close(v, p_tx.id); end if;
  update pb.card set lock_merchant_id = p_tx.merchant_id, lock_merchant_name = p_tx.merchant_name where id = p_tx.card_id and lock_on and lock_merchant_id is null and p_tx.merchant_id is not null;
end $$;
select pg_temp.patch_fn('app.card_auth_decide(jsonb)'::regprocedure, '    v_pts := app._earn_pts(h, v_amt, v_mcc);', '    perform app._auth_passed(t);
    v_pts := app._earn_pts(h, v_amt, v_mcc);');

-- Will it work? The same check a real payment gets, with nothing written.
create function app._op_will_it_work(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card; v_amt bigint := app._json_cents(p, 'amount'); v_mcc int; v_mid text; v_name text; v_code text; v jsonb; v_cat text := nullif(p ->> 'category', '');
begin
  select * into k from pb.card where id = nullif(p ->> 'card', '')::uuid and cardholder_id = c.id;
  if k.id is null then raise exception 'Choose a card.' using errcode = '22023'; end if;
  if v_amt is null or v_amt <= 0 or v_amt > 10000000 then raise exception 'Enter the price in dollars.' using errcode = '22023'; end if;
  if nullif(p ->> 'tx', '') is not null then select merchant_id, merchant_name, mcc into v_mid, v_name, v_mcc from pb.card_tx where id = (p ->> 'tx')::uuid and cardholder_id = c.id; end if;
  if v_mcc is null and v_cat is not null then select min(m) into v_mcc from generate_series(1, 9999) m where app._mcc_cat(m) = v_cat; end if;
  v_code := app._auth_check(k, c, v_amt, v_mcc, v_mid, coalesce(nullif(p ->> 'channel', ''), 'online'), nullif(upper(p ->> 'country'), ''));
  if v_code is null then
    return jsonb_build_object('ok', true, 'works', true, 'say', 'Yes. ' || app._usd(v_amt) || coalesce(' at ' || v_name, '') || ' fits your card, your limits and your balance. ' || app._usd(app._bal(c.id) - v_amt) || ' is left after it.'
      || case when v_mcc = any (app._mcc_list('card_preauth_mccs')) then ' This kind of shop often holds more than the price first.' else '' end);
  end if;
  v := app._decline_vars(v_code, v_amt - app._bal(c.id));
  return jsonb_build_object('ok', true, 'works', false, 'code', v_code, 'action', v ->> 'action', 'say', 'Not yet. ' || (v ->> 'reason') || ' ' || (v ->> 'fix'));
end $$;

-- ---------------------------------------------------------------- merchant-locked cards
create function app._lock_end(p jsonb) returns timestamptz language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare d date := nullif(p ->> 'until', '')::date;
begin
  if d is null then return null; end if;
  if d < (now() at time zone 'America/Toronto')::date or d > (now() at time zone 'America/Toronto')::date + 1100 then raise exception 'Choose an end date from today up to three years ahead.' using errcode = '22023'; end if;
  return (d + 1)::timestamp at time zone 'America/Toronto';
end $$;
select pg_temp.patch_fn('app._op_card_new(pb.cardholder,jsonb)'::regprocedure, '  return jsonb_build_object(''ok'', true, ''card'', app._card_json(k)',
  '  if coalesce((p ->> ''lock'')::boolean, false) then
    if k.kind <> ''virtual'' then raise exception ''Only a virtual card can be locked to one shop.'' using errcode = ''22023''; end if;
    if app._json_cents(p, ''monthly_usd'') <= 0 or app._json_cents(p, ''monthly_usd'') > (app._tier(c.tier)).limit_month_cents then raise exception ''The monthly limit is above zero and up to %.'', app._usd((app._tier(c.tier)).limit_month_cents) using errcode = ''22023''; end if;
    update pb.card set lock_on = true, lock_until = app._lock_end(p), monthly_cents = app._json_cents(p, ''monthly_usd'') where id = k.id returning * into k;
    if k.monthly_cents is not null then update pb.issuer_cmd set args = args || jsonb_build_object(''month'', k.monthly_cents) where key = ''issue:'' || k.id; end if;
  end if;
  return jsonb_build_object(''ok'', true, ''card'', app._card_json(k)');
create function app._op_card_lock(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); v_on boolean := coalesce((p ->> 'on')::boolean, true); e text;
begin
  if k.kind <> 'virtual' or k.status = 'terminated' then raise exception 'Only a virtual card in use can be locked to one shop.' using errcode = '22023'; end if;
  if not v_on then
    e := app._pin_gate(c, p, 'unlock');   -- opening a card is a security step
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
    update pb.card set lock_on = false, lock_merchant_id = null, lock_merchant_name = null, lock_until = null where id = k.id;
    return jsonb_build_object('ok', true, 'say', 'The lock is off. This card works at any shop again.');
  end if;
  update pb.card set lock_on = true, lock_until = app._lock_end(p) where id = k.id returning * into k;
  return jsonb_build_object('ok', true, 'say', case when k.lock_merchant_name is null then '🔐 Locked. The first shop that takes a payment is the only one after that.' else '🔐 Locked to ' || k.lock_merchant_name || '.' end);
end $$;

-- ---------------------------------------------------------------- blocks by kind of shop, by name, with undo
create function app._cats() returns text[] language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select array['Food and dining', 'Groceries', 'Transport', 'Fuel', 'Travel', 'Stays', 'Digital and subscriptions', 'Clothing', 'Electronics', 'Shopping', 'Gambling', 'Cash', 'Money transfer', 'Health']
$$;
create function app._op_card_category(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card := app._my_card(c, p); v text := p ->> 'category'; v_on boolean := coalesce((p ->> 'on')::boolean, true);
begin
  if v is null or not (v = any (app._cats())) then raise exception 'Choose a kind of shop from the list.' using errcode = '22023'; end if;
  update pb.card set blocked_cats = case when v_on then (select array_agg(distinct x order by x) from unnest(blocked_cats || v) x) else array_remove(blocked_cats, v) end where id = k.id returning * into k;
  perform app._ctl_cmd(k);
  return jsonb_build_object('ok', true, 'say', case when v_on then '⛔ ' || v || ' is blocked on this card.' else '✅ ' || v || ' works on this card again.' end);
end $$;
select pg_temp.patch_fn('app._card_json(pb.card)'::regprocedure, '''blocked_merchants'', to_jsonb(k.blocked_merchants)',
  '''blocked_merchants'', to_jsonb(k.blocked_merchants), ''blocked_cats'', to_jsonb(k.blocked_cats), ''lock_on'', k.lock_on, ''lock_merchant'', k.lock_merchant_name, ''lock_until'', k.lock_until,
    ''blocked_names'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', m, ''name'', coalesce((select t.merchant_name from pb.card_tx t where t.cardholder_id = k.cardholder_id and t.merchant_id = m order by t.auth_at desc limit 1), ''A shop'')) order by m), ''[]'') from unnest(k.blocked_merchants) m)');
select pg_temp.patch_fn('app._tx_json(pb.card_tx)'::regprocedure, '''decline_code'', t.decline_code,',
  '''decline_code'', t.decline_code, ''merchant_blocked'', coalesce((select t.merchant_id = any (k.blocked_merchants) from pb.card k where k.id = t.card_id), false),');

-- ---------------------------------------------------------------- subscriptions
create function app._subs(p_holder uuid) returns table (merchant_id text, merchant text, times bigint, last_cents bigint, before_cents bigint, last_at timestamptz, yearly boolean, card_id uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with t as (select x.*, row_number() over w rn, lead(x.settled_at) over w prev_at, lead(x.settled_cents) over w prev_cents from pb.card_tx x
              where x.cardholder_id = p_holder and x.kind = 'purchase' and x.status = 'settled' and x.merchant_id is not null and x.settled_at > now() - interval '800 days'
             window w as (partition by x.merchant_id order by x.settled_at desc)),
       g as (select t.merchant_id, count(*) n, bool_and(t.prev_at is null or t.settled_at - t.prev_at between interval '25 days' and interval '36 days') monthly, bool_and(t.prev_at is null or t.settled_at - t.prev_at between interval '350 days' and interval '380 days') yearly,
                    max(t.settled_cents) hi, min(t.settled_cents) lo, max(t.settled_at) last_at from t where t.rn <= 6 group by 1)
  select g.merchant_id, t.merchant_name, g.n, t.settled_cents, t.prev_cents, t.settled_at, not g.monthly, t.card_id
    from g join t on t.merchant_id = g.merchant_id and t.rn = 1 where g.n >= 2 and (g.monthly or g.yearly) and g.hi <= g.lo * 2 and g.last_at > now() - case when g.monthly then interval '45 days' else interval '400 days' end
$$;
create function app._op_subscriptions(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with s as (select x.*, x.last_at + case when x.yearly then interval '1 year' else interval '1 month' end next_at, k.nickname, k.last4, coalesce(x.merchant_id = any (k.blocked_merchants), false) blocked,
               exists (select 1 from pb.sub_allow a where a.cardholder_id = c.id and a.merchant_id = x.merchant_id) allowed from app._subs(c.id) x left join pb.card k on k.id = x.card_id)
  select jsonb_build_object('pause_until', c.pause_until, 'balance_cents', app._bal(c.id),
    'month_cents', (select coalesce(sum(case when yearly then round(last_cents / 12.0) else last_cents end), 0) from s where not blocked), 'year_cents', (select coalesce(sum(case when yearly then last_cents else last_cents * 12 end), 0) from s where not blocked),
    'next_7d_cents', (select coalesce(sum(last_cents), 0) from s where not blocked and next_at < now() + interval '7 days'),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('merchant_id', merchant_id, 'merchant', merchant, 'times', times, 'last_cents', last_cents, 'before_cents', before_cents, 'last_at', last_at, 'next_at', next_at, 'yearly', yearly,
        'card_id', card_id, 'card', nickname || ' ··' || coalesce(last4, '----'), 'blocked', blocked, 'in_pause', allowed) order by blocked, next_at), '[]') from s))
$$;
create function app._op_sub_allow(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on boolean := coalesce((p ->> 'on')::boolean, true); s record; k pb.card;
begin
  select * into s from app._subs(c.id) x where x.merchant_id = p ->> 'merchant_id';
  if s.merchant_id is null then raise exception 'That subscription was not found.' using errcode = 'P0002'; end if;
  if v_on then insert into pb.sub_allow (cardholder_id, merchant_id, merchant_name) values (c.id, s.merchant_id, s.merchant) on conflict do nothing;
  else delete from pb.sub_allow where cardholder_id = c.id and merchant_id = s.merchant_id; end if;
  -- in a pause now: the card that pays it wakes for this shop only, or goes back to sleep
  if c.pause_until > now() then
    select * into k from pb.card where id = s.card_id for update;
    if v_on and k.status = 'frozen' and k.frozen_by = 'pause' then perform app._set_frozen(k, false, 'pause');
    elsif not v_on and k.status = 'active' and not app._card_has_sub(k) then perform app._set_frozen(k, true, 'pause'); end if;
  end if;
  return jsonb_build_object('ok', true, 'say', case when v_on then '✅ ' || s.merchant || ' is paid also while your cards are paused.' else s.merchant || ' stops when you pause your cards.' end);
end $$;
create function app._card_has_sub(k pb.card) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.sub_allow a join app._subs(k.cardholder_id) s on s.merchant_id = a.merchant_id where a.cardholder_id = k.cardholder_id and s.card_id = k.id)
$$;
-- a card that pays an allowed subscription stays awake in a pause; the check lets only those shops through
select pg_temp.patch_fn('app._cards_set(uuid,boolean,text,uuid)'::regprocedure, 'case when p_frozen then status = ''active'' else', 'case when p_frozen then status = ''active'' and not (p_by = ''pause'' and app._card_has_sub(card)) else');
create function app._sub_watch() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a record; b record;
begin
  select settled_cents, settled_at into a from pb.card_tx where cardholder_id = new.cardholder_id and merchant_id = new.merchant_id and id <> new.id and kind = 'purchase' and status = 'settled' and settled_at < new.settled_at order by settled_at desc limit 1;
  if not found or a.settled_cents >= new.settled_cents or not (new.settled_at - a.settled_at between interval '25 days' and interval '36 days' or new.settled_at - a.settled_at between interval '350 days' and interval '380 days') then return null; end if;
  -- twice the same price before: a subscription, not a shop someone visits now and then
  select settled_cents into b from pb.card_tx where cardholder_id = new.cardholder_id and merchant_id = new.merchant_id and id <> new.id and kind = 'purchase' and status = 'settled' and settled_at < a.settled_at order by settled_at desc limit 1;
  if found and b.settled_cents = a.settled_cents then
    perform app._cev(new.cardholder_id, 'subscription_change', jsonb_build_object('merchant', new.merchant_name, 'amount', app._usd(new.settled_cents), 'before', app._usd(a.settled_cents)), 'subup:' || new.id);
  end if;
  return null;
end $$;
create trigger sub_watch after update of status on pb.card_tx for each row when (new.status = 'settled' and old.status is distinct from 'settled' and new.kind = 'purchase' and new.merchant_id is not null) execute function app._sub_watch();

-- ---------------------------------------------------------------- one support thread
create function app._op_thread(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with m as (
    select x.at, case x.direction when 'in' then 'you' else 'us' end who, x.body, (select split_part(name, ' ', 1) from pb.staff where id = x.staff_id) by, null::text case_no, null::uuid case_id,
           (select jsonb_agg(jsonb_build_object('id', f.id, 'type', f.content_type) order by f.created_at) from pb.support_photo f where f.message_id = x.id) photos from pb.support_message x where x.cardholder_id = c.id
    union all
    select x.at, case x.author when 'user' then 'you' when 'system' then 'system' else 'us' end, x.body, (select split_part(name, ' ', 1) from pb.staff where id = x.staff_id), app._case_no(k.number), k.id, null
      from pb.card_case_message x join pb.card_case k on k.id = x.case_id where k.cardholder_id = c.id),
  w as (select min(at) since from m where who = 'you' and case_id is null and at > coalesce((select max(at) from m where who = 'us' and case_id is null), '-infinity'))
  select jsonb_build_object('hours', (app._tier(c.tier)).support_hours, 'waiting_since', w.since, 'reply_by', w.since + make_interval(hours => (app._tier(c.tier)).support_hours),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object('at', at, 'who', who, 'body', body, 'by', by, 'case', case_no, 'case_id', case_id, 'photos', coalesce(photos, '[]')) order by at), '[]') from (select * from m order by at desc limit 200) z)) from w
$$;
create function app._op_support_send(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if nullif(p ->> 'case', '') is not null then return app._op_case_reply(c, jsonb_build_object('id', p ->> 'case', 'body', p ->> 'body')); end if;
  perform app.ch_support_send(current_setting('app.holder_sid')::uuid, p ->> 'body');
  return jsonb_build_object('ok', true, 'say', '🛟 Sent. A person replies here within ' || (app._tier(c.tier)).support_hours || ' hours.');
end $$;
create function app._op_support_photo(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_msg bigint; v_bytes int := nullif(p ->> 'bytes', '')::int;
begin
  if v_bytes is null or v_bytes > app._setting_num('card_evidence_max_mb', 10) * 1048576 then raise exception 'The file is larger than % MB.', app._setting_num('card_evidence_max_mb', 10) using errcode = '22023'; end if;
  if not app._rate('chphoto:' || c.id, 20, interval '1 day') then raise exception 'That is a lot of photos for one day. Try again tomorrow.' using errcode = '22023'; end if;
  perform app.ch_support_send(current_setting('app.holder_sid')::uuid, coalesce(nullif(btrim(p ->> 'body'), ''), 'Photo'));
  select max(id) into v_msg from pb.support_message where cardholder_id = c.id and direction = 'in';
  insert into pb.support_photo (cardholder_id, message_id, storage_key, content_type, bytes, sha256) values (c.id, v_msg, p ->> 'key', p ->> 'type', v_bytes, p ->> 'sha256');
  return jsonb_build_object('ok', true, 'say', '🛟 Photo sent.');
end $$;
create function app.ch_support_photo(p_sid uuid, p_id uuid) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin return (select jsonb_build_object('key', storage_key, 'type', content_type) from pb.support_photo where id = p_id and cardholder_id = c.id); end $$;
create function app._support_photo_file(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := (select jsonb_build_object('key', storage_key, 'type', content_type) from pb.support_photo where id = nullif(p ->> 'id', '')::uuid);
begin
  if v is not null then perform app._audit_write('support_photo_opened', 'support_photo', p ->> 'id', '{}'); end if;
  return v;
end $$;
select pg_temp.patch_fn('app._cardholder_get(uuid,jsonb)'::regprocedure, '''body'', m.body, ''by''', '''body'', m.body, ''photos'', (select coalesce(jsonb_agg(f.id order by f.created_at), ''[]'') from pb.support_photo f where f.message_id = m.id), ''by''');

-- ---------------------------------------------------------------- wrong network
create function app._op_recovery_open(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_hash text := btrim(coalesce(p ->> 'tx_hash', '')); v uuid; v_coin text := left(btrim(coalesce(p ->> 'coin', '')), 20); v_net text := left(btrim(coalesce(p ->> 'network', '')), 40); v_amt text := left(btrim(coalesce(p ->> 'amount', '')), 40);
begin
  if v_hash !~ '^[A-Za-z0-9]{16,140}$' then raise exception 'Paste the transaction id from your wallet. It is a long line of letters and numbers.' using errcode = '22023'; end if;
  if v_coin = '' or v_net = '' or v_amt = '' then raise exception 'Fill in the coin, the network and the amount you sent.' using errcode = '22023'; end if;
  if exists (select 1 from pb.fund_deposit where cardholder_id = c.id and tx_hash = v_hash) then raise exception 'We already see this transfer. Follow it on the Top up page.' using errcode = '22023'; end if;
  if exists (select 1 from pb.card_case k join pb.card_case_message m on m.case_id = k.id where k.cardholder_id = c.id and k.type = 'recovery' and k.status in ('open', 'waiting_on_you') and position(v_hash in m.body) > 0) then
    raise exception 'A case for this transfer is already open.' using errcode = '22023'; end if;
  v := app._case_open(c.id, 'recovery', 'other', 'Nothing is restricted.', 'Nothing yet. A person looks up the transfer first.', null, false,
    'I sent ' || v_amt || ' ' || v_coin || ' on the wrong network (' || v_net || '). Transaction id: ' || v_hash || coalesce(E'\n' || nullif(left(btrim(p ->> 'note'), 1000), ''), ''));
  return jsonb_build_object('ok', true, 'id', v, 'say', '🛟 Case opened. A person looks up the transfer and tells you if it can be brought back.');
end $$;

-- ---------------------------------------------------------------- Vault: number choice and waitlist; paid tier renewal
create function app._op_vault_pref(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int := nullif(p ->> 'number', '')::int;
begin
  if n is not null and not exists (select 1 from pb.vault_unit where number = n and status = 'available') then raise exception 'Number % is taken. Pick another.', lpad(n::text, 3, '0') using errcode = '22023'; end if;
  update pb.cardholder set vault_pref = n where id = c.id;
  return jsonb_build_object('ok', true, 'say', case when n is null then 'You get the lowest free number.' else 'Number ' || lpad(n::text, 3, '0') || ' is yours if it is still free when your payment lands.' end);
end $$;
create function app._vault_pick() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select 1 from pb.vault_unit where cardholder_id = new.id) then
    update pb.vault_unit set cardholder_id = new.id, status = 'reserved', reserved_at = now(), updated_at = now() where number = new.vault_pref and status = 'available';
  end if;
  delete from pb.vault_waitlist where cardholder_id = new.id;
  return null;
end $$;
create trigger vault_pick after update of tier on pb.cardholder for each row when (new.tier = 'vault' and old.tier is distinct from 'vault') execute function app._vault_pick();
create function app._op_vault_wait(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not coalesce((p ->> 'on')::boolean, true) then delete from pb.vault_waitlist where cardholder_id = c.id; return jsonb_build_object('ok', true, 'say', 'You are off the waitlist.'); end if;
  if c.tier = 'vault' then raise exception 'You already have Vault.' using errcode = '22023'; end if;
  if exists (select 1 from pb.vault_unit where status = 'available') then raise exception 'A Vault number is free now, so there is no wait. Pick yours on this page.' using errcode = '22023'; end if;
  insert into pb.vault_waitlist (cardholder_id) values (c.id) on conflict do nothing;
  return jsonb_build_object('ok', true, 'say', '✅ You are number ' || (select count(*) from pb.vault_waitlist where joined_at <= (select joined_at from pb.vault_waitlist where cardholder_id = c.id)) || ' on the waitlist. We tell you when a number is free.');
end $$;
select pg_temp.patch_fn('app._op_tier(pb.cardholder,jsonb)'::regprocedure, '''vault_left'',',
  '''vault_pref'', c.vault_pref, ''renew_from'', case when c.tier_source = ''paid'' and not (app._tier(c.tier)).paid_one_time then c.tier_paid_until - interval ''30 days'' end,
    ''waitlist'', (select count(*) from pb.vault_waitlist where joined_at <= (select joined_at from pb.vault_waitlist where cardholder_id = c.id)), ''vault_left'',');
create function app._op_tier_renew(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(c.tier); e text; v_until timestamptz;
begin
  if c.tier_source <> 'paid' or t.paid_price_cents is null or t.paid_one_time then raise exception 'There is no paid year to renew.' using errcode = '22023'; end if;
  if c.tier_paid_until > now() + interval '30 days' then raise exception 'You can renew from % on.', to_char((c.tier_paid_until - interval '30 days') at time zone 'America/Toronto', 'Mon DD') using errcode = '22023'; end if;
  v_until := greatest(c.tier_paid_until, now()) + make_interval(days => t.paid_term_days);
  if coalesce((p ->> 'preview')::boolean, false) then return jsonb_build_object('ok', true, 'preview', true, 'say', t.name || ' until ' || to_char(v_until at time zone 'America/Toronto', 'Mon DD, YYYY') || ' for ' || app._usd(t.paid_price_cents) || ' from your balance.'); end if;
  e := app._pin_gate(c, p, 'tier', t.paid_price_cents);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if app._bal_lock(c.id) < t.paid_price_cents then raise exception 'Your balance is %. % is needed. Top up first.', app._usd(app._bal(c.id)), app._usd(t.paid_price_cents) using errcode = '22023'; end if;
  if app._post('renew:' || c.id || ':' || to_char(c.tier_paid_until, 'YYYYMMDD'), 'tier_bought', c.id, 'tier', t.key, t.name || ' renewed',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', c.id, 'c', -t.paid_price_cents), jsonb_build_object('k', 'tiers', 'c', t.paid_price_cents))) is null then raise exception 'This year is already renewed.' using errcode = '22023'; end if;
  perform app._icmd('debit:renew:' || c.id || ':' || to_char(c.tier_paid_until, 'YYYYMMDD'), 'debit', c.id, null, jsonb_build_object('cents', t.paid_price_cents, 'memo', t.name || ' renewed'));
  update pb.cardholder set tier_paid_until = v_until where id = c.id;
  return jsonb_build_object('ok', true, 'say', '🐷 ' || t.name || ' is yours until ' || to_char(v_until at time zone 'America/Toronto', 'Mon DD, YYYY') || '.');
end $$;

-- ---------------------------------------------------------------- phone wallets: tell me when
create function app._op_wallet_notify(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder set wallet_notify = coalesce((p ->> 'on')::boolean, true) where id = c.id;
  return jsonb_build_object('ok', true, 'say', case when coalesce((p ->> 'on')::boolean, true) then '✅ We tell you the day Apple Pay and Google Pay are ready.' else 'Switched off.' end);
end $$;
select pg_temp.patch_fn('app._op_cards(pb.cardholder,jsonb)'::regprocedure, '''pause_until'', c.pause_until,',
  '''pause_until'', c.pause_until, ''restricted'', c.restricted_case is not null, ''wallet_notify'', c.wallet_notify, ''wallets_on'', app._setting_on(''card_wallets_on''), ''categories'', to_jsonb(app._cats()), ''pin_set'', c.pin_hash is not null,
    ''shipments'', (select coalesce(jsonb_object_agg(s.card_id, jsonb_build_object(''status'', s.status, ''tracking'', s.tracking)), ''{}'') from pb.card_shipment s join pb.card x on x.id = s.card_id where x.cardholder_id = c.id),');
select pg_temp.patch_fn('app._op_home(pb.cardholder,jsonb)'::regprocedure, '''fee_bps'', app._setting_num(''card_fund_fee_bps'', 400));',
  '''fee_bps'', app._setting_num(''card_fund_fee_bps'', 400), ''funded'', exists (select 1 from pb.fund_deposit where cardholder_id = c.id and status = ''credited''),
    ''threeds'', (select coalesce(jsonb_agg(jsonb_build_object(''id'', x.challenge_id, ''merchant'', x.merchant_name, ''cents'', x.amount_cents, ''expires_at'', x.expires_at) order by x.created_at), ''[]'') from pb.threeds x where x.cardholder_id = c.id and x.answer is null and x.expires_at > now()),
    ''deposit'', (select jsonb_build_object(''amount'', trim_scale(d.amount)::text || '' '' || a.symbol, ''confirmations'', least(d.confirmations, a.confirmations), ''needed'', a.confirmations, ''status'', d.status) from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id
       where d.cardholder_id = c.id and d.status in (''detected'', ''confirming'', ''held'', ''needs_ok'') order by d.created_at desc limit 1),
    ''deletion'', c.deletion_requested_at);');

-- ---------------------------------------------------------------- concierge: details and re-order
create function app._op_concierge_request(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.concierge_request; v uuid; v_offer uuid := nullif(p ->> 'offer', '')::uuid; v_from date := nullif(p ->> 'from', '')::date; v_to date := nullif(p ->> 'to', '')::date; v_budget numeric := nullif(p ->> 'budget', '')::numeric; v_cat text := nullif(p ->> 'category', ''); v_note text := p ->> 'note';
begin
  if nullif(p ->> 'again', '') is not null then
    select * into o from pb.concierge_request where id = (p ->> 'again')::uuid and cardholder_id = c.id and status in ('paid', 'expired', 'cancelled', 'declined');
    if o.id is null then raise exception 'That order was not found.' using errcode = 'P0002'; end if;
    v_offer := o.offer_id; v_cat := coalesce(v_cat, o.category); v_budget := coalesce(v_budget, o.budget_usd); v_note := coalesce(nullif(btrim(v_note), ''), o.note);
  end if;
  if v_from < (now() at time zone 'America/Toronto')::date then raise exception 'Choose a date from today on.' using errcode = '22023'; end if;
  if v_to < v_from then raise exception 'The last day is after the first day.' using errcode = '22023'; end if;
  if v_budget <= 0 or v_budget > 1000000 then raise exception 'Enter a budget above zero.' using errcode = '22023'; end if;
  if v_cat is not null and v_cat not in ('travel', 'stay', 'tickets', 'dining', 'shopping', 'other') then raise exception 'Choose a kind of service.' using errcode = '22023'; end if;
  v := app.cg_request(current_setting('app.holder_sid')::uuid, v_offer, v_note);
  update pb.concierge_request set category = v_cat, date_from = v_from, date_to = v_to, budget_usd = v_budget, reorder_of = o.id where id = v;
  return jsonb_build_object('ok', true, 'id', v, 'say', '✅ Requested. The business sends you a price here and by email.');
end $$;
select pg_temp.patch_fn('app._cg_json(pb.concierge_request,boolean)'::regprocedure, '''note'', r.note,',
  '''note'', r.note, ''category'', r.category, ''date_from'', r.date_from, ''date_to'', r.date_to, ''budget'', r.budget_usd, ''again'', r.reorder_of is not null, ''offer_id'', r.offer_id, ''paid_from'', r.paid_from, ''paid_cents'', r.paid_cents, ''paid_points'', r.paid_points,');

-- ---------------------------------------------------------------- referrals: a code for everyone, and the news
update pb.cardholder set referral_code = app._ref_code() where referral_code is null;
create function app._holder_code() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin new.referral_code := coalesce(new.referral_code, app._ref_code()); return new; end $$;
create trigger holder_code before insert on pb.cardholder for each row execute function app._holder_code();
alter table pb.cardholder alter column referral_code set not null;
create function app._holder_alias(p_id uuid) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select 'Pig #' || lpad(((('x' || substr(md5(p_id::text), 1, 7))::bit(28)::int) % 10000)::text, 4, '0')
$$;
create function app._ref_joined() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._cev(new.referred_by, 'referral_joined', jsonb_build_object('alias', app._holder_alias(new.id), 'active', app._usd((app._setting_num('card_referral_active_usd', 100) * 100)::bigint)), 'refjoin:' || new.id);
  return null;
end $$;
create trigger ref_joined after update of referred_by on pb.cardholder for each row when (new.referred_by is not null and old.referred_by is null) execute function app._ref_joined();

-- ---------------------------------------------------------------- the daily and minute work
create function app._account_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_left int; v_day date := (now() at time zone 'America/Toronto')::date; n_pass int := 0; n_renew int := 0; n_ref int := 0; n_vault int := 0; n_wallet int := 0; t pb.card_tier;
begin
  for r in select id from pb.card_pass where closed_at is null and expires_at <= now() limit 200 loop perform app._pass_close(r.id, null); n_pass := n_pass + 1; end loop;
  -- a paid year that ends: 30 days and 7 days before
  for r in select c.*, case when c.tier_paid_until < now() + interval '7 days' then 7 else 30 end d from pb.cardholder c where c.status = 'active' and c.tier_source = 'paid' and c.tier_paid_until between now() and now() + interval '30 days' loop
    t := app._tier(r.tier);
    if t.paid_one_time or t.paid_price_cents is null then continue; end if;
    if app._cev(r.id, 'tier_renewal', jsonb_build_object('tier', t.name, 'date', to_char(r.tier_paid_until at time zone 'America/Toronto', 'Mon DD'), 'price', app._usd(t.paid_price_cents), 'needed', app._usd(greatest(coalesce(t.qualify_spend_90d_cents, 0) - app._spend_90d(r.id), 0))),
      'renew:' || r.id || ':' || to_char(r.tier_paid_until, 'YYYYMMDD') || ':' || r.d) then n_renew := n_renew + 1; end if;
  end loop;
  -- yesterday's referral earnings, one message a person
  for r in select referrer_id, sum(cents) cents from pb.referral_earning where status = 'paid' and paid_at >= (v_day - 1)::timestamp at time zone 'America/Toronto' and paid_at < v_day::timestamp at time zone 'America/Toronto' group by 1 loop
    if app._cev(r.referrer_id, 'referral_paid', jsonb_build_object('amount', app._usd(r.cents::bigint), 'day', to_char(v_day - 1, 'FMMonth DD'), 'balance', app._usd(app._bal(r.referrer_id))), 'refpaid:' || r.referrer_id || ':' || (v_day - 1)) then n_ref := n_ref + 1; end if;
  end loop;
  -- as many people from the waitlist as there are free numbers
  select count(*) into v_left from pb.vault_unit where status = 'available';
  for r in select w.cardholder_id from pb.vault_waitlist w where w.told_at is null order by w.joined_at limit greatest(v_left - (select count(*) from pb.vault_waitlist where told_at > now() - interval '3 days'), 0) loop
    perform app._cev(r.cardholder_id, 'vault_free', '{}', 'vfree:' || r.cardholder_id || ':' || v_day);
    update pb.vault_waitlist set told_at = now() where cardholder_id = r.cardholder_id; n_vault := n_vault + 1;
  end loop;
  if app._setting_on('card_wallets_on') then
    for r in update pb.cardholder set wallet_notify = false where wallet_notify returning id loop perform app._cev(r.id, 'wallet_ready', '{}', 'wallet:' || r.id); n_wallet := n_wallet + 1; end loop;
  end if;
  return jsonb_build_object('passes_closed', n_pass, 'renewals', n_renew, 'referral_notices', n_ref, 'vault_told', n_vault, 'wallets_told', n_wallet);
end $$;
select pg_temp.patch_fn('app.card_tick()'::regprocedure, 'jsonb_build_object(''prizes'', app._lb_prize_tick());', 'jsonb_build_object(''prizes'', app._lb_prize_tick(), ''account'', app._account_tick());');

-- ---------------------------------------------------------------- spending and statements
create or replace function app._op_spend(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare m date := date_trunc('month', coalesce(nullif(p ->> 'month', '')::date, (now() at time zone 'America/Toronto')::date))::date; v_from timestamptz; v_to timestamptz; v_prev timestamptz; v_year timestamptz;
begin
  v_from := m::timestamp at time zone 'America/Toronto'; v_to := (m + interval '1 month') at time zone 'America/Toronto'; v_prev := (m - interval '1 month') at time zone 'America/Toronto';
  v_year := date_trunc('year', m::timestamp) at time zone 'America/Toronto';
  return jsonb_build_object('month', to_char(m, 'YYYY-MM'),
    'total_cents', (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to),
    'previous_cents', (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_prev and settled_at < v_from),
    'count', (select count(*) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', cat, 'cents', s, 'previous_cents', b) order by s desc, b desc), '[]') from (select app._mcc_cat(mcc) cat, coalesce(sum(settled_cents - refunded_cents) filter (where settled_at >= v_from), 0) s,
        coalesce(sum(settled_cents - refunded_cents) filter (where settled_at < v_from), 0) b from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_prev and settled_at < v_to group by 1) q where s > 0 or b > 0),
    'merchants', (select coalesce(jsonb_agg(jsonb_build_object('merchant', merchant_name, 'cents', s, 'count', n) order by s desc), '[]') from (select merchant_name, sum(settled_cents - refunded_cents) s, count(*) n from pb.card_tx
        where cardholder_id = c.id and kind = 'purchase' and status = 'settled' and settled_at >= v_from and settled_at < v_to group by 1 order by 2 desc limit 5) q),
    'subscriptions', (select coalesce(jsonb_agg(jsonb_build_object('merchant', merchant, 'merchant_id', merchant_id, 'months', times, 'last_cents', last_cents) order by merchant), '[]') from app._subs(c.id)),
    'months', (select jsonb_agg(jsonb_build_object('month', to_char(d, 'YYYY-MM'), 'cents', (select coalesce(sum(settled_cents - refunded_cents), 0) from pb.card_tx where cardholder_id = c.id and kind = 'purchase' and status = 'settled'
        and settled_at >= d at time zone 'America/Toronto' and settled_at < (d + interval '1 month') at time zone 'America/Toronto')) order by d) from generate_series(date_trunc('month', now() at time zone 'America/Toronto') - interval '11 months', date_trunc('month', now() at time zone 'America/Toronto'), interval '1 month') d),
    'fee_year', to_char(m, 'YYYY'),
    'fees_year_cents', (select coalesce(sum(fee_cents), 0) from pb.fund_deposit where cardholder_id = c.id and status = 'credited' and credited_at >= v_year and credited_at < (date_trunc('year', m::timestamp) + interval '1 year') at time zone 'America/Toronto'));
end $$;
-- a statement for one month (month) or one year (year): the same facts over a longer time
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, '  select id into v_acct from pb.money_account',
  '  if nullif(p ->> ''year'', '''') is not null then
    if (p ->> ''year'') !~ ''^20[0-9]{2}$'' then raise exception ''Choose a year.'' using errcode = ''22023''; end if;
    v_from := make_date((p ->> ''year'')::int, 1, 1)::timestamp at time zone ''America/Toronto''; v_to := make_date((p ->> ''year'')::int + 1, 1, 1)::timestamp at time zone ''America/Toronto'';
  end if;
  select id into v_acct from pb.money_account');
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, '''month'', to_char(m, ''YYYY-MM''),',
  '''month'', coalesce(nullif(p ->> ''year'', ''''), to_char(m, ''YYYY-MM'')), ''since'', to_char(c.created_at at time zone ''America/Toronto'', ''YYYY-MM''),');

insert into app.holder_op (op, fn, kind, web, bot, money) values
  ('card_activate', '_op_card_activate', 'write', true, false, false), ('allow_once', '_op_allow_once', 'write', true, true, false), ('will_it_work', '_op_will_it_work', 'read', true, true, false),
  ('card_lock', '_op_card_lock', 'write', true, true, false), ('card_category', '_op_card_category', 'write', true, true, false), ('subscriptions', '_op_subscriptions', 'read', true, true, false),
  ('sub_allow', '_op_sub_allow', 'write', true, true, false), ('thread', '_op_thread', 'read', true, false, false), ('support_send', '_op_support_send', 'write', true, false, false),
  ('support_photo', '_op_support_photo', 'write', true, false, false), ('recovery_open', '_op_recovery_open', 'write', true, true, false), ('vault_pref', '_op_vault_pref', 'write', true, true, false),
  ('vault_wait', '_op_vault_wait', 'write', true, true, false), ('tier_renew', '_op_tier_renew', 'write', true, true, true), ('wallet_notify', '_op_wallet_notify', 'write', true, true, false),
  ('concierge_request', '_op_concierge_request', 'write', true, false, false);
insert into app.door_entry (call, name, fn) values ('staff_read', 'support_photo', '_support_photo_file');
do $$
declare f record;
begin
  -- no helper of this file can be called from outside; the one session function is for the server only
  for f in select p.oid::regprocedure sig from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('_op_card_activate', '_pass_of', '_card_mccs', '_lim_cmd', '_op_allow_once', '_pass_close', '_auth_passed', '_op_will_it_work', '_lock_end',
    '_op_card_lock', '_cats', '_op_card_category', '_subs', '_op_subscriptions', '_op_sub_allow', '_card_has_sub', '_sub_watch', '_op_thread', '_op_support_send', '_op_support_photo', '_support_photo_file', '_op_recovery_open', '_op_vault_pref', '_vault_pick',
    '_op_vault_wait', '_op_tier_renew', '_op_wallet_notify', '_op_concierge_request', '_holder_code', '_holder_alias', '_ref_joined', '_account_tick', 'ch_support_photo') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
  end loop;
end $$;
grant execute on function app.ch_support_photo(uuid, uuid) to service_role;

-- "About about 2 minutes": the time already says "about"
update pb.notice_kind set body = replace(body, 'About {eta}.', 'It usually takes {eta}.'), tg_body = replace(tg_body, ', about {eta}', '. It usually takes {eta}') where code = 'fund_detected';

select app._lock_tables();
select app.attach_audit();
update app.schema_marker set version = 68, applied_at = now();
