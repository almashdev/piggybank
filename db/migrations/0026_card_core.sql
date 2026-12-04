-- 0026 card platform core (docs/product/CARD_SPEC.md sections 3.1 to 3.4 and 5): tiers, cards and their controls, the
-- cardholder money ledger (double entry, USD cents, append only), the issuer command outbox and event inbox, card
-- transactions with holds, the authorization decision, points and the card notices. New code: no CarmaCars row covers a
-- card program. The card number, security code and PIN of a card never reach this database: a card row holds the
-- issuer's reference, the last four digits and the expiry month and year only, and every issuer payload is checked by
-- app._card_safe (0025). Every number an Admin may change is a setting or a versioned tier row.
--
-- Why a second ledger next to the books (0021): the books are the company's accounts in one currency with month close;
-- this is each cardholder's balance in USD, written in real time, one pair of accounts per person. A nightly job
-- reconciles it with the issuer (0029).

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

-- ------------------------------------------------------------------------------------------------ settings
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_fund_fee_bps', '400', 'Funding fee on every top-up (basis points: 400 is 4%)', 'card money', 'number', true),
  ('card_quote_lock_min', '15', 'Minutes a top-up rate stays locked', 'card money', 'number', true),
  ('card_rate_move_bps', '200', 'Ask before crediting a late deposit when the rate moved against the person by more than (basis points)', 'card money', 'number', false),
  ('card_step_up_usd', '500', 'Ask for the PIN on money actions above (USD)', 'card money', 'number', false),
  ('card_two_person_usd', '250', 'Manual balance changes above this need a second Admin (USD)', 'card money', 'number', false),
  ('card_home_country', '"US"', 'Card program country (merchants elsewhere count as foreign)', 'card money', 'text', false),
  ('card_program_mccs', '""', 'Merchant categories the program does not support (MCC codes, comma separated)', 'card money', 'text', false),
  ('card_preauth_mccs', '"5542,7011,7512,4121"', 'Merchant categories that place a larger hold than the price (MCC codes)', 'card money', 'text', false),
  ('card_low_balance_usd', '25', 'Default low balance alert (USD)', 'card money', 'number', false),
  ('card_point_value_cents', '0.5', 'Value of one point as statement credit (cents)', 'card rewards', 'number', true),
  ('card_points_unlock_days', '7', 'Days after a purchase settles before its points can be used', 'card rewards', 'number', true),
  ('card_points_min_redeem', '2000', 'Points stay locked until the balance reaches (points)', 'card rewards', 'number', true),
  ('card_concierge_multiplier', '1.25', 'Concierge value of points (times their statement value)', 'card rewards', 'number', true),
  ('card_points_daily_review', '10000', 'Points earned in one day that start a review (not a block)', 'card rewards', 'number', false),
  ('card_points_expiry_months', '12', 'Months without card spend before points expire', 'card rewards', 'number', true),
  ('card_redeem_undo_min', '10', 'Minutes a statement credit can be undone while unspent', 'card rewards', 'number', false),
  ('card_merchant_loop_refunds', '2', 'Refunds at one merchant in 30 days that put that merchant''s points on review', 'card rewards', 'number', false),
  ('card_reveal_per_hour', '5', 'Card detail views allowed per hour', 'card security', 'number', false),
  ('card_reveal_seconds', '60', 'Seconds card details stay on screen', 'card security', 'number', false),
  ('card_pin_tries', '3', 'Wrong PINs before the PIN locks', 'card security', 'number', false),
  ('card_pin_lock_min', '15', 'Minutes the PIN stays locked', 'card security', 'number', false),
  ('card_3ds_seconds', '300', 'Seconds to approve an online payment check in the bot', 'card security', 'number', false),
  ('card_pause_max_days', '90', 'Longest holiday pause (days)', 'card controls', 'number', false),
  ('card_downgrade_grace_days', '30', 'Days of notice before a tier goes down', 'card tiers', 'number', true),
  ('card_vault_units', '100', 'Numbered Vault cards made', 'card tiers', 'number', true),
  ('card_fx_copy', '"No FX fees."', 'How foreign purchases are described (owner decision D4)', 'card copy', 'text', true),
  ('card_merch_multiplier', '1', 'Merch value of points (times their statement value)', 'card rewards', 'number', true),
  ('card_referral_pay_days', '7', 'Days after a referred purchase settles before its referral earning is paid (the refund window)', 'card referral', 'number', true),
  ('card_referral_due_days', '14', 'Referral earnings are paid within (days of the referred purchase)', 'card referral', 'number', true),
  ('card_referral_alert_days', '2', 'Alert Finance when an unpaid referral earning is this close to its due date (days)', 'card referral', 'number', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ money helpers
create function app._usd(p_cents bigint) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_cents < 0 then '-' else '' end || '$' || to_char(abs(coalesce(p_cents, 0)) / 100.0, 'FM999,999,999,990.00')
$$;
create function app._mcc_list(p_key text) returns int[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(x::int), '{}') from unnest(string_to_array(regexp_replace(app._setting_text(p_key, ''), '[^0-9,]', '', 'g'), ',')) x where x ~ '^[0-9]{4}$'
$$;
-- A plain spending category from the merchant category code, for analytics and statements.
create function app._mcc_cat(p_mcc int) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_mcc between 5811 and 5814 then 'Food and dining'
    when p_mcc in (5411, 5422, 5441, 5451, 5462, 5499) then 'Groceries'
    when p_mcc in (4111, 4112, 4121, 4131, 4789, 7523) then 'Transport'
    when p_mcc in (5541, 5542, 5552) then 'Fuel'
    when p_mcc between 3000 and 3350 or p_mcc in (4511, 4722) then 'Travel'
    when p_mcc between 3501 and 3999 or p_mcc in (7011, 6513) then 'Stays'
    when p_mcc between 5815 and 5818 or p_mcc in (4899, 5968) then 'Digital and subscriptions'
    when p_mcc between 5600 and 5699 then 'Clothing'
    when p_mcc in (5045, 5732, 5734, 5946) then 'Electronics'
    when p_mcc between 5300 and 5399 or p_mcc in (5310, 5311, 5331, 5399, 5999, 5942) then 'Shopping'
    when p_mcc between 7800 and 7802 or p_mcc = 7995 then 'Gambling'
    when p_mcc in (6010, 6011) then 'Cash'
    when p_mcc in (4829, 6050, 6051, 6211, 6540) then 'Money transfer'
    when p_mcc between 8000 and 8099 then 'Health'
    else 'Other' end
$$;

-- ------------------------------------------------------------------------------------------------ tiers
-- Versioned: an Admin change is a new version from a date (0031 puts tier changes behind a second Admin). The newest
-- version in effect is the rule. Points already earned never change with a version.
create table pb.card_tier (
  key text not null check (key in ('piglet', 'truffle', 'vault')), version int not null check (version > 0),
  effective_from timestamptz not null default now(), name text not null check (length(name) between 2 and 30), rank int not null check (rank between 1 and 3),
  design text not null check (length(design) between 3 and 80),
  points_per_usd numeric(6, 2) not null check (points_per_usd >= 0 and points_per_usd <= 20),
  monthly_cap_pts int check (monthly_cap_pts > 0), review_above_pts int check (review_above_pts > 0),
  referral_bps int not null check (referral_bps between 0 and 500),
  limit_tx_cents bigint not null check (limit_tx_cents > 0), limit_day_cents bigint not null check (limit_day_cents > 0), limit_month_cents bigint not null check (limit_month_cents > 0),
  qualify_spend_90d_cents bigint check (qualify_spend_90d_cents >= 0), paid_price_cents bigint check (paid_price_cents >= 0), paid_term_days int check (paid_term_days > 0),
  paid_one_time boolean not null default false, virtual_max int not null check (virtual_max between 1 and 50), disposable boolean not null default false,
  support_hours int not null check (support_hours between 1 and 72), perks text not null default '' check (length(perks) <= 400),
  created_by uuid references pb.staff on delete set null, created_at timestamptz not null default now(),
  primary key (key, version)
);
create index card_tier_staff on pb.card_tier (created_by);
insert into pb.card_tier (key, version, effective_from, name, rank, design, points_per_usd, monthly_cap_pts, review_above_pts, referral_bps, limit_tx_cents, limit_day_cents, limit_month_cents,
                          qualify_spend_90d_cents, paid_price_cents, paid_term_days, paid_one_time, virtual_max, disposable, support_hours, perks) values
  ('piglet', 1, '2026-01-01', 'Piglet', 1, 'Pink PVC, numberless', 1, 5000, null, 25, 250000, 250000, 1000000, 0, null, null, false, 3, false, 24, 'Concierge 25% off'),
  ('truffle', 1, '2026-01-01', 'Truffle', 2, 'Black PVC, numberless', 2, 20000, null, 40, 1000000, 1000000, 5000000, 500000, 9900, 365, false, 5, true, 8, 'Concierge 25% off with priority'),
  ('vault', 1, '2026-01-01', 'Vault', 3, 'Black metal, numbered 001 to 100', 4, null, 100000, 60, 2500000, 2500000, 15000000, 2500000, 79900, 365, true, 10, true, 2, 'Concierge 25% off, priority, a dedicated agent, black car included');
create function app._tier(p_key text) returns pb.card_tier language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from pb.card_tier where key = p_key and effective_from <= now() order by version desc limit 1
$$;

-- the numbered metal cards: one row per number
create table pb.vault_unit (
  number int primary key check (number between 1 and 999), cardholder_id uuid unique references pb.cardholder on delete set null,
  status text not null default 'available' check (status in ('available', 'reserved', 'engraving', 'shipped', 'activated')),
  reserved_at timestamptz, updated_at timestamptz not null default now(),
  check ((status = 'available') = (cardholder_id is null))
);
insert into pb.vault_unit (number) select g from generate_series(1, 100) g;
insert into app.audit_tables values ('card_tier'), ('vault_unit');

-- ------------------------------------------------------------------------------------------------ cardholders
-- Telegram first: a bot sign-up has no email. The Telegram user id (never the username) is the key.
alter table pb.cardholder alter column email drop not null;
alter table pb.cardholder add constraint cardholder_has_login check (email is not null or telegram_user_id is not null);
alter table pb.cardholder
  add column tier text not null default 'piglet' check (tier in ('piglet', 'truffle', 'vault')),
  add column tier_source text not null default 'spend' check (tier_source in ('spend', 'paid', 'admin')),
  add column tier_since timestamptz not null default now(), add column tier_paid_until timestamptz, add column tier_grace_until timestamptz,
  add column pin_hash text check (pin_hash ~ '^\$2[abxy]\$'), add column pin_set_at timestamptz, add column pin_fails int not null default 0, add column pin_locked_until timestamptz,
  add column money_out_hold_until timestamptz, add column pause_until timestamptz,
  add column low_balance_cents bigint not null default 2500 check (low_balance_cents >= 0), add column low_balance_sent_at timestamptz,
  add column referral_code text unique check (referral_code ~ '^[a-z0-9]{6,12}$'), add column referred_by uuid references pb.cardholder on delete set null,
  add column referral_active_at timestamptz,
  add column restricted_case uuid, add column points_hold_reason text check (length(points_hold_reason) <= 300),
  add column telegram_username text check (length(telegram_username) <= 64), add column last_spend_at timestamptz;
create index cardholder_referred_by on pb.cardholder (referred_by);
create table pb.tier_change (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade,
  from_tier text not null, to_tier text not null, reason text not null check (reason in ('spend', 'paid', 'downgrade', 'admin', 'grace')), effective_at timestamptz not null default now(),
  note text check (length(note) <= 300)
);
create index tier_change_holder on pb.tier_change (cardholder_id, effective_at desc);

-- ------------------------------------------------------------------------------------------------ cards
create table pb.card (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade,
  issuer_card_id text unique check (issuer_card_id ~ '^[A-Za-z0-9_-]{4,80}$'),
  kind text not null check (kind in ('virtual', 'physical', 'disposable')), design text not null default 'piglet' check (design in ('piglet', 'truffle', 'vault')),
  colour text not null default 'pink' check (colour in ('pink', 'black', 'grey', 'white')),
  nickname text not null default 'Card' check (length(nickname) between 1 and 30), last4 text check (last4 ~ '^[0-9]{4}$'),
  exp_month smallint check (exp_month between 1 and 12), exp_year smallint check (exp_year between 2024 and 2099),
  status text not null default 'pending_issue' check (status in ('pending_issue', 'active', 'frozen', 'terminated', 'pending_ship', 'shipped')),
  frozen_by text check (frozen_by in ('user', 'admin', 'issuer', 'system', 'pause', 'lost')),
  per_tx_cents bigint check (per_tx_cents > 0), daily_cents bigint check (daily_cents > 0), monthly_cents bigint check (monthly_cents > 0),
  online boolean not null default true, in_store boolean not null default true, contactless boolean not null default true, atm boolean not null default true, foreign_ok boolean not null default true,
  blocked_mccs int[] not null default '{}', blocked_merchants text[] not null default '{}' check (cardinality(blocked_merchants) <= 200),
  vault_number int references pb.vault_unit, replaces uuid references pb.card on delete set null,
  created_at timestamptz not null default now(), activated_at timestamptz, terminated_at timestamptz, terminated_reason text,
  check ((status = 'frozen') = (frozen_by is not null))
);
create index card_holder on pb.card (cardholder_id, created_at desc);
create index card_vault on pb.card (vault_number);
create index card_replaces on pb.card (replaces);
insert into app.audit_tables values ('card');

-- ------------------------------------------------------------------------------------------------ the money ledger
-- One account per kind, per person where it is a person's: holder (the spendable balance), hold (authorized, not
-- settled). The rest are the program's: funding (crypto received), fees (the 4% funding fee), network (money paid out to
-- merchants through the card network), rewards (points paid out as credit), tiers (paid upgrades), concierge (orders paid
-- from the balance), adjust (Admin corrections), returns (balances paid back out), referrals (referral earnings paid to
-- referrers' balances). A row's balance is kept by trigger.
create table pb.money_account (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('holder', 'hold', 'funding', 'fees', 'network', 'rewards', 'tiers', 'concierge', 'adjust', 'returns', 'referrals')),
  cardholder_id uuid references pb.cardholder on delete restrict, balance_cents bigint not null default 0,
  check ((kind in ('holder', 'hold')) = (cardholder_id is not null)),
  unique nulls not distinct (kind, cardholder_id)
);
create index money_account_holder on pb.money_account (cardholder_id);
create table pb.money_txn (
  id uuid primary key default gen_random_uuid(), key text not null unique check (length(key) between 3 and 160),
  kind text not null check (kind ~ '^[a-z][a-z_]{2,40}$'), cardholder_id uuid references pb.cardholder on delete restrict,
  ref_type text check (ref_type ~ '^[a-z_]{2,30}$'), ref_id text check (length(ref_id) <= 80), memo text not null check (length(memo) between 2 and 200),
  by_staff uuid references pb.staff on delete set null, at timestamptz not null default now()
);
create index money_txn_holder on pb.money_txn (cardholder_id, at desc);
create index money_txn_staff on pb.money_txn (by_staff);
create index money_txn_ref on pb.money_txn (ref_type, ref_id);
create table pb.money_entry (
  id bigint generated always as identity primary key, txn_id uuid not null references pb.money_txn on delete restrict,
  account_id bigint not null references pb.money_account on delete restrict, cents bigint not null check (cents <> 0)
);
create index money_entry_txn on pb.money_entry (txn_id);
create index money_entry_account on pb.money_entry (account_id);

