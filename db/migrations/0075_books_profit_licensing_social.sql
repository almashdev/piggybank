-- 0075 REQ-081: the books hold the card business and every amount in the books' own currency at a stored daily rate (audit B5, B6);
-- supplier bills and receipts with an approval; a reconciliation page; profit and margin per cardholder from real ledger rows; licence
-- invoices that are really issued; social carousels, X threads and a stored Threads token.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ================================================================ 1. a stored rate for each day
create table pb.fx_rate (
  day date not null, base text not null check (base ~ '^[A-Z0-9]{2,10}$'), quote text not null check (quote ~ '^[A-Z]{3}$'), rate numeric(18, 8) not null check (rate > 0 and rate < 10000000),
  source text not null check (source in ('typed', 'bank_of_canada')), by_staff uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(),
  primary key (base, quote, day), check (base <> quote)
);
create index fx_rate_by on pb.fx_rate (by_staff);
insert into pb.setting (key, value, label, grp, kind) values
  ('fx_source', '"typed"', 'Where the daily rate comes from: typed (an Admin enters it) or bank_of_canada (its free public daily rate, for books in CAD)', 'ledger', 'text'),
  ('ledger_usd_tokens', '"USD, USDT, USDC"', 'Currencies and coins booked at the US dollar rate (comma separated)', 'ledger', 'text')
on conflict (key) do nothing;

create function app._fx_base(p_cur text) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when upper(p_cur) = any (regexp_split_to_array(upper(app._setting_text('ledger_usd_tokens', 'USD, USDT, USDC')), '\s*,\s*')) then 'USD' else upper(p_cur) end $$;
-- the rate of the day, or the last one published in the five days before it (weekends and holidays have none); null when there is none
create function app._fx_rate(p_cur text, p_day date) returns numeric language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app._fx_base(p_cur) = app.ledger_currency() then 1::numeric
    else (select r.rate from pb.fx_rate r where r.base = app._fx_base(p_cur) and r.quote = app.ledger_currency() and r.day between p_day - 5 and p_day order by r.day desc limit 1) end $$;
create or replace function app.ledger_base(p_cents bigint, p_currency text, p_day date) returns bigint language plpgsql stable set search_path = app, pg_temp as $$
declare v_rate numeric := app._fx_rate(p_currency, p_day);
begin
  if v_rate is null then raise exception 'There is no % to % rate for %. Type it in under Books, Rates.', app._fx_base(p_currency), app.ledger_currency(), to_char(p_day, 'YYYY-MM-DD') using errcode = '22023'; end if;
  return round(p_cents * v_rate)::bigint;
end $$;

-- ================================================================ 2. the chart
update app.ledger_account set name = 'Payment processor balance', note = 'Not used: this business takes crypto only. For money a processor would hold.', active = false where code = '1000';
insert into app.ledger_account (code, name, type, cra_line, note) values
  ('1150', 'Card program float', 'asset', null, 'Money sent to the card issuer less what cards spent. Move money here with a manual entry when the program is funded'),
  ('2010', 'Bills to pay', 'liability', null, 'Approved supplier bills not paid yet'),
  ('2300', 'Cardholder balances', 'liability', null, 'What cardholders have on their cards, holds included'),
  ('2310', 'Balances on their way back', 'liability', null, 'Closed accounts: money owed to the cardholder until it is sent'),
  ('4100', 'Card fees', 'revenue', '101', 'Funding fee and physical card fee'),
  ('4110', 'Paid tiers', 'revenue', '101', 'Tiers bought from the card balance'),
  ('4200', 'Concierge licence fees', 'revenue', '101', 'Monthly fees of licensees'),
  ('5110', 'Rewards paid out', 'expense', null, 'Points turned into card credit'),
  ('5120', 'Cardholder referral rewards', 'expense', null, 'Paid to cardholders for friends who spend'),
  ('5130', 'Corrections and goodwill', 'expense', null, 'Balances corrected by an Admin or the issuer'),
  ('5200', 'Software and hosting', 'expense', null, null), ('5210', 'Marketing and listings', 'expense', null, null), ('5220', 'Legal and accounting', 'expense', null, null),
  ('5230', 'Contractors and staff', 'expense', null, null), ('5240', 'Card program costs', 'expense', null, 'Issuer, network and shipping bills'), ('5290', 'Other costs', 'expense', null, null)
on conflict (code) do nothing;

-- ================================================================ 3. bills and receipts
create table pb.bill (
  id uuid primary key default gen_random_uuid(), supplier text not null check (length(btrim(supplier)) between 2 and 120), bill_no text check (length(bill_no) <= 60), bill_on date not null,
  currency text not null check (currency ~ '^[A-Z0-9]{2,10}$'), total_cents bigint not null check (total_cents > 0), tax_cents bigint not null default 0 check (tax_cents >= 0 and tax_cents <= total_cents), tax_claim boolean not null default true,
  account_code text not null references app.ledger_account (code), status text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
  file_key text not null check (file_key ~ '^bills/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$'), file_type text not null, file_sha256 text not null unique check (file_sha256 ~ '^[0-9a-f]{64}$'), note text check (length(note) <= 500),
  paid_from text check (paid_from in ('1010', '1100')), paid_on date, check ((paid_from is null) = (paid_on is null)),
  created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(), decided_by uuid references pb.staff (id) on delete set null, decided_at timestamptz, decision_note text check (length(decision_note) <= 300)
);
create index bill_created on pb.bill (created_at desc);
create index bill_created_by on pb.bill (created_by);
create index bill_decided_by on pb.bill (decided_by);
create index bill_account on pb.bill (account_code);
create index money_txn_at on pb.money_txn (at);

-- entries of the old rule (one coin booked as one dollar of the books): each gets one entry with the difference, never an edit
create table app.ledger_fix (source_key text primary key);
-- a day on which money only moved inside one account (a hold and its release) has nothing to book: it is noted here and not looked at again
create table app.ledger_skip (source_key text primary key, at timestamptz not null default now());
insert into app.ledger_fix select source_key from app.journal where source_key ~ '^(inv|comm|commpaid):';

