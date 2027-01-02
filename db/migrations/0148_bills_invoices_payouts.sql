-- 0148 (REQ-003): bills that repeat, an invoice to anyone, partner commissions paid in one run, and a payment corrected by a reversing entry.
-- All of it is booked in the one ledger (app.journal). Nothing here sends money. See docs/changes/2027-01-02-0148_bills_invoices_payouts.md. Test: db/tests/99_zzzzzzzzzzb_bills_invoices_payouts.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public, hint) values
  ('tax_number', '""', 'Tax number shown on invoices (GST/HST)', 'brand', 'text', false, 'The buyer needs it on an invoice to claim the tax back')
on conflict (key) do nothing;
insert into app.ledger_account (code, name, type, cra_line, note) values ('1250', 'Invoices to be paid', 'asset', null, 'Invoices sent by an Admin and not paid yet') on conflict (code) do nothing;

-- ================================================================ 1. bills that repeat
create table pb.bill_plan (
  id uuid primary key default gen_random_uuid(), supplier text not null check (length(btrim(supplier)) between 2 and 120), every text not null check (every in ('month', 'year')), start_on date not null,
  currency text not null check (currency ~ '^[A-Z0-9]{2,10}$'), total_cents bigint not null check (total_cents > 0), tax_cents bigint not null default 0 check (tax_cents >= 0 and tax_cents <= total_cents), tax_claim boolean not null default true,
  account_code text not null references app.ledger_account (code), note text check (length(note) <= 500), status text not null default 'waiting' check (status in ('waiting', 'approved', 'declined', 'stopped')),
  made integer not null default 0 check (made >= 0), next_on date, created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(),
  decided_by uuid references pb.staff (id) on delete set null, decided_at timestamptz, decision_note text check (length(decision_note) <= 300), stopped_by uuid references pb.staff (id) on delete set null, stopped_at timestamptz,
  check ((next_on is not null) = (status in ('waiting', 'approved')))
);
create index bill_plan_due on pb.bill_plan (next_on) where status = 'approved';
create index bill_plan_account on pb.bill_plan (account_code);
create index bill_plan_created_by on pb.bill_plan (created_by);
create index bill_plan_decided_by on pb.bill_plan (decided_by);
create index bill_plan_stopped_by on pb.bill_plan (stopped_by);
-- pressed twice, or entered by two people: one bill repeats once
create unique index bill_plan_once on pb.bill_plan (lower(btrim(supplier)), account_code, currency, total_cents, every) where status in ('waiting', 'approved');
-- locks-ok: pb.bill holds a few hundred rows at most, so the checks are read in milliseconds
alter table pb.bill add column plan_id uuid references pb.bill_plan (id), alter column file_key drop not null, alter column file_type drop not null, alter column file_sha256 drop not null,
  add constraint bill_has_source check (plan_id is not null or file_key is not null), add constraint bill_plan_day unique (plan_id, bill_on);

create function app._bill_plan_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid; v_total bigint; v_tax bigint; v_on date;
begin
  begin v_total := round((p ->> 'total')::numeric * 100); v_tax := round(coalesce(nullif(p ->> 'tax', ''), '0')::numeric * 100); v_on := nullif(p ->> 'start_on', '')::date;
  exception when others then raise exception 'Enter the total and the tax as amounts, such as 113.00 and 13.00.' using errcode = '22023'; end;
  if coalesce(v_total, 0) <= 0 then raise exception 'Enter the total of the bill, tax included.' using errcode = '22023'; end if;
  if v_tax < 0 or v_tax > v_total then raise exception 'The tax cannot be more than the total.' using errcode = '22023'; end if;
  if v_on is null or v_on < app._today() then raise exception 'Enter the day of the next bill, from today on. Add older bills by hand with their file.' using errcode = '22023'; end if;
  if coalesce(p ->> 'every', '') not in ('month', 'year') then raise exception 'Choose every month or every year.' using errcode = '22023'; end if;
  if not exists (select 1 from app.ledger_account where code = p ->> 'account' and active and type = 'expense') then raise exception 'Choose what the bill is for.' using errcode = '22023'; end if;
  insert into pb.bill_plan (supplier, every, start_on, next_on, currency, total_cents, tax_cents, tax_claim, account_code, note, created_by)
  values (btrim(p ->> 'supplier'), p ->> 'every', v_on, v_on, upper(coalesce(nullif(btrim(p ->> 'currency'), ''), app.ledger_currency())), v_total, v_tax, coalesce((p ->> 'tax_claim')::boolean, true), p ->> 'account', nullif(btrim(p ->> 'note'), ''), p_staff) returning id into v_id;
  perform app._todo('Approve a repeating bill: ' || left(btrim(p ->> 'supplier'), 80), '/admin/books?view=repeating&on=' || v_id, 'ledger', 'billplan:' || v_id);
  perform app._bump('books'); return jsonb_build_object('id', v_id);
exception
  when unique_violation then raise exception 'This bill repeats already. Stop the old one first.' using errcode = '22023';
  when check_violation or not_null_violation then raise exception 'Check the supplier, the currency code and the amounts.' using errcode = '22023';
end $$;
-- the same rule as one bill: another Admin approves it, once, and every bill it makes carries that approval
create function app._bill_plan_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare b pb.bill_plan;
begin
  select * into b from pb.bill_plan where id = (p ->> 'id')::uuid for update;
  if b.id is null then raise exception 'That repeating bill was not found.' using errcode = 'P0002'; end if;
  if b.status <> 'waiting' then raise exception 'That was already decided.' using errcode = '22023'; end if;
  if coalesce(p ->> 'to', '') not in ('approved', 'declined') then raise exception 'Approve or decline.' using errcode = '22023'; end if;
  if p ->> 'to' = 'approved' and b.created_by = p_staff and coalesce(current_setting('app.staff_role', true), '') <> 'super_admin' then raise exception 'Another Admin approves a bill you entered.' using errcode = '42501'; end if;
  if p ->> 'to' = 'declined' and length(btrim(coalesce(p ->> 'note', ''))) < 3 then raise exception 'Say why it is declined.' using errcode = '22023'; end if;
  update pb.bill_plan set status = p ->> 'to', next_on = case when p ->> 'to' = 'approved' then next_on end, decided_by = p_staff, decided_at = now(), decision_note = nullif(btrim(p ->> 'note'), '') where id = b.id;
  perform app._todo_close('billplan:' || b.id); perform app._bump('books'); return jsonb_build_object('ok', true);