create function app._money_frozen() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin raise exception 'Money entries are never changed. Post a reversing entry.' using errcode = '42501'; end $$;
create trigger money_txn_frozen before update or delete on pb.money_txn for each row execute function app._money_frozen();
create trigger money_entry_frozen before update or delete on pb.money_entry for each row execute function app._money_frozen();
create trigger money_txn_no_truncate before truncate on pb.money_txn for each statement execute function app._money_frozen();
create trigger money_entry_no_truncate before truncate on pb.money_entry for each statement execute function app._money_frozen();
create function app._money_balanced() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_sum bigint; v_n int;
begin
  select coalesce(sum(cents), 0), count(*) into v_sum, v_n from pb.money_entry where txn_id = new.txn_id;
  if v_n < 2 or v_sum <> 0 then raise exception 'Money entry % does not balance (sum %, % lines).', new.txn_id, v_sum, v_n using errcode = '23514'; end if;
  return null;
end $$;
create constraint trigger money_entry_balanced after insert on pb.money_entry deferrable initially deferred for each row execute function app._money_balanced();
create function app._money_apply() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.money_account set balance_cents = balance_cents + new.cents where id = new.account_id;
  return new;
end $$;
create trigger money_entry_apply after insert on pb.money_entry for each row execute function app._money_apply();

create function app._acct(p_kind text, p_holder uuid default null) returns bigint language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint;
begin
  select id into v from pb.money_account where kind = p_kind and cardholder_id is not distinct from p_holder;
  if v is null then
    insert into pb.money_account (kind, cardholder_id) values (p_kind, p_holder) on conflict do nothing returning id into v;
    if v is null then select id into v from pb.money_account where kind = p_kind and cardholder_id is not distinct from p_holder; end if;
  end if;
  return v;
end $$;
-- The one writer. p_lines: [{"k": kind, "h": holder or null, "c": cents}]. Lines that net to zero on one account are
-- dropped. A key seen before posts nothing and returns null, so every event moves money once.
create function app._post(p_key text, p_kind text, p_holder uuid, p_ref_type text, p_ref_id text, p_memo text, p_lines jsonb, p_staff uuid default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid; l record;
begin
  if exists (select 1 from pb.money_txn where key = p_key) then return null; end if;
  insert into pb.money_txn (key, kind, cardholder_id, ref_type, ref_id, memo, by_staff) values (p_key, p_kind, p_holder, p_ref_type, left(p_ref_id, 80), left(p_memo, 200), p_staff) returning id into v_id;
  for l in select x ->> 'k' k, nullif(x ->> 'h', '')::uuid h, sum((x ->> 'c')::bigint) c from jsonb_array_elements(p_lines) x group by 1, 2 having sum((x ->> 'c')::bigint) <> 0 loop
    insert into pb.money_entry (txn_id, account_id, cents) values (v_id, app._acct(l.k, l.h), l.c);
  end loop;
  return v_id;
end $$;
create function app._bal(p_holder uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select balance_cents from pb.money_account where kind = 'holder' and cardholder_id = p_holder), 0)
$$;
create function app._held(p_holder uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select balance_cents from pb.money_account where kind = 'hold' and cardholder_id = p_holder), 0)
$$;
-- Lock the person's balance row before a debit is checked, so two debits cannot both pass on the same money.
create function app._bal_lock(p_holder uuid) returns bigint language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint;
begin
  perform app._acct('holder', p_holder);
  select balance_cents into v from pb.money_account where kind = 'holder' and cardholder_id = p_holder for update;
  return v;