-- ================================================================ 4. what goes into the books
create function app._tor(p timestamptz) returns date language sql stable set search_path = pg_catalog, public, pg_temp as $$ select (p at time zone 'America/Toronto')::date $$;
-- every event that has no entry yet, with the currency and the days whose rate it needs
create function app._ledger_waiting() returns table (k text, o int, i text, cur text, d1 date, d2 date) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select 'inv:' || v.id, 10, v.id::text, v.token, app._tor(v.issued_at), app._tor(v.issued_at) from pb.invoice v where round(v.total * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'inv:' || v.id)
  union all select 'comm:' || c.id, 20, c.id::text, coalesce(c.token, app.ledger_currency()), app._tor(c.created_at), app._tor(c.created_at) from pb.referral_commission c where round(c.amount * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'comm:' || c.id)
  union all select 'commpaid:' || c.id, 30, c.id::text, coalesce(c.token, app.ledger_currency()), app._tor(c.created_at), app._tor(coalesce(c.paid_at, now())) from pb.referral_commission c where c.status = 'paid' and round(c.amount * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'commpaid:' || c.id)
  -- an order that was refunded and a commission taken back: the entry of the sale is turned around, once, at the rate of the day of the sale
  union all select 'invref:' || v.id, 15, v.id::text, v.token, app._tor(v.issued_at), app._tor(v.issued_at) from pb.invoice v where v.refunded_at is not null and exists (select 1 from app.journal j where j.source_key = 'inv:' || v.id) and not exists (select 1 from app.journal j where j.source_key = 'invref:' || v.id)
  union all select 'commvoid:' || c.id, 25, c.id::text, coalesce(c.token, app.ledger_currency()), app._tor(c.created_at), app._tor(c.created_at) from pb.referral_commission c where c.status = 'void' and exists (select 1 from app.journal j where j.source_key = 'comm:' || c.id) and not exists (select 1 from app.journal j where j.source_key = 'commvoid:' || c.id)
  union all select 'lic:' || l.id, 40, l.id::text, l.token, app._tor(l.paid_at), app._tor(l.paid_at) from pb.licence_invoice l where l.status = 'paid' and l.paid_at is not null and not exists (select 1 from app.journal j where j.source_key = 'lic:' || l.id)
  union all select 'bill:' || b.id, 50, b.id::text, b.currency, b.bill_on, b.bill_on from pb.bill b where b.status = 'approved' and not exists (select 1 from app.journal j where j.source_key = 'bill:' || b.id)
  union all select 'billpaid:' || b.id, 60, b.id::text, b.currency, b.bill_on, b.paid_on from pb.bill b where b.status = 'approved' and b.paid_on is not null and not exists (select 1 from app.journal j where j.source_key = 'billpaid:' || b.id)
  -- the card business: one entry a day, once the Toronto day is over
  union all select 'card:' || d.d, 70, d.d::text, 'USD', d.d::date, d.d::date
    from (select g::date::text d from generate_series((select app._tor(min(at)) from pb.money_txn)::timestamp, (app._today() - 1)::timestamp, interval '1 day') g) d
   where not exists (select 1 from app.journal j where j.source_key = 'card:' || d.d) and not exists (select 1 from app.ledger_skip k where k.source_key = 'card:' || d.d)
     and exists (select 1 from pb.money_txn t left join pb.cardholder h on h.id = t.cardholder_id where t.at >= (d.d::timestamp at time zone 'America/Toronto') and t.at < ((d.d::date + 1)::timestamp at time zone 'America/Toronto') and not coalesce(h.is_test, false))
  union all select 'fx:' || f.source_key, 5, f.source_key, x.cur, x.d1, x.d2 from app.ledger_fix f cross join lateral (
      select v.token cur, app._tor(v.issued_at) d1, app._tor(v.issued_at) d2 from pb.invoice v where f.source_key = 'inv:' || v.id
      union all select coalesce(c.token, app.ledger_currency()), app._tor(c.created_at), app._tor(case when f.source_key like 'commpaid:%' then coalesce(c.paid_at, now()) else c.created_at end) from pb.referral_commission c where f.source_key in ('comm:' || c.id, 'commpaid:' || c.id)) x $$;

create or replace function app.ledger_extra_due(p_limit integer) returns table (k text, o integer, i text) language sql stable security definer set search_path = app, pg_temp as $$
  select w.k, w.o, w.i from app._ledger_waiting() w where app._fx_rate(w.cur, w.d1) is not null and app._fx_rate(w.cur, w.d2) is not null order by 2, 1 limit p_limit $$;