end $$;
create function app._bill_plan_stop(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.bill_plan set status = 'stopped', next_on = null, stopped_by = p_staff, stopped_at = now() where id = (p ->> 'id')::uuid and status in ('waiting', 'approved');
  if not found then raise exception 'That bill does not repeat any more.' using errcode = '22023'; end if;
  perform app._todo_close('billplan:' || (p ->> 'id')); perform app._bump('books'); return jsonb_build_object('ok', true);
end $$;
-- every bill whose day has come, also the days a stopped server missed. Counted from the first day, so the 31st comes back after February
create function app._bill_plans_run() returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare b pb.bill_plan; v_id uuid; n integer := 0;
begin
  for b in select * from pb.bill_plan where status = 'approved' and next_on <= app._today() order by next_on for update skip locked loop
    while b.next_on <= app._today() loop
      insert into pb.bill (plan_id, supplier, bill_on, currency, total_cents, tax_cents, tax_claim, account_code, note, status, created_by, decided_by, decided_at)
      values (b.id, b.supplier, b.next_on, b.currency, b.total_cents, b.tax_cents, b.tax_claim, b.account_code, b.note, 'approved', b.created_by, b.decided_by, b.decided_at) on conflict (plan_id, bill_on) do nothing returning id into v_id;
      if v_id is not null then
        n := n + 1;
        perform app._todo('Pay ' || left(b.supplier, 80) || ': ' || to_char(b.total_cents / 100.0, 'FM999,999,990.00') || ' ' || b.currency, '/admin/books?view=bills&on=' || v_id, 'ledger', 'billpay:' || v_id);
      end if;
      b.made := b.made + 1;
      b.next_on := (b.start_on + b.made * (case b.every when 'year' then interval '1 year' else interval '1 month' end))::date;
    end loop;
    update pb.bill_plan set made = b.made, next_on = b.next_on where id = b.id;
  end loop;
  if n > 0 then perform app._bump('books'); end if;
  return n;
end $$;
-- the receipt of a bill that came by itself
create function app._bill_file_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.bill set file_key = p ->> 'file_key', file_type = p ->> 'file_type', file_sha256 = p ->> 'file_sha256' where id = (p ->> 'id')::uuid and plan_id is not null and file_key is null;
  if not found then raise exception 'That bill has its file already.' using errcode = '22023'; end if;
  perform app._bump('books'); return jsonb_build_object('ok', true);
exception
  when unique_violation then raise exception 'That file is in the books already.' using errcode = '22023';
  when check_violation then raise exception 'That file could not be saved. Choose it again.' using errcode = '22023';
end $$;
select pg_temp.patch_fn('app._bill_file(uuid,jsonb)'::regprocedure, $o$where id = (p ->> 'id')::uuid$o$, $n$where id = (p ->> 'id')::uuid and file_key is not null$n$);
create function app._bill_plans(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('currency', app.ledger_currency(), 'accounts', (select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by code) from app.ledger_account where active and type = 'expense' and code between '5200' and '5299'),
    'rows', (select coalesce(jsonb_agg(to_jsonb(b) || jsonb_build_object('account', (select name from app.ledger_account where code = b.account_code), 'by', (select name from pb.staff where id = b.created_by), 'decider', (select name from pb.staff where id = b.decided_by),
        'stopper', (select name from pb.staff where id = b.stopped_by), 'mine', b.created_by = p_staff, 'last_on', (select max(bill_on) from pb.bill where plan_id = b.id)) order by b.created_at desc), '[]') from (select * from pb.bill_plan order by created_at desc limit 200) b)) $$;

-- ================================================================ 2. an invoice to anyone
-- one row, locked while a number is taken: a number is used only when its invoice is saved with it, so none is missing
create table pb.sent_invoice_counter (one boolean primary key default true check (one), last_no integer not null default 0);
insert into pb.sent_invoice_counter default values;
create table pb.sent_invoice (
  id uuid primary key default gen_random_uuid(), number text unique check (number ~ '^INV-[0-9]{6,}$'), status text not null default 'draft' check (status in ('draft', 'open', 'paid', 'void')),
  buyer_name text not null check (length(btrim(buyer_name)) between 2 and 120), buyer_email citext not null check (buyer_email ~ '^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]{2,}$' and length(buyer_email) <= 254), buyer_address text check (length(buyer_address) <= 400), buyer_tax_no text check (length(buyer_tax_no) <= 40),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 20), currency text not null check (currency ~ '^[A-Z0-9]{2,10}$'),
  subtotal_cents bigint not null check (subtotal_cents > 0), tax_region text, tax_label text, tax_rate numeric(6, 3), tax_included boolean not null default false, tax_cents bigint not null default 0 check (tax_cents >= 0), total_cents bigint not null check (total_cents > 0 and total_cents <= 10000000000),
  due_on date not null, note text check (length(note) <= 500), pay_note text check (length(pay_note) <= 500),
  seller_name text, seller_address text, seller_tax_no text, page_key text unique check (page_key ~ '^[0-9a-f]{40}$'), token text, network text, address text, pay_amount numeric(20, 6),
  created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(), issued_at timestamptz, sent_at timestamptz, sends integer not null default 0, paid_at timestamptz,
  voided_at timestamptz, voided_by uuid references pb.staff (id) on delete set null, void_reason text check (length(void_reason) <= 300),
  check ((number is null) = (issued_at is null)), check ((number is null) = (page_key is null)), check (status = 'draft' or status = 'void' or number is not null), check ((token is null) = (network is null)), check (pay_amount is null or address is not null)
);
create index sent_invoice_created on pb.sent_invoice (created_at desc);
create index sent_invoice_by on pb.sent_invoice (created_by);
create index sent_invoice_voided_by on pb.sent_invoice (voided_by);
create index sent_invoice_open on pb.sent_invoice (due_on) where status = 'open';
create unique index sent_invoice_pay on pb.sent_invoice (token, network, pay_amount) where status = 'open' and pay_amount is not null;
-- what was sent is what is owed: after it has a number only its state changes
create function app._sent_invoice_frozen() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'An invoice is never deleted. Cancel it instead.' using errcode = '42501'; end if;
  if old.number is not null and (to_jsonb(new) - array['status', 'paid_at', 'voided_at', 'voided_by', 'void_reason', 'sent_at', 'sends', 'created_by']) <> (to_jsonb(old) - array['status', 'paid_at', 'voided_at', 'voided_by', 'void_reason', 'sent_at', 'sends', 'created_by']) then
    raise exception 'A sent invoice is never changed. Cancel it and send a new one.' using errcode = '42501'; end if;
  return new;
end $$;
create trigger sent_invoice_frozen before update or delete on pb.sent_invoice for each row execute function app._sent_invoice_frozen();
-- a licence invoice and one of these never ask for the same amount at the same address: the licence job takes another tail when this refuses
create function app._licence_pay_free() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select 1 from pb.sent_invoice where status = 'open' and token = new.token and network = new.network and pay_amount = new.pay_amount) then raise exception 'That amount is taken.' using errcode = '23505'; end if;
  return new;
end $$;
create trigger licence_pay_free before insert on pb.licence_invoice for each row execute function app._licence_pay_free();

alter table pb.payment add column sent_invoice_id uuid references pb.sent_invoice (id), drop constraint payment_one_target,
  add constraint payment_one_target check (num_nonnulls(request_id, licence_invoice_id, sent_invoice_id) <= 1 and (status = 'unmatched') = (request_id is null and licence_invoice_id is null and sent_invoice_id is null)) not valid;
alter table pb.payment validate constraint payment_one_target; -- locks-ok: pb.payment holds one row a crypto order, read in milliseconds
create index payment_sent_invoice on pb.payment (sent_invoice_id); -- locks-ok: the same small table

-- ================================================================ 3. partner commissions in one run
create table pb.payout_run (
  id uuid primary key default gen_random_uuid(), up_to date not null, status text not null default 'open' check (status in ('waiting', 'open', 'declined', 'stopped')), usd_cents bigint, approval_id uuid references pb.card_approval (id),
  created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(), ended_by uuid references pb.staff (id) on delete set null, ended_at timestamptz
);
create index payout_run_created on pb.payout_run (created_at desc);
create index payout_run_by on pb.payout_run (created_by);
create index payout_run_ended_by on pb.payout_run (ended_by);
create index payout_run_approval on pb.payout_run (approval_id);
create table pb.payout_statement (
  id uuid primary key default gen_random_uuid(), no bigint generated always as identity unique, run_id uuid not null references pb.payout_run (id), partner_id uuid not null references pb.referral_partner (id), token text not null,
  cents bigint check (cents > 0), paid_on date, paid_ref text check (length(paid_ref) between 4 and 120), unique (run_id, partner_id, token), check ((paid_on is null) = (cents is null)), check ((paid_on is null) = (paid_ref is null))
);
create index payout_statement_partner on pb.payout_statement (partner_id);
alter table pb.referral_commission add column statement_id uuid references pb.payout_statement (id);
create index referral_commission_statement on pb.referral_commission (statement_id); -- locks-ok: one row a referred order, a small table

-- ================================================================ 4. payments recorded by hand: written once, a mistake is turned around
create table pb.hand_payment (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('bill', 'invoice', 'commission', 'payout')),
  bill_id uuid references pb.bill (id), invoice_id uuid references pb.sent_invoice (id), commission_id bigint references pb.referral_commission (id), statement_id uuid references pb.payout_statement (id),
  cents bigint not null check (cents > 0), currency text not null, account text not null check (account in ('1010', '1100')), paid_on date not null, ref text check (length(ref) between 2 and 120), on_chain boolean not null default false,
  journal_key text not null unique, reverses uuid unique references pb.hand_payment (id), replaces uuid unique references pb.hand_payment (id), reason text check (length(reason) between 5 and 300), usd_cents bigint, approval_id uuid references pb.card_approval (id),
  by_staff uuid references pb.staff (id), created_at timestamptz not null default now(),
  check (num_nonnulls(bill_id, invoice_id, commission_id, statement_id) = 1), check ((kind = 'bill') = (bill_id is not null) and (kind = 'invoice') = (invoice_id is not null) and (kind = 'commission') = (commission_id is not null) and (kind = 'payout') = (statement_id is not null)),
  check (reverses is null or reason is not null)
);
create index hand_payment_created on pb.hand_payment (created_at desc);
create index hand_payment_bill on pb.hand_payment (bill_id);
create index hand_payment_invoice on pb.hand_payment (invoice_id);
create index hand_payment_commission on pb.hand_payment (commission_id);
create index hand_payment_statement on pb.hand_payment (statement_id);
create index hand_payment_by on pb.hand_payment (by_staff);
create index hand_payment_approval on pb.hand_payment (approval_id);
create trigger hand_payment_frozen before update or delete on pb.hand_payment for each row execute function app._money_frozen();
create trigger hand_payment_no_truncate before truncate on pb.hand_payment for each statement execute function app._money_frozen();
create function app._pay_live(h pb.hand_payment) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select h.reverses is null and not exists (select 1 from pb.hand_payment r where r.reverses = h.id) $$;
create function app._sent_invoice_paid(p_id uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(h.cents), 0)::bigint from pb.hand_payment h where h.invoice_id = p_id and app._pay_live(h) $$;
-- an amount in US dollars for the limit of one Admin; null when today has no rate, and then a second Admin looks
create function app._usd_today(p_cents bigint, p_cur text) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app._fx_base(p_cur) = 'USD' then p_cents else round(p_cents * app._fx_rate(p_cur, app._today()) / app._fx_rate('USD', app._today()))::bigint end $$;
-- why a second Admin has to approve it, in words; null when one Admin is enough
create function app._second_admin(p_staff uuid, p_usd bigint, p_cur text) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_lim bigint := app._setting_num('card_two_person_usd', 250) * 100;
begin
  return case when p_usd is null then 'there is no rate between ' || coalesce(p_cur, 'one of its currencies') || ' and US dollars today' when p_usd > v_lim then 'it is above ' || app._usd(v_lim)
    when p_usd + app._two_person_sum(p_staff, null) > v_lim then 'with what the same Admin did alone in the last 24 hours it is above ' || app._usd(v_lim) end;