end $$;

-- ------------------------------------------------------------------------------------------------ issuer outbox and inbox
-- What this database asks the issuer to do (issue, freeze, credit...). The server sends each one with its key as the
-- issuer's idempotency key and reports back; the minute tick retries. The database stays the record of truth.
create table pb.issuer_cmd (
  id bigint generated always as identity primary key, key text not null unique check (length(key) between 3 and 160),
  op text not null check (op in ('cardholder', 'issue', 'freeze', 'unfreeze', 'terminate', 'limits', 'controls', 'credit', 'debit', 'threeds', 'dispute', 'ship')),
  cardholder_id uuid references pb.cardholder on delete cascade, card_id uuid references pb.card on delete cascade, args jsonb not null default '{}' check (app._card_safe(args)),
  status text not null default 'queued' check (status in ('queued', 'done', 'failed')), attempts int not null default 0, error text check (length(error) <= 300),
  result jsonb check (result is null or app._card_safe(result)), created_at timestamptz not null default now(), done_at timestamptz
);
create index issuer_cmd_queue on pb.issuer_cmd (id) where status = 'queued';
create index issuer_cmd_holder on pb.issuer_cmd (cardholder_id);
create index issuer_cmd_card on pb.issuer_cmd (card_id);
create function app._icmd(p_key text, p_op text, p_holder uuid, p_card uuid, p_args jsonb default '{}') returns bigint language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.issuer_cmd (key, op, cardholder_id, card_id, args) values (p_key, p_op, p_holder, p_card, coalesce(p_args, '{}')) on conflict (key) do nothing returning id
$$;

-- Normalised issuer events (the adapter turns each issuer's webhook into the shape in CARD_SPEC 5.2). Stored first,
-- processed after, once each, in arrival order per card.
create table pb.issuer_event (
  id bigint generated always as identity primary key, issuer text not null check (issuer ~ '^[a-z0-9_]{2,30}$'), event_id text not null check (length(event_id) between 3 and 120),
  type text not null check (type ~ '^[a-z0-9_.]{3,40}$'), card_ref text check (length(card_ref) <= 80), payload jsonb not null check (app._card_safe(payload)),
  received_at timestamptz not null default now(), processed_at timestamptz, attempts int not null default 0, error text check (length(error) <= 300),
  unique (issuer, event_id)
);
create index issuer_event_due on pb.issuer_event (id) where processed_at is null;
create index issuer_event_card on pb.issuer_event (card_ref, id);

-- ------------------------------------------------------------------------------------------------ transactions
create table pb.decline_reason (
  code text primary key check (code ~ '^[a-z0-9_]{2,30}$'), reason text not null check (length(reason) between 5 and 160),
  fix text not null check (length(fix) between 5 and 200), action text check (action in ('topup', 'unfreeze', 'limits', 'blocks', 'status', 'details', 'support', 'threeds', 'fraud'))
);
insert into pb.decline_reason (code, reason, fix, action) values
  ('insufficient_funds', 'Not enough balance for this payment.', 'Top up at least {short} and try again.', 'topup'),
  ('card_frozen', 'This card is frozen.', 'Unfreeze it in Cards, then try again.', 'unfreeze'),
  ('limit_exceeded', 'This is over your card limit.', 'Raise the limit in Cards (within your tier), then try again.', 'limits'),
  ('mcc_blocked_user', 'You blocked this kind of shop.', 'Edit your blocks in Cards to allow it.', 'blocks'),
  ('mcc_blocked_program', 'This kind of shop is not supported on PiggyBank.', 'See the list of supported shops on the fees page.', 'support'),
  ('merchant_blocked', 'You blocked this merchant.', 'Unblock it in Cards to pay here.', 'blocks'),
  ('channel_disabled', 'This way of paying is switched off on your card.', 'Turn it on in Cards (online, in store, contactless, ATM or foreign).', 'blocks'),
  ('wrong_cvv', 'The card details were typed wrong.', 'Check the details in the secure card view and type them again.', 'details'),
  ('wrong_expiry', 'The expiry date was typed wrong.', 'Check the details in the secure card view and type them again.', 'details'),
  ('wrong_pin', 'The PIN was entered wrong.', 'Try again with the right PIN.', 'details'),
  ('3ds_failed', 'The online payment check was not completed.', 'Try again and approve the check in the bot.', 'threeds'),
  ('avs_mismatch', 'The billing ZIP code did not match.', 'Use the billing address shown in your card settings.', 'details'),
  ('preauth_hold', 'This merchant holds more than the price first (fuel, hotels, car hire).', 'Pay inside, or top up at least {short} more.', 'topup'),
  ('fraud_suspected', 'We paused this payment to keep you safe.', 'If it was you, tap "It was me" and try again.', 'fraud'),
  ('issuer_unavailable', 'The card network had a problem on our side.', 'Check the status page and try again in a few minutes.', 'status'),
  ('other', 'The merchant''s bank declined it.', 'Contact support and we will look at it with you.', 'support');

create table pb.card_tx (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade, card_id uuid references pb.card on delete set null,
  auth_id text unique check (length(auth_id) between 3 and 80), issuer_tx_id text unique check (length(issuer_tx_id) between 3 and 80),
  kind text not null check (kind in ('purchase', 'atm', 'refund', 'fee')), original_tx uuid references pb.card_tx on delete set null,
  status text not null check (status in ('pending', 'settled', 'declined', 'reversed')),
  amount_cents bigint not null check (amount_cents >= 0), settled_cents bigint check (settled_cents >= 0), refunded_cents bigint not null default 0 check (refunded_cents >= 0),
  hold_cents bigint not null default 0 check (hold_cents >= 0), currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  merchant_name text not null default 'Merchant' check (length(merchant_name) between 1 and 80), merchant_id text check (length(merchant_id) <= 60),
  mcc int check (mcc between 0 and 9999), country text check (country ~ '^[A-Z]{2}$'), channel text check (channel in ('online', 'pos', 'contactless', 'atm')),
  decline_code text references pb.decline_reason, auth_at timestamptz not null default now(), settled_at timestamptz, event_id bigint references pb.issuer_event on delete set null,
  disposable_used boolean not null default false
);
create index card_tx_holder on pb.card_tx (cardholder_id, auth_at desc);
create index card_tx_card on pb.card_tx (card_id, auth_at desc);
create index card_tx_original on pb.card_tx (original_tx);
create index card_tx_decline on pb.card_tx (decline_code);
create index card_tx_event on pb.card_tx (event_id);
create index card_tx_merchant on pb.card_tx (cardholder_id, merchant_id);

-- ------------------------------------------------------------------------------------------------ points
create table pb.reward_mcc_exclusion (mcc int primary key check (mcc between 0 and 9999), reason text not null check (length(reason) between 3 and 80), active boolean not null default true);
insert into pb.reward_mcc_exclusion (mcc, reason) values
  (4829, 'Money transfer'), (6050, 'Quasi cash'), (6051, 'Quasi cash and crypto'), (6540, 'Stored value load'), (6010, 'Cash'), (6011, 'ATM cash'),
  (7995, 'Gambling'), (7800, 'Gambling'), (7801, 'Gambling'), (7802, 'Gambling'), (6211, 'Securities and crypto');
insert into app.audit_tables values ('reward_mcc_exclusion'), ('decline_reason');
-- One lot per earning (a purchase, a referred purchase, a promotion). Its state moves pending, confirmed (settled),
-- available (after the refund window). A refund before then claws part of the lot; after it, a negative move.
create table pb.points_lot (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade,
  source text not null check (source in ('spend', 'referral', 'promo', 'admin')), tx_id uuid references pb.card_tx on delete set null,
  pts int not null check (pts >= 0), clawed int not null default 0 check (clawed >= 0 and clawed <= pts),
  state text not null default 'pending' check (state in ('pending', 'confirmed', 'held', 'available', 'void')),
  available_at timestamptz, created_at timestamptz not null default now(), note text check (length(note) <= 200)
);
create index points_lot_holder on pb.points_lot (cardholder_id, created_at desc);
create index points_lot_tx on pb.points_lot (tx_id);
create index points_lot_due on pb.points_lot (available_at) where state = 'confirmed';
create unique index points_lot_one_per_tx on pb.points_lot (tx_id, source) where tx_id is not null;
create table pb.points_move (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade, delta int not null check (delta <> 0),
  kind text not null check (kind in ('redeem', 'redeem_undo', 'clawback', 'adjust', 'expire')), ref_type text, ref_id text check (length(ref_id) <= 80),
  by_staff uuid references pb.staff on delete set null, note text check (length(note) <= 200), at timestamptz not null default now()
);
create index points_move_holder on pb.points_move (cardholder_id, at desc);
create index points_move_staff on pb.points_move (by_staff);
create trigger points_move_frozen before update or delete on pb.points_move for each row execute function app._money_frozen();
-- only legal state changes; points are fixed once a lot leaves pending
create function app._points_lot_guard() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'Points lots are never removed.' using errcode = '42501'; end if;
  if new.pts <> old.pts and old.state <> 'pending' then raise exception 'Points are fixed once a purchase settles.' using errcode = '23514'; end if;
  if new.state <> old.state and not ((old.state, new.state) in (('pending', 'confirmed'), ('pending', 'void'), ('confirmed', 'available'), ('confirmed', 'void'), ('confirmed', 'held'), ('held', 'confirmed'), ('held', 'void'))) then
    raise exception 'Points cannot go from % to %.', old.state, new.state using errcode = '23514';
  end if;
  if new.cardholder_id <> old.cardholder_id or new.source <> old.source then raise exception 'Points are not transferable.' using errcode = '23514'; end if;
  return new;
end $$;
create trigger points_lot_guard before update or delete on pb.points_lot for each row execute function app._points_lot_guard();
create function app._pts_available(p_holder uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select sum(pts - clawed) from pb.points_lot where cardholder_id = p_holder and state = 'available'), 0)
       + coalesce((select sum(delta) from pb.points_move where cardholder_id = p_holder), 0)