-- the entry one event should have, in the books' currency
create function app._ledger_lines(p_key text, p_i text) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.invoice; c pb.referral_commission; l pb.licence_invoice; b pb.bill; v_kind text := split_part(p_key, ':', 1); v_t bigint; v_x bigint; v_y bigint; v_day date; v_lines jsonb; v_cur text; r pb.concierge_request;
begin
  if v_kind in ('invref', 'commvoid') then
    v_lines := app._ledger_lines(case v_kind when 'invref' then 'inv:' else 'comm:' end || p_i, p_i);
    return v_lines || jsonb_build_object('kind', case v_kind when 'invref' then 'invoice_refund' else 'commission_void' end,
      'day', case v_kind when 'invref' then (select app._tor(refunded_at) from pb.invoice where id::text = p_i) else (select app._tor(coalesce(voided_at, now())) from pb.referral_commission where id::text = p_i) end,
      'memo', case v_kind when 'invref' then v_lines ->> 'memo' || ' refunded' else 'Referral commission taken back: the order was refunded' end,
      'lines', (select jsonb_agg(x || jsonb_build_object('cents', -(x ->> 'cents')::bigint)) from jsonb_array_elements(v_lines -> 'lines') x));
  end if;
  if v_kind = 'inv' then
    select * into v from pb.invoice where id = p_i::uuid; v_day := app._tor(v.issued_at);
    v_t := app.ledger_base(round(v.total * 100)::bigint, v.token, v_day); v_x := least(app.ledger_base(round(v.tax_amount * 100)::bigint, v.token, v_day), v_t);
    select * into r from pb.concierge_request where id = v.request_id;
    if r.paid_from in ('balance', 'points', 'mixed') then
      -- paid inside the card program: the balance part is a sale of that day's card entry already, the points part is a reward; only the tax is left to set aside
      v_y := least(app.ledger_base(coalesce(r.paid_cents, 0), 'USD', v_day), v_t);
      return jsonb_build_object('kind', 'invoice', 'day', v_day, 'ref', v.number, 'memo', 'Concierge invoice ' || v.number || ', paid from the card balance or points', 'lines', jsonb_build_array(
        jsonb_build_object('a', '5110', 'cents', v_t - v_y), jsonb_build_object('a', '2100', 'cents', -v_x), jsonb_build_object('a', '4010', 'cents', v_x - (v_t - v_y))));
    end if;
    return jsonb_build_object('kind', 'invoice', 'day', v_day, 'ref', v.number, 'memo', 'Concierge invoice ' || v.number, 'lines', jsonb_build_array(
      jsonb_build_object('a', '1100', 'cents', v_t), jsonb_build_object('a', '2100', 'cents', -v_x), jsonb_build_object('a', '4010', 'cents', -(v_t - v_x))));
  elsif v_kind in ('comm', 'commpaid') then
    select * into c from pb.referral_commission where id = p_i::bigint; v_cur := coalesce(c.token, app.ledger_currency());
    v_t := app.ledger_base(round(c.amount * 100)::bigint, v_cur, app._tor(c.created_at));
    if v_kind = 'comm' then return jsonb_build_object('kind', 'commission', 'day', app._tor(c.created_at), 'ref', 'commission ' || c.id, 'memo', 'Referral commission earned', 'lines', jsonb_build_array(
      jsonb_build_object('a', '5100', 'cents', v_t), jsonb_build_object('a', '2000', 'party', c.partner_id, 'cents', -v_t))); end if;
    -- paid later at another rate: what was owed is cleared in full, the difference is a currency difference
    v_day := app._tor(coalesce(c.paid_at, now())); v_x := app.ledger_base(round(c.amount * 100)::bigint, v_cur, v_day);
    return jsonb_build_object('kind', 'commission_paid', 'day', v_day, 'ref', 'commission ' || c.id, 'memo', 'Referral commission paid', 'lines', jsonb_build_array(
      jsonb_build_object('a', '2000', 'party', c.partner_id, 'cents', v_t), jsonb_build_object('a', '1100', 'cents', -v_x), jsonb_build_object('a', '5900', 'cents', v_x - v_t)));
  elsif v_kind = 'lic' then
    select * into l from pb.licence_invoice where id = p_i::uuid; v_day := app._tor(l.paid_at); v_t := app.ledger_base(round(l.amount * 100)::bigint, l.token, v_day);
    return jsonb_build_object('kind', 'licence', 'day', v_day, 'ref', l.number, 'memo', 'Licence fee ' || l.number, 'lines', jsonb_build_array(jsonb_build_object('a', '1100', 'cents', v_t), jsonb_build_object('a', '4200', 'cents', -v_t)));
  elsif v_kind in ('bill', 'billpaid') then
    select * into b from pb.bill where id = p_i::uuid; v_t := app.ledger_base(b.total_cents, b.currency, b.bill_on);
    if v_kind = 'bill' then
      v_x := case when b.tax_claim then app.ledger_base(b.tax_cents, b.currency, b.bill_on) else 0 end;
      return jsonb_build_object('kind', 'bill', 'day', b.bill_on, 'ref', coalesce(b.bill_no, 'bill'), 'memo', 'Bill from ' || b.supplier, 'lines', jsonb_build_array(
        jsonb_build_object('a', b.account_code, 'cents', v_t - v_x), jsonb_build_object('a', '1300', 'cents', v_x), jsonb_build_object('a', '2010', 'cents', -v_t)));
    end if;
    v_x := app.ledger_base(b.total_cents, b.currency, b.paid_on);
    return jsonb_build_object('kind', 'bill_paid', 'day', b.paid_on, 'ref', coalesce(b.bill_no, 'bill'), 'memo', 'Paid ' || b.supplier, 'lines', jsonb_build_array(
      jsonb_build_object('a', '2010', 'cents', v_t), jsonb_build_object('a', b.paid_from, 'cents', -v_x), jsonb_build_object('a', '5900', 'cents', v_x - v_t)));
  elsif v_kind = 'card' then
    v_day := p_i::date;
    -- the card ledger keeps signed cents that add up to nothing: money in the program is negative there, so each sign turns
    with s as (select case a.kind when 'holder' then '2300' when 'hold' then '2300' when 'funding' then '1100' when 'network' then '1150' when 'fees' then '4100' when 'tiers' then '4110' when 'concierge' then '4010'
                                  when 'rewards' then '5110' when 'referrals' then '5120' when 'adjust' then '5130' when 'returning' then '2310' when 'returns' then '1100' end code, sum(e.cents)::bigint amt
                 from pb.money_txn t join pb.money_entry e on e.txn_id = t.id join pb.money_account a on a.id = e.account_id left join pb.cardholder h on h.id = t.cardholder_id
                where t.at >= (v_day::timestamp at time zone 'America/Toronto') and t.at < ((v_day + 1)::timestamp at time zone 'America/Toronto') and not coalesce(h.is_test, false) group by 1),
         b2 as (select code, app.ledger_base(-amt, 'USD', v_day) amt from s where amt <> 0)
    select coalesce(jsonb_agg(jsonb_build_object('a', code, 'cents', amt)), '[]') || jsonb_build_array(jsonb_build_object('a', '5900', 'cents', -coalesce(sum(amt), 0))) into v_lines from b2;
    return jsonb_build_object('kind', 'card_day', 'day', v_day, 'ref', 'card ' || p_i, 'memo', 'Card business of ' || p_i, 'lines', v_lines);
  end if;
  raise exception 'No posting rule for %.', p_key using errcode = '22023';
end $$;

create or replace function app.ledger_extra_post(p_key text, p_o integer, p_i text) returns void language plpgsql set search_path = app, pg_temp as $$
declare e jsonb; v_lines jsonb;
begin
  if p_o = 5 then
    e := app._ledger_lines(p_i, split_part(p_i, ':', 2));
    select coalesce(jsonb_agg(jsonb_build_object('a', a, 'party', party, 'cents', c)), '[]') into v_lines from (select a, party, sum(c) c from (
      select x ->> 'a' a, x ->> 'party' party, (x ->> 'cents')::bigint c from jsonb_array_elements(e -> 'lines') x
      union all select l.account_code, l.party_id::text, l.credit_cents - l.debit_cents from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = p_i) u group by 1, 2 having sum(c) <> 0) g;
    if jsonb_array_length(v_lines) > 0 then perform app.ledger_post(p_key, 'currency_fix', (e ->> 'day')::date, e ->> 'ref', 'Currency corrected: ' || (e ->> 'memo'), v_lines); end if;
    delete from app.ledger_fix where source_key = p_i;
    return;
  end if;
  e := app._ledger_lines(p_key, p_i);
  if not exists (select 1 from jsonb_array_elements(e -> 'lines') x where (x ->> 'cents')::bigint <> 0) then insert into app.ledger_skip (source_key) values (p_key) on conflict do nothing; return; end if;
  perform app.ledger_post(p_key, e ->> 'kind', (e ->> 'day')::date, e ->> 'ref', e ->> 'memo', e -> 'lines');
  perform app._todo_close('ledger:' || p_key) where exists (select 1 from pb.todo where dedupe = 'ledger:' || p_key and done_at is null);
end $$;