end $$;
create function app._second_admin_say(p_why text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$ select 'Waiting for a second Admin: ' || p_why || '. Nothing changes until they approve it.' $$;

insert into pb.hand_payment (kind, bill_id, cents, currency, account, paid_on, journal_key, created_at) select 'bill', id, total_cents, currency, paid_from, paid_on, 'billpaid:' || id, coalesce(decided_at, created_at) from pb.bill where status = 'approved' and paid_on is not null;
insert into pb.hand_payment (kind, commission_id, cents, currency, account, paid_on, ref, journal_key, by_staff, created_at)
  select 'commission', id, round(amount * 100), coalesce(token, app.ledger_currency()), '1100', app._tor(coalesce(paid_at, created_at)), paid_ref, 'commpaid:' || id, paid_by, coalesce(paid_at, created_at) from pb.referral_commission where status = 'paid' and round(amount * 100) > 0;

-- a bill or a single commission that becomes paid gets its payment row here, whichever way it was marked
create function app._hand_payment_from() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := gen_random_uuid(); v_first boolean;
begin
  if tg_table_name = 'bill' then
    if new.status <> 'approved' or new.paid_on is null or exists (select 1 from pb.hand_payment h where h.bill_id = new.id and app._pay_live(h)) then return null; end if;
    v_first := not exists (select 1 from pb.hand_payment where bill_id = new.id);
    insert into pb.hand_payment (id, kind, bill_id, cents, currency, account, paid_on, journal_key, by_staff) values (v_id, 'bill', new.id, new.total_cents, new.currency, new.paid_from, new.paid_on, case when v_first then 'billpaid:' || new.id else 'paid:' || v_id end, app._actor_staff());
    perform app._todo_close('billpay:' || new.id);
  else
    if new.status <> 'paid' or new.statement_id is not null or round(new.amount * 100) <= 0 or exists (select 1 from pb.hand_payment h where h.commission_id = new.id and app._pay_live(h)) then return null; end if;
    v_first := not exists (select 1 from pb.hand_payment where commission_id = new.id);
    insert into pb.hand_payment (id, kind, commission_id, cents, currency, account, paid_on, ref, journal_key, by_staff, usd_cents)
    values (v_id, 'commission', new.id, round(new.amount * 100), coalesce(new.token, app.ledger_currency()), '1100', app._tor(coalesce(new.paid_at, now())), new.paid_ref, case when v_first then 'commpaid:' || new.id else 'paid:' || v_id end, new.paid_by, app._usd_today(round(new.amount * 100)::bigint, coalesce(new.token, app.ledger_currency())));
  end if;
  return null;
end $$;
-- who is at work: a member of the team, or nobody when a job or a test does it
create function app._actor_staff() returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select id from pb.staff where id = app.me() $$;
create trigger bill_hand_payment after insert or update of status, paid_on on pb.bill for each row execute function app._hand_payment_from();
create trigger commission_hand_payment after insert or update of status on pb.referral_commission for each row execute function app._hand_payment_from();
-- corrections, payout runs and single commissions count towards what one Admin may do in 24 hours
select pg_temp.patch_fn('app._two_person_sum(uuid,uuid)'::regprocedure, $o$    union all -- points given back with a concierge refund$o$, $n$    union all -- payments corrected by hand and single commissions marked as paid
    select x.by_staff, null::uuid, x.usd_cents from pb.hand_payment x where x.usd_cents is not null and x.approval_id is null and x.created_at > now() - interval '24 hours'
    union all -- partner payouts one Admin made alone
    select x.created_by, null::uuid, x.usd_cents from pb.payout_run x where x.usd_cents is not null and x.approval_id is null and x.status <> 'stopped' and x.created_at > now() - interval '24 hours'
    union all -- points given back with a concierge refund$n$);

-- ================================================================ 5. into the books
select pg_temp.patch_fn('app._ledger_waiting()'::regprocedure, $o$where c.status = 'paid' and round(c.amount * 100) > 0$o$, $n$where c.status = 'paid' and c.statement_id is null and round(c.amount * 100) > 0$n$);
select pg_temp.patch_fn('app._ledger_waiting()'::regprocedure, $o$  -- the card business: one entry a day, once the Toronto day is over$o$, $n$  -- an invoice to anyone counts on the day it is sent, and is turned around when it is cancelled
  union all select 'sinv:' || v.id, 10, v.id::text, v.currency, app._tor(v.issued_at), app._tor(v.issued_at) from pb.sent_invoice v where v.number is not null and not exists (select 1 from app.journal j where j.source_key = 'sinv:' || v.id)
  union all select 'sinvvoid:' || v.id, 15, v.id::text, v.currency, app._tor(v.issued_at), app._tor(v.issued_at) from pb.sent_invoice v where v.number is not null and v.status = 'void' and exists (select 1 from app.journal j where j.source_key = 'sinv:' || v.id) and not exists (select 1 from app.journal j where j.source_key = 'sinvvoid:' || v.id)
  -- payments of invoices and payout statements, and every payment after a correction
  union all select h.journal_key, 60, h.id::text, h.currency, coalesce((select b.bill_on from pb.bill b where b.id = h.bill_id), (select app._tor(v.issued_at) from pb.sent_invoice v where v.id = h.invoice_id),
      (select app._tor(c.created_at) from pb.referral_commission c where c.id = h.commission_id or c.statement_id = h.statement_id order by app._fx_rate(h.currency, app._tor(c.created_at)) is null desc, c.id limit 1)), h.paid_on
    from pb.hand_payment h where h.reverses is null and h.journal_key like 'paid:%' and not exists (select 1 from app.journal j where j.source_key = h.journal_key)
  -- the card business: one entry a day, once the Toronto day is over$n$);
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$v_cur text; r pb.concierge_request;$o$, $n$v_cur text; r pb.concierge_request; v_h pb.hand_payment; v_s pb.sent_invoice; v_who text; v_party uuid; v_due text;$n$);
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$  elsif v_kind = 'card' then$o$, $n$  elsif v_kind in ('sinv', 'sinvvoid') then
    select * into v_s from pb.sent_invoice where id = p_i::uuid; v_day := app._tor(v_s.issued_at); v_t := app.ledger_base(v_s.total_cents, v_s.currency, v_day); v_x := least(app.ledger_base(v_s.tax_cents, v_s.currency, v_day), v_t);
    v_y := case v_kind when 'sinv' then 1 else -1 end;
    return jsonb_build_object('kind', case v_kind when 'sinv' then 'sent_invoice' else 'sent_invoice_void' end, 'day', case v_kind when 'sinv' then v_day else app._tor(v_s.voided_at) end, 'ref', v_s.number, 'memo', 'Invoice ' || v_s.number || ' to ' || v_s.buyer_name || case v_kind when 'sinv' then '' else ' cancelled' end,
      'lines', jsonb_build_array(jsonb_build_object('a', '1250', 'cents', v_y * v_t), jsonb_build_object('a', '2100', 'cents', -v_y * v_x), jsonb_build_object('a', '4000', 'cents', -v_y * (v_t - v_x))));
  elsif v_kind = 'paid' then
    select * into v_h from pb.hand_payment where id = p_i::uuid; v_x := app.ledger_base(v_h.cents, v_h.currency, v_h.paid_on);
    if v_h.kind = 'bill' then
      select * into b from pb.bill where id = v_h.bill_id; v_t := app.ledger_base(v_h.cents, v_h.currency, b.bill_on); v_who := b.supplier; v_due := '2010'; v_y := 1;
    elsif v_h.kind in ('commission', 'payout') then
      -- each commission was booked at the rate of its own day: exactly that is cleared
      select sum(app.ledger_base(round(k.amount * 100)::bigint, v_h.currency, app._tor(k.created_at))), (array_agg(k.partner_id))[1] into v_t, v_party from pb.referral_commission k where (k.id = v_h.commission_id or k.statement_id = v_h.statement_id) and k.status <> 'void';
      select name into v_who from pb.referral_partner where id = v_party; v_due := '2000'; v_y := 1;
    else
      -- part of an invoice clears its share of what the invoice was booked at; the last part clears what is left, so no cent stays behind
      select * into v_s from pb.sent_invoice where id = v_h.invoice_id; v_who := v_s.buyer_name; v_due := '1250'; v_y := -1; v_t := app.ledger_base(v_s.total_cents, v_s.currency, app._tor(v_s.issued_at));
      if app._sent_invoice_paid(v_s.id) = v_s.total_cents and not exists (select 1 from pb.hand_payment o where o.invoice_id = v_s.id and o.id <> v_h.id and app._pay_live(o) and not exists (select 1 from app.journal j where j.source_key = o.journal_key)) then
        v_t := v_t - coalesce((select sum(jl.credit_cents - jl.debit_cents) from pb.hand_payment o join app.journal j on j.source_key = o.journal_key join app.journal_line jl on jl.journal_id = j.id and jl.account_code = '1250' where o.invoice_id = v_s.id and o.id <> v_h.id and app._pay_live(o)), 0);
      else v_t := round(v_t::numeric * v_h.cents / v_s.total_cents)::bigint; end if;
    end if;
    return jsonb_build_object('kind', 'payment', 'day', v_h.paid_on, 'ref', left(coalesce(v_s.number, v_h.ref, v_h.kind), 80), 'memo', case v_h.kind when 'invoice' then 'Paid by ' else 'Paid ' end || v_who, 'lines', jsonb_build_array(
      jsonb_build_object('a', v_due, 'party', v_party, 'cents', v_y * v_t), jsonb_build_object('a', v_h.account, 'cents', -v_y * v_x), jsonb_build_object('a', '5900', 'cents', v_y * (v_x - v_t))));
  elsif v_kind = 'card' then$n$);