$$;
create function app._pts_pending(p_holder uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(pts - clawed), 0) from pb.points_lot where cardholder_id = p_holder and state in ('pending', 'confirmed', 'held')
$$;

-- ------------------------------------------------------------------------------------------------ card notices
-- Every card event: an update in the portal (the web toast), a push notice, a bot message and, when the person added
-- an email, the branded email (the server renders it from pb.card_mail). Kinds marked locked (money and security) reach
-- the person whatever they chose. Topics are what the person switches in their preferences.
alter table pb.notice_kind drop constraint notice_kind_topic_check;
alter table pb.notice_kind add constraint notice_kind_topic_check check (topic in ('card', 'concierge', 'support', 'account', 'transactions', 'funding', 'rewards', 'cases'));
alter table pb.notify_pref drop constraint notify_pref_topic_check;
alter table pb.notify_pref add constraint notify_pref_topic_check check (topic in ('card', 'concierge', 'support', 'account', 'transactions', 'funding', 'rewards', 'cases'));
select pg_temp.patch_fn('app.ch_notify_set(uuid, jsonb)'::regprocedure, $a$'^(card|concierge|support|account)\.(email|push|telegram)$'$a$,
  $a$'^(card|concierge|support|account|transactions|funding|rewards|cases)\.(email|push|telegram)$'$a$);
alter table pb.notice_kind add column bot boolean not null default false;   -- sent to the bot every time (not only when urgent)
alter table pb.notice_kind drop constraint notice_kind_check;
alter table pb.notice_kind add constraint notice_kind_check check (tg_body is null or urgent or bot);
alter table pb.notice_kind drop constraint notice_kind_tg_body_check;
alter table pb.notice_kind add constraint notice_kind_tg_body_len check (tg_body is null or length(tg_body) between 10 and 700);

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('card_auth_ok', false, 'transactions', '{amount} at {merchant}', 'Card {card}. Balance {balance}.', '/account/transactions', '🐷 {amount} at {merchant} · {card} · Balance {balance}', true, true, true),
  ('card_declined', false, 'transactions', 'Declined: {amount} at {merchant}', '{reason} {fix}', '/account/transactions', '⛔ Declined: {amount} at {merchant}. {reason} Fix: {fix}', true, true, true),
  ('card_refund', false, 'transactions', 'Refund: {amount} from {merchant}', 'Balance {balance}. Points removed: {points}.', '/account/transactions', '✅ Refund {amount} from {merchant}. Balance {balance}. Points removed: {points}.', true, true, true),
  ('card_reversal', false, 'transactions', 'Released: {amount} at {merchant}', 'The hold was released. Balance {balance}.', '/account/transactions', '✅ {merchant} released {amount}. Balance {balance}.', true, true, true),
  ('card_low_balance', false, 'transactions', 'Low balance: {balance}', 'Your balance is under {threshold}. Top up to keep paying.', '/account/topup', '⏳ Your balance is {balance}, under your {threshold} alert. Top up with /topup.', true, false, true),
  ('fund_detected', false, 'funding', 'Top-up seen: {sent}', '{confirmations} of {needed} confirmations. About {eta}.', '/account/topup', '⏳ Top-up seen: {sent}. {confirmations}/{needed} confirmations, about {eta}.', true, true, true),
  ('fund_credited', false, 'funding', '{net} is on your card', 'You sent {sent}. Funding fee {fee}. Balance {balance}.', '/account', '✅ {net} is on your card (sent {sent}, fee {fee}). Balance {balance}.', true, true, true),
  ('fund_held', false, 'funding', 'Your top-up is on hold', 'Your deposit of {sent} is safe and on hold while we check it. Case {case}.', '/account/cases', '⏳ Your deposit of {sent} is safe and on hold while we check it. Case {case}. A person replies within 24 hours.', true, true, true),
  ('fund_rate_moved', false, 'funding', 'Your top-up needs a choice', 'Your rate lock ran out and the rate moved {moved}. Credit {net} or send it back.', '/account/topup', '⏳ Your rate lock ran out and the rate moved {moved}. Credit {net} now, or send it back?', true, true, true),
  ('card_status', false, 'card', 'Card {card} is {status}', '{who} {status} card {card}.', '/account/cards', '{icon} Card {card} is {status} (by {who}).', true, true, true),
  ('card_issued', false, 'card', 'Your new card {card} is ready', 'A {kind} card. Open Cards to see it.', '/account/cards', '✅ Your new {kind} card {card} is ready.', true, true, true),
  ('card_shipping', false, 'card', 'Card {card}: {status}', '{detail}', '/account/cards', '📦 Card {card}: {status}. {detail}', true, false, true),
  ('card_3ds', true, 'card', 'Approve {amount} at {merchant}?', 'An online payment check is waiting in the bot. It closes in {minutes} minutes.', '/account/cards', '🔐 Approve {amount} at {merchant} on card {card}? Closes in {minutes} minutes.', true, true, true),
  ('points_available', false, 'rewards', '{points} points ready to use', 'Worth {value} as statement credit.', '/account/rewards', '🐷 {points} points are ready to use, worth {value}.', true, false, true),
  ('points_redeemed', false, 'rewards', 'Redeemed {points} points', '{value} {where}.', '/account/rewards', '✅ Redeemed {points} points: {value} {where}.', true, true, true),
  ('points_expiry', false, 'rewards', 'Your points expire in {days} days', 'Spend with your card to keep {points} points.', '/account/rewards', '⏳ {points} points expire in {days} days. One card payment keeps them.', true, false, true),
  ('points_hold', false, 'rewards', 'Your points are on review', '{reason}', '/account/cases', '⏳ Your points are on review: {reason} They are safe.', true, true, true),
  ('tier_up', false, 'rewards', 'You are {tier} now', 'You earn {rate} points per dollar from now on.', '/account/tier', '🐷 You are {tier} now. You earn {rate} points per dollar.', true, false, true),
  ('tier_notice', false, 'rewards', 'Your tier changes on {date}', 'Spend {needed} in the last 90 days to keep {tier}. Your points stay yours.', '/account/tier', '⏳ Your tier changes to {next} on {date} unless you spend {needed}. Your points stay yours.', true, false, true),
  ('tier_down', false, 'rewards', 'You are {tier} now', 'Your points stay yours. You earn {rate} points per dollar.', '/account/tier', 'You are {tier} now. All your points stay yours.', true, false, true),
  ('card_security', true, 'account', 'Security: {what}', '{what} If this was not you, freeze your cards and message support.', '/account/settings', '🔐 {what} If this was not you, tap /freeze and /support.', true, true, true),
  ('case_update', false, 'cases', 'Case {case}: {status}', '{detail}', '/account/cases', '📋 Case {case}: {status}. {detail}', true, true, true),
  ('dispute_update', false, 'cases', 'Dispute for {merchant}: {status}', '{detail}', '/account/disputes', '📋 Dispute for {amount} at {merchant}: {status}. {detail}', true, true, true);