-- ================================================================ 5. rates: what is missing, typed in or fetched
create function app._fx_missing() returns table (base text, first_day date, last_day date, events bigint) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select b, min(d), max(d), count(distinct k) from (select w.k, app._fx_base(w.cur) b, x.d from app._ledger_waiting() w cross join lateral (values (w.d1), (w.d2)) x(d) where app._fx_rate(w.cur, x.d) is null) m group by b $$;
-- called by the site's ledger job: what a free public source should be asked for, and the to-do when a rate is missing
create function app.fx_state() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m record; v_src text := app._setting_text('fx_source', 'typed'); v_out jsonb := '[]';
begin
  for m in select * from app._fx_missing() loop
    v_out := v_out || jsonb_build_object('base', m.base, 'from', m.first_day, 'to', m.last_day, 'events', m.events);
    -- with a public source, today's rate comes later in the day: ask a person only about days that are over
    if v_src = 'typed' or m.base <> 'USD' or m.first_day < app._today() - 1 then
      perform app._todo('The books need a ' || m.base || ' to ' || app.ledger_currency() || ' rate for ' || to_char(m.first_day, 'YYYY-MM-DD') || ': ' || m.events || ' entries wait', '/admin/books?view=rates', 'ledger', 'fxrate:' || m.base);
    end if;
  end loop;
  update pb.todo t set done_at = now() where t.dedupe like 'fxrate:%' and t.done_at is null and not exists (select 1 from app._fx_missing() x where t.dedupe = 'fxrate:' || x.base);
  return jsonb_build_object('source', v_src, 'quote', app.ledger_currency(), 'missing', v_out, 'last_day', (select max(day) from pb.fx_rate where base = 'USD' and quote = app.ledger_currency()));
end $$;
create function app.fx_put(p_rows jsonb) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  if app._setting_text('fx_source', 'typed') <> 'bank_of_canada' then return 0; end if;
  insert into pb.fx_rate (day, base, quote, rate, source) select (r ->> 'day')::date, 'USD', 'CAD', (r ->> 'rate')::numeric, 'bank_of_canada' from jsonb_array_elements(p_rows) r
   where (r ->> 'day') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (r ->> 'rate')::numeric between 0.5 and 3 and (r ->> 'day')::date <= app._today() on conflict do nothing;
  get diagnostics n = row_count; perform app._bump('books'); return n;
end $$;
create function app._fx_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date; v_base text := upper(btrim(coalesce(nullif(p ->> 'base', ''), 'USD'))); v_rate numeric; v_old pb.fx_rate; v_near numeric;
begin
  begin v_day := (p ->> 'day')::date; v_rate := (p ->> 'rate')::numeric; exception when others then raise exception 'Enter a day and a rate such as 1.3825.' using errcode = '22023'; end;
  if v_day is null or v_rate is null or v_rate <= 0 or v_day > app._today() then raise exception 'Enter a day up to today and a rate above zero.' using errcode = '22023'; end if;
  if v_base = app.ledger_currency() then raise exception 'The books are in % already.', v_base using errcode = '22023'; end if;
  select * into v_old from pb.fx_rate where base = v_base and quote = app.ledger_currency() and day = v_day;
  if v_old.day is not null and exists (select 1 from app.journal where event_on between v_day and v_day + 5 and created_at >= v_old.created_at and kind not in ('manual', 'reversal')) then
    raise exception 'Entries are booked at that rate already. Correct them with a manual entry.' using errcode = '22023'; end if;
  select rate into v_near from pb.fx_rate where base = v_base and quote = app.ledger_currency() and day <> v_day order by abs(day - v_day) limit 1;
  if v_near is not null and (v_rate > v_near * 1.2 or v_rate < v_near / 1.2) and v_base = 'USD' and not coalesce((p ->> 'sure')::boolean, false) then
    raise exception 'That is far from the nearest stored rate (%). Check the number, then tick "I checked this rate".', trim_scale(v_near) using errcode = '22023'; end if;
  insert into pb.fx_rate (day, base, quote, rate, source, by_staff) values (v_day, v_base, app.ledger_currency(), v_rate, 'typed', p_staff)
  on conflict (base, quote, day) do update set rate = excluded.rate, source = 'typed', by_staff = excluded.by_staff, created_at = now();
  perform app.fx_state(); perform app._bump('books'); return jsonb_build_object('ok', true);
exception when check_violation then raise exception 'Enter a day and a rate such as 1.3825.' using errcode = '22023';
end $$;
create function app._fx_source_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p ->> 'source' not in ('typed', 'bank_of_canada') then raise exception 'Choose where the rate comes from.' using errcode = '22023'; end if;
  if p ->> 'source' = 'bank_of_canada' and app.ledger_currency() <> 'CAD' then raise exception 'That source gives US dollars in Canadian dollars only. The books are in %.', app.ledger_currency() using errcode = '22023'; end if;
  update pb.setting set value = to_jsonb(p ->> 'source'), updated_at = now() where key = 'fx_source';
  return jsonb_build_object('ok', true);
end $$;

-- ================================================================ 6. the books pages: bills, rates, reconciliation
create function app._acct_balance(p_code text, p_day date) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(case when a.type in ('asset', 'expense') then l.debit_cents - l.credit_cents else l.credit_cents - l.debit_cents end), 0)::bigint
    from app.ledger_account a left join app.journal_line l on l.account_code = a.code and exists (select 1 from app.journal j where j.id = l.journal_id and j.posted_on <= p_day) where a.code = p_code $$;
create table pb.books_check (
  id uuid primary key default gen_random_uuid(), account_code text not null references app.ledger_account (code), on_day date not null, stated_cents bigint not null, stated_currency text not null check (stated_currency ~ '^[A-Z0-9]{2,10}$'),
  stated_base_cents bigint not null, book_cents bigint not null, note text check (length(note) <= 500), by_staff uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now()
);
create index books_check_created on pb.books_check (created_at desc);
create index books_check_account on pb.books_check (account_code);
create index books_check_by on pb.books_check (by_staff);