-- ================================================================ 6. invoices: write, send, paid, cancelled
create function app._sent_invoice_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare x jsonb; v_lines jsonb := '[]'; v_sub bigint := 0; v_tax bigint := 0; v_q numeric; v_u bigint; v_c bigint; t pb.tax_rule; v_id uuid := nullif(p ->> 'id', '')::uuid; v_cur text := upper(coalesce(nullif(btrim(p ->> 'currency'), ''), app.ledger_currency())); v_route text[]; v_due date; n int := 0;
begin
  if jsonb_typeof(p -> 'lines') is distinct from 'array' then raise exception 'Add at least one line: what it is for, how many and the price.' using errcode = '22023'; end if;
  for x in select e from jsonb_array_elements(p -> 'lines') e loop
    continue when btrim(coalesce(x ->> 'text', '')) = '' and btrim(coalesce(x ->> 'price', '')) = '';
    n := n + 1;
    begin v_q := round(coalesce(nullif(btrim(x ->> 'qty'), ''), '1')::numeric, 3); v_u := round(nullif(btrim(x ->> 'price'), '')::numeric * 100); exception when others then raise exception 'Line %: enter numbers such as 2 and 49.90.', n using errcode = '22023'; end;
    if length(btrim(coalesce(x ->> 'text', ''))) not between 2 and 200 then raise exception 'Line %: say what it is for, in up to 200 letters.', n using errcode = '22023'; end if;
    if v_u is null or v_u < 0 or v_q <= 0 or v_q > 100000 or v_u > 10000000000 then raise exception 'Line %: enter how many, and a price of zero or more.', n using errcode = '22023'; end if;
    v_c := round(v_q * v_u)::bigint; v_sub := v_sub + v_c;
    v_lines := v_lines || jsonb_build_object('text', btrim(x ->> 'text'), 'qty', trim_scale(v_q), 'unit_cents', v_u, 'cents', v_c);
  end loop;
  if n = 0 then raise exception 'Add at least one line: what it is for, how many and the price.' using errcode = '22023'; end if;
  if n > 20 then raise exception 'An invoice has up to 20 lines.' using errcode = '22023'; end if;
  if v_sub <= 0 then raise exception 'The total is zero. Enter a price.' using errcode = '22023'; end if;
  if nullif(p ->> 'tax_region', '') is not null then
    select * into t from pb.tax_rule where region = upper(p ->> 'tax_region') and active;
    if t.region is null then raise exception 'That tax rule is not active any more. Choose another one.' using errcode = '22023'; end if;
    v_tax := case when t.included then round(v_sub - v_sub / (1 + t.rate_pct / 100)) else round(v_sub * t.rate_pct / 100) end;
  end if;
  begin v_due := nullif(p ->> 'due_on', '')::date; exception when others then v_due := null; end;
  if v_due is null or v_due < app._today() then raise exception 'Enter the day it is due, from today on.' using errcode = '22023'; end if;
  if nullif(p ->> 'route', '') is not null then
    v_route := string_to_array(p ->> 'route', '/');
    if not exists (select 1 from pb.pay_address where token = upper(v_route[1]) and network = lower(v_route[2])) then raise exception 'No receiving address is set for that token and network.' using errcode = '22023'; end if;
    if upper(v_route[1]) <> v_cur then raise exception 'An invoice paid in % is written in %.', upper(v_route[1]), upper(v_route[1]) using errcode = '22023'; end if;
  elsif exists (select 1 from pb.pay_address where token = v_cur) then raise exception 'Choose the network the % arrive on.', v_cur using errcode = '22023';
  end if;
  if v_id is null then
    insert into pb.sent_invoice (buyer_name, buyer_email, lines, currency, subtotal_cents, total_cents, due_on, created_by) values (btrim(p ->> 'buyer_name'), lower(btrim(p ->> 'buyer_email')), v_lines, v_cur, v_sub, v_sub, v_due, p_staff) returning id into v_id;
  end if;
  update pb.sent_invoice set buyer_name = btrim(p ->> 'buyer_name'), buyer_email = lower(btrim(p ->> 'buyer_email')), buyer_address = nullif(btrim(p ->> 'buyer_address'), ''), buyer_tax_no = nullif(btrim(p ->> 'buyer_tax_no'), ''), lines = v_lines, currency = v_cur,
      subtotal_cents = v_sub, tax_region = t.region, tax_label = t.label, tax_rate = t.rate_pct, tax_included = coalesce(t.included, false), tax_cents = v_tax, total_cents = v_sub + case when coalesce(t.included, false) then 0 else v_tax end,
      due_on = v_due, note = nullif(btrim(p ->> 'note'), ''), pay_note = nullif(btrim(p ->> 'pay_note'), ''), token = upper(v_route[1]), network = lower(v_route[2])
   where id = v_id and status = 'draft';
  if not found then raise exception 'That invoice was sent already. Cancel it and make a new one.' using errcode = '22023'; end if;
  perform app._bump('books'); return jsonb_build_object('id', v_id, 'say', case when v_route is null and nullif(btrim(p ->> 'pay_note'), '') is null then 'Saved as a draft. Before you send it, say how to pay.' else 'Saved as a draft. Look at the PDF, then send it.' end);