alter table pb.tg_message add column buttons jsonb check (buttons is null or jsonb_typeof(buttons) = 'array'), add column edit_message_id bigint;
create table pb.card_mail (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade,
  code text not null references pb.notice_kind, vars jsonb not null default '{}', dedupe text not null unique,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index card_mail_due on pb.card_mail (id) where sent_at is null;
create index card_mail_holder on pb.card_mail (cardholder_id);
create index card_mail_code on pb.card_mail (code);

-- the button rows a bot message carries: callback buttons hold a single-use nonce kept here (0030 adds expiry rules)
create table pb.bot_nonce (
  nonce text primary key check (nonce ~ '^[0-9a-f]{32}$'), tg_user bigint not null, cardholder_id uuid references pb.cardholder on delete cascade,
  op text not null check (op ~ '^[a-z][a-z0-9_]{1,40}$'), payload jsonb not null default '{}', expires_at timestamptz not null, used_at timestamptz,
  created_at timestamptz not null default now()
);
create index bot_nonce_holder on pb.bot_nonce (cardholder_id);
create index bot_nonce_age on pb.bot_nonce (expires_at);
create function app._nonce(p_tg bigint, p_holder uuid, p_op text, p_payload jsonb, p_seconds int default 60) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := encode(gen_random_bytes(16), 'hex');
begin
  insert into pb.bot_nonce (nonce, tg_user, cardholder_id, op, payload, expires_at) values (v, p_tg, p_holder, p_op, coalesce(p_payload, '{}'), now() + make_interval(secs => greatest(p_seconds, 10)));
  return v;
end $$;

-- p_buttons: [[{"t": label, "op": op, "p": payload, "s": seconds} | {"t": label, "url": "/path"}], ...] rows of at most 3
create function app._cev(p_holder uuid, p_code text, p_vars jsonb, p_dedupe text, p_buttons jsonb default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.notice_kind; c pb.cardholder; v_title text; v_body text; v_id bigint; v_tg text; v_rows jsonb := '[]'; r jsonb; b jsonb; v_row jsonb; v_msg bigint;
begin
  select * into k from pb.notice_kind where code = p_code;
  select * into c from pb.cardholder where id = p_holder and status = 'active';
  if k.code is null or c.id is null then return false; end if;
  v_title := left(app._fill(k.title, p_vars), 80); v_body := left(coalesce(nullif(app._fill(k.body, p_vars), ''), v_title), 300);
  insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent, dedupe) values (c.id, k.code, v_title, v_body, k.link, k.urgent, p_dedupe)
    on conflict (dedupe) do nothing returning id into v_id;
  if v_id is null then return false; end if;
  if k.push and app._notify_allows(c.id, k.topic, 'push', k.locked) then perform app._push(c.id, k.topic, v_title, v_body, k.link); end if;
  if k.bot and k.tg_body is not null and c.telegram_user_id is not null and app._notify_allows(c.id, k.topic, 'telegram', k.locked) then
    v_tg := app._fill(k.tg_body, p_vars);
    if k.topic = 'account' then v_tg := v_tg || E'\n\nPiggyBank will never ask for your PIN, CVV or Telegram code.'; end if;
    for r in select * from jsonb_array_elements(coalesce(p_buttons, '[]')) loop
      v_row := '[]';
      for b in select * from jsonb_array_elements(r) limit 3 loop
        if b ? 'url' then
          if (b ->> 'url') !~ '^/[a-z0-9/_?=&-]*$' then continue; end if;
          v_row := v_row || jsonb_build_array(jsonb_build_object('text', left(b ->> 't', 30), 'url', b ->> 'url'));
        else
          v_row := v_row || jsonb_build_array(jsonb_build_object('text', left(b ->> 't', 30), 'data', 'n:' || app._nonce(c.telegram_user_id, c.id, b ->> 'op', b -> 'p', coalesce((b ->> 's')::int, 86400))));
        end if;
      end loop;
      if jsonb_array_length(v_row) > 0 then v_rows := v_rows || jsonb_build_array(v_row); end if;
    end loop;
    insert into pb.tg_chat (chat_id) values (c.telegram_user_id) on conflict (chat_id) do nothing;
    v_msg := app._tg_queue(c.telegram_user_id, v_tg, null, true);
    update pb.tg_message set notice_code = k.code, buttons = nullif(v_rows, '[]'::jsonb) where id = v_msg;
  end if;
  if c.email is not null and (k.locked or app._notify_allows(c.id, k.topic, 'email', false)) then
    insert into pb.card_mail (cardholder_id, code, vars, dedupe) values (c.id, k.code, coalesce(p_vars, '{}'), p_dedupe) on conflict (dedupe) do nothing;
  end if;
  perform app._bump('holder:' || c.id);
  return true;
end $$;
-- the sender also carries the buttons and an edit target
select pg_temp.patch_fn('app.tg_outbox_due(integer)'::regprocedure, $a$returning m.id, m.chat_id, m.body)$a$, $a$returning m.id, m.chat_id, m.body, m.buttons, m.edit_message_id)$a$);
select pg_temp.patch_fn('app.tg_outbox_due(integer)'::regprocedure, $a$jsonb_build_object('id', id, 'chat_id', chat_id, 'body', body)$a$,
  $a$jsonb_build_object('id', id, 'chat_id', chat_id, 'body', body, 'buttons', buttons, 'edit', edit_message_id)$a$);
-- the server's emails for card events: the next ones not sent yet (each once)
create function app.card_mail_due(p_limit int default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select m.id from pb.card_mail m where m.sent_at is null order by m.id limit least(greatest(p_limit, 1), 50) for update skip locked),
       upd as (update pb.card_mail m set sent_at = now() from due where m.id = due.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('code', u.code, 'to', c.email, 'vars', u.vars, 'dedupe', u.dedupe) order by u.id), '[]')
    from upd u join pb.cardholder c on c.id = u.cardholder_id where c.email is not null
$$;

-- ------------------------------------------------------------------------------------------------ authorization
-- The card label people see: nickname and last four digits.
create function app._card_label(p_card pb.card) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_card.nickname || ' ··' || coalesce(p_card.last4, '----')
$$;
create function app._spent_since(p_card uuid, p_since timestamptz) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(coalesce(settled_cents, amount_cents)), 0) from pb.card_tx where card_id = p_card and kind in ('purchase', 'atm') and status in ('pending', 'settled') and auth_at >= p_since
$$;
create function app._day_start() returns timestamptz language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select (date_trunc('day', now() at time zone 'America/Toronto')) at time zone 'America/Toronto'
$$;
create function app._month_start() returns timestamptz language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select (date_trunc('month', now() at time zone 'America/Toronto')) at time zone 'America/Toronto'
$$;

-- The rules for one payment, in order. Returns the decline code, or null to approve. Pure checks: no writes.
create function app._auth_check(p_card pb.card, p_holder pb.cardholder, p_amount bigint, p_mcc int, p_merchant text, p_channel text, p_country text) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p_holder.tier);
begin
  if p_card.status <> 'active' or p_holder.status <> 'active' or p_holder.restricted_case is not null or (p_holder.pause_until is not null and p_holder.pause_until > now()) then return 'card_frozen'; end if;
  if p_card.kind = 'disposable' and p_card.terminated_at is not null then return 'card_frozen'; end if;
  if (p_channel = 'online' and not p_card.online) or (p_channel = 'pos' and not p_card.in_store) or (p_channel = 'contactless' and not (p_card.contactless and p_card.in_store))
     or (p_channel = 'atm' and not p_card.atm) or (p_country is not null and p_country <> app._setting_text('card_home_country', 'US') and not p_card.foreign_ok) then return 'channel_disabled'; end if;
  if p_mcc = any (app._mcc_list('card_program_mccs')) then return 'mcc_blocked_program'; end if;
  if p_mcc = any (p_card.blocked_mccs) then return 'mcc_blocked_user'; end if;
  if p_merchant is not null and p_merchant = any (p_card.blocked_merchants) then return 'merchant_blocked'; end if;
  if p_amount > least(coalesce(p_card.per_tx_cents, t.limit_tx_cents), t.limit_tx_cents)
     or app._spent_since(p_card.id, app._day_start()) + p_amount > least(coalesce(p_card.daily_cents, t.limit_day_cents), t.limit_day_cents)
     or app._spent_since(p_card.id, app._month_start()) + p_amount > least(coalesce(p_card.monthly_cents, t.limit_month_cents), t.limit_month_cents) then return 'limit_exceeded'; end if;
  if app._bal(p_holder.id) < p_amount then return case when p_mcc = any (app._mcc_list('card_preauth_mccs')) then 'preauth_hold' else 'insufficient_funds' end; end if;
  return null;
end $$;

create function app._decline_vars(p_code text, p_short bigint) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('reason', d.reason, 'fix', replace(d.fix, '{short}', app._usd(ceil(greatest(p_short, 0) * 10000.0 / (10000 - app._setting_num('card_fund_fee_bps', 400)))::bigint)), 'action', d.action)
    from pb.decline_reason d where d.code = coalesce(p_code, 'other')