create function app._books(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_view text := coalesce(p ->> 'view', 'bills'); v_end timestamptz := (app._today()::timestamp at time zone 'America/Toronto');
begin
  if v_view = 'bills' then return jsonb_build_object('currency', app.ledger_currency(),
    'accounts', (select jsonb_agg(jsonb_build_object('code', code, 'name', name) order by code) from app.ledger_account where active and type = 'expense' and code between '5200' and '5299'),
    'waiting', (select count(*) from pb.bill where status = 'waiting'), 'unpaid', (select count(*) from pb.bill where status = 'approved' and paid_on is null),
    'rows', (select coalesce(jsonb_agg(to_jsonb(b) - 'file_key' - 'file_sha256' || jsonb_build_object('account', (select name from app.ledger_account where code = b.account_code), 'by', (select name from pb.staff where id = b.created_by), 'decider', (select name from pb.staff where id = b.decided_by),
        'mine', b.created_by = p_staff, 'booked', exists (select 1 from app.journal where source_key = 'bill:' || b.id)) order by b.created_at desc), '[]') from (select * from pb.bill where coalesce(nullif(p ->> 'status', ''), 'all') in ('all', status) order by created_at desc limit 200) b));
  elsif v_view = 'rates' then return jsonb_build_object('currency', app.ledger_currency(), 'source', app._setting_text('fx_source', 'typed'), 'usd_tokens', app._setting_text('ledger_usd_tokens', 'USD, USDT, USDC'),
    'missing', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from app._fx_missing() m),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('day', r.day, 'base', r.base, 'quote', r.quote, 'rate', r.rate, 'source', r.source, 'by', (select name from pb.staff where id = r.by_staff)) order by r.day desc, r.base), '[]') from (select * from pb.fx_rate where quote = app.ledger_currency() order by day desc limit 60) r));
  elsif v_view = 'reconcile' then return jsonb_build_object('currency', app.ledger_currency(),
    'waiting', (select count(*) from app._ledger_waiting()), 'missing', (select coalesce(sum(events), 0) from app._fx_missing()), 'failed', (select count(*) from pb.todo where source = 'ledger_failed' and done_at is null),
    'today_open', (select count(*) from pb.money_txn t left join pb.cardholder h on h.id = t.cardholder_id where t.at >= v_end and not coalesce(h.is_test, false)),
    -- the card ledger up to last night in dollars beside what the books hold; the books value each day at its own rate
    'card', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'name', (select name from app.ledger_account where code = s.code), 'usd_cents', s.usd, 'today_cents', case when app._fx_rate('USD', app._today()) is not null then round(s.usd * app._fx_rate('USD', app._today())) end,
          'book_cents', (select coalesce(sum(case when a.type in ('asset', 'expense') then l.debit_cents - l.credit_cents else l.credit_cents - l.debit_cents end), 0) from app.journal j join app.journal_line l on l.journal_id = j.id join app.ledger_account a on a.code = l.account_code where j.kind = 'card_day' and l.account_code = s.code)) order by s.code), '[]')
        from (select x.code, sum(case when x.code in ('1100', '1150', '5110', '5120', '5130') then -x.cents else x.cents end) usd from (
          select case a.kind when 'holder' then '2300' when 'hold' then '2300' when 'funding' then '1100' when 'network' then '1150' when 'fees' then '4100' when 'tiers' then '4110' when 'concierge' then '4010' when 'rewards' then '5110' when 'referrals' then '5120' when 'adjust' then '5130' when 'returning' then '2310' when 'returns' then '1100' end code, e.cents
            from pb.money_entry e join pb.money_account a on a.id = e.account_id join pb.money_txn t on t.id = e.txn_id left join pb.cardholder h on h.id = t.cardholder_id where t.at < v_end and not coalesce(h.is_test, false)) x group by 1) s),
    'issuer', (select jsonb_build_object('at', r.at, 'balances_cents', r.balances_cents, 'holds_cents', r.holds_cents, 'issuer_cents', r.issuer_program_cents, 'mismatches', r.mismatches, 'pending_topups', r.pending_topups) from pb.reconciliation r order by r.at desc limit 1),
    'accounts', (select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'cents', app._acct_balance(code, app._today())) order by code) from app.ledger_account where code in ('1010', '1100', '1150', '2300', '2010', '2000')),
    'checks', (select coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('name', (select name from app.ledger_account where code = c.account_code), 'by', (select name from pb.staff where id = c.by_staff)) order by c.created_at desc), '[]') from (select * from pb.books_check order by created_at desc limit 60) c));
  end if;
  raise exception 'Choose a page of the books.' using errcode = '22023';
end $$;
create function app._bill_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid; v_total bigint; v_tax bigint;
begin
  begin v_total := round((p ->> 'total')::numeric * 100); v_tax := round(coalesce(nullif(p ->> 'tax', ''), '0')::numeric * 100); exception when others then raise exception 'Enter the total and the tax as amounts, such as 113.00 and 13.00.' using errcode = '22023'; end;
  if coalesce(v_total, 0) <= 0 then raise exception 'Enter the total of the bill, tax included.' using errcode = '22023'; end if;
  if v_tax < 0 or v_tax > v_total then raise exception 'The tax cannot be more than the total.' using errcode = '22023'; end if;
  if nullif(p ->> 'bill_on', '')::date is null or (p ->> 'bill_on')::date > app._today() then raise exception 'Enter the date on the bill, up to today.' using errcode = '22023'; end if;
  if not exists (select 1 from app.ledger_account where code = p ->> 'account' and active and type = 'expense') then raise exception 'Choose what the bill was for.' using errcode = '22023'; end if;
  if nullif(p ->> 'paid_from', '') is not null and coalesce(nullif(p ->> 'paid_on', '')::date, (p ->> 'bill_on')::date) > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  insert into pb.bill (supplier, bill_no, bill_on, currency, total_cents, tax_cents, tax_claim, account_code, file_key, file_type, file_sha256, note, paid_from, paid_on, created_by)
  values (btrim(p ->> 'supplier'), nullif(btrim(p ->> 'bill_no'), ''), (p ->> 'bill_on')::date, upper(coalesce(nullif(btrim(p ->> 'currency'), ''), app.ledger_currency())), v_total, v_tax, coalesce((p ->> 'tax_claim')::boolean, true), p ->> 'account', p ->> 'file_key', p ->> 'file_type', p ->> 'file_sha256',
    nullif(btrim(p ->> 'note'), ''), nullif(p ->> 'paid_from', ''), case when nullif(p ->> 'paid_from', '') is not null then coalesce(nullif(p ->> 'paid_on', '')::date, (p ->> 'bill_on')::date) end, p_staff) returning id into v_id;
  perform app._todo('Approve a bill: ' || left(btrim(p ->> 'supplier'), 80), '/admin/books?view=bills', 'ledger', 'bill:' || v_id);
  perform app._bump('books'); return jsonb_build_object('id', v_id);
exception
  when unique_violation then raise exception 'That file is in the books already.' using errcode = '22023';
  when check_violation or not_null_violation then raise exception 'Check the supplier, the currency code and the amounts.' using errcode = '22023';
end $$;
create function app._bill_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare b pb.bill;
begin
  select * into b from pb.bill where id = (p ->> 'id')::uuid for update;
  if b.id is null then raise exception 'That bill was not found.' using errcode = 'P0002'; end if;
  if b.status <> 'waiting' then raise exception 'That bill was already decided.' using errcode = '22023'; end if;
  if p ->> 'to' not in ('approved', 'declined') then raise exception 'Approve or decline.' using errcode = '22023'; end if;
  -- two people for money: only the owner may approve a bill they entered themselves
  if p ->> 'to' = 'approved' and b.created_by = p_staff and coalesce(current_setting('app.staff_role', true), '') <> 'super_admin' then raise exception 'Another Admin approves a bill you entered.' using errcode = '42501'; end if;
  if p ->> 'to' = 'declined' and length(btrim(coalesce(p ->> 'note', ''))) < 3 then raise exception 'Say why it is declined.' using errcode = '22023'; end if;
  update pb.bill set status = p ->> 'to', decided_by = p_staff, decided_at = now(), decision_note = nullif(btrim(p ->> 'note'), '') where id = b.id;
  perform app._todo_close('bill:' || b.id); perform app._bump('books'); return jsonb_build_object('ok', true);