exception when check_violation or not_null_violation then raise exception 'Check the name, the email address, the currency code and the length of the notes.' using errcode = '22023';
end $$;
create function app._sent_invoice_mail(p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice;
begin
  update pb.sent_invoice set sends = sends + 1, sent_at = now() where id = p_id returning * into s;
  perform app._mail('invoice_sent', s.buyer_email::text, jsonb_build_object('invoice_id', s.id, 'number', s.number, 'buyer', s.buyer_name, 'due', to_char(s.due_on, 'FMMonth FMDD, YYYY'), 'page', '/invoice/' || s.page_key,
    'amount', to_char((s.total_cents - app._sent_invoice_paid(s.id)) / 100.0, 'FM999,999,999,990.00') || ' ' || s.currency), 'sinv:' || s.id || ':' || s.sends);
end $$;
create function app._sent_invoice_send(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_no integer; v_addr text; v_pay numeric(20, 6); i int := 0;
begin
  select * into s from pb.sent_invoice where id = (p ->> 'id')::uuid for update;
  if s.id is null then raise exception 'That invoice was not found.' using errcode = 'P0002'; end if;
  if s.status <> 'draft' then raise exception 'That invoice was sent already.' using errcode = '22023'; end if;
  if s.due_on < app._today() then raise exception 'The due date is over. Change it first.' using errcode = '22023'; end if;
  if s.token is null and s.pay_note is null then raise exception 'It does not say how to pay. Change the draft: choose a coin, or write how to pay.' using errcode = '22023'; end if;
  if not app.email_may_send(s.buyer_email::text, 'transactional') then raise exception 'Email to this address does not arrive. Check the spelling, or ask for another one.' using errcode = '22023'; end if;
  if s.token is not null then
    select address into v_addr from pb.pay_address where token = s.token and network = s.network;
    if v_addr is null then raise exception 'No receiving address is set for that token and network.' using errcode = '22023'; end if;
    -- the tails of licence invoices (0.009001 to 0.009999), which no concierge quote uses; a taken one is not used twice
    perform pg_advisory_xact_lock(hashtext('sent_invoice_pay'));
    loop
      i := i + 1; v_pay := round(s.total_cents / 100.0, 2) + (9001 + floor(random() * 999)::int) / 1000000.0;
      exit when not exists (select 1 from pb.sent_invoice where status = 'open' and token = s.token and network = s.network and pay_amount = v_pay) and not exists (select 1 from pb.licence_invoice where status = 'open' and token = s.token and network = s.network and pay_amount = v_pay);
      if i > 200 then raise exception 'Could not make a unique amount. Try again.' using errcode = '22023'; end if;
    end loop;
  end if;
  update pb.sent_invoice_counter set last_no = last_no + 1 where one returning last_no into v_no;
  update pb.sent_invoice set status = 'open', number = 'INV-' || to_char(v_no, 'FM000000'), issued_at = now(), page_key = encode(public.gen_random_bytes(20), 'hex'), address = v_addr, pay_amount = v_pay,
      seller_name = coalesce(nullif(app._setting_text('legal_entity'), ''), 'PiggyBank'), seller_address = nullif(app._setting_text('postal_address'), ''), seller_tax_no = nullif(app._setting_text('tax_number'), '') where id = s.id;
  perform app._sent_invoice_mail(s.id);
  perform app._log('sent_invoice', 'Invoice INV-' || to_char(v_no, 'FM000000') || ' was sent', '/admin/books?view=invoices&on=' || s.id);
  perform app._bump('books'); return jsonb_build_object('ok', true, 'number', 'INV-' || to_char(v_no, 'FM000000'), 'say', 'Sent as INV-' || to_char(v_no, 'FM000000') || '. It arrives within a minute.');
end $$;
create function app._sent_invoice_again(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice;
begin
  select * into s from pb.sent_invoice where id = (p ->> 'id')::uuid for update;
  if s.status is distinct from 'open' then raise exception 'Only an unpaid invoice is sent again.' using errcode = '22023'; end if;
  if s.sent_at > now() - interval '10 minutes' then raise exception 'It was sent a moment ago. Wait ten minutes before you send it again.' using errcode = '22023'; end if;
  if not app.email_may_send(s.buyer_email::text, 'transactional') then raise exception 'Email to this address does not arrive any more. Send the PDF another way.' using errcode = '22023'; end if;
  perform app._sent_invoice_mail(s.id); perform app._bump('books'); return jsonb_build_object('ok', true, 'say', 'Sent again. It arrives within a minute.');
end $$;
create function app._sent_invoice_settle(p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_full boolean;
begin
  select * into s from pb.sent_invoice where id = p_id for update; v_full := app._sent_invoice_paid(p_id) >= s.total_cents;
  if v_full and s.status = 'open' then update pb.sent_invoice set status = 'paid', paid_at = now() where id = p_id; perform app._todo_close('sinvlate:' || p_id);
  elsif not v_full and s.status = 'paid' then update pb.sent_invoice set status = 'open', paid_at = null where id = p_id; end if;
end $$;
create function app._sent_invoice_pay(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_c bigint; v_left bigint; v_on date; v_ref text := btrim(coalesce(p ->> 'ref', '')); v_id uuid := gen_random_uuid();
begin
  select * into s from pb.sent_invoice where id = (p ->> 'id')::uuid for update;
  if s.status is distinct from 'open' then raise exception 'Nothing is due on that invoice.' using errcode = '22023'; end if;
  begin v_c := round(nullif(btrim(p ->> 'amount'), '')::numeric * 100); v_on := coalesce(nullif(p ->> 'paid_on', '')::date, app._today()); exception when others then raise exception 'Enter the amount, such as 113.00, and the day.' using errcode = '22023'; end;
  v_left := s.total_cents - app._sent_invoice_paid(s.id);
  if coalesce(v_c, 0) <= 0 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  if v_c > v_left then raise exception 'Only % % is still due.', to_char(v_left / 100.0, 'FM999,999,999,990.00'), s.currency using errcode = '22023'; end if;
  if v_on > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  if coalesce(p ->> 'paid_from', '') not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  if length(v_ref) not between 2 and 120 then raise exception 'Enter the reference of the payment, as your bank or wallet shows it.' using errcode = '22023'; end if;
  if exists (select 1 from pb.hand_payment h where h.invoice_id = s.id and lower(h.ref) = lower(v_ref) and app._pay_live(h)) then raise exception 'A payment with that reference is recorded already.' using errcode = '22023'; end if;
  insert into pb.hand_payment (id, kind, invoice_id, cents, currency, account, paid_on, ref, journal_key, by_staff) values (v_id, 'invoice', s.id, v_c, s.currency, p ->> 'paid_from', v_on, v_ref, 'paid:' || v_id, p_staff);
  perform app._sent_invoice_settle(s.id); perform app._bump('books');
  return jsonb_build_object('ok', true, 'id', v_id, 'say', case when v_c = v_left then 'Saved. The invoice is paid.' else 'Saved. ' || to_char((v_left - v_c) / 100.0, 'FM999,999,999,990.00') || ' ' || s.currency || ' is still due.' end);
end $$;
create function app._sent_invoice_void(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_why text := btrim(coalesce(p ->> 'reason', ''));
begin
  select * into s from pb.sent_invoice where id = (p ->> 'id')::uuid for update;
  if s.id is null or s.status not in ('draft', 'open') then raise exception 'Only a draft or an unpaid invoice can be cancelled.' using errcode = '22023'; end if;
  if s.status = 'open' and length(v_why) < 3 then raise exception 'Say why it is cancelled.' using errcode = '22023'; end if;
  if app._sent_invoice_paid(s.id) > 0 then raise exception 'Part of it is paid. Correct that payment first, under Payments.' using errcode = '22023'; end if;
  if exists (select 1 from pb.payment where sent_invoice_id = s.id) then raise exception 'A payment for it is arriving. Look again in a few minutes.' using errcode = '22023'; end if;
  update pb.sent_invoice set status = 'void', voided_at = now(), voided_by = p_staff, void_reason = nullif(left(v_why, 300), '') where id = s.id;
  perform app._todo_close('sinvlate:' || s.id); perform app._bump('books'); return jsonb_build_object('ok', true);
end $$;
-- what the page, the PDF and the email's file show
create function app._sent_invoice_json(s pb.sent_invoice) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', s.id, 'number', s.number, 'status', case when s.status = 'open' and s.due_on < app._today() then 'overdue' when s.status = 'open' then 'due' else s.status end, 'buyer_name', s.buyer_name, 'buyer_address', s.buyer_address, 'buyer_tax_no', s.buyer_tax_no, 'lines', s.lines, 'currency', s.currency,
    'subtotal_cents', s.subtotal_cents, 'tax_label', s.tax_label, 'tax_rate', s.tax_rate, 'tax_included', s.tax_included, 'tax_cents', s.tax_cents, 'total_cents', s.total_cents, 'paid_cents', app._sent_invoice_paid(s.id), 'due_on', s.due_on, 'issued_on', app._tor(s.issued_at), 'paid_on', app._tor(s.paid_at),
    'note', s.note, 'pay_note', s.pay_note, 'token', s.token, 'network', s.network, 'pay_amount', s.pay_amount, 'seller_name', coalesce(s.seller_name, nullif(app._setting_text('legal_entity'), ''), 'PiggyBank'), 'seller_address', case when s.number is null then nullif(app._setting_text('postal_address'), '') else s.seller_address end,
    'seller_tax_no', case when s.number is null then nullif(app._setting_text('tax_number'), '') else s.seller_tax_no end) $$;
create function app._sent_invoice(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._sent_invoice_json(s) from pb.sent_invoice s where s.id = (p ->> 'id')::uuid $$;
create function app._sent_invoices(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('currency', app.ledger_currency(), 'today', app._today(),
    'seller', jsonb_build_object('name', nullif(app._setting_text('legal_entity'), ''), 'address', nullif(app._setting_text('postal_address'), ''), 'tax_no', nullif(app._setting_text('tax_number'), '')),
    'taxes', coalesce((select jsonb_agg(jsonb_build_object('region', region, 'label', label, 'rate_pct', rate_pct, 'included', included) order by region) from pb.tax_rule where active), '[]'),
    'routes', coalesce((select jsonb_agg(token || '/' || network order by token, network) from pb.pay_address), '[]'),
    'due', coalesce((select jsonb_object_agg(currency, c) from (select i.currency, sum(i.total_cents - app._sent_invoice_paid(i.id)) c from pb.sent_invoice i where i.status = 'open' group by 1) q), '{}'),
    'overdue', (select count(*) from pb.sent_invoice where status = 'open' and due_on < app._today()),
    'rows', coalesce((select jsonb_agg(app._sent_invoice_json(i) || jsonb_build_object('buyer_email', i.buyer_email, 'tax_region', i.tax_region, 'page_key', i.page_key, 'created_at', i.created_at, 'sent_at', i.sent_at, 'sends', i.sends, 'void_reason', i.void_reason, 'by', (select name from pb.staff where id = i.created_by),
        'incoming', exists (select 1 from pb.payment y where y.sent_invoice_id = i.id and y.status = 'seen'),
        'payments', coalesce((select jsonb_agg(jsonb_build_object('cents', h.cents, 'paid_on', h.paid_on, 'ref', h.ref, 'account', h.account) order by h.paid_on, h.created_at) from pb.hand_payment h where h.invoice_id = i.id and app._pay_live(h)), '[]')) order by i.created_at desc)
      from (select * from pb.sent_invoice where not (status = 'void' and number is null) order by created_at desc limit 200) i), '[]')) $$;
-- the payer's own page: the key in its address is the only way in, and it shows that one invoice. The receiving address is here only, never in an email
create function app.sent_invoice_page(p_key text, p_ip_key text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice;
begin
  if coalesce(p_key, '') !~ '^[0-9a-f]{40}$' or not app._rate('sinvpage:' || coalesce(p_ip_key, '-'), 120, interval '1 hour') then return null; end if;
  select * into s from pb.sent_invoice where page_key = p_key;
  if s.id is null then return null; end if;
  return app._sent_invoice_json(s) - 'id' || jsonb_build_object('address', case when s.status = 'open' and app._sent_invoice_paid(s.id) = 0 then s.address end, 'incoming', exists (select 1 from pb.payment y where y.sent_invoice_id = s.id and y.status = 'seen'));
end $$;
-- the same facts for the file of an email that is being sent
create function app.sent_invoice_doc(p_id uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select app._sent_invoice_json(s) from pb.sent_invoice s where s.id = p_id and s.number is not null $$;
alter table pb.notification_outbox add column invoice_id uuid references pb.sent_invoice (id);
create index notification_outbox_invoice on pb.notification_outbox (invoice_id) where invoice_id is not null; -- locks-ok: a partial index over a column that is empty in every row
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $o$send_after, good_until, calendar)$o$, $n$send_after, good_until, calendar, invoice_id)$n$);
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $o$p ->> 'calendar')$o$, $n$p ->> 'calendar', nullif(p ->> 'invoice_id', '')::uuid)$n$);
select pg_temp.patch_fn('app.email_due(integer)'::regprocedure, $o$o.from_name, o.calendar$o$, $n$o.from_name, o.calendar, o.invoice_id$n$);

-- a transfer on the chain with exactly the amount of one of these invoices
create function app._sent_invoice_seen(p_invoice uuid, p_txid text, p_amount numeric, p_confirmations integer) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_status text; v_left bigint; v_id uuid := gen_random_uuid(); v_paid boolean := false;
begin
  select * into s from pb.sent_invoice where id = p_invoice for update;
  v_status := case when p_confirmations >= app._setting_num('pay_confirmations', 3)::int then 'confirmed' else 'seen' end;
  insert into pb.payment (sent_invoice_id, network, token, txid, amount, confirmations, status) values (s.id, s.network, s.token, p_txid, round(p_amount, 6), greatest(p_confirmations, 0), v_status)
  on conflict (txid) do update set confirmations = greatest(pb.payment.confirmations, excluded.confirmations), status = case when pb.payment.status = 'confirmed' then 'confirmed' else excluded.status end;
  if v_status = 'confirmed' and not exists (select 1 from pb.hand_payment where invoice_id = s.id and on_chain and ref = p_txid) then
    v_left := s.total_cents - app._sent_invoice_paid(s.id);
    if s.status = 'open' and v_left > 0 then
      insert into pb.hand_payment (id, kind, invoice_id, cents, currency, account, paid_on, ref, on_chain, journal_key) values (v_id, 'invoice', s.id, v_left, s.currency, '1100', app._today(), p_txid, true, 'paid:' || v_id);
      perform app._sent_invoice_settle(s.id); perform app._log('sent_invoice_paid', 'Invoice ' || s.number || ' was paid', '/admin/books?view=invoices&on=' || s.id); v_paid := true;
    end if;
    if v_left < s.total_cents then perform app._todo('Invoice ' || s.number || ' was paid twice: by hand and on the network. Send the extra back', '/admin/books?view=invoices&on=' || s.id, 'finance', 'sinvtwice:' || p_txid); end if;
  end if;
  perform app._bump('books'); return jsonb_build_object('ok', true, 'kind', 'invoice', 'status', v_status, 'paid_now', v_paid, 'number', s.number);
end $$;
select pg_temp.patch_fn('app.pay_match(text,text,text,numeric,integer,numeric,timestamptz)'::regprocedure, $o$v_lic boolean := false;$o$, $n$v_lic boolean := false; v_inv boolean := false;$n$);
select pg_temp.patch_fn('app.pay_match(text,text,text,numeric,integer,numeric,timestamptz)'::regprocedure, $o$    update pb.payment set confirmations = greatest(confirmations, p_confirmations) where id = p.id;$o$, $n$    if p.sent_invoice_id is not null then return app._sent_invoice_seen(p.sent_invoice_id, p_txid, p_amount, p_confirmations); end if;
    update pb.payment set confirmations = greatest(confirmations, p_confirmations) where id = p.id;$n$);
select pg_temp.patch_fn('app.pay_match(text,text,text,numeric,integer,numeric,timestamptz)'::regprocedure, $o$  if v is not null and p_at >= v_since$o$, $n$  if v is null then select id, issued_at, true into v, v_since, v_inv from pb.sent_invoice where token = upper(p_token) and network = lower(p_network) and status = 'open' and pay_amount = v_amt; end if;
  if v is not null and p_at >= v_since$n$);
select pg_temp.patch_fn('app.pay_match(text,text,text,numeric,integer,numeric,timestamptz)'::regprocedure, $o$r := case when v_lic then$o$, $n$r := case when v_inv then app._sent_invoice_seen(v, p_txid, p_amount, p_confirmations) when v_lic then$n$);
select pg_temp.patch_fn('app.pay_routes()'::regprocedure, $o$from pb.licence_invoice where status = 'open')$o$, $n$from pb.licence_invoice where status = 'open' union select token, network, address from pb.sent_invoice where status = 'open' and address is not null)$n$);

-- every minute, before the books are posted: bills whose day has come, and a To do for an invoice that is late (once)
create function app.books_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s record; n int := 0;
begin
  for s in select id, number, buyer_name from pb.sent_invoice i where i.status = 'open' and i.due_on < app._today() and not exists (select 1 from pb.todo t where t.dedupe = 'sinvlate:' || i.id) loop
    perform app._todo('Invoice ' || s.number || ' to ' || left(s.buyer_name, 80) || ' is overdue', '/admin/books?view=invoices&on=' || s.id, 'finance', 'sinvlate:' || s.id); n := n + 1;
  end loop;
  return jsonb_build_object('bills', app._bill_plans_run(), 'late', n);
end $$;

-- ================================================================ 7. payout runs
create function app._payout_owed(p_until date) returns table (partner_id uuid, token text, n bigint, cents bigint) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.partner_id, c.token, count(*), round(sum(c.amount) * 100)::bigint from pb.referral_commission c where c.status = 'owed' and c.statement_id is null and app._tor(c.created_at) <= p_until group by 1, 2 having round(sum(c.amount) * 100) > 0 $$;
create function app._payout_day(p jsonb, p_key text) returns date language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v date;
begin
  begin v := coalesce(nullif(p ->> p_key, '')::date, app._today()); exception when others then v := null; end;
  if v is null or v > app._today() then raise exception 'Enter a day up to today.' using errcode = '22023'; end if;
  return v;
end $$;
create function app._payout_run_make(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_until date := app._payout_day(p, 'until'); v_id uuid; v_why text; v_usd bigint; v_n int; v_sum text; r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('payout_run')); -- pressed twice: the second press finds nothing left
  select case when bool_or(app._usd_today(cents, token) is null) then null else sum(app._usd_today(cents, token)) end, count(*), (select string_agg(to_char(c / 100.0, 'FM999,999,990.00') || ' ' || t, ', ' order by t) from (select token t, sum(cents) c from app._payout_owed(v_until) group by 1) q) into v_usd, v_n, v_sum from app._payout_owed(v_until);
  if v_n = 0 then raise exception 'Nothing is owed up to that day.' using errcode = '22023'; end if;
  insert into pb.payout_run (up_to, usd_cents, created_by) values (v_until, v_usd, p_staff) returning id into v_id;
  insert into pb.payout_statement (run_id, partner_id, token) select v_id, o.partner_id, o.token from app._payout_owed(v_until) o;
  update pb.referral_commission c set statement_id = s.id from pb.payout_statement s where s.run_id = v_id and s.partner_id = c.partner_id and s.token = c.token and c.status = 'owed' and c.statement_id is null and app._tor(c.created_at) <= v_until;
  -- its own amount is out of the sum while it is weighed
  update pb.payout_run set usd_cents = null where id = v_id;
  v_why := app._second_admin(p_staff, v_usd, null);
  if v_why is not null then
    r := app._approval(p_staff, 'payout_run', jsonb_build_object('id', v_id), 'Partner payouts up to ' || to_char(v_until, 'FMMonth FMDD, YYYY') || ': ' || v_sum || ' to ' || v_n || case when v_n = 1 then ' partner' else ' partners' end) || jsonb_build_object('say', app._second_admin_say(v_why));
    update pb.payout_run set status = 'waiting', usd_cents = v_usd, approval_id = (r ->> 'approval')::uuid where id = v_id;
  else update pb.payout_run set usd_cents = v_usd where id = v_id; r := jsonb_build_object('ok', true, 'say', 'The list is ready. Send each payout yourself, then mark it as paid.'); end if;
  perform app._bump('books'); return r || jsonb_build_object('id', v_id);
end $$;
create function app._payout_run_end(p_run uuid, p_to text, p_staff uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.referral_commission c set statement_id = null from pb.payout_statement s where s.run_id = p_run and s.paid_on is null and c.statement_id = s.id;
  update pb.payout_run set status = p_to, ended_by = p_staff, ended_at = now() where id = p_run;
  perform app._bump('books');
end $$;
create function app._payout_run_stop(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.payout_run;
begin
  select * into r from pb.payout_run where id = (p ->> 'id')::uuid for update;
  if r.status = 'waiting' then raise exception 'A second Admin is deciding about it. Decline it under Approvals.' using errcode = '22023'; end if;
  if r.status is distinct from 'open' or not exists (select 1 from pb.payout_statement where run_id = r.id and paid_on is null) then raise exception 'That list is finished.' using errcode = '22023'; end if;
  -- a list with a payout that was sent keeps its weight for the limit of one Admin
  perform app._payout_run_end(r.id, case when exists (select 1 from pb.payout_statement where run_id = r.id and paid_on is not null) then 'open' else 'stopped' end, p_staff);
  return jsonb_build_object('ok', true, 'say', 'Stopped. What is not paid is owed again and goes on the next list.');
end $$;
create function app._payout_paid(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.payout_statement; r pb.payout_run; v_ref text := btrim(coalesce(p ->> 'ref', '')); v_on date := app._payout_day(p, 'paid_on'); v_c bigint; v_id uuid := gen_random_uuid();
begin
  select * into s from pb.payout_statement where id = (p ->> 'id')::uuid for update;
  if s.id is null then raise exception 'That payout was not found.' using errcode = 'P0002'; end if;
  select * into r from pb.payout_run where id = s.run_id for update;
  if r.status = 'waiting' then raise exception 'A second Admin has to approve this list first.' using errcode = '42501'; end if;
  if r.status <> 'open' or s.paid_on is not null or r.ended_at is not null then raise exception 'That payout is not open.' using errcode = '22023'; end if;
  if length(v_ref) not between 4 and 120 then raise exception 'Enter the reference of the transfer, for example its transaction hash.' using errcode = '22023'; end if;
  if coalesce(nullif(p ->> 'paid_from', ''), '1100') not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  select round(sum(amount) * 100) into v_c from pb.referral_commission where statement_id = s.id and status = 'owed';
  if coalesce(v_c, 0) <= 0 then raise exception 'Nothing is owed on it any more: its orders were refunded.' using errcode = '22023'; end if;
  update pb.payout_statement set cents = v_c, paid_on = v_on, paid_ref = v_ref where id = s.id;
  update pb.referral_commission set status = 'paid', paid_at = (v_on + time '12:00') at time zone 'America/Toronto', paid_by = p_staff, paid_ref = v_ref where statement_id = s.id and status = 'owed';
  insert into pb.hand_payment (id, kind, statement_id, cents, currency, account, paid_on, ref, journal_key, by_staff) values (v_id, 'payout', s.id, v_c, s.token, coalesce(nullif(p ->> 'paid_from', ''), '1100'), v_on, v_ref, 'paid:' || v_id, p_staff);
  perform app._mail('partner_payout_sent', t.email::text, jsonb_build_object('amount', to_char(v_c / 100.0, 'FM999,999,990.00') || ' ' || s.token, 'ref', v_ref), 'refpaid:' || v_id) from pb.referral_partner t where t.id = s.partner_id and t.email is not null and app.email_may_send(t.email::text, 'transactional');
  perform app._bump('books'); return jsonb_build_object('ok', true, 'payment', v_id);
end $$;
-- one commission by itself stays possible below the limit; on a list it is paid with the list
select pg_temp.patch_fn('app._referral_commission_paid(uuid,jsonb)'::regprocedure, $o$begin$o$, $n$declare v_why text;
begin$n$);
select pg_temp.patch_fn('app._referral_commission_paid(uuid,jsonb)'::regprocedure, $o$  update pb.referral_commission set status = 'paid'$o$, $n$  if exists (select 1 from pb.referral_commission where id = (p ->> 'id')::bigint and status = 'owed' and statement_id is not null) then raise exception 'It is on a payout list. Mark it as paid there.' using errcode = '22023'; end if;
  v_why := (select app._second_admin(p_staff, app._usd_today(round(amount * 100)::bigint, token), token) from pb.referral_commission where id = (p ->> 'id')::bigint and status = 'owed');
  if v_why is not null then raise exception 'One Admin cannot pay this alone: %. Make a payout list under Payouts: a second Admin approves it.', v_why using errcode = '42501'; end if;
  update pb.referral_commission set status = 'paid'$n$);
create function app._payout_statement(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('no', s.no, 'partner', t.name, 'code', t.code, 'token', s.token, 'up_to', r.up_to, 'paid_on', s.paid_on, 'ref', s.paid_ref, 'seller', coalesce(nullif(app._setting_text('legal_entity'), ''), 'PiggyBank'), 'seller_address', nullif(app._setting_text('postal_address'), ''),
      'cents', coalesce(s.cents, (select round(sum(amount) * 100) from pb.referral_commission where statement_id = s.id and status = 'owed'), 0),
      'lines', coalesce((select jsonb_agg(jsonb_build_object('on', app._tor(c.created_at), 'base', c.base, 'rate_pct', c.rate_pct, 'amount', c.amount) order by c.id) from pb.referral_commission c where c.statement_id = s.id and c.status <> 'void'), '[]'))
    from pb.payout_statement s join pb.payout_run r on r.id = s.run_id join pb.referral_partner t on t.id = s.partner_id where s.id = (p ->> 'id')::uuid $$;
create function app._payouts(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_until date := app._payout_day(p, 'until');
begin
  return jsonb_build_object('until', v_until, 'today', app._today(), 'limit_usd', app._setting_num('card_two_person_usd', 250),
    'owed', coalesce((select jsonb_agg(jsonb_build_object('partner', t.name, 'token', o.token, 'n', o.n, 'cents', o.cents) order by t.name, o.token) from app._payout_owed(v_until) o join pb.referral_partner t on t.id = o.partner_id), '[]'),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'up_to', r.up_to, 'created_at', r.created_at, 'by', (select name from pb.staff where id = r.created_by), 'approver', (select (select name from pb.staff where id = a.decided_by) from pb.card_approval a where a.id = r.approval_id and a.approved),
        'status', case when r.status <> 'open' then r.status when r.ended_at is not null or not exists (select 1 from pb.payout_statement s where s.run_id = r.id and s.paid_on is null and exists (select 1 from pb.referral_commission c where c.statement_id = s.id and c.status = 'owed')) then 'done' else 'open' end,
        'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'no', s.no, 'partner', t.name, 'email', t.email is not null, 'token', s.token, 'n', (select count(*) from pb.referral_commission c where c.statement_id = s.id and c.status <> 'void'),
            'cents', coalesce(s.cents, (select round(sum(amount) * 100) from pb.referral_commission c where c.statement_id = s.id and c.status = 'owed'), 0), 'paid_on', s.paid_on, 'ref', s.paid_ref) order by t.name, s.token), '[]')
          from pb.payout_statement s join pb.referral_partner t on t.id = s.partner_id where s.run_id = r.id)) order by r.created_at desc) from (select * from pb.payout_run order by created_at desc limit 50) r), '[]'));
