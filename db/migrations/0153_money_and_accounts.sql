-- 0153 (REQ-003): a payment that came another way is recorded, moved and split; two accounts of one person are joined; public pages name only the top-up ways that are on.
-- Payments stay in the one ledger (app.journal) with reversing entries. Nothing here sends money. See docs/changes/2027-01-02-0153_money_and_accounts.md. Tests: db/tests/99_zzzzzzzzzzc_payments_taken.sql, 99_zzzzzzzzzzd_accounts_joined.sql, 99_zzzzzzzzzze_public_routes.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;
-- one more allowed value in a list another migration may have made longer meanwhile
create function pg_temp.allow(p_table regclass, p_constraint text, p_new text) returns void language plpgsql as $$
declare d text := (select pg_get_constraintdef(oid) from pg_constraint where conrelid = p_table and conname = p_constraint);
begin
  if d is null or position('ARRAY[' in d) = 0 then raise exception 'no list found in %', p_constraint; end if;
  execute format('alter table %s drop constraint %I, add constraint %I %s', p_table, p_constraint, p_constraint, regexp_replace(d, 'ARRAY\[', 'ARRAY[' || (select string_agg(quote_literal(x) || '::text', ', ') from unnest(string_to_array(p_new, ' ')) x) || ', '));
end $$;

-- ================================================================ 1. a payment that came another way
alter table pb.hand_payment add column licence_id uuid references pb.licence_invoice (id), add column request_id uuid references pb.concierge_request (id), add column group_id uuid, add column before_cents bigint not null default 0 check (before_cents >= 0),
  drop constraint hand_payment_check, drop constraint hand_payment_check1, drop constraint hand_payment_replaces_key; -- locks-ok: pb.hand_payment holds one row a payment typed by hand
select pg_temp.allow('pb.hand_payment', 'hand_payment_kind_check', 'licence order');
alter table pb.hand_payment add constraint hand_payment_one_target check (num_nonnulls(bill_id, invoice_id, commission_id, statement_id, licence_id, request_id) = 1), -- locks-ok: the same small table
  add constraint hand_payment_target_kind check ((kind = 'bill') = (bill_id is not null) and (kind = 'invoice') = (invoice_id is not null) and (kind = 'commission') = (commission_id is not null) and (kind = 'payout') = (statement_id is not null) and (kind = 'licence') = (licence_id is not null) and (kind = 'order') = (request_id is not null));
create index hand_payment_licence on pb.hand_payment (licence_id); -- locks-ok: the same small table
create index hand_payment_request on pb.hand_payment (request_id); -- locks-ok: the same small table
create index hand_payment_replaces on pb.hand_payment (replaces); -- locks-ok: the same small table
create index hand_payment_ref on pb.hand_payment (lower(ref)) where reverses is null; -- locks-ok: the same small table
comment on column pb.hand_payment.before_cents is 'One payment over several: what of it stands on the parts before this one. Its value in the books is cut at these marks, so the parts add up to the whole.';
select pg_temp.allow('pb.concierge_request', 'concierge_request_paid_from_check', 'hand'); -- locks-ok: pb.concierge_request holds a few thousand rows
select pg_temp.allow('pb.card_approval', 'card_approval_kind_check', 'payment_take account_merge'); -- locks-ok: pb.card_approval holds a few hundred rows
create unique index card_approval_one_take on pb.card_approval (lower(payload ->> 'ref'), (payload ->> 'paid_from')) where decided_at is null and kind = 'payment_take'; -- locks-ok: the same small table

-- what is recorded by hand on a licence invoice, a sent invoice or an order, without what was taken back
create function app._hand_paid(p_kind text, p_id uuid) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(sum(h.cents), 0)::bigint from pb.hand_payment h where h.kind = p_kind and p_id = case p_kind when 'invoice' then h.invoice_id when 'licence' then h.licence_id when 'order' then h.request_id end and app._pay_live(h) $$;
create function app._order_name(r pb.concierge_request) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select i.number || ' ' from pb.invoice i where i.request_id = r.id), '') || 'Order ' || coalesce((select left(title, 60) from pb.offer where id = r.offer_id), 'at the concierge') || ', ' || app._holder_name(r.cardholder_id) || ', ' || to_char(app._tor(r.created_at), 'FMMonth FMDD') $$;
-- an order whose hand payment was taken back is not paid: its invoice waits with it
create function app._order_unpaid(p_request uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.concierge_request where id = p_request and paid_from = 'hand' and status <> 'paid') $$;
-- one thing a payment can be for, locked until the payment is saved
create function app._pay_target(p_target text, out kind text, out id uuid, out name text, out currency text, out total bigint, out due bigint) language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.sent_invoice; l pb.licence_invoice; r pb.concierge_request;
begin
  kind := split_part(coalesce(p_target, ''), ':', 1);
  begin id := split_part(p_target, ':', 2)::uuid; exception when others then id := null; end;
  if kind = 'invoice' then
    select * into s from pb.sent_invoice x where x.id = _pay_target.id and x.status in ('open', 'paid') for update;
    name := s.number || ' ' || s.buyer_name; currency := s.currency; total := s.total_cents; due := case when s.status = 'open' then total - app._hand_paid(kind, s.id) else 0 end;
  elsif kind = 'licence' then
    select * into l from pb.licence_invoice x where x.id = _pay_target.id and x.status in ('open', 'paid') for update;
    name := l.number || ' ' || (select b.name from pb.business b where b.id = l.business_id); currency := l.token; total := round(l.amount * 100); due := case when l.status = 'open' then total - app._hand_paid(kind, l.id) else 0 end;
  elsif kind = 'order' then
    select * into r from pb.concierge_request x where x.id = _pay_target.id and x.status in ('quoted', 'expired', 'paid') and x.amount > 0 and not exists (select 1 from pb.invoice i where i.request_id = x.id and i.refunded_at is not null) for update;
    if r.id is not null then name := app._order_name(r); currency := r.token; total := round(r.amount * 100); due := case when r.status <> 'paid' then total - app._hand_paid(kind, r.id) else 0 end; end if;
  end if;
  if name is null then raise exception 'Choose an open invoice or order.' using errcode = '22023'; end if;
end $$;
create function app._typed_cents(p text) returns bigint language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin return round(nullif(btrim(p), '')::numeric * 100)::bigint; exception when others then raise exception 'Enter the amount, such as 113.00.' using errcode = '22023'; end $$;
create function app._money_say(p_cents bigint, p_cur text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$ select to_char(p_cents / 100.0, 'FM999,999,999,990.00') || ' ' || p_cur $$;
-- one payment cut into its parts. An empty amount takes what is due, in the order written, until the payment is used up. h is the payment that is being corrected
create function app._pay_parts(p_parts jsonb, p_total bigint, h pb.hand_payment) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare x record; t record; v_out jsonb := '[]'; v_last jsonb := '[]'; v_c bigint; v_left bigint; v_sum bigint := 0; v_before bigint := coalesce(h.before_cents, 0); v_cur text := h.currency; v_own text := h.kind || ':' || coalesce(h.invoice_id, h.licence_id, h.request_id); v_n int;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) = 0 then raise exception 'Choose what the payment is for.' using errcode = '22023'; end if;
  v_n := jsonb_array_length(p_parts);
  if v_n > 20 then raise exception 'One payment goes to up to 20 invoices or orders.' using errcode = '22023'; end if;
  if coalesce(p_total, 0) <= 0 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  -- always locked in the same order, so two people who split at once never wait for each other
  for x in select distinct e ->> 'target' target from jsonb_array_elements(p_parts) e order by 1 loop perform app._pay_target(x.target); end loop;
  v_left := p_total - coalesce((select sum(app._typed_cents(e ->> 'amount')) from jsonb_array_elements(p_parts) e), 0);
  for x in select e ->> 'target' target, app._typed_cents(e ->> 'amount') cents, n from jsonb_array_elements(p_parts) with ordinality q(e, n) order by n loop
    select * into t from app._pay_target(x.target);
    if x.target = v_own then t.due := t.total - app._hand_paid(t.kind, t.id) + h.cents; end if;
    if v_out @> jsonb_build_array(jsonb_build_object('target', x.target)) then raise exception '% stands there twice. Put it in one line.', t.name using errcode = '22023'; end if;
    v_cur := coalesce(v_cur, t.currency);
    if t.currency <> v_cur then raise exception '% is in %, and the payment is in %. One payment has one currency.', t.name, t.currency, v_cur using errcode = '22023'; end if;
    if t.due <= 0 then raise exception 'Nothing is due on %.', t.name using errcode = '22023'; end if;
    v_c := x.cents;
    if v_c is null then v_c := case when v_n = 1 then p_total else least(t.due, v_left) end; v_left := v_left - v_c; end if;
    if v_c <= 0 then raise exception 'Enter an amount above zero for %.', t.name using errcode = '22023'; end if;
    if v_c > t.due then raise exception 'Only % is still due on %.', app._money_say(t.due, v_cur), t.name using errcode = '22023'; end if;
    v_out := v_out || jsonb_build_object('target', x.target, 'kind', t.kind, 'id', t.id, 'name', t.name, 'currency', v_cur, 'due', t.due, 'cents', v_c, 'before', v_before);
    v_before := v_before + v_c; v_sum := v_sum + v_c;
  end loop;
  if v_sum <> p_total then raise exception 'The parts add up to %, and the payment is %. Change one of them.', app._money_say(v_sum, v_cur), app._money_say(p_total, v_cur) using errcode = '22023'; end if;
  return v_out;
end $$;
-- one transfer is recorded once: by its reference and the account it arrived in. Its own parts share the reference
create function app._pay_ref_new(p_ref text, p_account text, h pb.hand_payment) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if exists (select 1 from pb.hand_payment o where o.kind in ('invoice', 'licence', 'order') and lower(o.ref) = lower(p_ref) and (o.account = p_account or o.on_chain) and app._pay_live(o) and o.id is distinct from h.id and (h.group_id is null or o.group_id is distinct from h.group_id)) then
    raise exception 'A payment with that reference is recorded already. To use it for something else, move or split that one under Payments.' using errcode = '22023'; end if;
  if exists (select 1 from pb.payment y where lower(y.txid) = lower(p_ref) and y.status = 'confirmed') then raise exception 'That transfer was matched on the network by itself. It is counted already.' using errcode = '22023'; end if;
end $$;