end $$;
create function app._bill_paid(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'paid_from', '') not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  if coalesce(nullif(p ->> 'paid_on', '')::date, app._today()) > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  update pb.bill set paid_from = p ->> 'paid_from', paid_on = coalesce(nullif(p ->> 'paid_on', '')::date, app._today()) where id = (p ->> 'id')::uuid and status = 'approved' and paid_on is null;
  if not found then raise exception 'Only an approved, unpaid bill can be marked as paid.' using errcode = '22023'; end if;
  perform app._bump('books'); return jsonb_build_object('ok', true);
end $$;
create function app._bill_file(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('key', file_key, 'type', file_type, 'name', supplier || ' ' || bill_on) from pb.bill where id = (p ->> 'id')::uuid $$;
create function app._books_check_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := nullif(p ->> 'on_day', '')::date; v_cents bigint; v_cur text := upper(coalesce(nullif(btrim(p ->> 'currency'), ''), app.ledger_currency())); v_base bigint; v_book bigint;
begin
  begin v_cents := round((p ->> 'stated')::numeric * 100); exception when others then v_cents := null; end;
  if v_cents is null then raise exception 'Enter the balance on the statement, such as 1250.00.' using errcode = '22023'; end if;
  if v_day is null or v_day > app._today() then raise exception 'Enter the date of the statement, up to today.' using errcode = '22023'; end if;
  if not exists (select 1 from app.ledger_account where code = p ->> 'account' and type in ('asset', 'liability')) then raise exception 'Choose the account the statement is for.' using errcode = '22023'; end if;
  v_base := app.ledger_base(v_cents, v_cur, v_day); v_book := app._acct_balance(p ->> 'account', v_day);
  insert into pb.books_check (account_code, on_day, stated_cents, stated_currency, stated_base_cents, book_cents, note, by_staff) values (p ->> 'account', v_day, v_cents, v_cur, v_base, v_book, nullif(btrim(p ->> 'note'), ''), p_staff);
  perform app._bump('books'); return jsonb_build_object('ok', true, 'difference', v_base - v_book);
end $$;

-- ================================================================ 7. profit and margin, from the card ledger's own rows only (US dollars)
create function app._profit_rows(p_from date, p_to date) returns table (cardholder_id uuid, at timestamptz, revenue bigint, cost bigint, concierge bigint, topped bigint, spent bigint) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.cardholder_id, t.at, sum(e.cents) filter (where a.kind in ('fees', 'tiers')), -sum(e.cents) filter (where a.kind in ('rewards', 'referrals', 'adjust')), sum(e.cents) filter (where a.kind = 'concierge'),
         -sum(e.cents) filter (where a.kind = 'funding'), sum(e.cents) filter (where a.kind = 'network')
    from pb.money_txn t join pb.money_entry e on e.txn_id = t.id join pb.money_account a on a.id = e.account_id join pb.cardholder h on h.id = t.cardholder_id
   where not h.is_test and (p_from is null or t.at >= (p_from::timestamp at time zone 'America/Toronto')) and (p_to is null or t.at < ((p_to + 1)::timestamp at time zone 'America/Toronto')) group by t.id, t.cardholder_id, t.at $$;
create function app._profit(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_from date := nullif(p ->> 'from', '')::date; v_to date := coalesce(nullif(p ->> 'to', '')::date, app._today()); v_sort text := coalesce(p ->> 'sort', 'profit'); v_q text := nullif(lower(btrim(p ->> 'q')), ''); v jsonb;
begin
  if v_from > v_to then raise exception 'The end date is before the start date.' using errcode = '22023'; end if;
  with r as materialized (select x.cardholder_id, sum(coalesce(x.revenue, 0)) revenue, sum(coalesce(x.cost, 0)) cost, sum(coalesce(x.concierge, 0)) concierge, sum(coalesce(x.topped, 0)) topped, sum(coalesce(x.spent, 0)) spent from app._profit_rows(v_from, v_to) x group by 1),
       parts as (select a.kind, sum(e.cents)::bigint c from pb.money_txn t join pb.money_entry e on e.txn_id = t.id join pb.money_account a on a.id = e.account_id join pb.cardholder h on h.id = t.cardholder_id
                  where not h.is_test and (v_from is null or t.at >= (v_from::timestamp at time zone 'America/Toronto')) and t.at < ((v_to + 1)::timestamp at time zone 'America/Toronto') and a.kind in ('fees', 'tiers', 'rewards', 'referrals', 'adjust', 'concierge') group by 1)
  select jsonb_build_object('from', v_from, 'to', v_to, 'currency', 'USD', 'sort', v_sort,
    'total', (select jsonb_build_object('holders', count(*), 'revenue', coalesce(sum(revenue), 0), 'cost', coalesce(sum(cost), 0), 'profit', coalesce(sum(revenue - cost), 0), 'concierge', coalesce(sum(concierge), 0), 'topped', coalesce(sum(topped), 0), 'spent', coalesce(sum(spent), 0), 'losing', count(*) filter (where revenue < cost)) from r),
    'parts', (select coalesce(jsonb_object_agg(kind, c), '{}') from parts),
    'rows', (select coalesce(jsonb_agg(to_jsonb(q) order by q.n), '[]') from (select row_number() over (order by case v_sort when 'loss' then r.revenue - r.cost end asc nulls last, case v_sort when 'revenue' then r.revenue when 'cost' then r.cost when 'topped' then r.topped else r.revenue - r.cost end desc, h.created_at) n,
          h.id, coalesce(h.email::text, '@' || h.telegram_username, 'Telegram account') who, h.created_at joined, r.topped, r.spent, r.revenue, r.cost, r.revenue - r.cost profit, r.concierge
        from r join pb.cardholder h on h.id = r.cardholder_id where v_q is null or lower(h.email::text) like '%' || replace(replace(v_q, '%', ''), '_', '\_') || '%' or lower(h.telegram_username) like '%' || replace(replace(v_q, '%', ''), '_', '\_') || '%' limit 100) q),
    'cohorts', (select coalesce(jsonb_agg(to_jsonb(c) order by c.month desc), '[]') from (
        select date_trunc('month', app._tor(h.created_at))::date as month, count(distinct h.id) signed_up, count(distinct x.cardholder_id) filter (where x.topped > 0) topped_up, coalesce(sum(x.revenue), 0) revenue, coalesce(sum(x.cost), 0) cost, coalesce(sum(coalesce(x.revenue, 0) - coalesce(x.cost, 0)), 0) profit,
               (select jsonb_agg(z.p order by z.m) from (select g.m, case when date_trunc('month', app._tor(min(h.created_at))) + make_interval(months => g.m) <= date_trunc('month', app._today()::timestamp) then coalesce(sum(coalesce(y.revenue, 0) - coalesce(y.cost, 0)) filter (where date_trunc('month', app._tor(y.at)) <= date_trunc('month', app._tor(h2.created_at)) + make_interval(months => g.m)), 0) end p
                  from generate_series(0, 5) g(m) cross join pb.cardholder h2 left join app._profit_rows(null, null) y on y.cardholder_id = h2.id where not h2.is_test and date_trunc('month', app._tor(h2.created_at)) = date_trunc('month', app._tor(min(h.created_at))) group by g.m) z) by_month
          from pb.cardholder h left join app._profit_rows(null, null) x on x.cardholder_id = h.id where not h.is_test and h.created_at > now() - interval '12 months' group by 1) c),
    'books', app.ledger_report(jsonb_build_object('view', 'pl', 'from', coalesce(v_from, date '2020-01-01'), 'to', v_to)) - 'rows' - 'periods',
    'points_owed_cents', (select coalesce(sum(app._pts_value(greatest(app._pts_available(h.id), 0))), 0) from pb.cardholder h where not h.is_test and exists (select 1 from pb.points_lot l where l.cardholder_id = h.id))) into v;
  return v;
end $$;

-- ================================================================ 8. licensing
select pg_temp.patch_fn('app._licence_seen(uuid, text, numeric, integer)'::regprocedure, '/admin/licensees', '/admin/licensing');
select pg_temp.patch_fn('app.job_licence_invoices()'::regprocedure, '/admin/licensees', '/admin/licensing');
update pb.todo set url = '/admin/licensing' where url = '/admin/licensees';
-- the queue carries the licensee's sender name, so the job can send in the licensee's name when its domain is verified (0014 built the data)

-- ================================================================ 9. social: several pictures, X threads, a Threads token that renews itself
create table pb.social_media (
  id uuid primary key default gen_random_uuid(), post_id uuid not null references pb.social_post (id) on delete cascade, key text not null unique check (key ~ '^social/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|mp4)$'),
  type text not null check (type in ('image', 'video')), bytes bigint not null check (bytes > 0), secs numeric(7, 1) check (secs > 0), sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), alt_text text check (length(alt_text) <= 500), created_at timestamptz not null default now()
);
create index social_media_post on pb.social_media (post_id, created_at);
create table pb.social_token (channel_id text primary key references pb.social_channel (id), token_enc text not null, expires_at timestamptz not null, refreshed_at timestamptz not null default now());
-- posts that follow the first one on X and Threads, approved together with it
alter table pb.social_variant add column thread text[] not null default '{}' check (cardinality(thread) <= 9 and length(array_to_string(thread, '')) <= 5000);
create function app._social_extra(p_post uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select string_agg(sha256 || coalesce(alt_text, ''), ',' order by created_at, id) from pb.social_media where post_id = p_post $$;
-- the approval covers every file and every post of the thread: any change asks for a new one
select pg_temp.patch_fn('app._social_variant_lint()'::regprocedure, $o$where id = new.post_id), ''), 'sha256'), 'hex');$o$,
  $n$where id = new.post_id), '') || coalesce(E'\nmore:' || app._social_extra(new.post_id), '') || case when cardinality(new.thread) > 0 then E'\nthread:' || array_to_string(new.thread, E'\n--\n') else '' end, 'sha256'), 'hex');$n$);