end $$;

-- ================================================================ 8. a payment corrected by hand
alter table pb.card_approval drop constraint card_approval_kind_check, add constraint card_approval_kind_check check (kind in ('adjust', 'deposit_release', 'tier_rules', 'broadcast', 'case_return', 'setting', 'concierge_refund', 'prize', 'payout_run', 'payment_fix')) not valid;
alter table pb.card_approval validate constraint card_approval_kind_check; -- locks-ok: pb.card_approval holds a few hundred rows
create unique index card_approval_one_fix on pb.card_approval ((payload ->> 'id')) where decided_at is null and kind = 'payment_fix'; -- locks-ok: the same small table
-- what the correction would make of the payment: the checks run when it is asked for and again when it is approved
create function app._payment_fix_plan(p jsonb, out h pb.hand_payment, out n pb.hand_payment, out v_undo boolean) language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; v_left bigint;
begin
  select * into h from pb.hand_payment where id = (p ->> 'id')::uuid for update;
  if h.id is null or h.reverses is not null then raise exception 'That payment was not found.' using errcode = 'P0002'; end if;
  if not app._pay_live(h) then raise exception 'That payment was corrected already. Correct the newest one.' using errcode = '22023'; end if;
  if h.on_chain then raise exception 'This payment was matched on the network by itself. It cannot be changed here.' using errcode = '22023'; end if;
  if not exists (select 1 from app.journal where source_key = h.journal_key) then raise exception 'This payment is not in the books yet. It is posted within a minute, once the rate of its day is known.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'reason', ''))) not between 5 and 300 then raise exception 'Say why in a few words.' using errcode = '22023'; end if;
  if coalesce(p ->> 'what', '') not in ('undo', 'change') then raise exception 'Choose what was wrong.' using errcode = '22023'; end if;
  v_undo := p ->> 'what' = 'undo'; n := h;
  if v_undo then return; end if;
  begin
    n.paid_on := coalesce(nullif(p ->> 'paid_on', '')::date, h.paid_on); n.account := coalesce(nullif(p ->> 'paid_from', ''), h.account); n.ref := coalesce(nullif(btrim(p ->> 'ref'), ''), h.ref);
    if h.kind = 'invoice' then n.cents := coalesce(round(nullif(btrim(p ->> 'amount'), '')::numeric * 100), h.cents); n.invoice_id := coalesce(nullif(p ->> 'invoice', '')::uuid, h.invoice_id); end if;
  exception when others then raise exception 'Enter the amount, such as 113.00, and the day.' using errcode = '22023'; end;
  if n.paid_on > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  if n.account not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  if length(n.ref) not between (case when h.kind in ('commission', 'payout') then 4 else 2 end) and 120 then raise exception 'Enter the reference of the payment.' using errcode = '22023'; end if;
  if (n.paid_on, n.account, n.cents) = (h.paid_on, h.account, h.cents) and n.ref is not distinct from h.ref and n.invoice_id is not distinct from h.invoice_id then raise exception 'Nothing changes. Enter what is right.' using errcode = '22023'; end if;
  if h.kind = 'invoice' then
    if n.cents <= 0 then raise exception 'Enter an amount above zero. To take the payment off, choose that it did not happen.' using errcode = '22023'; end if;
    select * into s from pb.sent_invoice where id = n.invoice_id for update;
    if s.id is null or s.status not in ('open', 'paid') or s.currency <> h.currency then raise exception 'Choose a sent invoice in %.', h.currency using errcode = '22023'; end if;
    v_left := s.total_cents - app._sent_invoice_paid(s.id) + case when s.id = h.invoice_id then h.cents else 0 end;
    if n.cents > v_left then raise exception 'Only % % is due on that invoice.', to_char(v_left / 100.0, 'FM999,999,999,990.00'), s.currency using errcode = '22023'; end if;
    if exists (select 1 from pb.hand_payment o where o.invoice_id = s.id and o.id <> h.id and lower(o.ref) = lower(n.ref) and app._pay_live(o)) then raise exception 'A payment with that reference is recorded already.' using errcode = '22023'; end if;
  end if;