$$;
create function app._notify_decline(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := app._decline_vars(p_tx.decline_code, p_tx.amount_cents - app._bal(p_tx.cardholder_id)); c pb.card;
begin
  select * into c from pb.card where id = p_tx.card_id;
  perform app._cev(p_tx.cardholder_id, 'card_declined', v || jsonb_build_object('amount', app._usd(p_tx.amount_cents), 'merchant', p_tx.merchant_name, 'card', coalesce(app._card_label(c), 'card')),
    'decl:' || p_tx.id, case v ->> 'action'
      when 'topup' then '[[{"t": "Top up", "url": "/account/topup"}, {"t": "Support", "op": "support_tx", "p": {}}]]'::jsonb
      when 'unfreeze' then '[[{"t": "Open cards", "url": "/account/cards"}]]'::jsonb
      when 'fraud' then jsonb_build_array(jsonb_build_array(jsonb_build_object('t', 'It was me', 'op', 'fraud_ok', 'p', jsonb_build_object('tx', p_tx.id)), jsonb_build_object('t', 'Not me', 'op', 'fraud_no', 'p', jsonb_build_object('tx', p_tx.id))))
      else '[[{"t": "Why?", "url": "/account/transactions"}, {"t": "Support", "op": "support_tx", "p": {}}]]'::jsonb end);
end $$;
create function app._notify_auth(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.card;
begin
  select * into c from pb.card where id = p_tx.card_id;
  perform app._cev(p_tx.cardholder_id, 'card_auth_ok', jsonb_build_object('amount', app._usd(p_tx.amount_cents), 'merchant', p_tx.merchant_name, 'card', coalesce(app._card_label(c), 'card'), 'balance', app._usd(app._bal(p_tx.cardholder_id))),
    'auth:' || p_tx.id, jsonb_build_array(jsonb_build_array(jsonb_build_object('t', 'Not me', 'op', 'not_me', 'p', jsonb_build_object('tx', p_tx.id)),
      jsonb_build_object('t', 'Block merchant', 'op', 'block_merchant', 'p', jsonb_build_object('tx', p_tx.id)), jsonb_build_object('t', 'Details', 'url', '/account/transactions'))));
  perform app._low_balance_check(p_tx.cardholder_id);
end $$;
create function app._low_balance_check(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; b bigint := app._bal(p_holder);
begin
  select * into c from pb.cardholder where id = p_holder;
  if c.low_balance_cents > 0 and b < c.low_balance_cents and (c.low_balance_sent_at is null or c.low_balance_sent_at < now() - interval '1 day') then
    update pb.cardholder set low_balance_sent_at = now() where id = p_holder;
    perform app._cev(p_holder, 'card_low_balance', jsonb_build_object('balance', app._usd(b), 'threshold', app._usd(c.low_balance_cents)), 'low:' || p_holder || ':' || to_char(now(), 'YYYYMMDD'),
      '[[{"t": "Top up", "url": "/account/topup"}]]'::jsonb);
  end if;
end $$;

-- A spend lot for a payment: pending at authorization, estimated from the amount (excluded categories earn nothing).
create function app._earn_pts(p_holder pb.cardholder, p_cents bigint, p_mcc int) returns int language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p_holder.tier); v_raw int; v_month int;
begin
  if p_cents <= 0 or exists (select 1 from pb.reward_mcc_exclusion where mcc = p_mcc and active) then return 0; end if;
  v_raw := floor(p_cents * t.points_per_usd / 100);
  if t.monthly_cap_pts is null then return v_raw; end if;
  select coalesce(sum(pts - clawed), 0) into v_month from pb.points_lot where cardholder_id = p_holder.id and source = 'spend' and state <> 'void' and created_at >= app._month_start();
  return greatest(least(v_raw, t.monthly_cap_pts - v_month), 0);
end $$;

-- JIT: the issuer asks before each payment. One function, no outside call: the answer is fast and the same rules apply
-- whichever issuer is connected. Repeat calls for the same authorization give the same answer.
create function app.card_auth_decide(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.card; h pb.cardholder; t pb.card_tx; v_code text; v_amt bigint := (p ->> 'amount')::bigint; v_mcc int := nullif(p ->> 'mcc', '')::int; v_pts int;
begin
  if v_amt is null or v_amt < 0 or coalesce(p ->> 'auth_id', '') = '' then raise exception 'An authorization needs an id and an amount.' using errcode = '22023'; end if;
  select * into t from pb.card_tx where auth_id = p ->> 'auth_id';
  if found then return jsonb_build_object('approve', t.status <> 'declined', 'decline_code', t.decline_code, 'hold_id', t.id); end if;
  select * into c from pb.card where issuer_card_id = p ->> 'card_ref' for update;
  if c.id is null then return jsonb_build_object('approve', false, 'decline_code', 'other'); end if;
  select * into h from pb.cardholder where id = c.cardholder_id;
  perform app._bal_lock(h.id);
  v_code := app._auth_check(c, h, v_amt, v_mcc, nullif(p ->> 'merchant_id', ''), p ->> 'channel', nullif(p ->> 'country', ''));
  insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, status, amount_cents, hold_cents, currency, merchant_name, merchant_id, mcc, country, channel, decline_code)
  values (h.id, c.id, p ->> 'auth_id', case when p ->> 'channel' = 'atm' then 'atm' else 'purchase' end, case when v_code is null then 'pending' else 'declined' end, v_amt,
          case when v_code is null then v_amt else 0 end, coalesce(nullif(p ->> 'currency', ''), 'USD'), left(coalesce(nullif(p ->> 'merchant_name', ''), 'Merchant'), 80),
          left(nullif(p ->> 'merchant_id', ''), 60), v_mcc, nullif(p ->> 'country', ''), nullif(p ->> 'channel', ''), v_code) returning * into t;
  if v_code is null then
    if v_amt > 0 then perform app._post('hold:' || t.id, 'card_hold', h.id, 'card_tx', t.id::text, 'Hold: ' || t.merchant_name,
      jsonb_build_array(jsonb_build_object('k', 'holder', 'h', h.id, 'c', -v_amt), jsonb_build_object('k', 'hold', 'h', h.id, 'c', v_amt))); end if;
    v_pts := app._earn_pts(h, v_amt, v_mcc);
    if v_pts > 0 then insert into pb.points_lot (cardholder_id, source, tx_id, pts, state) values (h.id, 'spend', t.id, v_pts, 'pending'); end if;
    perform app._notify_auth(t);
  else
    perform app._notify_decline(t);
  end if;
  return jsonb_build_object('approve', v_code is null, 'decline_code', v_code, 'hold_id', t.id);
end $$;

-- ------------------------------------------------------------------------------------------------ processing events
create function app._claw(p_tx uuid, p_cents bigint, p_full boolean) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.points_lot; t pb.card_tx; v int; v_total int := 0;
begin
  select * into t from pb.card_tx where id = p_tx;
  for l in select * from pb.points_lot where tx_id = p_tx and state <> 'void' for update loop
    v := case when p_full then l.pts - l.clawed else least(ceil(l.pts::numeric * p_cents / greatest(coalesce(t.settled_cents, t.amount_cents), 1))::int, l.pts - l.clawed) end;
    if v <= 0 then continue; end if;
    if l.state = 'available' then
      insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, note) values (l.cardholder_id, -v, 'clawback', 'card_tx', p_tx::text, 'Refund or chargeback');
    else
      update pb.points_lot set clawed = clawed + v where id = l.id;
    end if;
    v_total := v_total + v;
  end loop;
  return v_total;
end $$;

-- Apply one normalised event. Returns 'done', or 'wait' when an event it depends on has not arrived yet (out of order).
create function app._iev_apply(e pb.issuer_event) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p jsonb := e.payload; c pb.card; h pb.cardholder; t pb.card_tx; o pb.card_tx; v_amt bigint := nullif(p ->> 'amount', '')::bigint; v_hold bigint; v_extra bigint; v_pts int; v_r jsonb; v_d record;
begin
  case e.type
  when 'authorization.approved', 'authorization.declined' then
    if exists (select 1 from pb.card_tx where auth_id = p ->> 'authId') then return 'done'; end if;   -- decided here (JIT)
    select * into c from pb.card where issuer_card_id = p ->> 'cardId';
    if c.id is null then raise exception 'unknown card %', p ->> 'cardId'; end if;
    insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, status, amount_cents, hold_cents, merchant_name, merchant_id, mcc, country, channel, decline_code, event_id)
    values (c.cardholder_id, c.id, p ->> 'authId', case when p ->> 'channel' = 'atm' then 'atm' else 'purchase' end, case when e.type = 'authorization.approved' then 'pending' else 'declined' end, v_amt,
            case when e.type = 'authorization.approved' then v_amt else 0 end, left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80), left(p #>> '{merchant,id}', 60), nullif(p ->> 'mcc', '')::int,
            nullif(p #>> '{merchant,country}', ''), nullif(p ->> 'channel', ''),
            case when e.type = 'authorization.declined' then coalesce((select code from pb.decline_reason where code = p ->> 'declineCode'), 'other') end, e.id) returning * into t;
    if t.status = 'pending' and v_amt > 0 then
      -- prefunded issuer: it already approved; the hold mirrors it even when it takes the balance below zero
      perform app._post('hold:' || t.id, 'card_hold', t.cardholder_id, 'card_tx', t.id::text, 'Hold: ' || t.merchant_name,
        jsonb_build_array(jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', -v_amt), jsonb_build_object('k', 'hold', 'h', t.cardholder_id, 'c', v_amt)));
      select * into h from pb.cardholder where id = t.cardholder_id;
      v_pts := app._earn_pts(h, v_amt, t.mcc);
      if v_pts > 0 then insert into pb.points_lot (cardholder_id, source, tx_id, pts, state) values (h.id, 'spend', t.id, v_pts, 'pending') on conflict do nothing; end if;
      perform app._notify_auth(t);
    elsif t.status = 'declined' then
      perform app._notify_decline(t);
    end if;
  when 'authorization.reversed' then
    select * into t from pb.card_tx where auth_id = p ->> 'authId' for update;
    if t.id is null then return 'wait'; end if;
    if t.status <> 'pending' then return 'done'; end if;
    v_amt := least(coalesce(v_amt, t.hold_cents), t.hold_cents);
    if v_amt > 0 then perform app._post('rev:' || e.event_id, 'card_release', t.cardholder_id, 'card_tx', t.id::text, 'Released: ' || t.merchant_name,
      jsonb_build_array(jsonb_build_object('k', 'hold', 'h', t.cardholder_id, 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_amt))); end if;
    update pb.card_tx set hold_cents = hold_cents - v_amt, status = case when hold_cents - v_amt = 0 then 'reversed' else status end where id = t.id returning * into t;
    if t.status = 'reversed' then update pb.points_lot set state = 'void' where tx_id = t.id and state = 'pending'; end if;
    perform app._cev(t.cardholder_id, 'card_reversal', jsonb_build_object('amount', app._usd(v_amt), 'merchant', t.merchant_name, 'balance', app._usd(app._bal(t.cardholder_id))), 'rev:' || e.event_id);
  when 'transaction.cleared' then
    if exists (select 1 from pb.card_tx where issuer_tx_id = p ->> 'txId') then return 'done'; end if;
    if p ->> 'authId' is not null then
      select * into t from pb.card_tx where auth_id = p ->> 'authId' for update;
      if t.id is null and e.received_at > now() - interval '10 minutes' then return 'wait'; end if;
    end if;
    if t.id is null then
      -- a forced settlement with no authorization seen: it is still the person's purchase
      select * into c from pb.card where issuer_card_id = p ->> 'cardId';
      if c.id is null then raise exception 'cleared transaction for an unknown card'; end if;
      insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, status, amount_cents, merchant_name, merchant_id, mcc, event_id)
      values (c.cardholder_id, c.id, p ->> 'authId', 'purchase', 'pending', v_amt, left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80), left(p #>> '{merchant,id}', 60), nullif(p ->> 'mcc', '')::int, e.id) returning * into t;
    end if;
    if t.status not in ('pending', 'reversed') then return 'done'; end if;
    v_hold := t.hold_cents; v_extra := v_amt - least(v_hold, v_amt);
    perform app._post('clear:' || (p ->> 'txId'), 'card_settle', t.cardholder_id, 'card_tx', t.id::text, 'Paid: ' || t.merchant_name,
      jsonb_build_array(jsonb_build_object('k', 'hold', 'h', t.cardholder_id, 'c', -v_hold), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_hold - v_amt),
                        jsonb_build_object('k', 'network', 'c', v_amt)));
    update pb.card_tx set status = 'settled', settled_cents = v_amt, hold_cents = 0, issuer_tx_id = p ->> 'txId', settled_at = coalesce((p ->> 'at')::timestamptz, now()) where id = t.id returning * into t;
    update pb.cardholder set last_spend_at = now() where id = t.cardholder_id;
    select * into h from pb.cardholder where id = t.cardholder_id;
    -- points: the settled amount decides; confirmed now, usable after the refund window
    v_pts := app._earn_pts(h, v_amt, t.mcc);
    if exists (select 1 from pb.points_lot where tx_id = t.id and source = 'spend' and state = 'pending') then
      update pb.points_lot set pts = least(v_pts + pts, greatest(pts, v_pts)), state = 'confirmed', available_at = now() + make_interval(days => app._setting_num('card_points_unlock_days', 7)::int) where tx_id = t.id and source = 'spend' and state = 'pending';
    elsif v_pts > 0 and not exists (select 1 from pb.points_lot where tx_id = t.id and source = 'spend') then
      insert into pb.points_lot (cardholder_id, source, tx_id, pts, state, available_at) values (h.id, 'spend', t.id, v_pts, 'confirmed', now() + make_interval(days => app._setting_num('card_points_unlock_days', 7)::int));
    end if;
    perform app._after_spend(t);
    -- a single-use card ends after its first settled payment
    select * into c from pb.card where id = t.card_id;
    if c.kind = 'disposable' and c.status <> 'terminated' then
      update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = 'disposable_used' where id = c.id;
      perform app._icmd('term:' || c.id, 'terminate', c.cardholder_id, c.id, jsonb_build_object('reason', 'disposable_used'));
    end if;
  when 'transaction.refund' then
    if exists (select 1 from pb.card_tx where issuer_tx_id = p ->> 'txId') then return 'done'; end if;
    select * into o from pb.card_tx where issuer_tx_id = p ->> 'originalTxId' for update;
    if o.id is null and p ->> 'originalTxId' is not null and e.received_at > now() - interval '10 minutes' then return 'wait'; end if;
    if o.id is null then
      select * into c from pb.card where issuer_card_id = p ->> 'cardId';
      if c.id is null then raise exception 'refund for an unknown card'; end if;
    else select * into c from pb.card where id = o.card_id; end if;
    insert into pb.card_tx (cardholder_id, card_id, issuer_tx_id, kind, original_tx, status, amount_cents, settled_cents, merchant_name, merchant_id, mcc, settled_at, event_id)
    values (c.cardholder_id, c.id, p ->> 'txId', 'refund', o.id, 'settled', v_amt, v_amt, coalesce(o.merchant_name, left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80)), o.merchant_id, o.mcc, now(), e.id) returning * into t;
    perform app._post('refund:' || (p ->> 'txId'), 'card_refund', t.cardholder_id, 'card_tx', t.id::text, 'Refund: ' || t.merchant_name,
      jsonb_build_array(jsonb_build_object('k', 'network', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_amt)));
    v_pts := 0;
    if o.id is not null then
      update pb.card_tx set refunded_cents = refunded_cents + v_amt where id = o.id;
      v_pts := app._claw(o.id, v_amt, false);
      perform app._merchant_loop(o);
    end if;
    perform app._cev(t.cardholder_id, 'card_refund', jsonb_build_object('amount', app._usd(v_amt), 'merchant', t.merchant_name, 'balance', app._usd(app._bal(t.cardholder_id)), 'points', v_pts), 'refund:' || t.id);
  when 'chargeback.opened', 'chargeback.representment', 'chargeback.won', 'chargeback.lost' then
    select * into t from pb.card_tx where issuer_tx_id = p ->> 'txId';
    if t.id is null then return case when e.received_at > now() - interval '10 minutes' then 'wait' else 'done' end; end if;
    if e.type = 'chargeback.won' then
      perform app._post('cbwon:' || (p ->> 'disputeId'), 'chargeback_won', t.cardholder_id, 'card_tx', t.id::text, 'Dispute won: ' || t.merchant_name,
        jsonb_build_array(jsonb_build_object('k', 'network', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', t.cardholder_id, 'c', v_amt)));
      perform app._claw(t.id, v_amt, true);
    end if;
    perform app._dispute_event(t, e.type, p ->> 'disputeId', v_amt);
  when 'card.status_changed' then
    select * into c from pb.card where issuer_card_id = p ->> 'cardId' for update;
    if c.id is null then return 'done'; end if;
    if p ->> 'status' = 'frozen' and c.status = 'active' then update pb.card set status = 'frozen', frozen_by = 'issuer' where id = c.id;
    elsif p ->> 'status' = 'active' and c.status = 'frozen' and c.frozen_by = 'issuer' then update pb.card set status = 'active', frozen_by = null where id = c.id;
    elsif p ->> 'status' = 'terminated' and c.status <> 'terminated' then update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = coalesce(p ->> 'reason', 'issuer') where id = c.id;
    else return 'done'; end if;
    perform app._cev(c.cardholder_id, 'card_status', jsonb_build_object('card', app._card_label(c), 'status', case p ->> 'status' when 'active' then 'active again' else p ->> 'status' end, 'who', 'The card issuer', 'icon', '🔐'), 'cst:' || e.event_id);
  when 'card.shipped', 'card.delivered', 'card.activated' then
    select * into c from pb.card where issuer_card_id = p ->> 'cardId' for update;
    if c.id is null then return 'done'; end if;
    update pb.card set status = case e.type when 'card.shipped' then 'shipped' when 'card.activated' then 'active' else status end, activated_at = case when e.type = 'card.activated' then now() else activated_at end where id = c.id;
    if c.vault_number is not null then update pb.vault_unit set status = case e.type when 'card.activated' then 'activated' else 'shipped' end, updated_at = now() where number = c.vault_number; end if;
    perform app._cev(c.cardholder_id, 'card_shipping', jsonb_build_object('card', app._card_label(c), 'status', replace(e.type, 'card.', ''),
      'detail', case e.type when 'card.shipped' then coalesce('Tracking: ' || (p ->> 'tracking'), 'It is on its way.') when 'card.delivered' then 'Activate it in Cards when it arrives.' else 'It is ready to use.' end), 'ship:' || e.event_id);
  when '3ds.challenge' then
    select * into c from pb.card where issuer_card_id = p ->> 'cardId';
    if c.id is null then return 'done'; end if;
    insert into pb.threeds (challenge_id, card_id, cardholder_id, amount_cents, merchant_name, expires_at)
    values (p ->> 'challengeId', c.id, c.cardholder_id, coalesce(v_amt, 0), left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80),
            least(coalesce((p ->> 'expiresAt')::timestamptz, now() + interval '5 minutes'), now() + make_interval(secs => app._setting_num('card_3ds_seconds', 300)::int))) on conflict do nothing;
    perform app._cev(c.cardholder_id, 'card_3ds', jsonb_build_object('amount', app._usd(coalesce(v_amt, 0)), 'merchant', left(coalesce(p #>> '{merchant,name}', 'Merchant'), 80), 'card', app._card_label(c), 'minutes', 5),
      '3ds:' || (p ->> 'challengeId'), jsonb_build_array(jsonb_build_array(
        jsonb_build_object('t', 'Approve', 'op', 'threeds', 's', 300, 'p', jsonb_build_object('id', p ->> 'challengeId', 'approve', true)),
        jsonb_build_object('t', 'Decline', 'op', 'threeds', 's', 300, 'p', jsonb_build_object('id', p ->> 'challengeId', 'approve', false)))));
  when 'balance.adjusted', 'fee.charged' then
    select * into h from pb.cardholder where issuer_ref = p ->> 'cardholderId';
    if h.id is null then raise exception 'unknown cardholder at the issuer'; end if;
    if e.type = 'fee.charged' then
      -- our promise is no spend fees: the issuer's fee is recorded and paid back from the fees account at once
      perform app._post('fee:' || e.event_id, 'issuer_fee', h.id, 'issuer_event', e.id::text, 'Card issuer fee (paid back by PiggyBank)',
        jsonb_build_array(jsonb_build_object('k', 'holder', 'h', h.id, 'c', -v_amt), jsonb_build_object('k', 'network', 'c', v_amt)));
      perform app._post('feeback:' || e.event_id, 'issuer_fee_back', h.id, 'issuer_event', e.id::text, 'Issuer fee paid back',
        jsonb_build_array(jsonb_build_object('k', 'fees', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', h.id, 'c', v_amt)));
    else
      perform app._post('adj:' || e.event_id, 'issuer_adjust', h.id, 'issuer_event', e.id::text, left('Issuer adjustment: ' || coalesce(p ->> 'reason', ''), 200),
        jsonb_build_array(jsonb_build_object('k', 'adjust', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', h.id, 'c', v_amt)));
    end if;
    insert into pb.todo (title, url, source, dedupe) values (left(case when e.type = 'fee.charged' then 'The issuer charged a fee (' || app._usd(v_amt) || '). We paid it back; check the program terms.' else 'The issuer adjusted a balance by ' || app._usd(v_amt) || '. Check why.' end, 200),
      '/admin/cards', 'card', 'iev:' || e.id) on conflict do nothing;
  else
    return 'done';
  end case;
  return 'done';
end $$;

-- after every settled purchase: tier upgrades, referral earnings, the daily earn review (0029 fills these in)
create function app._after_spend(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$ begin return; end $$;
create function app._merchant_loop(p_tx pb.card_tx) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  if p_tx.merchant_id is null then return; end if;
  select count(*) into n from pb.card_tx where cardholder_id = p_tx.cardholder_id and kind = 'refund' and original_tx in (select id from pb.card_tx where cardholder_id = p_tx.cardholder_id and merchant_id = p_tx.merchant_id) and auth_at > now() - interval '30 days';
  if n >= app._setting_num('card_merchant_loop_refunds', 2) then
    update pb.points_lot set state = 'held', note = 'Merchant refund pattern' where state = 'confirmed' and tx_id in (select id from pb.card_tx where cardholder_id = p_tx.cardholder_id and merchant_id = p_tx.merchant_id);
    insert into pb.todo (title, url, source, dedupe) values ('Points on review: repeated buy and refund at one merchant', '/admin/cards?holder=' || p_tx.cardholder_id, 'card', 'loop:' || p_tx.cardholder_id || ':' || p_tx.merchant_id) on conflict do nothing;
  end if;
end $$;
-- disputes are 0029; until then a chargeback event is recorded only
create function app._dispute_event(p_tx pb.card_tx, p_type text, p_dispute text, p_amount bigint) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$ begin return; end $$;

create table pb.threeds (
  challenge_id text primary key check (length(challenge_id) between 3 and 80), card_id uuid not null references pb.card on delete cascade,
  cardholder_id uuid not null references pb.cardholder on delete cascade, amount_cents bigint not null, merchant_name text not null,
  expires_at timestamptz not null, answer boolean, answered_at timestamptz, created_at timestamptz not null default now()
);
create index threeds_card on pb.threeds (card_id);
create index threeds_holder on pb.threeds (cardholder_id);

-- The webhook route stores an event (after the adapter checked its signature) and the worker applies it.
create function app.issuer_event_put(p_issuer text, p_event jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint;
begin
  if not app._card_safe(p_event) then raise exception 'The event carries card data and was refused.' using errcode = '22023'; end if;
  insert into pb.issuer_event (issuer, event_id, type, card_ref, payload)
  values (p_issuer, p_event ->> 'eventId', p_event ->> 'type', coalesce(p_event ->> 'cardId', p_event ->> 'cardholderId', p_event ->> 'txId'), p_event)
  on conflict (issuer, event_id) do nothing returning id into v;
  return jsonb_build_object('stored', v is not null, 'id', v);
end $$;
-- Process waiting events, oldest first. An event that waits for another (out of order) is tried again later; after an
-- hour of waiting or five errors it goes to the team.
create function app.issuer_events_process(p_limit int default 50) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.issuer_event; v text; n int := 0; w int := 0; f int := 0;
begin
  for e in select * from pb.issuer_event where processed_at is null and attempts < 5 order by id limit least(greatest(p_limit, 1), 500) for update skip locked loop
    begin
      v := app._iev_apply(e);
      if v = 'wait' then
        update pb.issuer_event set attempts = case when received_at < now() - interval '1 hour' then 5 else attempts end, error = 'waiting for an earlier event' where id = e.id;
        w := w + 1;
      else
        update pb.issuer_event set processed_at = now(), error = null where id = e.id; n := n + 1;
      end if;
    exception when others then
      update pb.issuer_event set attempts = attempts + 1, error = left(sqlerrm, 300) where id = e.id; f := f + 1;
      if e.attempts + 1 >= 5 then insert into pb.todo (title, url, source, dedupe) values ('An issuer event could not be applied: ' || e.type, '/admin/cards', 'card', 'ievfail:' || e.id) on conflict do nothing; end if;
    end;
  end loop;
  return jsonb_build_object('done', n, 'waiting', w, 'failed', f);
end $$;

-- the command sender
create function app.issuer_cmd_due(p_limit int default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select id from pb.issuer_cmd where status = 'queued' and attempts < 8 order by id limit least(greatest(p_limit, 1), 100) for update skip locked),
       upd as (update pb.issuer_cmd m set attempts = attempts + 1 from due where m.id = due.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'key', u.key, 'op', u.op, 'args', u.args, 'cardholder_ref', c.issuer_ref, 'holder', u.cardholder_id, 'tier', c.tier,
           'card_ref', k.issuer_card_id, 'card_kind', k.kind, 'design', k.design) order by u.id), '[]')
    from upd u left join pb.cardholder c on c.id = u.cardholder_id left join pb.card k on k.id = u.card_id
$$;
create function app.issuer_cmd_done(p_id bigint, p_ok boolean, p_result jsonb default null, p_error text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m pb.issuer_cmd; k pb.card;
begin
  if p_result is not null and not app._card_safe(p_result) then raise exception 'The issuer answer carries card data and was refused.' using errcode = '22023'; end if;
  update pb.issuer_cmd set status = case when p_ok then 'done' when attempts >= 8 then 'failed' else 'queued' end, result = p_result, error = left(p_error, 300), done_at = case when p_ok then now() end
   where id = p_id and status = 'queued' returning * into m;
  if not found then return false; end if;
  if not p_ok then
    if m.status = 'failed' then insert into pb.todo (title, url, source, dedupe) values ('The card issuer refused: ' || m.op, '/admin/cards', 'card', 'icmd:' || m.id) on conflict do nothing; end if;
    return true;
  end if;
  if m.op = 'cardholder' then update pb.cardholder set issuer_ref = p_result ->> 'cardholder_ref' where id = m.cardholder_id and issuer_ref is null;
  elsif m.op = 'issue' then
    update pb.card set issuer_card_id = p_result ->> 'card_ref', last4 = p_result ->> 'last4', exp_month = nullif(p_result ->> 'exp_m', '')::smallint, exp_year = nullif(p_result ->> 'exp_y', '')::smallint,
           status = case when kind = 'physical' then 'pending_ship' else 'active' end, activated_at = case when kind = 'physical' then null else now() end
     where id = m.card_id and status = 'pending_issue' returning * into k;
    if k.id is not null then perform app._cev(k.cardholder_id, 'card_issued', jsonb_build_object('card', app._card_label(k), 'kind', k.kind), 'issued:' || k.id); end if;
  end if;
  return true;
end $$;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 26, applied_at = now();