drop trigger social_variant_lint on pb.social_variant;
create trigger social_variant_lint before insert or update of caption, hashtags, alt_text, disclaimer_off, scheduled_at, override, thread on pb.social_variant for each row execute function app._social_variant_lint();
select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, 'v_body text; v_local timestamptz;', 'v_body text; v_local timestamptz; v_files int;');
select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, $o$  if cardinality(v.hashtags) > ch.max_tags$o$,
$n$  for k in 1 .. cardinality(v.thread) loop
    if v.channel_id not in ('x', 'threads') then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'thread', 'msg', 'A thread goes on X and Threads only.')); exit; end if;
    if length(v.thread[k]) > ch.max_chars then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'length', 'msg', 'Post ' || (k + 1) || ' of the thread is ' || length(v.thread[k]) || ' characters; ' || ch.name || ' takes ' || ch.max_chars || '.')); end if;
  end loop;
  v_files := (case when p.media_key is null then 0 else 1 end) + (select count(*) from pb.social_media where post_id = p.id);
  if v.channel_id = 'instagram' and (p.media_key like '%.png' or exists (select 1 from pb.social_media where post_id = p.id and key like '%.png')) then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', 'Instagram takes JPEG pictures. Save this picture as a JPEG and add it again.')); end if;
  if v_files > 1 and v.channel_id = 'tiktok' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', 'TikTok takes one video. Post the pictures on the other channels.')); end if;
  if v_files > 4 and v.channel_id = 'x' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', 'X takes up to 4 pictures; this post has ' || v_files || '.')); end if;
  if v_files > 1 and v.channel_id in ('x', 'facebook') and (p.media_type = 'video' or exists (select 1 from pb.social_media where post_id = p.id and type = 'video')) then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', ch.name || ' takes one video or several pictures, not a mix.')); end if;
  if cardinality(v.hashtags) > ch.max_tags$n$);
select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, $o$v_body := lower(v.caption || ' ' || p.title);$o$, $n$v_body := lower(v.caption || ' ' || p.title || ' ' || array_to_string(v.thread, ' '));$n$);
-- a thread that stopped half way is posted, never sent again from the start: a person adds the rest
select pg_temp.patch_fn('app.social_done(uuid, boolean, text, text, text)'::regprocedure, 'published_at = now(), last_error = null where id = v.id;', $n$published_at = now(), last_error = left(p_error, 300) where id = v.id;
    if p_error is not null then perform app._staff_alert('Social post is incomplete on ' || v.channel_id, left(p_error, 300), '/admin/social?view=queue&status=published', 'socpart:' || v.id, 'social'); end if;$n$);
-- the terms link of a rewards post opens from every app: a full address, to the real page
update pb.social_disclaimer set short_text = replace(short_text, ' piggybank.cards/', ' https://piggybank.cards/'), full_text = replace(full_text, ' piggybank.cards/', ' https://piggybank.cards/') where key in ('rewards', 'giveaway');
update pb.social_variant set scheduled_at = scheduled_at where status in ('draft', 'review', 'changes');

-- who may add a file: the people who approve, and the growth person who writes the posts. Approval stays with approvers
create function app._social_writer(p_staff uuid) returns void language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select 1 from pb.staff where id = p_staff and status = 'active' and (role in ('admin', 'super_admin', 'growth') or social_approver)) then raise exception 'Social approval is for Admins and social approvers. Files may also be added by the growth role.' using errcode = '42501'; end if;
end $$;
do $$
declare f text;
begin
  foreach f in array array['_adm_social_media_set', '_adm_social_media_clear', '_adm_social_media_file'] loop
    if position('perform app._social_staff(p_staff);' in pg_get_functiondef(('app.' || f || '(uuid, jsonb)')::regprocedure)) > 0 then
      perform pg_temp.patch_fn(('app.' || f || '(uuid, jsonb)')::regprocedure, 'perform app._social_staff(p_staff);', 'perform app._social_writer(p_staff);'); end if;
  end loop;