end $$;
create function app._payment_what(h pb.hand_payment) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case h.kind when 'bill' then (select b.supplier || coalesce(' ' || b.bill_no, '') from pb.bill b where b.id = h.bill_id) when 'invoice' then (select s.number || ' ' || s.buyer_name from pb.sent_invoice s where s.id = h.invoice_id)
    when 'commission' then (select t.name from pb.referral_commission c join pb.referral_partner t on t.id = c.partner_id where c.id = h.commission_id) else (select t.name || ' PS-' || to_char(s.no, 'FM000000') from pb.payout_statement s join pb.referral_partner t on t.id = s.partner_id where s.id = h.statement_id) end $$;
create function app._payment_line(h pb.hand_payment) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select to_char(h.cents / 100.0, 'FM999,999,999,990.00') || ' ' || h.currency || ' on ' || to_char(h.paid_on, 'FMMonth FMDD, YYYY') || ', ' || case h.account when '1010' then 'bank account' else 'crypto wallet' end || coalesce(', ' || h.ref, '') || ', ' || app._payment_what(h) $$;
create function app._payment_fix_apply(p_staff uuid, p jsonb, p_approval uuid, p_usd bigint) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare f record; h pb.hand_payment; n pb.hand_payment; j app.journal; v_rev uuid := gen_random_uuid(); v_new uuid; v_why text := btrim(p ->> 'reason'); v_noon timestamptz;
begin
  select * into f from app._payment_fix_plan(p); h := f.h; n := f.n;
  insert into pb.hand_payment (id, kind, bill_id, invoice_id, commission_id, statement_id, cents, currency, account, paid_on, ref, journal_key, reverses, reason, usd_cents, approval_id, by_staff)
  values (v_rev, h.kind, h.bill_id, h.invoice_id, h.commission_id, h.statement_id, h.cents, h.currency, h.account, h.paid_on, h.ref, 'payrev:' || v_rev, h.id, v_why, p_usd, p_approval, p_staff);
  -- the same lines the other way round, on the same day; a closed month sends it to the first open day by itself
  select * into j from app.journal where source_key = h.journal_key;
  perform app.ledger_post('payrev:' || v_rev, 'payment_correction', j.event_on, j.ref, 'Turns entry ' || j.id || ' around: ' || v_why,
    (select jsonb_agg(jsonb_build_object('a', l.account_code, 'party', l.party_id, 'cents', l.credit_cents - l.debit_cents)) from app.journal_line l where l.journal_id = j.id), p_staff);
  if not f.v_undo then
    v_new := gen_random_uuid();
    insert into pb.hand_payment (id, kind, bill_id, invoice_id, commission_id, statement_id, cents, currency, account, paid_on, ref, journal_key, replaces, reason, approval_id, by_staff)
    values (v_new, h.kind, h.bill_id, n.invoice_id, h.commission_id, h.statement_id, n.cents, h.currency, n.account, n.paid_on, n.ref, 'paid:' || v_new, h.id, v_why, p_approval, p_staff);
  end if;
  v_noon := (n.paid_on + time '12:00') at time zone 'America/Toronto';
  if h.kind = 'bill' then update pb.bill set paid_from = case when not f.v_undo then n.account end, paid_on = case when not f.v_undo then n.paid_on end where id = h.bill_id;
  elsif h.kind = 'invoice' then perform app._sent_invoice_settle(i) from (select distinct unnest(array[h.invoice_id, n.invoice_id]) i) q;
  else
    if h.kind = 'payout' then update pb.payout_statement set cents = case when not f.v_undo then cents end, paid_on = case when not f.v_undo then n.paid_on end, paid_ref = case when not f.v_undo then n.ref end where id = h.statement_id; end if;
    update pb.referral_commission set status = case when f.v_undo then 'owed' else 'paid' end, paid_at = case when not f.v_undo then v_noon end, paid_ref = case when not f.v_undo then n.ref end, paid_by = case when not f.v_undo then p_staff end
     where (id = h.commission_id or statement_id = h.statement_id) and status = 'paid';
    -- its list was stopped: what is owed again goes on the next one
    if f.v_undo then update pb.referral_commission c set statement_id = null from pb.payout_statement s join pb.payout_run r on r.id = s.run_id where s.id = h.statement_id and c.statement_id = s.id and r.ended_at is not null; end if;
  end if;
  perform app._audit_write('payment_corrected', 'hand_payment', h.id::text, jsonb_build_object('reason', v_why, 'reversal', v_rev, 'new', v_new, 'approval', p_approval));
  perform app._bump('books'); return v_rev;