-- an order follows its payments: paid, part paid, or waiting again
create function app._order_settle(p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v_paid bigint; v_total bigint; v_title text; v_until timestamptz := now() + make_interval(mins => app._setting_num('quote_minutes', 60)::int);
begin
  select * into r from pb.concierge_request where id = p_id for update; v_paid := app._hand_paid('order', p_id); v_total := round(r.amount * 100); v_title := coalesce((select title from pb.offer where id = r.offer_id), 'your order');
  if v_paid >= v_total and r.status in ('quoted', 'expired') then
    update pb.concierge_request set status = 'paid', paid_at = now(), paid_from = 'hand', expires_at = null where id = p_id;
    perform app._invoice_issue(p_id); perform app._referral_order(p_id);
    perform app._log('concierge_paid', 'A concierge order was paid', '/admin/concierge?on=' || p_id);
    perform app._cev(r.cardholder_id, 'concierge_paid', jsonb_build_object('offer', v_title), 'cgpaid:' || p_id);
  elsif v_paid < v_total and (r.status in ('quoted', 'expired') and (v_paid > 0 or r.expires_at is null) or r.status = 'paid' and r.paid_from = 'hand') then
    -- part of it is paid: the price holds until the rest is in. Nothing is paid: the price holds as long as a new one
    begin
      update pb.concierge_request set status = 'quoted', paid_at = null, paid_from = case when v_paid > 0 or exists (select 1 from pb.invoice where request_id = p_id) then 'hand' end, expires_at = case when v_paid = 0 then v_until end where id = p_id;
    exception when unique_violation then   -- another open quote got its exact crypto amount meanwhile
      update pb.concierge_request set status = 'quoted', paid_at = null, paid_from = 'hand', expires_at = case when v_paid = 0 then v_until end, pay_amount = amount + (floor(random() * 9000)::int + 1) / 1000000.0 where id = p_id;
    end;
    -- a commission on it is owed again when the order is paid
    update pb.referral_commission c set statement_id = null from pb.payout_statement s where c.request_id = p_id and c.status = 'owed' and s.id = c.statement_id and s.paid_on is null;
    perform app._todo('An order is not paid any more, and its partner already got the commission: take it off the next payout', '/admin/referrals?on=' || c.id, 'finance', 'commback:' || c.id) from pb.referral_commission c where c.request_id = p_id and c.status = 'paid';
  end if;
  perform app._bump('concierge');
end $$;
-- an order that was paid by hand, then not, and is closed in the end: its invoice is turned around in the books and its commission ends
create function app._order_dropped() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.invoice set refunded_at = now() where request_id = new.id and refunded_at is null;
  update pb.referral_commission set status = 'void', voided_at = now() where request_id = new.id and status = 'owed';
  return null;
end $$;
create trigger order_dropped after update of status on pb.concierge_request for each row when (new.status in ('expired', 'cancelled', 'declined') and old.status = 'quoted' and new.paid_from = 'hand') execute function app._order_dropped();
create function app._licence_settle(p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.licence_invoice; v_full boolean;
begin
  select * into l from pb.licence_invoice where id = p_id for update; v_full := app._hand_paid('licence', p_id) >= round(l.amount * 100);
  if v_full and l.status = 'open' then
    update pb.licence_invoice set status = 'paid', paid_at = now() where id = p_id;
    perform app._todo_close('licoverdue:' || p_id); perform app._log('licence_paid', 'A licence invoice was paid', '/admin/licensing?view=invoices&on=' || p_id); perform app._licence_mail(p_id, 'licence_paid');
  elsif not v_full and l.status = 'paid' and l.txid is null then update pb.licence_invoice set status = 'open', paid_at = null where id = p_id; end if;
  perform app._bump('licensing');
end $$;
create function app._pay_settle(p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_kind = 'invoice' then perform app._sent_invoice_settle(p_id); elsif p_kind = 'licence' then perform app._licence_settle(p_id); elsif p_kind = 'order' then perform app._order_settle(p_id); end if;
end $$;

-- ---------------------------------------------------------------- record it
-- the checks run when it is asked for and again when it is approved
create function app._payment_take_plan(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on date; v_ref text := btrim(coalesce(p ->> 'ref', '')); v_acc text := coalesce(p ->> 'paid_from', ''); v_why text := nullif(btrim(p ->> 'reason'), ''); v_total bigint := app._typed_cents(p ->> 'amount'); h pb.hand_payment; v_parts jsonb;
begin
  begin v_on := coalesce(nullif(p ->> 'paid_on', '')::date, app._today()); exception when others then raise exception 'Enter the day the payment came.' using errcode = '22023'; end;
  if v_on > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  if v_acc not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('payref:' || lower(v_ref), 0)); -- pressed twice, or typed by two people: the second one finds the first
  v_parts := app._pay_parts(p -> 'parts', v_total, h);
  if length(v_ref) not between 2 and 120 then raise exception 'Enter the reference of the payment, as your bank or wallet shows it.' using errcode = '22023'; end if;
  perform app._pay_ref_new(v_ref, v_acc, h);
  if v_why is null and exists (select 1 from jsonb_array_elements(v_parts) x where x ->> 'kind' <> 'invoice') then raise exception 'Say why it is recorded by hand.' using errcode = '22023'; end if;
  if length(v_why) not between 5 and 300 then raise exception 'Say why in a few words.' using errcode = '22023'; end if;
  return jsonb_build_object('on', v_on, 'ref', v_ref, 'account', v_acc, 'reason', v_why, 'total', v_total, 'currency', v_parts #>> '{0,currency}', 'parts', v_parts);
end $$;
create function app._pay_insert(p_staff uuid, x jsonb, p_cur text, p_account text, p_on date, p_ref text, p_why text, p_replaces uuid, p_group uuid, p_approval uuid, p_usd bigint) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := gen_random_uuid(); k text := x ->> 'kind'; i uuid := (x ->> 'id')::uuid;
begin
  insert into pb.hand_payment (id, kind, invoice_id, licence_id, request_id, cents, currency, account, paid_on, ref, journal_key, replaces, reason, usd_cents, approval_id, by_staff, group_id, before_cents)
  values (v_id, k, case k when 'invoice' then i end, case k when 'licence' then i end, case k when 'order' then i end, (x ->> 'cents')::bigint, p_cur, p_account, p_on, p_ref, 'paid:' || v_id, p_replaces, p_why, p_usd, p_approval, p_staff, p_group, (x ->> 'before')::bigint);
  return v_id;
end $$;
create function app._payment_take_apply(p_staff uuid, p jsonb, p_approval uuid, p_usd bigint) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare q jsonb := app._payment_take_plan(p); x jsonb; n bigint; v_group uuid; v_id uuid; v_first uuid;
begin
  if jsonb_array_length(q -> 'parts') > 1 then v_group := gen_random_uuid(); end if;
  for x, n in select e, o from jsonb_array_elements(q -> 'parts') with ordinality z(e, o) order by o loop
    v_id := app._pay_insert(p_staff, x, q ->> 'currency', q ->> 'account', (q ->> 'on')::date, q ->> 'ref', q ->> 'reason', null, v_group, p_approval, case when n = 1 then p_usd end);
    v_first := coalesce(v_first, v_id);
  end loop;
  perform app._pay_settle(e ->> 'kind', (e ->> 'id')::uuid) from jsonb_array_elements(q -> 'parts') e;
  perform app._todo_close(k || lower(y.txid)) from pb.payment y cross join unnest(array['paymismatch:', 'payunmatched:']) k where lower(y.txid) = lower(q ->> 'ref');
  perform app._todo_close(k || y.txid) from pb.payment y cross join unnest(array['paymismatch:', 'payunmatched:']) k where lower(y.txid) = lower(q ->> 'ref');
  perform app._audit_write('payment_recorded', 'hand_payment', v_first::text, jsonb_build_object('parts', jsonb_array_length(q -> 'parts'), 'cents', q -> 'total', 'currency', q -> 'currency', 'reason', q -> 'reason', 'approval', p_approval));
  perform app._bump('books');
  return jsonb_build_object('ok', true, 'id', v_first, 'say', case when jsonb_array_length(q -> 'parts') > 1 then 'Saved on ' || jsonb_array_length(q -> 'parts') || ' invoices and orders.'
    when (q #>> '{parts,0,cents}')::bigint = (q #>> '{parts,0,due}')::bigint then 'Saved. ' || (q #>> '{parts,0,name}') || ' is paid.' else 'Saved. ' || app._money_say((q #>> '{parts,0,due}')::bigint - (q #>> '{parts,0,cents}')::bigint, q ->> 'currency') || ' is still due.' end);
end $$;
create function app._payment_take(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_p jsonb := jsonb_build_object('amount', p ->> 'amount', 'paid_on', p ->> 'paid_on', 'paid_from', p ->> 'paid_from', 'ref', btrim(p ->> 'ref'), 'reason', p ->> 'reason',
    'parts', coalesce(p -> 'parts', jsonb_build_array(jsonb_build_object('target', p ->> 'target')))); q jsonb := app._payment_take_plan(v_p); v_usd bigint; v_why text; r jsonb;
begin
  if exists (select 1 from pb.card_approval where kind = 'payment_take' and decided_at is null and lower(payload ->> 'ref') = lower(q ->> 'ref') and payload ->> 'paid_from' = q ->> 'account') then raise exception 'That payment waits for a second Admin.' using errcode = '22023'; end if;
  v_usd := app._usd_today((q ->> 'total')::bigint, q ->> 'currency');
  v_why := app._second_admin(p_staff, v_usd, q ->> 'currency');
  if v_why is not null then
    -- what was agreed is what is saved: the amounts are fixed now
    v_p := v_p || jsonb_build_object('paid_on', q -> 'on', 'say', app._money_say((q ->> 'total')::bigint, q ->> 'currency'), 'why', v_why, 'parts', (select jsonb_agg(jsonb_build_object('target', e -> 'target', 'amount', to_char((e ->> 'cents')::bigint / 100.0, 'FM999999999990.00')) order by o) from jsonb_array_elements(q -> 'parts') with ordinality z(e, o)),
      'diff', (select jsonb_agg(jsonb_build_object('label', e ->> 'name', 'old', app._money_say((e ->> 'due')::bigint, q ->> 'currency') || ' due', 'new', case when e -> 'due' = e -> 'cents' then 'paid' else app._money_say((e ->> 'due')::bigint - (e ->> 'cents')::bigint, q ->> 'currency') || ' due' end) order by o) from jsonb_array_elements(q -> 'parts') with ordinality z(e, o)));
    r := app._approval(p_staff, 'payment_take', v_p, 'Payment recorded by hand, ' || app._money_say((q ->> 'total')::bigint, q ->> 'currency') || ', reference ' || left(q ->> 'ref', 60) || ', for ' || left((select string_agg(e ->> 'name', '; ') from jsonb_array_elements(q -> 'parts') e), 120) || coalesce(': ' || (q ->> 'reason'), ''));
    perform app._bump('books'); return r || jsonb_build_object('say', app._second_admin_say(v_why));
  end if;
  return app._payment_take_apply(p_staff, v_p, null, v_usd);
end $$;
-- the button on a sent invoice is the same thing with one part
create or replace function app._sent_invoice_pay(p_staff uuid, p jsonb) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._payment_take(p_staff, p || jsonb_build_object('target', 'invoice:' || (p ->> 'id'))) $$;

-- ---------------------------------------------------------------- correct it, move it, split it
drop function app._payment_fix_plan(jsonb) cascade;
create function app._payment_fix_plan(p jsonb, out h pb.hand_payment, out n pb.hand_payment, out v_undo boolean, out parts jsonb) language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_own text; v_ours boolean;
begin
  select * into h from pb.hand_payment where id = (p ->> 'id')::uuid for update;
  if h.id is null or h.reverses is not null then raise exception 'That payment was not found.' using errcode = 'P0002'; end if;
  if not app._pay_live(h) then raise exception 'That payment was corrected already. Correct the newest one.' using errcode = '22023'; end if;
  if h.on_chain then raise exception 'This payment was matched on the network by itself. It cannot be changed here.' using errcode = '22023'; end if;
  if not exists (select 1 from app.journal where source_key = h.journal_key) then raise exception 'This payment is not in the books yet. It is posted within a minute, once the rate of its day is known.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'reason', ''))) not between 5 and 300 then raise exception 'Say why in a few words.' using errcode = '22023'; end if;
  if coalesce(p ->> 'what', '') not in ('undo', 'change') then raise exception 'Choose what was wrong.' using errcode = '22023'; end if;
  v_undo := p ->> 'what' = 'undo'; n := h; v_ours := h.kind in ('invoice', 'licence', 'order');
  if v_undo then return; end if;
  begin n.paid_on := coalesce(nullif(p ->> 'paid_on', '')::date, h.paid_on); exception when others then raise exception 'Enter the day of the payment.' using errcode = '22023'; end;
  n.account := coalesce(nullif(p ->> 'paid_from', ''), h.account); n.ref := coalesce(nullif(btrim(p ->> 'ref'), ''), h.ref);
  if v_ours then n.cents := coalesce(app._typed_cents(p ->> 'amount'), h.cents); end if;
  if n.paid_on > app._today() then raise exception 'The payment date is in the future.' using errcode = '22023'; end if;
  if n.account not in ('1010', '1100') then raise exception 'Choose the bank account or the crypto wallet.' using errcode = '22023'; end if;
  if length(n.ref) not between (case when h.kind in ('commission', 'payout') then 4 else 2 end) and 120 then raise exception 'Enter the reference of the payment.' using errcode = '22023'; end if;
  if v_ours then
    if n.cents <= 0 then raise exception 'Enter an amount above zero. To take the payment off, choose that it did not happen.' using errcode = '22023'; end if;
    v_own := h.kind || ':' || coalesce(h.invoice_id, h.licence_id, h.request_id);
    parts := app._pay_parts(case when jsonb_typeof(p -> 'parts') = 'array' and jsonb_array_length(p -> 'parts') > 0 then p -> 'parts' else jsonb_build_array(jsonb_build_object('target', coalesce(nullif(p ->> 'target', ''), 'invoice:' || nullif(p ->> 'invoice', ''), v_own))) end, n.cents, h);
    if lower(n.ref) is distinct from lower(h.ref) or n.account <> h.account then perform app._pay_ref_new(n.ref, n.account, h); end if;
  end if;
  if (n.paid_on, n.account, n.cents) = (h.paid_on, h.account, h.cents) and n.ref is not distinct from h.ref and (not v_ours or jsonb_array_length(parts) = 1 and parts #>> '{0,target}' = v_own) then raise exception 'Nothing changes. Enter what is right.' using errcode = '22023'; end if;
end $$;
select pg_temp.patch_fn('app._payment_what(pb.hand_payment)'::regprocedure, $o$    when 'commission' then$o$, $n$    when 'licence' then (select l.number || ' ' || b.name from pb.licence_invoice l join pb.business b on b.id = l.business_id where l.id = h.licence_id) when 'order' then (select app._order_name(r) from pb.concierge_request r where r.id = h.request_id)
    when 'commission' then$n$);
create or replace function app._payment_fix_apply(p_staff uuid, p jsonb, p_approval uuid, p_usd bigint) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare f record; h pb.hand_payment; n pb.hand_payment; j app.journal; x jsonb; v_rev uuid := gen_random_uuid(); v_new uuid; v_group uuid; v_why text := btrim(p ->> 'reason'); v_noon timestamptz;
begin
  select * into f from app._payment_fix_plan(p); h := f.h; n := f.n;
  insert into pb.hand_payment (id, kind, bill_id, invoice_id, commission_id, statement_id, licence_id, request_id, cents, currency, account, paid_on, ref, journal_key, reverses, reason, usd_cents, approval_id, by_staff)
  values (v_rev, h.kind, h.bill_id, h.invoice_id, h.commission_id, h.statement_id, h.licence_id, h.request_id, h.cents, h.currency, h.account, h.paid_on, h.ref, 'payrev:' || v_rev, h.id, v_why, p_usd, p_approval, p_staff);
  -- the same lines the other way round, on the same day; a closed month sends it to the first open day by itself
  select * into j from app.journal where source_key = h.journal_key;
  perform app.ledger_post('payrev:' || v_rev, 'payment_correction', j.event_on, j.ref, 'Turns entry ' || j.id || ' around: ' || v_why,
    (select jsonb_agg(jsonb_build_object('a', l.account_code, 'party', l.party_id, 'cents', l.credit_cents - l.debit_cents)) from app.journal_line l where l.journal_id = j.id), p_staff);
  if not f.v_undo and f.parts is not null then
    v_group := coalesce(h.group_id, case when jsonb_array_length(f.parts) > 1 then gen_random_uuid() end);
    for x in select e from jsonb_array_elements(f.parts) with ordinality z(e, o) order by o loop v_new := app._pay_insert(p_staff, x, h.currency, n.account, n.paid_on, n.ref, v_why, h.id, v_group, p_approval, null); end loop;
  elsif not f.v_undo then
    v_new := gen_random_uuid();
    insert into pb.hand_payment (id, kind, bill_id, commission_id, statement_id, cents, currency, account, paid_on, ref, journal_key, replaces, reason, approval_id, by_staff)
    values (v_new, h.kind, h.bill_id, h.commission_id, h.statement_id, n.cents, h.currency, n.account, n.paid_on, n.ref, 'paid:' || v_new, h.id, v_why, p_approval, p_staff);
  end if;
  v_noon := (n.paid_on + time '12:00') at time zone 'America/Toronto';
  if h.kind = 'bill' then update pb.bill set paid_from = case when not f.v_undo then n.account end, paid_on = case when not f.v_undo then n.paid_on end where id = h.bill_id;
  elsif h.kind in ('invoice', 'licence', 'order') then
    -- what loses the payment first, then what gets it
    perform app._pay_settle(h.kind, coalesce(h.invoice_id, h.licence_id, h.request_id));
    perform app._pay_settle(e ->> 'kind', (e ->> 'id')::uuid) from jsonb_array_elements(coalesce(f.parts, '[]')) e where (e ->> 'id')::uuid is distinct from coalesce(h.invoice_id, h.licence_id, h.request_id);
  else
    if h.kind = 'payout' then update pb.payout_statement set cents = case when not f.v_undo then cents end, paid_on = case when not f.v_undo then n.paid_on end, paid_ref = case when not f.v_undo then n.ref end where id = h.statement_id; end if;
    update pb.referral_commission set status = case when f.v_undo then 'owed' else 'paid' end, paid_at = case when not f.v_undo then v_noon end, paid_ref = case when not f.v_undo then n.ref end, paid_by = case when not f.v_undo then p_staff end
     where (id = h.commission_id or statement_id = h.statement_id) and status = 'paid';
    -- its list was stopped: what is owed again goes on the next one
    if f.v_undo then update pb.referral_commission c set statement_id = null from pb.payout_statement s join pb.payout_run r on r.id = s.run_id where s.id = h.statement_id and c.statement_id = s.id and r.ended_at is not null; end if;
  end if;
  perform app._audit_write('payment_corrected', 'hand_payment', h.id::text, jsonb_build_object('reason', v_why, 'reversal', v_rev, 'new', v_new, 'parts', jsonb_array_length(f.parts), 'approval', p_approval));
  perform app._bump('books'); return v_rev;
end $$;
create or replace function app._payment_fix(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare f record; v_usd bigint; v_why text; r jsonb; q jsonb := jsonb_build_object('id', p ->> 'id', 'what', p ->> 'what', 'reason', btrim(p ->> 'reason'), 'paid_on', p ->> 'paid_on', 'paid_from', p ->> 'paid_from', 'ref', p ->> 'ref', 'amount', p ->> 'amount', 'invoice', p ->> 'invoice', 'target', p ->> 'target', 'parts', p -> 'parts');
begin
  select * into f from app._payment_fix_plan(q);
  if exists (select 1 from pb.card_approval where kind = 'payment_fix' and decided_at is null and payload ->> 'id' = p ->> 'id') then raise exception 'A correction of this payment waits for a second Admin.' using errcode = '22023'; end if;
  v_usd := app._usd_today(greatest((f.h).cents, (f.n).cents), (f.h).currency);
  v_why := app._second_admin(p_staff, v_usd, (f.h).currency);
  if v_why is not null then
    r := app._approval(p_staff, 'payment_fix', q || jsonb_build_object('diff', jsonb_build_array(jsonb_build_object('label', 'Payment', 'old', app._payment_line(f.h), 'new', case when f.v_undo then 'Did not happen'
        when f.parts is not null then app._money_say((f.n).cents, (f.h).currency) || ' on ' || to_char((f.n).paid_on, 'FMMonth FMDD, YYYY') || ', ' || case (f.n).account when '1010' then 'bank account' else 'crypto wallet' end || ', ' || coalesce((f.n).ref, '') || ': ' || (select string_agg(app._money_say((e ->> 'cents')::bigint, e ->> 'currency') || ' to ' || (e ->> 'name'), '; ' order by o) from jsonb_array_elements(f.parts) with ordinality z(e, o))
        else app._payment_line(f.n) end))), 'Payment corrected, ' || app._payment_what(f.h) || ': ' || btrim(p ->> 'reason'));
    perform app._bump('books'); return r || jsonb_build_object('say', app._second_admin_say(v_why));
  end if;
  perform app._payment_fix_apply(p_staff, q, null, v_usd);
  return jsonb_build_object('ok', true, 'say', case when f.v_undo then 'Taken off. The books have a reversing entry.' when jsonb_array_length(f.parts) > 1 then 'Split. The books have a reversing entry and a new one for each part.' else 'Corrected. The books have a reversing entry and a new one.' end);
end $$;
-- money that is typed in and waits for a second Admin: what it is for, and how much of it for one invoice or order
create function app._pay_waiting(p_target text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when count(*) > 0 then jsonb_build_object('cents', sum(round((e ->> 'amount')::numeric * 100))::bigint, 'approval', (array_agg(a.id order by a.created_at desc))[1]) end
    from pb.card_approval a cross join jsonb_array_elements(a.payload -> 'parts') e where a.kind = 'payment_take' and a.decided_at is null and e ->> 'target' = p_target $$;
select pg_temp.patch_fn('app._sent_invoices(uuid,jsonb)'::regprocedure, $o$'incoming', exists$o$, $n$'waiting', app._pay_waiting('invoice:' || i.id), 'incoming', exists$n$);
select pg_temp.patch_fn('app._sent_invoice_void(uuid,jsonb)'::regprocedure, $o$  if exists (select 1 from pb.payment where$o$, $n$  if app._pay_waiting('invoice:' || s.id) is not null then raise exception 'A payment for it waits for a second Admin. That is decided first, under Approvals.' using errcode = '22023'; end if;
  if exists (select 1 from pb.payment where$n$);
select pg_temp.patch_fn('app._hand_payments(uuid,jsonb)'::regprocedure, $o$    'rows', coalesce($o$, $n$    'open', coalesce((select jsonb_agg(jsonb_build_object('approval', a.id, 'parts', (select jsonb_agg(d ->> 'label' order by o) from jsonb_array_elements(a.payload -> 'diff') with ordinality z(d, o)), 'say', a.payload ->> 'say', 'ref', a.payload ->> 'ref', 'paid_on', a.payload ->> 'paid_on', 'account', a.payload ->> 'paid_from', 'reason', a.payload ->> 'reason', 'why', a.payload ->> 'why',
        'by', (select name from pb.staff where id = a.requested_by), 'at', a.created_at) order by a.created_at desc) from pb.card_approval a where a.kind = 'payment_take' and a.decided_at is null), '[]'),
    -- what a payment can be for today; a row names what it is on itself
    'targets', coalesce((select jsonb_agg(jsonb_build_object('target', x.t, 'name', x.name, 'currency', x.cur, 'due_cents', x.due - coalesce((app._pay_waiting(x.t) ->> 'cents')::bigint, 0)) order by x.at desc) from (
        select 'invoice:' || i.id t, i.number || ' ' || i.buyer_name name, i.currency cur, i.total_cents - app._hand_paid('invoice', i.id) due, i.issued_at at from pb.sent_invoice i where i.status = 'open'
        union all select 'licence:' || l.id, l.number || ' ' || b.name, l.token, round(l.amount * 100)::bigint - app._hand_paid('licence', l.id), l.issued_at from pb.licence_invoice l join pb.business b on b.id = l.business_id where l.status = 'open'
        union all select 'order:' || q.id, app._order_name(q), q.token, round(q.amount * 100)::bigint - app._hand_paid('order', q.id), q.quoted_at from pb.concierge_request q where (q.status = 'quoted' or q.status = 'expired' and q.quoted_at > now() - interval '60 days') and q.amount > 0 and not exists (select 1 from pb.invoice v where v.request_id = q.id and v.refunded_at is not null)) x where x.due > coalesce((app._pay_waiting(x.t) ->> 'cents')::bigint, 0)), '[]'),
    'rows', coalesce($n$);
select pg_temp.patch_fn('app._hand_payments(uuid,jsonb)'::regprocedure, $o$'invoice_id', h.invoice_id,$o$, $n$'invoice_id', h.invoice_id, 'target', h.kind || ':' || coalesce(h.invoice_id, h.licence_id, h.request_id), 'reason', h.reason, 'part', h.group_id is not null,$n$);

-- ---------------------------------------------------------------- the same payment everywhere else
-- a transfer on the network for an order somebody already recorded by hand
create function app._order_chain_rest(r pb.concierge_request, p_txid text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_paid bigint := app._hand_paid('order', r.id); v_left bigint := round(r.amount * 100) - v_paid; v_id uuid := gen_random_uuid();
begin
  if v_paid = 0 and not exists (select 1 from pb.invoice where request_id = r.id) then return; end if;
  if v_left > 0 then insert into pb.hand_payment (id, kind, request_id, cents, currency, account, paid_on, ref, on_chain, journal_key) values (v_id, 'order', r.id, v_left, r.token, '1100', app._today(), p_txid, true, 'paid:' || v_id); end if;
  update pb.concierge_request set paid_from = 'hand', expires_at = null where id = r.id;
  if v_paid > 0 then perform app._todo('An order was paid twice, in part by hand and in full on the network. Send the extra back', '/admin/concierge?on=' || r.id, 'finance', 'cgtwice:' || p_txid); end if;
end $$;
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$(r.status = 'paid' and (r.paid_from in ('balance', 'points', 'mixed')$o$, $n$(r.status = 'paid' and (r.paid_from in ('balance', 'points', 'mixed') or (r.paid_from = 'hand' and not exists (select 1 from pb.hand_payment h where h.request_id = r.id and lower(h.ref) = lower(p_txid) and app._pay_live(h)))$n$);
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$    update pb.concierge_request set status = 'paid', paid_at = now() where id = r.id;$o$, $n$    perform app._order_chain_rest(r, p_txid);
    update pb.concierge_request set status = 'paid', paid_at = now() where id = r.id;$n$);
-- a transfer with the wrong amount that an Admin already counted by hand is no problem any more
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$  elsif v_status = 'mismatch' then$o$, $n$  elsif v_status = 'mismatch' and r.status <> 'paid' and not exists (select 1 from pb.hand_payment h where lower(h.ref) = lower(p_txid) and app._pay_live(h)) then$n$);
select pg_temp.patch_fn('app._licence_seen(uuid,text,numeric,integer)'::regprocedure, $o$  if v_status = 'mismatch' then$o$, $n$  if v_status = 'confirmed' and app._hand_paid('licence', l.id) > 0 and l.txid is distinct from p_txid then
    perform app._todo('Licence invoice ' || l.number || ' was paid by hand and on the network. Send the extra back', '/admin/licensing?view=invoices&on=' || l.id, 'finance', 'lictwice:' || p_txid);
  end if;
  if v_status = 'mismatch' then$n$);
select pg_temp.patch_fn('app._invoice_issue(uuid)'::regprocedure, $o$case when r.paid_from in ('balance', 'points', 'mixed') then r.amount else$o$, $n$case when r.paid_from in ('balance', 'points', 'mixed', 'hand') then r.amount else$n$);
select pg_temp.patch_fn('app._op_concierge_pay(pb.cardholder,jsonb)'::regprocedure, $o$  if exists (select 1 from pb.payment where request_id = r.id) then$o$, $n$  if r.paid_from = 'hand' then raise exception 'Our team is booking a payment for this order. Write to support and we finish it with you.' using errcode = '22023'; end if;
  if exists (select 1 from pb.payment where request_id = r.id) then$n$);
select pg_temp.patch_fn('app.cg_cancel(uuid,uuid)'::regprocedure, $o$  if exists (select 1 from pb.payment y$o$, $n$  if exists (select 1 from pb.concierge_request q where q.id = p_request and q.cardholder_id = c.id and q.status = 'quoted' and q.paid_from = 'hand') then raise exception 'Part of this order is paid, so it cannot be cancelled here. Ask support.' using errcode = '22023'; end if;
  if exists (select 1 from pb.payment y$n$);
-- the price of an order that is part paid is no new price
select pg_temp.patch_fn('app._cg_quoted_bot()'::regprocedure, $o$  if c.telegram_user_id is null then return null; end if;$o$, $n$  if c.telegram_user_id is null or new.paid_from = 'hand' or new.expires_at is null then return null; end if;$n$);
select pg_temp.patch_fn('app._cg_json(pb.concierge_request,boolean)'::regprocedure, $o$'invoice_id', (select i.id from pb.invoice i where i.request_id = r.id)$o$, $n$'part_cents', case when r.status in ('quoted', 'expired') then app._hand_paid('order', r.id) else 0 end, 'invoice_id', (select i.id from pb.invoice i where i.request_id = r.id and not app._order_unpaid(r.id))$n$);
-- the exact crypto amount is the whole price: with a part paid the rest is agreed with the team
select pg_temp.patch_fn('app._cg_json(pb.concierge_request,boolean)'::regprocedure, $o$case when r.status = 'quoted' then r.address end$o$, $n$case when r.status = 'quoted' and r.expires_at is not null then r.address end$n$);
select pg_temp.patch_fn('app.ch_invoice(uuid,uuid)'::regprocedure, $o$i.cardholder_id = c.id$o$, $n$i.cardholder_id = c.id and not app._order_unpaid(i.request_id)$n$);
select pg_temp.patch_fn('app.biz_invoices(uuid)'::regprocedure, $o$where i.business_id = any (v)$o$, $n$where i.business_id = any (v) and not app._order_unpaid(i.request_id)$n$);
select pg_temp.patch_fn('app._money_admin(uuid,jsonb)'::regprocedure, $o$(select * from pb.invoice order by issued_at desc limit 300) i$o$, $n$(select * from pb.invoice x where not app._order_unpaid(x.request_id) order by issued_at desc limit 300) i$n$);
select pg_temp.patch_fn('app._dash_wins(timestamptz)'::regprocedure, $o$from pb.invoice i where i.cardholder_id = h.id$o$, $n$from pb.invoice i where i.cardholder_id = h.id and not app._order_unpaid(i.request_id)$n$);
select pg_temp.patch_fn('app.api_read(text,text,text,timestamptz)'::regprocedure, $o$from pb.invoice i where i.request_id = r.id$o$, $n$from pb.invoice i where i.request_id = r.id and not app._order_unpaid(r.id)$n$);
select pg_temp.patch_fn('app._concierge_admin(uuid,jsonb)'::regprocedure, $o$'paid_from', r.paid_from, 'refund_waiting'$o$, $n$'paid_from', r.paid_from, 'due_cents', case when r.status in ('quoted', 'expired') and r.amount > 0 and not exists (select 1 from pb.invoice i where i.request_id = r.id and i.refunded_at is not null) then round(r.amount * 100) - app._hand_paid('order', r.id) end, 'pay_waiting', app._pay_waiting('order:' || r.id), 'refund_waiting'$n$);
select pg_temp.patch_fn('app._concierge_admin(uuid,jsonb)'::regprocedure, $o$'status', p.status, 'fiat_value'$o$, $n$'status', case when p.status in ('mismatch', 'unmatched') and exists (select 1 from pb.hand_payment h where lower(h.ref) = lower(p.txid) and app._pay_live(h)) then 'recorded' else p.status end, 'fiat_value'$n$);
select pg_temp.patch_fn('app._licensees(uuid,jsonb)'::regprocedure, $o$'paid_at', i.paid_at, 'txid', i.txid$o$, $n$'paid_at', i.paid_at, 'pay_waiting', case when i.status = 'open' then app._pay_waiting('licence:' || i.id) end, 'part_cents', case when i.status = 'open' then app._hand_paid('licence', i.id) else 0 end, 'by_hand', i.status = 'paid' and i.txid is null, 'txid', i.txid$n$);
select pg_temp.patch_fn('app.biz_licence(uuid)'::regprocedure, $o$'address', case when i.status = 'open' then i.address end,$o$, $n$'part_cents', case when i.status = 'open' then app._hand_paid('licence', i.id) else 0 end, 'address', case when i.status = 'open' and app._hand_paid('licence', i.id) = 0 then i.address end,$n$);
-- what an email says is what is due, or what was paid
select pg_temp.patch_fn('app._licence_mail(uuid,text)'::regprocedure, $o$'amount', i.pay_amount || ' ' || i.token$o$, $n$'amount', case when i.status = 'paid' and i.txid is null then i.amount::text when i.status = 'open' and app._hand_paid('licence', i.id) > 0 then (i.amount - app._hand_paid('licence', i.id) / 100.0)::numeric(20, 2)::text else i.pay_amount::text end || ' ' || i.token$n$);
select pg_temp.patch_fn('app._licence_invoice_void(uuid,jsonb)'::regprocedure, $o$  update pb.licence_invoice set status = 'void'$o$, $n$  if app._pay_waiting('licence:' || (p ->> 'id')) is not null then raise exception 'A payment for it waits for a second Admin. That is decided first, under Approvals.' using errcode = '22023'; end if;
  if app._hand_paid('licence', (p ->> 'id')::uuid) > 0 then raise exception 'Part of it is paid. Move or take back that payment first, under Payments.' using errcode = '22023'; end if;
  update pb.licence_invoice set status = 'void'$n$);
-- a commission is paid out only while its order is paid
select pg_temp.patch_fn('app._payout_owed(date)'::regprocedure, $o$c.statement_id is null and$o$, $n$c.statement_id is null and not app._order_unpaid(c.request_id) and$n$);
select pg_temp.patch_fn('app._payout_run_make(uuid,jsonb)'::regprocedure, $o$c.status = 'owed' and c.statement_id is null and$o$, $n$c.status = 'owed' and c.statement_id is null and not app._order_unpaid(c.request_id) and$n$);
select pg_temp.patch_fn('app._referral_commission_paid(uuid,jsonb)'::regprocedure, $o$  v_why := (select app._second_admin($o$, $n$  if exists (select 1 from pb.referral_commission where id = (p ->> 'id')::bigint and app._order_unpaid(request_id)) then raise exception 'Its order is not paid any more.' using errcode = '22023'; end if;
  v_why := (select app._second_admin($n$);
select pg_temp.patch_fn('app._close_blocks(uuid)'::regprocedure, $o$q.cardholder_id = p_id and q.status = 'quoted') then 'a concierge payment on its way' end,$o$, $n$q.cardholder_id = p_id and q.status = 'quoted') then 'a concierge payment on its way' end,
    case when exists (select 1 from pb.concierge_request where cardholder_id = p_id and status = 'quoted' and paid_from = 'hand') then 'a concierge order that is part paid' end,$n$);
select pg_temp.patch_fn('app._delete_blockers(uuid)'::regprocedure, $o$    union all select 9, 'Our team still$o$, $n$    union all select 7, 'A concierge order is part paid.' where exists (select 1 from pb.concierge_request where cardholder_id = p_holder and status = 'quoted' and paid_from = 'hand')
    union all select 9, 'Our team still$n$);

-- ---------------------------------------------------------------- into the books
-- a licence fee counts when it is paid: on the network by its own entry, by hand by the entry of each payment
select pg_temp.patch_fn('app._ledger_waiting()'::regprocedure, $o$where l.status = 'paid' and l.paid_at is not null and$o$, $n$where l.status = 'paid' and l.paid_at is not null and (l.txid is not null or not exists (select 1 from pb.hand_payment h where h.licence_id = l.id)) and$n$);
select pg_temp.patch_fn('app._ledger_waiting()'::regprocedure, $o$(select app._tor(v.issued_at) from pb.sent_invoice v where v.id = h.invoice_id),$o$, $n$(select app._tor(v.issued_at) from pb.sent_invoice v where v.id = h.invoice_id), case when h.kind = 'licence' then h.paid_on when h.kind = 'order' then coalesce((select app._tor(v.issued_at) from pb.invoice v where v.request_id = h.request_id), h.paid_on) end,$n$);
-- the payment of a paid order waits for the entry of its invoice, which it clears
select pg_temp.patch_fn('app._ledger_waiting()'::regprocedure, $o$where h.reverses is null and h.journal_key like 'paid:%' and$o$, $n$where h.reverses is null and h.journal_key like 'paid:%' and not exists (select 1 from pb.invoice v where v.request_id = h.request_id and round(v.total * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'inv:' || v.id)) and$n$);
-- an order paid by hand is owed to us from its invoice on, like any invoice we send
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$      jsonb_build_object('a', '1100', 'cents', v_t), jsonb_build_object('a', '2100', 'cents', -v_x), jsonb_build_object('a', '4010', 'cents', -(v_t - v_x))));$o$, $n$      jsonb_build_object('a', case when r.paid_from = 'hand' then '1250' else '1100' end, 'cents', v_t), jsonb_build_object('a', '2100', 'cents', -v_x), jsonb_build_object('a', '4010', 'cents', -(v_t - v_x))));$n$);
-- the parts of one payment are worth together what the whole was worth, to the cent
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$v_x := app.ledger_base(v_h.cents, v_h.currency, v_h.paid_on);$o$, $n$v_x := app.ledger_base(v_h.before_cents + v_h.cents, v_h.currency, v_h.paid_on) - app.ledger_base(v_h.before_cents, v_h.currency, v_h.paid_on);$n$);
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$      select name into v_who from pb.referral_partner where id = v_party; v_due := '2000'; v_y := 1;
    else$o$, $n$      select name into v_who from pb.referral_partner where id = v_party; v_due := '2000'; v_y := 1;
    elsif v_h.kind = 'licence' then
      select * into l from pb.licence_invoice where id = v_h.licence_id; v_s.number := l.number; v_who := (select name from pb.business where id = l.business_id); v_due := '4200'; v_y := -1; v_t := v_x;
    elsif v_h.kind = 'order' then
      -- before its invoice a part counts at its own day. From the invoice on it clears its share, and the last part clears what is left
      select * into v from pb.invoice where request_id = v_h.request_id; select * into r from pb.concierge_request where id = v_h.request_id;
      v_s.number := v.number; v_who := 'a cardholder for an order'; v_due := '1250'; v_y := -1; v_t := v_x;
      if v.id is not null then
        v_t := app.ledger_base(round(v.total * 100)::bigint, v.token, app._tor(v.issued_at));
        if app._hand_paid('order', r.id) >= round(r.amount * 100) and not exists (select 1 from pb.hand_payment o where o.request_id = r.id and o.id <> v_h.id and app._pay_live(o) and not exists (select 1 from app.journal j where j.source_key = o.journal_key)) then
          v_t := v_t - coalesce((select sum(jl.credit_cents - jl.debit_cents) from pb.hand_payment o join app.journal j on j.source_key = o.journal_key join app.journal_line jl on jl.journal_id = j.id and jl.account_code = '1250' where o.request_id = r.id and o.id <> v_h.id and app._pay_live(o)), 0);
        else v_t := round(v_t::numeric * v_h.cents / round(v.total * 100))::bigint; end if;
      end if;
    else$n$);
select pg_temp.patch_fn('app._ledger_lines(text,text)'::regprocedure, $o$case v_h.kind when 'invoice' then 'Paid by '$o$, $n$case when v_h.kind in ('invoice', 'licence', 'order') then 'Paid by '$n$);
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid,jsonb)'::regprocedure, $o$  elsif a.kind = 'payment_fix' then$o$, $n$  elsif a.kind = 'payment_take' then perform app._payment_take_apply(a.requested_by, a.payload, a.id, null);
  elsif a.kind = 'account_merge' then perform app._merge_apply(a.requested_by, (a.payload ->> 'id')::uuid, a.id);
  elsif a.kind = 'payment_fix' then$n$);

-- ================================================================ 2. two accounts of one person become one
alter table pb.cardholder add column merged_into uuid references pb.cardholder (id) on delete set null; -- locks-ok: a new empty column
create index cardholder_merged on pb.cardholder (merged_into) where merged_into is not null; -- locks-ok: a partial index over a column that is empty in every row
comment on column pb.cardholder.merged_into is 'This account was joined to that one. Its closed money entries stay here and are read with the other account.';
-- a posting address is sealed for the account it was typed in, so the card keeps that account's number when it moves
alter table pb.card_shipment add column sealed_for uuid; -- locks-ok: a new empty column
-- the addresses of joined accounts: each still signs in, to the account that stayed
-- what came with an address is known, so it can go with it: the account it was (from_id), and that account's Telegram and passkeys
create table pb.cardholder_email (email citext primary key check (length(email) <= 254), cardholder_id uuid not null references pb.cardholder (id) on delete cascade, added_at timestamptz not null default now(), from_id uuid not null, telegram_user_id bigint);
alter table pb.passkey add column from_id uuid; -- locks-ok: a new empty column
create index cardholder_email_holder on pb.cardholder_email (cardholder_id);
create table pb.account_merge (
  id uuid primary key default gen_random_uuid(), keep_id uuid not null references pb.cardholder (id) on delete cascade, drop_id uuid not null references pb.cardholder (id) on delete cascade check (drop_id <> keep_id),
  status text not null default 'asked' check (status in ('asked', 'proven', 'waiting', 'done', 'stopped')), reason text not null check (length(reason) between 5 and 300), code_hash text, code_tries integer not null default 0, keep_ok_at timestamptz, drop_ok_at timestamptz,
  asked_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(), expires_at timestamptz not null default now() + interval '7 days', approval_id uuid references pb.card_approval (id),
  done_by uuid references pb.staff (id) on delete set null, done_at timestamptz, stopped_why text check (length(stopped_why) <= 200), moved jsonb,
  check ((status = 'done') = (done_at is not null)), check (status not in ('proven', 'waiting', 'done') or (keep_ok_at is not null and drop_ok_at is not null))
);
create unique index account_merge_keep on pb.account_merge (keep_id) where status in ('asked', 'proven', 'waiting');
create unique index account_merge_drop on pb.account_merge (drop_id) where status in ('asked', 'proven', 'waiting');
create index account_merge_keep_all on pb.account_merge (keep_id);
create index account_merge_drop_all on pb.account_merge (drop_id);
create index account_merge_asked_by on pb.account_merge (asked_by);
create index account_merge_done_by on pb.account_merge (done_by);
create index account_merge_approval on pb.account_merge (approval_id);

create function app._kept(p_id uuid) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select coalesce((select merged_into from pb.cardholder where id = p_id), p_id) $$;
create function app._holder_of_email(p_email citext) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select id from pb.cardholder where email = p_email), (select cardholder_id from pb.cardholder_email where email = p_email)) $$;
-- an address signs in to one account only
create function app._email_one_account() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.email is not null and exists (select 1 from pb.cardholder_email where email = new.email and cardholder_id <> new.id) then raise exception 'That address already signs in to another account.' using errcode = '22023'; end if;
  return new;
end $$;
create trigger email_one_account before insert or update of email on pb.cardholder for each row execute function app._email_one_account();

-- why an account cannot be joined now, in words the person may hear too
create function app._merge_blocks(p_id uuid) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_remove(array[
      case when c.status <> 'active' then 'it is closed' end,
      case when c.deletion_requested_at is not null or c.delete_due_at is not null then 'its deletion is asked for. The person can stop the deletion first' end,
      case when c.restricted_case is not null then 'it is restricted by a case' end,
      case when c.pause_until > now() then 'it is paused by the person. They can end the pause first' end,
      case when c.points_hold_reason is not null then 'its points are on hold' end,
      case when c.money_out_hold_until > now() then 'its money actions wait until ' || to_char(c.money_out_hold_until at time zone 'America/Toronto', 'FMMonth FMDD, FMHH12:MI am') || ', Toronto time, after a security change' end,
      (select case when count(*) = 1 then 'a card is frozen' else count(*) || ' cards are frozen' end || '. Unfreeze or end them first' from pb.card k where k.cardholder_id = c.id and k.status = 'frozen' having count(*) > 0),
      case when app._bal(c.id) < 0 then 'its balance is below zero' end,
      case when exists (select 1 from pb.cardholder_email_change e where e.cardholder_id = c.id and e.apply_at is not null and e.applied_at is null and e.cancelled_at is null) then 'its email address is changing' end,
      case when exists (select 1 from pb.leaderboard_prize z where z.cardholder_id = c.id and z.status not in ('paid', 'declined', 'refused', 'void')) then 'a leaderboard prize is not decided yet' end,
      case when exists (select 1 from pb.card_approval a where a.decided_at is null and a.kind <> 'account_merge' and app._approval_holder(a) = c.id) then 'a second Admin still decides about its money' end], null)
    || array(select 'it has ' || x from unnest(app._close_blocks(c.id)) x where x not like 'a balance of %')
    from pb.cardholder c where c.id = p_id $$;
create function app._merge_pair_blocks(p_keep uuid, p_drop uuid) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_remove(array[
      case when k.is_test <> d.is_test then 'One is a test account and the other is not.' end,
      case when k.telegram_user_id is not null and d.telegram_user_id is not null then 'Both have a Telegram account. The person disconnects one in Settings first.' end,
      case when exists (select 1 from pb.vault_unit where cardholder_id = k.id) and exists (select 1 from pb.vault_unit where cardholder_id = d.id) then 'Both hold a Vault number. One has to go back first.' end,
      -- a card issuer that keeps each balance itself cannot move a card from one person to another
      case when k.issuer_ref is not null and d.issuer_ref is not null and (select model from pb.reconciliation order by id desc limit 1) = 'prefunded' and exists (select 1 from pb.card where cardholder_id = d.id and status <> 'terminated')
        then 'The card issuer keeps a separate balance for each. The person ends the cards of the account that goes first, and makes new ones after.' end], null)
    from pb.cardholder k, pb.cardholder d where k.id = p_keep and d.id = p_drop $$;
create function app._merge_why(m pb.account_merge) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array(select 'The account that stays: ' || x || '.' from unnest(app._merge_blocks(m.keep_id)) x) || array(select 'The account that goes: ' || x || '.' from unnest(app._merge_blocks(m.drop_id)) x) || app._merge_pair_blocks(m.keep_id, m.drop_id) $$;
create function app._merge_side(p_id uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', c.id, 'name', app._holder_name(c.id), 'joined', c.created_at, 'tier', (app._tier(c.tier)).name, 'balance_cents', app._bal(c.id), 'points', app._pts_available(c.id), 'points_pending', app._pts_pending(c.id), 'email', c.email is not null, 'telegram', c.telegram_user_id is not null,
    'passkeys', (select count(*) from pb.passkey where cardholder_id = c.id), 'cards', (select count(*) from pb.card where cardholder_id = c.id and status <> 'terminated'), 'payments', (select count(*) from pb.card_tx where cardholder_id = c.id), 'topups', (select count(*) from pb.fund_deposit where cardholder_id = c.id),
    'orders', (select count(*) from pb.concierge_request where cardholder_id = c.id), 'friends', (select count(*) from pb.cardholder where referred_by = c.id)) from pb.cardholder c where c.id = p_id $$;
-- either side: money that stays where it is still opens to whoever signs in to the other account
create function app._merge_has_money(p_keep uuid, p_drop uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(bool_or(app._bal(c.id) <> 0 or app._pts_available(c.id) <> 0 or app._pts_pending(c.id) <> 0 or c.referral_owed_cents <> 0), false) from pb.cardholder c where c.id in (p_keep, p_drop) $$;
-- a request is over: a second Admin who was asked has nothing to decide any more
create function app._merge_over(p_id uuid, p_why text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ap uuid;
begin
  update pb.account_merge set status = 'stopped', code_hash = null, stopped_why = p_why where id = p_id returning approval_id into v_ap;
  update pb.card_approval set decided_at = now(), approved = false where id = v_ap and decided_at is null;
  perform app._todo_close('merge:' || p_id); perform app._todo_close('appr:' || v_ap);
end $$;
-- the open request of an account, or the last one that is done: for the page of the cardholder
create function app._merge_view(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid := nullif(p ->> 'id', '')::uuid; m pb.account_merge; c pb.cardholder;
begin
  select * into c from pb.cardholder where id = v;
  select * into m from pb.account_merge where v in (keep_id, drop_id) and status in ('asked', 'proven', 'waiting') and expires_at > now() order by created_at desc limit 1;
  return jsonb_build_object('into', c.merged_into, 'into_name', case when c.merged_into is not null then app._holder_name(c.merged_into) end,
    'joined', coalesce((select jsonb_agg(jsonb_build_object('id', x.drop_id, 'at', x.done_at, 'by', (select name from pb.staff where id = x.done_by), 'approver', (select (select name from pb.staff where id = a.decided_by) from pb.card_approval a where a.id = x.approval_id), 'moved', x.moved) order by x.done_at desc) from pb.account_merge x where x.keep_id = v and x.status = 'done'), '[]'),
    'emails', coalesce((select jsonb_agg(regexp_replace(e.email::text, '^(.).*(@.*)$', '\1***\2') order by e.added_at) from pb.cardholder_email e where e.cardholder_id = v), '[]'),
    'open', case when m.id is not null then jsonb_build_object('id', m.id, 'status', m.status, 'reason', m.reason, 'keep', app._merge_side(m.keep_id), 'drop', app._merge_side(m.drop_id), 'keep_ok', m.keep_ok_at, 'drop_ok', m.drop_ok_at, 'expires_at', m.expires_at, 'by', (select name from pb.staff where id = m.asked_by),
      'why', to_jsonb(app._merge_why(m)), 'money', app._merge_has_money(m.keep_id, m.drop_id)) end);
end $$;
create function app._merge_ask(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_keep uuid := nullif(p ->> 'id', '')::uuid; v_drop uuid; q text := lower(btrim(coalesce(p ->> 'other', ''))); r record; m pb.account_merge; v_why text[];
begin
  select id into v_drop from pb.cardholder where id <> v_keep and status = 'active' and (id = app._holder_of_email(q::citext) or lower(telegram_username) = ltrim(q, '@') or referral_code = q or id::text = q) order by (id = app._holder_of_email(q::citext)) desc nulls last, last_sign_in_at desc nulls last limit 1;
  if v_drop is null then raise exception 'No other open account has that email, Telegram name or number.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p ->> 'reason', ''))) not between 5 and 300 then raise exception 'Say how you know that both belong to one person.' using errcode = '22023'; end if;
  for r in select x.id, x.approval_id from pb.account_merge x where x.status in ('asked', 'proven', 'waiting') and x.expires_at <= now() and (x.keep_id in (v_keep, v_drop) or x.drop_id in (v_keep, v_drop)) loop
    perform 1 from pb.card_approval where id = r.approval_id for update;
    if exists (select 1 from pb.account_merge where id = r.id and status in ('asked', 'proven', 'waiting')) then perform app._merge_over(r.id, 'Seven days are over.'); end if;
  end loop;
  perform 1 from pb.cardholder where id in (v_keep, v_drop) order by id for update;
  if exists (select 1 from pb.account_merge where status in ('asked', 'proven', 'waiting') and (keep_id in (v_keep, v_drop) or drop_id in (v_keep, v_drop))) then raise exception 'One of them is already being joined. Finish or stop that first.' using errcode = '22023'; end if;
  m.keep_id := v_keep; m.drop_id := v_drop; v_why := app._merge_why(m);
  if cardinality(v_why) > 0 then raise exception 'They cannot be joined now. %', array_to_string(v_why, ' ') using errcode = '22023'; end if;
  insert into pb.account_merge (keep_id, drop_id, reason, asked_by) values (v_keep, v_drop, btrim(p ->> 'reason'), p_staff) returning * into m;
  perform app._cev(x.me, 'account_merge_ask', jsonb_build_object('other', app._holder_name(x.other)), 'mergeask:' || m.id || ':' || x.me) from (values (v_keep, v_drop), (v_drop, v_keep)) x(me, other);
  perform app._audit_write('cardholder_merge_asked', 'cardholder', v_keep::text, jsonb_build_object('other', v_drop));
  perform app._bump('support'); return jsonb_build_object('ok', true, 'id', m.id, 'say', 'Asked. The person now confirms it from both accounts, on the Security page.');
end $$;
create function app._merge_stop(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m pb.account_merge;
begin
  select * into m from pb.account_merge where id = nullif(p ->> 'id', '')::uuid for update;
  if m.status = 'waiting' then raise exception 'A second Admin is deciding about it. Decline it under Approvals.' using errcode = '22023'; end if;
  if m.id is null or m.status not in ('asked', 'proven') then raise exception 'That request is finished.' using errcode = '22023'; end if;
  perform app._merge_over(m.id, 'Stopped by the team.'); perform app._bump('support', 'holder:' || m.keep_id, 'holder:' || m.drop_id); return jsonb_build_object('ok', true);
end $$;

-- the person proves both sides: signed in to each, with the PIN, the password or a fresh sign-in. The first side gets a code that the second side has to type, so one person holds both
create function app._merge_mine(c pb.cardholder) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', m.id, 'other', app._holder_name(case when m.keep_id = c.id then m.drop_id else m.keep_id end), 'stays', m.keep_id = c.id, 'mine', case when m.keep_id = c.id then m.keep_ok_at else m.drop_ok_at end is not null,
      'theirs', case when m.keep_id = c.id then m.drop_ok_at else m.keep_ok_at end is not null, 'until', m.expires_at)
    from pb.account_merge m where c.id in (m.keep_id, m.drop_id) and m.status in ('asked', 'proven', 'waiting') and m.expires_at > now() order by m.created_at desc limit 1 $$;
create function app.ch_merge_confirm(p_sid uuid, p_id uuid, p_code text default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); m pb.account_merge; v_theirs boolean; v_code text; v_why text[];
begin
  if not app._rate('chmerge:' || c.id, 20, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  select * into m from pb.account_merge where id = p_id and c.id in (keep_id, drop_id) and status = 'asked' and expires_at > now() for update;
  if m.id is null then raise exception 'There is nothing to confirm any more. Ask support.' using errcode = '22023'; end if;
  perform app._need_proof(p_sid, c);
  v_theirs := case when m.keep_id = c.id then m.drop_ok_at else m.keep_ok_at end is not null;
  if not v_theirs then
    v_code := lpad((('x' || encode(public.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
    update pb.account_merge set code_hash = encode(public.digest(m.id || ':' || v_code, 'sha256'), 'hex'), code_tries = 0, keep_ok_at = case when keep_id = c.id then now() end, drop_ok_at = case when drop_id = c.id then now() end where id = m.id;
    perform app._audit_write('cardholder_merge_first_proof', 'cardholder', c.id::text, '{}');
    return jsonb_build_object('ok', true, 'code', v_code, 'say', 'This side is confirmed. Now sign in to the other account, open Security there and type this code. Tell it to nobody, also not to our team.');
  end if;
  if encode(public.digest(m.id || ':' || regexp_replace(coalesce(p_code, ''), '\D', '', 'g'), 'sha256'), 'hex') is distinct from m.code_hash then
    update pb.account_merge set code_tries = code_tries + 1, status = case when code_tries >= 4 then 'stopped' else status end, stopped_why = case when code_tries >= 4 then 'A wrong code was typed five times.' end where id = m.id returning * into m;
    return jsonb_build_object('ok', false, 'error', case when m.status = 'stopped' then 'That was the fifth wrong code, so this is stopped for your safety. Ask support to start again.' else 'That is not the code the other account shows.' end);
  end if;
  v_why := app._merge_why(m);
  if cardinality(v_why) > 0 then raise exception 'They cannot be joined now. %', array_to_string(v_why, ' ') using errcode = '22023'; end if;
  update pb.account_merge set status = 'proven', code_hash = null, keep_ok_at = coalesce(keep_ok_at, now()), drop_ok_at = coalesce(drop_ok_at, now()), expires_at = now() + interval '7 days' where id = m.id;
  perform app._todo('Two accounts of one person are confirmed: join them', '/staff/cardholders/' || m.keep_id || '?tab=actions', 'support', 'merge:' || m.id);
  perform app._audit_write('cardholder_merge_proven', 'cardholder', m.keep_id::text, jsonb_build_object('other', m.drop_id));
  perform app._bump('support', 'holder:' || m.keep_id, 'holder:' || m.drop_id);
  return jsonb_build_object('ok', true, 'say', 'Both accounts are confirmed. Our team joins them now and writes to you when it is done.');
end $$;
create function app.ch_merge_refuse(p_sid uuid, p_id uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); m pb.account_merge;
begin
  -- the approval first, like the Admin who decides it: the two never wait for each other
  perform 1 from pb.card_approval where id = (select approval_id from pb.account_merge where id = p_id and c.id in (keep_id, drop_id)) for update;
  select * into m from pb.account_merge where id = p_id and c.id in (keep_id, drop_id) and status in ('asked', 'proven', 'waiting') for update;
  if m.id is null then raise exception 'There is nothing to stop any more. Ask support.' using errcode = '22023'; end if;
  perform app._merge_over(m.id, 'The person said no.');
  perform app._alert('account_merge_refused', 'normal', 'A cardholder said no to joining two accounts', app._holder_name(c.id) || ' says the other account is not theirs. Check who asked for it.', '/staff/cardholders/' || c.id || '?tab=actions', 'mergeno:' || m.id);
  perform app._audit_write('cardholder_merge_refused', 'cardholder', c.id::text, '{}');
  perform app._bump('support', 'cards', 'holder:' || m.keep_id, 'holder:' || m.drop_id);
  return jsonb_build_object('ok', true, 'say', 'Stopped. Nothing changed and our team is told.');
end $$;
-- what goes with one of these addresses, and what signs in after that
create function app._email_ways(c pb.cardholder, e pb.cardholder_email) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('email', e.email, 'passkeys', count(*) filter (where k.from_id = e.from_id), 'telegram', coalesce(c.telegram_user_id = e.telegram_user_id, false),
    'left', jsonb_build_object('email', c.email, 'passkeys', count(*) filter (where k.from_id is distinct from e.from_id), 'telegram', c.telegram_user_id is not null and c.telegram_user_id is distinct from e.telegram_user_id))
    from pb.passkey k where k.cardholder_id = c.id $$;
-- an address that came with a joined account signs in no more, and neither do the passkeys and the Telegram of that account: with the same proof as a change of the main address. Its links stop, every other sign-in ends, money actions wait
create function app.ch_email_remove(p_sid uuid, p_email text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); e pb.cardholder_email; w jsonb; v_h int := app._setting_num('account_change_hold_hours', 24)::int;
begin
  if not app._rate('chemailx:' || c.id, 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  select * into c from pb.cardholder where id = c.id for update;
  select * into e from pb.cardholder_email x where x.cardholder_id = c.id and x.email = btrim(p_email)::citext for update;
  if e.email is null then raise exception 'That address does not sign in to this account any more.' using errcode = '22023'; end if;
  perform app._need_proof(p_sid, c);
  w := app._email_ways(c, e);
  if w #>> '{left,email}' is null and not (w #>> '{left,telegram}')::boolean and w #>> '{left,passkeys}' = '0' then raise exception 'Nothing else signs you in. Add another way first.' using errcode = '22023'; end if;
  delete from pb.cardholder_email where email = e.email and cardholder_id = c.id;
  delete from pb.cardholder_login where cardholder_id = c.id and email = e.email and used_at is null;
  delete from pb.passkey where cardholder_id = c.id and from_id = e.from_id;
  if (w ->> 'telegram')::boolean then
    delete from pb.cardholder_tg_token where cardholder_id = c.id and used_at is null; delete from pb.tg_web_login where cardholder_id = c.id and used_at is null;
    update pb.cardholder set telegram_user_id = null, telegram_username = null where id = c.id;
  end if;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null and id <> p_sid;
  update pb.cardholder set money_out_hold_until = greatest(coalesce(money_out_hold_until, now()), now() + make_interval(hours => v_h)) where id = c.id;
  perform app._audit_write('cardholder_email_removed', 'cardholder', c.id::text, jsonb_build_object('passkeys', w -> 'passkeys', 'telegram', w -> 'telegram'));
  perform app._bump('support', 'holder:' || c.id);
  return w || jsonb_build_object('ok', true, 'hours', v_h);
end $$;
select pg_temp.patch_fn('app._op_security(pb.cardholder,jsonb)'::regprocedure, $o$jsonb_build_object('pin_set',$o$, $n$jsonb_build_object('merge', app._merge_mine(c), 'more_emails', coalesce((select jsonb_agg(app._email_ways(c, e) order by e.added_at) from pb.cardholder_email e where e.cardholder_id = c.id), '[]'), 'pin_set',$n$);

create function app._merge_do(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m pb.account_merge; v_why text[]; r jsonb;
begin
  select * into m from pb.account_merge where id = nullif(p ->> 'id', '')::uuid for update;
  if m.status = 'waiting' then raise exception 'This waits for a second Admin.' using errcode = '22023'; end if;
  if m.status = 'asked' then raise exception 'The person has not confirmed both accounts yet.' using errcode = '22023'; end if;
  if m.id is null or m.status <> 'proven' then raise exception 'That request is finished.' using errcode = '22023'; end if;
  if m.expires_at <= now() then raise exception 'The confirmation is older than seven days. Ask again.' using errcode = '22023'; end if;
  v_why := app._merge_why(m);
  if cardinality(v_why) > 0 then raise exception 'They cannot be joined now. %', array_to_string(v_why, ' ') using errcode = '22023'; end if;
  if app._merge_has_money(m.keep_id, m.drop_id) then
    r := app._approval(p_staff, 'account_merge', jsonb_build_object('id', m.id, 'holder', m.keep_id, 'diff', jsonb_build_array(
        jsonb_build_object('label', 'Balance', 'old', app._usd(app._bal(m.keep_id)) || ' and ' || app._usd(app._bal(m.drop_id)), 'new', app._usd(app._bal(m.keep_id) + app._bal(m.drop_id))),
        jsonb_build_object('label', 'Points', 'old', app._pts_available(m.keep_id) + app._pts_pending(m.keep_id) || ' and ' || app._pts_available(m.drop_id) + app._pts_pending(m.drop_id), 'new', (app._pts_available(m.keep_id) + app._pts_pending(m.keep_id) + app._pts_available(m.drop_id) + app._pts_pending(m.drop_id))::text))),
      'Join two accounts of one person: ' || app._holder_name(m.drop_id) || ' goes into ' || app._holder_name(m.keep_id) || '. ' || m.reason);
    update pb.account_merge set status = 'waiting', approval_id = (r ->> 'approval')::uuid where id = m.id;
    perform app._bump('support'); return r || jsonb_build_object('say', 'One of them holds money or points, so a second Admin approves it first.');
  end if;
  perform app._merge_apply(p_staff, m.id, null);
  return jsonb_build_object('ok', true, 'say', 'Joined. Both addresses get an email.');
end $$;
create function app._merge_apply(p_staff uuid, p_id uuid, p_approval uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare m pb.account_merge; k pb.cardholder; d pb.cardholder; v_why text[]; v_bal bigint; v_moves bigint; v_pts bigint; v_points bigint; t text; v_ref boolean; v_vars jsonb; v_kname text; v_dname text; v_cards bigint; v_up boolean; v_own uuid[];
begin
  select * into m from pb.account_merge where id = p_id for update;
  if m.id is null or m.status not in ('proven', 'waiting') then raise exception 'That request is finished.' using errcode = '22023'; end if;
  if m.expires_at <= now() then raise exception 'The person confirmed it more than seven days ago. Decline this and ask the person again.' using errcode = '22023'; end if;
  perform 1 from pb.cardholder where id in (m.keep_id, m.drop_id) order by id for update;
  perform app._money_lock(x) from (select unnest(array[m.keep_id, m.drop_id]) x order by 1) q;
  if p_approval is null and app._merge_has_money(m.keep_id, m.drop_id) then raise exception 'Money or points came in meanwhile. Press it again: a second Admin approves it.' using errcode = '22023'; end if;
  v_why := app._merge_why(m);
  if cardinality(v_why) > 0 then raise exception 'They cannot be joined now. %', array_to_string(v_why, ' ') using errcode = '22023'; end if;
  select * into k from pb.cardholder where id = m.keep_id; select * into d from pb.cardholder where id = m.drop_id;
  v_kname := app._holder_name(k.id); v_dname := app._holder_name(d.id); v_bal := app._bal(d.id); v_points := app._pts_available(d.id) + app._pts_pending(d.id); v_ref := k.issuer_ref is null and d.issuer_ref is not null;
  v_own := array(select id from pb.card where cardholder_id = k.id);
  select count(*) into v_cards from pb.card where cardholder_id = d.id and status <> 'terminated';
  perform set_config('app.joining', '1', true);   -- no message about a friend who joined: nobody did
  -- from here on the guards of the points and the reviews know that this is a join, and every later entry for the old account lands on the one that stays
  update pb.cardholder set merged_into = k.id, status = 'closed' where id = d.id;
  update pb.cardholder set merged_into = k.id where merged_into = d.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = d.id and revoked_at is null;

  -- the money: one entry with two sides, in the card ledger
  if v_bal <> 0 then
    perform app._post('merge:' || m.id, 'account_merge', k.id, 'account_merge', m.id::text, 'Balance of your other account', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', d.id, 'c', -v_bal), jsonb_build_object('k', 'holder', 'h', k.id, 'c', v_bal)), p_staff);
    if not v_ref then   -- with one person at the issuer the balance is there already
      perform app._icmd('debit:merge:' || m.id, 'debit', d.id, null, jsonb_build_object('cents', v_bal, 'memo', 'Accounts joined')); perform app._icmd('credit:merge:' || m.id, 'credit', k.id, null, jsonb_build_object('cents', v_bal, 'memo', 'Accounts joined'));
    end if;
  end if;
  -- the inbox: one support conversation, done only when both were, and what the team linked or ruled out points to the account that stays
  update pb.inbox_state s set taken_by = coalesce(s.taken_by, o.taken_by), done_at = case when exists (select 1 from pb.support_message where cardholder_id = d.id) then nullif(least(s.done_at, coalesce(o.done_at, '-infinity')), '-infinity') else s.done_at end
    from (select (select x.taken_by from pb.inbox_state x where x.conv = 'support:' || d.id) taken_by, (select x.done_at from pb.inbox_state x where x.conv = 'support:' || d.id) done_at) o where s.conv = 'support:' || k.id;
  update pb.inbox_state s set conv = 'support:' || k.id, done_at = case when exists (select 1 from pb.support_message where cardholder_id = k.id) then null else s.done_at end
   where s.conv = 'support:' || d.id and not exists (select 1 from pb.inbox_state x where x.conv = 'support:' || k.id);
  delete from pb.inbox_state where conv = 'support:' || d.id;
  update pb.inbox_state s set link_to = n.l, not_them = nullif(n.t, n.l)
    from (select conv, case when link_to = d.id then k.id else link_to end l, case when not_them = d.id then k.id else not_them end t from pb.inbox_state where link_to = d.id or not_them = d.id) n where n.conv = s.conv;
  if exists (select 1 from pb.todo where dedupe = 'support:' || d.id and done_at is null) then
    perform app._todo_close('support:' || d.id); perform app._todo('Reply to a cardholder', '/staff/cardholders/' || k.id, 'support', 'support:' || k.id);
  end if;
  update pb.passkey set from_id = d.id where cardholder_id = d.id and from_id is null;
  foreach t in array array['card', 'card_case', 'card_pass', 'card_tx', 'card_mail', 'concierge_request', 'dispute', 'dispute_evidence', 'fund_quote', 'holder_note', 'holder_notice', 'invoice', 'passkey', 'redemption', 'review', 'support_message', 'support_photo', 'threeds', 'tier_change', 'step_up'] loop
    execute format('update pb.%I set cardholder_id = $1 where cardholder_id = $2', t) using k.id, d.id;
  end loop;
  update pb.concierge_ask set asked_by = k.id where asked_by = d.id;
  update pb.card_shipment s set sealed_for = d.id from pb.card x where x.id = s.card_id and x.cardholder_id = k.id and s.sealed_for is null and s.address_enc is not null and not x.id = any (v_own);
  if v_ref then update pb.issuer_cmd set cardholder_id = k.id where cardholder_id = d.id and status = 'queued'; end if;
  -- the points: each lot with its own day, then what was used of them. A gift both accounts got stays as points, its mark only once
  update pb.points_lot l set gift_key = null where l.cardholder_id = d.id and l.gift_key is not null and exists (select 1 from pb.points_lot o where o.cardholder_id = k.id and o.gift_key = l.gift_key);
  update pb.points_lot set cardholder_id = k.id where cardholder_id = d.id;
  select coalesce(sum(delta), 0) into v_moves from pb.points_move where cardholder_id = d.id;
  if v_moves <> 0 then insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, by_staff, note) values (d.id, -v_moves, 'merge', 'account_merge', m.id::text, p_staff, 'Accounts joined'), (k.id, v_moves, 'merge', 'account_merge', m.id::text, p_staff, 'Accounts joined'); end if;
  -- where both have a row, the one of the account that stays is right
  update pb.fund_deposit x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.fund_deposit o where o.cardholder_id = k.id and o.asset_id = x.asset_id and o.tx_hash = x.tx_hash and o.output_index is not distinct from x.output_index);
  update pb.deposit_address x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.deposit_address o where o.cardholder_id = k.id and o.asset_id = x.asset_id);
  update pb.business_member x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.business_member o where o.cardholder_id = k.id and o.business_id = x.business_id);
  update pb.broadcast_send x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.broadcast_send o where o.cardholder_id = k.id and o.broadcast_id = x.broadcast_id);
  update pb.holder_signal x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.holder_signal o where o.cardholder_id = k.id and o.kind = x.kind and o.value_hash = x.value_hash);
  update pb.sub_allow x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.sub_allow o where o.cardholder_id = k.id and o.merchant_id = x.merchant_id);
  update pb.notify_pref x set cardholder_id = k.id where x.cardholder_id = d.id and not x.enabled and not exists (select 1 from pb.notify_pref o where o.cardholder_id = k.id and o.topic = x.topic and o.channel = x.channel);
  update pb.leaderboard_prize x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.leaderboard_prize o where o.cardholder_id = k.id and o.month = x.month);
  update pb.vault_waitlist x set cardholder_id = k.id where x.cardholder_id = d.id and not exists (select 1 from pb.vault_waitlist o where o.cardholder_id = k.id);
  update pb.vault_unit set cardholder_id = k.id where cardholder_id = d.id;
  foreach t in array array['business_member', 'sub_allow', 'notify_pref', 'notify_setting', 'vault_waitlist', 'card_snapshot', 'recovery_code', 'cardholder_login', 'cardholder_tg_token', 'tg_web_login', 'web_confirm', 'pin_reset', 'bot_nonce', 'cardholder_email_change', 'native_push', 'push_subscription'] loop
    execute format('delete from pb.%I where cardholder_id = $1', t) using d.id;
  end loop;
  delete from pb.card_snapshot where cardholder_id = k.id;
  -- friends and their pay. A pair that invited itself stays as it was paid
  update pb.referral_earning set referrer_id = k.id where referrer_id = d.id and referred_id <> k.id;
  update pb.referral_earning set referred_id = k.id where referred_id = d.id and referrer_id <> k.id;
  update pb.cardholder set referred_by = k.id where referred_by = d.id and id <> k.id;

  -- the account that goes lets go of its names, then the one that stays takes them
  update pb.cardholder set email = null, telegram_user_id = null, telegram_username = null, password_hash = null, password_set_at = null, pin_hash = null, pin_set_at = null, leaderboard_on = false, leaderboard_name = null, referred_by = null, referral_owed_cents = 0, issuer_ref = case when v_ref then null else issuer_ref end where id = d.id;
  select rank > (select rank from app._tier(k.tier)) into v_up from app._tier(d.tier);
  update pb.cardholder set email = coalesce(k.email, d.email), telegram_user_id = coalesce(k.telegram_user_id, d.telegram_user_id), telegram_username = coalesce(k.telegram_username, d.telegram_username),
      password_hash = case when k.email is null then d.password_hash else k.password_hash end, password_set_at = case when k.email is null then d.password_set_at else k.password_set_at end, pin_hash = coalesce(k.pin_hash, d.pin_hash), pin_set_at = case when k.pin_hash is null then d.pin_set_at else k.pin_set_at end,
      issuer_ref = coalesce(k.issuer_ref, d.issuer_ref), created_at = least(k.created_at, d.created_at), last_sign_in_at = greatest(k.last_sign_in_at, d.last_sign_in_at), last_spend_at = greatest(k.last_spend_at, d.last_spend_at),
      referred_by = nullif(case when k.referred_by = d.id then d.referred_by else coalesce(k.referred_by, d.referred_by) end, k.id), referral_active_at = coalesce(least(k.referral_active_at, d.referral_active_at), k.referral_active_at, d.referral_active_at), referral_owed_cents = k.referral_owed_cents + d.referral_owed_cents, referral_partner_id = coalesce(k.referral_partner_id, d.referral_partner_id),
      leaderboard_name = coalesce(k.leaderboard_name, d.leaderboard_name), leaderboard_on = k.leaderboard_on or d.leaderboard_on, person_only = k.person_only or d.person_only, recovered_at = null,
      tier = case when v_up then d.tier else k.tier end, tier_source = case when v_up then d.tier_source else k.tier_source end, tier_since = case when v_up then d.tier_since else k.tier_since end, tier_paid_until = case when v_up then d.tier_paid_until else k.tier_paid_until end, tier_grace_until = case when v_up then d.tier_grace_until else k.tier_grace_until end
   where id = k.id;
  update pb.cardholder_email set cardholder_id = k.id where cardholder_id = d.id;
  if k.email is not null and d.email is not null then
    insert into pb.cardholder_email (email, cardholder_id, from_id, telegram_user_id) values (d.email, k.id, d.id, case when not exists (select 1 from pb.cardholder_email e where e.cardholder_id = k.id and e.telegram_user_id = d.telegram_user_id) then d.telegram_user_id end);
  end if;

  update pb.account_merge set status = 'done', done_at = now(), done_by = p_staff, approval_id = p_approval, moved = jsonb_build_object('balance_cents', v_bal, 'points', v_points, 'cards', v_cards) where id = m.id;
  perform app._todo_close('merge:' || m.id);
  perform app._audit_write('cardholder_merged', 'cardholder', k.id::text, jsonb_build_object('closed', d.id, 'balance_cents', v_bal, 'points', v_points, 'cards', v_cards, 'approval', p_approval));
  v_vars := jsonb_build_object('kept', v_kname, 'joined', v_dname, 'balance', app._usd(app._bal(k.id)), 'points', to_char(app._pts_available(k.id) + app._pts_pending(k.id), 'FM999,999,990'));
  perform app._cev(k.id, 'account_merged', v_vars, 'merged:' || m.id);
  if k.email is not null and d.email is not null then perform app._mail('account_merged', d.email::text, v_vars, 'merged:' || m.id || ':other'); end if;
  perform app._bump('support', 'cards', 'holder:' || k.id, 'holder:' || d.id);
  perform set_config('app.joining', '', true);
end $$;
select pg_temp.patch_fn('app._friend_joined()'::regprocedure, $o$  if new.referred_by is null or$o$, $n$  if current_setting('app.joining', true) = '1' or new.referred_by is null or$n$);
select pg_temp.patch_fn('app._adm_card_shipment_address(uuid,jsonb)'::regprocedure, $o$(select cardholder_id from pb.card where id = s.card_id)$o$, $n$coalesce(s.sealed_for, (select cardholder_id from pb.card where id = s.card_id))$n$);
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$when 'card_approval' then array['summary']$o$, $n$when 'card_approval' then array['summary'] when 'cardholder_email' then array['email', 'telegram_user_id'] when 'account_merge' then array['reason']$n$);
-- declined: nothing moved, the confirmation of the person still stands
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid,jsonb)'::regprocedure, $o$    return jsonb_build_object('ok', true, 'approved', false);$o$, $n$    if a.kind = 'account_merge' then update pb.account_merge set status = 'proven', approval_id = null where id = (a.payload ->> 'id')::uuid and status = 'waiting'; end if;
    return jsonb_build_object('ok', true, 'approved', false);$n$);
select pg_temp.patch_fn('app._approval_holder(pb.card_approval)'::regprocedure, $o$when 'adjust' then$o$, $n$when 'account_merge' then (select g.keep_id from pb.account_merge g where g.id::text = a.payload ->> 'id')
    when 'adjust' then$n$);
select pg_temp.allow('pb.points_move', 'points_move_kind_check', 'merge'); -- locks-ok: read in well under a second at the size of this table
select pg_temp.patch_fn('app._points_lot_guard()'::regprocedure, $o$  if new.cardholder_id <> old.cardholder_id or$o$, $n$  if new.cardholder_id <> old.cardholder_id and not exists (select 1 from pb.cardholder where id = old.cardholder_id and merged_into = new.cardholder_id) or$n$);
select pg_temp.patch_fn('app._review_guard()'::regprocedure, $o$or new.cardholder_id <> old.cardholder_id or$o$, $n$or new.cardholder_id <> old.cardholder_id and not exists (select 1 from pb.cardholder where id = old.cardholder_id and merged_into = new.cardholder_id) or$n$);

-- ---------------------------------------------------------------- every way in leads to the account that stayed
select pg_temp.patch_fn('app.ch_login_start(text,text,text,text,text)'::regprocedure, $o$select * into c from pb.cardholder where email = v_email;$o$, $n$select * into c from pb.cardholder where id = app._holder_of_email(v_email);$n$);
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, $o$values (l.email, l.email like '%@example.test') on conflict$o$, $n$select l.email, l.email like '%@example.test' where app._holder_of_email(l.email) is null on conflict$n$);
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, $o$select id into l.cardholder_id from pb.cardholder where email = l.email;$o$, $n$l.cardholder_id := app._holder_of_email(l.email);$n$);
select pg_temp.patch_fn('app.ch_pw_start(text,text)'::regprocedure, $o$where email = app._email_norm(p_email)::citext and$o$, $n$where id = app._holder_of_email(app._email_norm(p_email)::citext) and$n$);
select pg_temp.patch_fn('app.ch_recovery_sign_in(text,text,text)'::regprocedure, $o$(x.email = v_email or$o$, $n$(x.id = app._holder_of_email(v_email) or$n$);
select pg_temp.patch_fn('app.ch_email_change_finish(text,text)'::regprocedure, $o$  if found and not app._holder_unused(o) then$o$, $n$  if exists (select 1 from pb.cardholder_email a where a.email = e.new_email and a.cardholder_id <> c.id) or found and not app._holder_unused(o) then$n$);
select pg_temp.patch_fn('app._email_change_apply(pb.cardholder_email_change)'::regprocedure, $o$  select * into o from pb.cardholder where email = e.new_email and id <> c.id;$o$, $n$  if exists (select 1 from pb.cardholder_email a where a.email = e.new_email and a.cardholder_id <> c.id) then return jsonb_build_object('ok', false, 'taken', true); end if;
  delete from pb.cardholder_email where email = e.new_email and cardholder_id = c.id;
  select * into o from pb.cardholder where email = e.new_email and id <> c.id;$n$);
select pg_temp.patch_fn('app._business_member_add(uuid,jsonb)'::regprocedure, $o$values (v_email, v_email like '%@example.test') on conflict (email) do nothing;
  select id into v_c from pb.cardholder where email = v_email;$o$, $n$select v_email, v_email like '%@example.test' where app._holder_of_email(v_email) is null on conflict (email) do nothing;
  v_c := app._holder_of_email(v_email);$n$);
select pg_temp.patch_fn('app._mail_proven(citext)'::regprocedure, $o$where email = p_to and last_sign_in_at$o$, $n$where id = app._holder_of_email(p_to) and last_sign_in_at$n$);
select pg_temp.patch_fn('app.bot_start(bigint,text,text,text)'::regprocedure, $o$where referral_code = p_ref and status = 'active' and id <> c.id;$o$, $n$where id = (select app._kept(x.id) from pb.cardholder x where x.referral_code = p_ref) and status = 'active' and id <> c.id;$n$);
-- and wherever a person is found by an address, each address of the account finds it
select pg_temp.patch_fn('app._person_only(uuid,citext,bigint,text)'::regprocedure, $o$c.email = p_email$o$, $n$c.id = app._holder_of_email(p_email)$n$);
select pg_temp.patch_fn('app._person_only_set(uuid,jsonb)'::regprocedure, $o$update pb.lead set person_only = v_on where (email = v_email or$o$, $n$update pb.lead set person_only = v_on where (email = v_email or email in (select e.email from pb.cardholder_email e where e.cardholder_id = app._holder_of_email(v_email)) or$n$);
select pg_temp.patch_fn('app._person_only_set(uuid,jsonb)'::regprocedure, $o$update pb.cardholder set person_only = v_on where (email = v_email or$o$, $n$update pb.cardholder set person_only = v_on where (id = app._holder_of_email(v_email) or$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$h.email = t.address and h.is_test$o$, $n$h.id = app._holder_of_email(t.address) and h.is_test$n$);
select pg_temp.patch_fn('app._agent_leave(uuid,text,boolean)'::regprocedure, $o$h.email = (select t.address from pb.mail_thread t where t.id::text = i)$o$, $n$h.id = (select app._holder_of_email(t.address) from pb.mail_thread t where t.id::text = i)$n$);
select pg_temp.patch_fn('app._agent_follow_ok(pb.lead)'::regprocedure, $o$(c.email = l.email or$o$, $n$(c.id = app._holder_of_email(l.email) or$n$);
select pg_temp.patch_fn('app._mail_waits(uuid)'::regprocedure, $o$not exists (select 1 from pb.cardholder c where c.email = t.address)$o$, $n$app._holder_of_email(t.address) is null$n$);
select pg_temp.patch_fn('app.mail_in(jsonb)'::regprocedure, $o$exists (select 1 from pb.cardholder c where c.email = v_from)$o$, $n$app._holder_of_email(v_from::citext) is not null$n$);
select pg_temp.patch_fn('app._desk_who(uuid,jsonb)'::regprocedure, $o$join pb.cardholder c on c.email = t.address$o$, $n$join pb.cardholder c on c.id = app._holder_of_email(t.address)$n$);
select pg_temp.patch_fn('app._desk_who(uuid,jsonb)'::regprocedure, $o$(h.email is not null and email = h.email)$o$, $n$(h.email is not null and email = h.email or email in (select e.email from pb.cardholder_email e where e.cardholder_id = h.id))$n$);
select pg_temp.patch_fn('app._desk_who(uuid,jsonb)'::regprocedure, $o$l.email is distinct from h.email,$o$, $n$l.email is distinct from h.email and app._holder_of_email(l.email) is distinct from h.id,$n$);
select pg_temp.patch_fn('app._inbox_guess(text,text)'::regprocedure, $o$on h.email = a.email or$o$, $n$on h.id = app._holder_of_email(a.email) or$n$);
select pg_temp.patch_fn('app._inbox_find(text)'::regprocedure, $o$where h.email::text ilike q.t or$o$, $n$where h.email::text ilike q.t or exists (select 1 from pb.cardholder_email e where e.cardholder_id = h.id and e.email::text ilike q.t) or$n$);
select pg_temp.patch_fn('app._person_history(uuid,jsonb)'::regprocedure, $o$t.address = h.email and s.link_to is null$o$, $n$(t.address = h.email or t.address in (select e.email from pb.cardholder_email e where e.cardholder_id = h.id)) and s.link_to is null$n$);
select pg_temp.patch_fn('app._person_history(uuid,jsonb)'::regprocedure, $o$where o.to_address = h.email and$o$, $n$where (o.to_address = h.email or o.to_address in (select lower(e.email::text) from pb.cardholder_email e where e.cardholder_id = h.id)) and$n$);
select pg_temp.patch_fn('app._staff_search(uuid,jsonb)'::regprocedure, $o$from pb.cardholder where lower(email::text) like v_like or$o$, $n$from pb.cardholder where lower(email::text) like v_like or id in (select e.cardholder_id from pb.cardholder_email e where lower(e.email::text) like v_like) or$n$);
select pg_temp.patch_fn('app._adm_card_overview(uuid,jsonb)'::regprocedure, $o$or email::text ilike '%' || (p ->> 'q') || '%'$o$, $n$or email::text ilike '%' || (p ->> 'q') || '%' or id in (select e.cardholder_id from pb.cardholder_email e where e.email::text ilike '%' || (p ->> 'q') || '%')$n$);
select pg_temp.patch_fn('app._cardholder_get(uuid,jsonb)'::regprocedure, $o$where l.email = c.email order$o$, $n$where l.email = c.email or l.email in (select e.email from pb.cardholder_email e where e.cardholder_id = c.id) order$n$);
select pg_temp.patch_fn('app._cardholders(uuid,jsonb)'::regprocedure, $o$c.erased_at, c.is_test$o$, $n$c.erased_at, c.merged_into, c.is_test$n$);
select pg_temp.patch_fn('app._lead_acted(uuid)'::regprocedure, $o$(h.email = l.email or$o$, $n$(h.id = app._holder_of_email(l.email) or$n$);
select pg_temp.patch_fn('app._campaign_audience(text)'::regprocedure, $o$c.email = l.email and$o$, $n$c.id = app._holder_of_email(l.email) and$n$);
select pg_temp.patch_fn('app._lead_gone_quiet(pb.lead,timestamptz)'::regprocedure, $o$(c.email = l.email or$o$, $n$(c.id = app._holder_of_email(l.email) or$n$);
select pg_temp.patch_fn('app._lead_tz(uuid)'::regprocedure, $o$h.email = l.email or$o$, $n$h.id = app._holder_of_email(l.email) or$n$);
select pg_temp.patch_fn('app._lead_same(pb.lead)'::regprocedure, $o$(c.email = l.email or c.telegram_user_id = l.telegram_user_id) and (c.email = o.email or$o$, $n$(c.id = app._holder_of_email(l.email) or c.telegram_user_id = l.telegram_user_id) and (c.email = o.email or o.email in (select e.email from pb.cardholder_email e where e.cardholder_id = c.id) or$n$);
select pg_temp.patch_fn('app._business_member_add(uuid,jsonb)'::regprocedure, $o$(c.email = v_email or$o$, $n$(c.id = app._holder_of_email(v_email) or$n$);
-- the choices about notices count for each address. A notice itself stays one: app.notice_after_email writes it for the main address only
select pg_temp.patch_fn('app.notice_route(jsonb)'::regprocedure, $o$where email = lower(btrim(p ->> 'to')) and status$o$, $n$where id = app._holder_of_email(lower(btrim(p ->> 'to'))::citext) and status$n$);
select pg_temp.patch_fn('app.deletion_due(integer)'::regprocedure, $o$where x.address = c.email or$o$, $n$where x.address = c.email or x.address in (select e.email from pb.cardholder_email e where e.cardholder_id = c.id) or$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$from pb.mail_thread t where t.address = c.email or$o$, $n$from pb.mail_thread t where t.address = c.email or t.address in (select e.email from pb.cardholder_email e where e.cardholder_id = c.id) or$n$);
-- money that still comes to the old account
select pg_temp.patch_fn('app.fund_deposit_seen(jsonb)'::regprocedure, $o$  if ad.id is null then$o$, $n$  ad.cardholder_id := app._kept(ad.cardholder_id);
  if ad.id is null then$n$);
select pg_temp.patch_fn('app.fund_watch_list()'::regprocedure, $o$q.cardholder_id = ad.cardholder_id$o$, $n$q.cardholder_id in (ad.cardholder_id, app._kept(ad.cardholder_id))$n$);
select pg_temp.patch_fn('app.fund_watch_list()'::regprocedure, $o$d.cardholder_id = ad.cardholder_id$o$, $n$d.cardholder_id in (ad.cardholder_id, app._kept(ad.cardholder_id))$n$);
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $o$where issuer_ref = p ->> 'cardholderId';$o$, $n$where id = (select app._kept(x.id) from pb.cardholder x where x.issuer_ref = p ->> 'cardholderId');$n$);
-- the past of both accounts is read as one: the entry that joined them adds up to nothing and is left out
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, $o$v_acct bigint;$o$, $n$v_acct bigint[];$n$);
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, $o$select id into v_acct from pb.money_account where kind = 'holder' and cardholder_id = c.id;$o$, $n$v_acct := array(select id from pb.money_account where kind = 'holder' and cardholder_id in (select x.id from pb.cardholder x where x.id = c.id or x.merged_into = c.id));$n$);
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, $o$e.account_id = v_acct$o$, $n$e.account_id = any (v_acct) and x.kind <> 'account_merge'$n$);
select pg_temp.patch_fn('app._adm_card_holder(uuid,jsonb)'::regprocedure, $o$e.account_id = (select id from pb.money_account where kind = 'holder' and cardholder_id = c.id)$o$, $n$e.account_id in (select id from pb.money_account where kind = 'holder' and cardholder_id in (select x.id from pb.cardholder x where x.id = c.id or x.merged_into = c.id))$n$);
select pg_temp.patch_fn('app._op_statement(pb.cardholder,jsonb)'::regprocedure, $o$from pb.points_move where cardholder_id = c.id and$o$, $n$from pb.points_move where cardholder_id in (select x.id from pb.cardholder x where x.id = c.id or x.merged_into = c.id) and$n$);
select pg_temp.patch_fn('app._op_rewards(pb.cardholder,jsonb)'::regprocedure, $o$from pb.points_move where cardholder_id = c.id order by$o$, $n$from pb.points_move where cardholder_id in (select x.id from pb.cardholder x where x.id = c.id or x.merged_into = c.id) and kind <> 'merge' order by$n$);
-- a deletion takes the joined accounts and every address with it
select pg_temp.patch_fn('app.deletion_tick()'::regprocedure, $o$begin
$o$, $n$begin
  update pb.cardholder d set delete_due_at = k.delete_due_at, deletion_requested_at = k.deletion_requested_at from pb.cardholder k where d.merged_into = k.id and k.delete_due_at <= now() and d.delete_due_at is null;
$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$  -- the account itself
$o$, $n$  -- the same person under the addresses of the accounts that were joined
  declare r record; begin
    for r in select e.email from pb.cardholder_email e where e.cardholder_id = c.id loop
      perform app._sign_forget(c.id, r.email::text); perform app.lead_erase(r.email::text, null); perform app._erase_named(array[r.email::text]);
      delete from pb.notification_outbox where to_address = lower(r.email::text); delete from pb.comms_mail where to_address = lower(r.email::text); delete from pb.mail_thread where address = r.email; delete from pb.status_sub where email = r.email; delete from pb.email_suppression where address = r.email;
      delete from pb.consent where subject = r.email::text; delete from pb.campaign_send where email = r.email; delete from pb.greeting_send where email = r.email; delete from pb.job_application where email = r.email; delete from pb.chat where contact_email = r.email; delete from pb.lead where email = r.email;
    end loop;
  end;
  update pb.account_merge set reason = 'Erased with the account.', status = case when status in ('asked', 'proven', 'waiting') then 'stopped' else status end where c.id in (keep_id, drop_id);

  -- the account itself
$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$'card_snapshot', $o$, $n$'card_snapshot', 'cardholder_email', $n$);

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot, can_wait) values
  ('account_merge_ask', true, 'account', 'Is this second account yours too?', 'Our team was asked to join this account with {other}. Then whoever signs in to {other} can use the balance, cards and points of this one. Confirm it on the Security page only if both are yours.', '/account/security',
    E'🔐 Our team was asked to join this account with {other}. Then whoever signs in to {other} can use the balance, cards and points of this one. Is that one yours too? Confirm it on the Security page of both accounts. If it is not yours, press No there.', true, true, true, false),
  ('account_merged', true, 'account', 'Your two accounts are one now', '{joined} is now part of {kept}. Cards, balance, points and history are together.', '/account',
    '🐷 Your two accounts are one now: {joined} is part of {kept}. Your balance is {balance} and you have {points} points. If this was not you, tap /freeze and /support.', true, true, true, false);

-- ================================================================ 3. a top-up route that is paused or switched off is offered nowhere in public
create function app._route_paused(p_coin text, p_network text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.funding_asset a where lower(a.symbol) = p_coin and lower(a.network) = p_network and (not a.enabled or a.maintenance is not null)) $$;
select pg_temp.patch_fn('app.site_public()'::regprocedure, $o$from pb.funding_asset a where a.enabled)$o$, $n$from pb.funding_asset a where a.enabled and a.maintenance is null)$n$);
select pg_temp.patch_fn('app.terms_public()'::regprocedure, $o$from pb.funding_asset where enabled)$o$, $n$from pb.funding_asset where enabled and maintenance is null)$n$);
select pg_temp.patch_fn('app._seo_missing()'::regprocedure, $o$where a.enabled and not$o$, $n$where a.enabled and a.maintenance is null and not$n$);
-- the page list, the sitemap, the links and llms.txt all ask this one function
select pg_temp.patch_fn('app._seo_exists(text,text,text,text)'::regprocedure, $o$where x.coin = c.slug and x.accepted))$o$, $n$where x.coin = c.slug and x.accepted and not app._route_paused(x.coin, x.network)))$n$);
select pg_temp.patch_fn('app._seo_exists(text,text,text,text)'::regprocedure, $o$x.accepted and c.accepted)
    when 'topup'$o$, $n$x.accepted and c.accepted and not app._route_paused(x.coin, x.network))
    when 'topup'$n$);
select pg_temp.patch_fn('app._seo_exists(text,text,text,text)'::regprocedure, $o$x.accepted and c.accepted)
                      and$o$, $n$x.accepted and c.accepted and not app._route_paused(x.coin, x.network))
                      and$n$);
-- an address that was public answers with a plain note while the route is paused
select pg_temp.patch_fn('app.seo_page(text,text,text,text)'::regprocedure, $o$  if not app._seo_exists(p_family, v_a, v_b, v_c) then return jsonb_build_object('status', 'gone'); end if;$o$, $n$  if not app._seo_exists(p_family, v_a, v_b, v_c) then
    if p_family in ('spend_coin', 'spend_pair', 'topup') and exists (select 1 from pb.seo_pair x join pb.seo_coin c on c.slug = x.coin where x.coin = v_a and (v_b is null or x.network = v_b) and x.accepted and c.accepted and app._route_paused(x.coin, x.network))
       and (v_c is null or exists (select 1 from pb.seo_wallet w where w.slug = v_c and w.listed)) then
      return jsonb_build_object('status', 'paused', 'path', app._seo_path(p_family, v_a, v_b, v_c), 'coin', (select jsonb_build_object('slug', slug, 'symbol', symbol, 'name', name) from pb.seo_coin where slug = v_a),
        'network', (select jsonb_build_object('slug', slug, 'name', name, 'chain', chain) from pb.seo_network where slug = v_b),
        'networks', (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'chain', n.chain) order by n.name), '[]') from pb.seo_pair x join pb.seo_network n on n.slug = x.network where app._seo_exists('spend_pair', v_a, x.network, null) and x.coin = v_a));
    end if;
    return jsonb_build_object('status', 'gone');
  end if;$n$);
select pg_temp.patch_fn('app.seo_page(text,text,text,text)'::regprocedure, $o$where x.coin = v_a and x.accepted) end,$o$, $n$where x.coin = v_a and x.accepted and not app._route_paused(x.coin, x.network)) end,$n$);
-- search engines read the pages again when a route closes or opens
create function app._route_changed() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._indexnow_add(p) from unnest(array['/spend', '/fees', '/spend/' || lower(new.symbol), '/spend/' || lower(new.symbol) || '/' || lower(new.network)]) p where p in ('/spend', '/fees') or exists (select 1 from pb.seo_pair x join pb.seo_coin c on c.slug = x.coin where x.coin = lower(new.symbol) and x.network = lower(new.network) and x.accepted and c.accepted);
  perform app._seo_touch(); return null;
end $$;
create trigger route_changed after update of enabled, maintenance on pb.funding_asset for each row when (old.enabled is distinct from new.enabled or (old.maintenance is null) is distinct from (new.maintenance is null)) execute function app._route_changed();

-- ================================================================ 4. "available", never "free", for a number that can be taken
-- locks-ok: one row
update pb.notice_kind set title = 'A Vault number is available', body = 'You are on the waitlist. Pick a number on the tier page while it is available.', tg_body = '🐷 A Vault number is available. You are on the waitlist: pick yours on the tier page.' where code = 'vault_free'; -- locks-ok: one row
select pg_temp.patch_fn('app._op_vault_pref(pb.cardholder,jsonb)'::regprocedure, $o$You get the lowest free number.$o$, $n$You get the lowest available number.$n$);
select pg_temp.patch_fn('app._op_vault_pref(pb.cardholder,jsonb)'::regprocedure, $o$is yours if it is still free when$o$, $n$is yours if it is still available when$n$);
select pg_temp.patch_fn('app._op_vault_wait(pb.cardholder,jsonb)'::regprocedure, $o$A Vault number is free now$o$, $n$A Vault number is available now$n$);
select pg_temp.patch_fn('app._op_vault_wait(pb.cardholder,jsonb)'::regprocedure, $o$when a number is free.$o$, $n$when a number is available.$n$);

-- ================================================================ 5. the door, the log and the grants
insert into app.door_entry (call, name, fn) values
  ('admin_do', 'payment_take', '_payment_take'), ('admin_do', 'merge_ask', '_merge_ask'), ('admin_do', 'merge_stop', '_merge_stop'), ('admin_do', 'merge_do', '_merge_do'), ('staff_read', 'merge_view', '_merge_view');
insert into app.audit_tables values ('account_merge'), ('cardholder_email') on conflict do nothing;
select app._lock_tables();
select app.attach_audit();
revoke all on all functions in schema app from public;
grant execute on function app.ch_merge_confirm(uuid, uuid, text), app.ch_merge_refuse(uuid, uuid), app.ch_email_remove(uuid, text) to service_role;
update app.schema_marker set version = 153, applied_at = now();