end $$;
create function app._social_media_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare po pb.social_post;
begin
  perform app._social_writer(p_staff);
  select * into po from pb.social_post where id = nullif(p ->> 'id', '')::uuid for update;
  if po.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if po.media_key is null then raise exception 'Add the first file of the post, then the others.' using errcode = '22023'; end if;
  if exists (select 1 from pb.social_variant where post_id = po.id and status in ('publishing', 'published')) then raise exception 'A published post cannot get a new file.' using errcode = '22023'; end if;
  if (select count(*) from pb.social_media where post_id = po.id) >= 9 then raise exception 'A post takes up to 10 files.' using errcode = '22023'; end if;
  if (p ->> 'bytes')::bigint > app._setting_num(case p ->> 'type' when 'video' then 'social_media_max_video_mb' else 'social_media_max_image_mb' end, case p ->> 'type' when 'video' then 64 else 8 end) * 1048576 then raise exception 'That file is too large.' using errcode = '22023'; end if;
  insert into pb.social_media (post_id, key, type, bytes, secs, sha256) values (po.id, p ->> 'key', p ->> 'type', (p ->> 'bytes')::bigint, nullif(p ->> 'secs', '')::numeric, p ->> 'sha256');
  update pb.social_variant set scheduled_at = scheduled_at where post_id = po.id;
  perform app._audit_write('social_media_add', 'social_post', po.id::text, jsonb_build_object('type', p ->> 'type')); perform app._bump('social');
  return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation then raise exception 'That file cannot be attached. Check its type and size.' using errcode = '22023';
end $$;
create function app._social_media_drop(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_post uuid; v_key text;
begin
  perform app._social_writer(p_staff);
  select m.post_id into v_post from pb.social_media m where m.id = (p ->> 'media')::uuid and not exists (select 1 from pb.social_variant v where v.post_id = m.post_id and v.status in ('publishing', 'published'));
  if v_post is null then raise exception 'That file cannot be removed.' using errcode = '22023'; end if;
  delete from pb.social_media where id = (p ->> 'media')::uuid returning key into v_key;
  update pb.social_variant set scheduled_at = scheduled_at where post_id = v_post;
  perform app._audit_write('social_media_drop', 'social_post', v_post::text, '{}'); perform app._bump('social');
  return jsonb_build_object('ok', true, 'old_key', v_key);
end $$;
create function app._social_media_more(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._social_writer(p_staff);
  return (select jsonb_build_object('key', key, 'type', type) from pb.social_media where id = nullif(p ->> 'media', '')::uuid);
end $$;
select pg_temp.patch_fn('app._adm_social_media_clear(uuid, jsonb)'::regprocedure, $o$  update pb.social_post set media_key = null$o$, $n$  if exists (select 1 from pb.social_media where post_id = po.id) then raise exception 'Remove the other files of the post first.' using errcode = '22023'; end if;
  update pb.social_post set media_key = null$n$);
select pg_temp.patch_fn('app._adm_social_queue(uuid, jsonb)'::regprocedure, $o$      'signups', (select count(*)$o$,
  $n$      'thread', to_jsonb(v.thread), 'more', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'bytes', m.bytes) order by m.created_at, m.id), '[]') from pb.social_media m where m.post_id = sp.id),
      'signups', (select count(*)$n$);
select pg_temp.patch_fn('app._adm_social_edit(uuid, jsonb)'::regprocedure, $o$disclaimer_off = v_off,$o$,
  $n$disclaimer_off = v_off, thread = case when p ? 'thread' then array(select btrim(t) from regexp_split_to_table(p ->> 'thread', E'\r?\n\\s*---+\\s*\r?\n') t where btrim(t) <> '') else thread end,$n$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $o$'link_secs', app._setting_num('social_media_link_secs', 900)$o$,
  $n$'thread', to_jsonb(v.thread), 'more', (select coalesce(jsonb_agg(jsonb_build_object('key', m.key, 'type', m.type) order by m.created_at, m.id), '[]') from pb.social_media m where m.post_id = p.id), 'link_secs', app._setting_num('social_media_link_secs', 900)$n$);
create function app.social_token_get(p_channel text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('token_enc', token_enc, 'expires_at', expires_at, 'refreshed_at', refreshed_at) from pb.social_token where channel_id = p_channel $$;
create function app.social_token_put(p_channel text, p_enc text, p_expires timestamptz) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if length(coalesce(p_enc, '')) < 40 or p_expires < now() then raise exception 'That token cannot be stored.' using errcode = '22023'; end if;
  insert into pb.social_token (channel_id, token_enc, expires_at) values (p_channel, p_enc, p_expires) on conflict (channel_id) do update set token_enc = excluded.token_enc, expires_at = excluded.expires_at, refreshed_at = now();
  update pb.social_channel set token_expires_at = p_expires, updated_at = now() where id = p_channel;
end $$;
-- the posts whose comments are read: the last 14 days
create function app.social_recent_posts() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(channel_id, ids), '{}') from (select channel_id, jsonb_agg(platform_post_id order by published_at desc) ids from (select *, row_number() over (partition by channel_id order by published_at desc) n from pb.social_variant where status = 'published' and platform_post_id is not null and published_at > now() - interval '14 days') v where n <= 25 group by 1) x $$;

-- ================================================================ door, grants, audit, guards
insert into app.door_entry (call, name, fn) values ('admin_read', 'books', '_books'), ('admin_read', 'bill_file', '_bill_file'), ('admin_read', 'profit', '_profit'), ('admin_do', 'fx_save', '_fx_save'), ('admin_do', 'fx_source_set', '_fx_source_set'),
  ('admin_do', 'bill_save', '_bill_save'), ('admin_do', 'bill_decide', '_bill_decide'), ('admin_do', 'bill_paid', '_bill_paid'), ('admin_do', 'books_check_save', '_books_check_save'),
  ('staff_do', 'social_media_add', '_social_media_add'), ('staff_do', 'social_media_drop', '_social_media_drop'), ('staff_read', 'social_media_more', '_social_media_more');
insert into app.role_door (role, call, name) values ('growth', 'staff_do', 'social_media_add'), ('growth', 'staff_do', 'social_media_drop'), ('growth', 'staff_read', 'social_media_more');
select app._lock_tables();
insert into app.audit_tables (table_name) values ('fx_rate'), ('bill'), ('books_check') on conflict do nothing;
select app.attach_audit();
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.fx_state(), app.fx_put(jsonb), app.social_token_get(text), app.social_token_put(text, text, timestamptz), app.social_recent_posts() to service_role;

update app.schema_marker set version = 75, applied_at = now();