end $$;
create function app._payment_fix(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare f record; v_usd bigint; v_why text; r jsonb; q jsonb := jsonb_build_object('id', p ->> 'id', 'what', p ->> 'what', 'reason', btrim(p ->> 'reason'), 'paid_on', p ->> 'paid_on', 'paid_from', p ->> 'paid_from', 'ref', p ->> 'ref', 'amount', p ->> 'amount', 'invoice', p ->> 'invoice');
begin
  select * into f from app._payment_fix_plan(q);
  if exists (select 1 from pb.card_approval where kind = 'payment_fix' and decided_at is null and payload ->> 'id' = p ->> 'id') then raise exception 'A correction of this payment waits for a second Admin.' using errcode = '22023'; end if;
  v_usd := app._usd_today(greatest((f.h).cents, (f.n).cents), (f.h).currency);
  v_why := app._second_admin(p_staff, v_usd, (f.h).currency);
  if v_why is not null then
    r := app._approval(p_staff, 'payment_fix', q || jsonb_build_object('diff', jsonb_build_array(jsonb_build_object('label', 'Payment', 'old', app._payment_line(f.h), 'new', case when f.v_undo then 'Did not happen' else app._payment_line(f.n) end))), 'Payment corrected, ' || app._payment_what(f.h) || ': ' || btrim(p ->> 'reason'));
    perform app._bump('books'); return r || jsonb_build_object('say', app._second_admin_say(v_why));
  end if;
  perform app._payment_fix_apply(p_staff, q, null, v_usd);
  return jsonb_build_object('ok', true, 'say', case when f.v_undo then 'Taken off. The books have a reversing entry.' else 'Corrected. The books have a reversing entry and a new one.' end);
end $$;
create function app._hand_payments(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('today', app._today(), 'limit_usd', app._setting_num('card_two_person_usd', 250),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.number || ' ' || i.buyer_name, 'currency', i.currency) order by i.issued_at desc) from pb.sent_invoice i where i.status in ('open', 'paid')), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'kind', h.kind, 'what', app._payment_what(h), 'cents', h.cents, 'currency', h.currency, 'account', h.account, 'paid_on', h.paid_on, 'ref', h.ref, 'on_chain', h.on_chain, 'invoice_id', h.invoice_id, 'at', h.created_at,
        'by', (select name from pb.staff where id = h.by_staff), 'booked', exists (select 1 from app.journal where source_key = h.journal_key), 'replaces', h.replaces is not null, 'waiting', exists (select 1 from pb.card_approval a where a.kind = 'payment_fix' and a.decided_at is null and a.payload ->> 'id' = h.id::text),
        'fixed', (select jsonb_build_object('reason', r.reason, 'at', r.created_at, 'by', (select name from pb.staff where id = r.by_staff), 'approver', (select (select name from pb.staff where id = a.decided_by) from pb.card_approval a where a.id = r.approval_id), 'again', exists (select 1 from pb.hand_payment x where x.replaces = h.id)) from pb.hand_payment r where r.reverses = h.id)) order by h.created_at desc, h.id)
      from (select * from pb.hand_payment where reverses is null order by created_at desc limit 200) h), '[]')) $$;

select pg_temp.patch_fn('app._adm_card_approval_decide(uuid,jsonb)'::regprocedure, $o$    return jsonb_build_object('ok', true, 'approved', false);$o$, $n$    if a.kind = 'payout_run' then perform app._payout_run_end((a.payload ->> 'id')::uuid, 'declined', p_staff); end if;
    return jsonb_build_object('ok', true, 'approved', false);$n$);
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid,jsonb)'::regprocedure, $o$  elsif a.kind = 'tier_rules' then$o$, $n$  elsif a.kind = 'payout_run' then update pb.payout_run set status = 'open' where id = (a.payload ->> 'id')::uuid and status = 'waiting'; perform app._bump('books');
  elsif a.kind = 'payment_fix' then perform app._payment_fix_apply(a.requested_by, a.payload, a.id, null);
  elsif a.kind = 'tier_rules' then$n$);

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'bill_plans', '_bill_plans'), ('admin_do', 'bill_plan_save', '_bill_plan_save'), ('admin_do', 'bill_plan_decide', '_bill_plan_decide'), ('admin_do', 'bill_plan_stop', '_bill_plan_stop'), ('admin_do', 'bill_file_add', '_bill_file_add'),
  ('admin_read', 'sent_invoices', '_sent_invoices'), ('admin_read', 'sent_invoice', '_sent_invoice'), ('admin_do', 'sent_invoice_save', '_sent_invoice_save'), ('admin_do', 'sent_invoice_send', '_sent_invoice_send'), ('admin_do', 'sent_invoice_again', '_sent_invoice_again'),
  ('admin_do', 'sent_invoice_pay', '_sent_invoice_pay'), ('admin_do', 'sent_invoice_void', '_sent_invoice_void'),
  ('admin_read', 'payouts', '_payouts'), ('admin_read', 'payout_statement', '_payout_statement'), ('admin_do', 'payout_run_make', '_payout_run_make'), ('admin_do', 'payout_run_stop', '_payout_run_stop'), ('admin_do', 'payout_paid', '_payout_paid'),
  ('admin_read', 'hand_payments', '_hand_payments'), ('admin_do', 'payment_fix', '_payment_fix');
insert into app.audit_tables (table_name) select unnest(array['bill_plan', 'sent_invoice', 'hand_payment', 'payout_run', 'payout_statement']) on conflict do nothing;
select app._lock_tables();
select app.attach_audit();
revoke all on all functions in schema app from public;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname in ('books_tick', 'sent_invoice_page', 'sent_invoice_doc') loop execute format('grant execute on function %s to service_role', f.sig); end loop;
end $$;
update app.schema_marker set version = 148, applied_at = now();
