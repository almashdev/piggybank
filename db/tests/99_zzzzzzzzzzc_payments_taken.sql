select test.suite('payments an Admin records by hand');
create temp table t_s as select test.mk_staff('Payone', 'admin') as a, test.mk_staff('Paytwo', 'admin') as b, test.mk_staff('Paythree', 'admin') as c, test.mk_staff('Paysup', 'support') as sup;
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language plpgsql as $$
declare v uuid; begin execute format('select %I from t_s', p_who) into v; return app.door(v, p_call, p_name, p); end $$;
create function pg_temp.entry(p_key text) returns text language sql as $$
  select string_agg(l.account_code || '=' || (l.debit_cents - l.credit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = p_key $$;
-- by hand, all at 1.50 CAD for one USDC
update pb.setting set value = '"USD, USDT, USDC, USDF"' where key = 'ledger_usd_tokens';
update pb.setting set value = '100000' where key = 'card_two_person_usd';
insert into pb.fx_rate (day, base, quote, rate, source) values (app._today(), 'USD', 'CAD', 1.5, 'typed') on conflict (base, quote, day) do update set rate = 1.5;
insert into pb.cardholder (id, email) values (test.id('ptk'), 'paytaken@example.com');
insert into pb.business (id, slug, name) values (test.id('ptb'), 'pay-taken', 'Pay Taken Ltd');
insert into pb.offer (id, business_id, title, summary) values (test.id('pto'), test.id('ptb'), 'Airport lounge', 'A test offer for the payments suite.');
create function pg_temp.order(p text, p_amount numeric) returns uuid language sql as $$
  insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, price, token, network, address, pay_amount, quoted_at, expires_at)
  values (test.id(p), test.id('ptk'), test.id('pto'), test.id('ptb'), 'quoted', p_amount, p_amount, 'USDC', 'trc20', 'PT-ADDRESS-1', p_amount + 0.000001 * (1 + (select count(*) from pb.concierge_request)), now(), now() + interval '1 hour') returning id $$;
create function pg_temp.lic(p text, p_no text, p_amount numeric, p_month date) returns uuid language sql as $$
  insert into pb.licence_invoice (id, business_id, number, period, amount, token, network, address, pay_amount, due_at) values (test.id(p), test.id('ptb'), p_no, p_month, p_amount, 'USDC', 'trc20', 'PT-ADDRESS-2', p_amount + 0.009123, now() + interval '14 days') returning id $$;
select pg_temp.lic('ptl1', 'LI-990001', 250, '2031-01-01'), pg_temp.lic('ptl2', 'LI-990002', 33.34, '2031-02-01'), pg_temp.order('pt1', 100), pg_temp.order('pt2', 33.33), pg_temp.order('pt3', 33.33), pg_temp.order('pt4', 80);
create function pg_temp.take(p_who text, p_target text, p_amount text, p_ref text, p jsonb default '{}') returns jsonb language sql as $$
  select pg_temp.d(p_who, 'admin_do', 'payment_take', jsonb_build_object('target', p_target, 'amount', p_amount, 'paid_from', '1010', 'ref', p_ref, 'reason', 'Paid by bank transfer') || p) $$;
create function pg_temp.st(p text) returns text language sql as $$ select status || ':' || coalesce(paid_from, '-') || ':' || app._hand_paid('order', id) || ':' || (expires_at is null) from pb.concierge_request where id = test.id(p) $$;
create function pg_temp.pid(p_ref text, p_kind text default null) returns uuid language sql as $$ select id from pb.hand_payment h where lower(ref) = lower(p_ref) and app._pay_live(h) and (p_kind is null or kind = p_kind) order by created_at desc limit 1 $$;

-- ------------------------------------------------------------------ 1. a licence invoice of 250.00: zero, over, 100.00, pressed twice, then 150.00
select test.throws('support records nothing', format($$select pg_temp.take('sup', 'licence:%s', '100', 'wire L1')$$, test.id('ptl1')), 'administrators');
select test.throws('zero is refused', format($$select pg_temp.take('a', 'licence:%s', '0', 'wire L1')$$, test.id('ptl1')), 'above zero');
select test.throws('below zero is refused', format($$select pg_temp.take('a', 'licence:%s', '-5', 'wire L1')$$, test.id('ptl1')), null);
select test.throws('more than is due is refused, with what is due', format($$select pg_temp.take('a', 'licence:%s', '250.01', 'wire L1')$$, test.id('ptl1')), 'Only 250.00 USDC');
select test.throws('a reason is needed', format($$select pg_temp.take('a', 'licence:%s', '100', 'wire L1', '{"reason":""}')$$, test.id('ptl1')), 'Say why');
select test.throws('a day to come is refused', format($$select pg_temp.take('a', 'licence:%s', '100', 'wire L1', '{"paid_on":"2099-01-01"}')$$, test.id('ptl1')), 'in the future');
select test.ok('a part is saved and says what is left', pg_temp.take('a', 'licence:' || test.id('ptl1'), '100', 'wire L1') ->> 'say' like '%150.00 USDC is still due%');
select test.throws('the same payment pressed twice counts once', format($$select pg_temp.take('b', 'licence:%s', '100', 'WIRE l1')$$, test.id('ptl1')), 'recorded already');
select test.eq('it is part paid', (select status || ':' || app._hand_paid('licence', id) from pb.licence_invoice where id = test.id('ptl1')), 'open:10000');
select test.throws('a part paid invoice is not cancelled', format($$select pg_temp.d('a', 'admin_do', 'licence_invoice_void', '{"id":"%s"}')$$, test.id('ptl1')), 'Part of it is paid');
select pg_temp.take('a', 'licence:' || test.id('ptl1'), '150.00', 'wire L2');
select test.eq('the last part makes it paid', (select status || ':' || (paid_at is not null) from pb.licence_invoice where id = test.id('ptl1')), 'paid:true');
select test.throws('and nothing more is due', format($$select pg_temp.take('a', 'licence:%s', '1', 'wire L3')$$, test.id('ptl1')), 'Nothing is due');
select app.ledger_sweep(500);
select test.eq('100.00 at 1.50 is 150.00 of licence income', pg_temp.entry('paid:' || pg_temp.pid('wire L1')), '1010=15000,4200=-15000');
select test.eq('the fee is not counted a second time by the invoice', (select count(*) from app.journal where source_key = 'lic:' || test.id('ptl1')) + (select count(*) from app._ledger_waiting() where k = 'lic:' || test.id('ptl1')), 0::bigint);

-- ------------------------------------------------------------------ 2. an order of 100.00: part, moved away, paid in full, taken off
select pg_temp.take('a', 'order:' || test.id('pt1'), '40', 'wire O1');
select test.eq('a part paid order keeps its price and does not run out', pg_temp.st('pt1'), 'quoted:hand:4000:true');
select app.ledger_sweep(500);
select test.eq('a part before the invoice waits as money for it: 40.00 at 1.50', pg_temp.entry('paid:' || pg_temp.pid('wire O1')), '1010=6000,1250=-6000');
select test.throws('the cardholder does not pay the whole price again from the balance', $$select app._op_concierge_pay((select c from pb.cardholder c where id = test.id('ptk')), jsonb_build_object('id', test.id('pt1')))$$, 'booking a payment');
-- moved after a part: 40.00 goes from the first order to the fourth, which is 80.00
select test.throws('moving needs a reason', $$select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', pg_temp.pid('wire O1'), 'what', 'change', 'target', 'order:' || test.id('pt4')))$$, 'Say why');
select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', pg_temp.pid('wire O1'), 'what', 'change', 'target', 'order:' || test.id('pt4'), 'reason', 'It was for the other order'));
select test.eq('the first order waits for its payment again, with a fresh hour', pg_temp.st('pt1'), 'quoted:-:0:false');
select test.eq('the other one has it', pg_temp.st('pt4'), 'quoted:hand:4000:true');
select test.eq('the history stays: the payment, its reversal, the new one', (select string_agg(case when reverses is not null then 'reversal' when replaces is not null then 'new' else 'first' end, ',' order by created_at, reverses nulls last, replaces nulls first) from pb.hand_payment where lower(ref) = 'wire o1' ), 'first,reversal,new');
select app.ledger_sweep(500);
select test.eq('the books add up to one payment of 60.00', (select string_agg(a || '=' || c, ',' order by a) from (select l.account_code a, sum(l.debit_cents - l.credit_cents) c from app.journal_line l join app.journal j on j.id = l.journal_id join pb.hand_payment h on h.journal_key = j.source_key where lower(h.ref) = 'wire o1' group by 1) q), '1010=6000,1250=-6000');
-- paid in full
select pg_temp.take('a', 'order:' || test.id('pt1'), '100', 'wire O2');
select test.eq('paid in full by hand', pg_temp.st('pt1'), 'paid:hand:10000:true');
select test.ok('it has an invoice of 100.00', (select total = 100 and refunded_at is null from pb.invoice where request_id = test.id('pt1')));
select test.ok('the cardholder is told once that it is paid', (select count(*) = 1 from pb.holder_notice where cardholder_id = test.id('ptk') and code = 'concierge_paid'));
select app.ledger_sweep(500); select app.ledger_sweep(500);
select test.eq('the invoice is a sale that is owed', pg_temp.entry('inv:' || (select id from pb.invoice where request_id = test.id('pt1'))), '1250=15000,4010=-15000');
select test.eq('and the payment clears it', pg_temp.entry('paid:' || pg_temp.pid('wire O2')), '1010=15000,1250=-15000');
select test.ok('the cardholder sees it paid, never zero or failed', (select x ->> 'status' = 'paid' and (x ->> 'amount')::numeric = 100 and x ->> 'invoice_id' is not null from jsonb_array_elements((select jsonb_agg(app._cg_json(r, true)) from pb.concierge_request r where r.id = test.id('pt1'))) x));
-- taken off: it did not happen
select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', pg_temp.pid('wire O2'), 'what', 'undo', 'reason', 'The bank turned it back'));
select test.eq('the order waits for its payment again', pg_temp.st('pt1'), 'quoted:hand:0:false');
select test.ok('the invoice is not shown while it is unpaid', (select app._cg_json(r, true) ->> 'invoice_id' is null from pb.concierge_request r where id = test.id('pt1')));
select test.eq('and the books hold only the sale that is owed', (select sum(l.debit_cents - l.credit_cents) from app.journal_line l join app.journal j on j.id = l.journal_id join pb.hand_payment h on h.journal_key = j.source_key where lower(h.ref) = 'wire o2' and l.account_code = '1010'), 0::numeric);
select pg_temp.take('a', 'order:' || test.id('pt1'), '100', 'wire O3');
select test.ok('paid again it has the same one invoice', (select count(*) = 1 from pb.invoice where request_id = test.id('pt1')) and pg_temp.st('pt1') = 'paid:hand:10000:true');

-- ------------------------------------------------------------------ 3. one payment of 100.00 over three: 33.33, 33.33 and 33.34
-- by hand, at 1.50: 100.00 is 150.00. Each part alone would be 50.00, 50.00 and 50.01: a cent too much. So 50.00, then 99.99 - 50.00 = 49.99, then 150.00 - 99.99 = 50.01
select test.throws('parts that do not add up are refused', format($$select pg_temp.d('a', 'admin_do', 'payment_take', '{"amount":"100","paid_from":"1010","ref":"wire S1","reason":"One transfer for three","parts":[{"target":"order:%s","amount":"33.33"},{"target":"order:%s","amount":"33.33"}]}')$$, test.id('pt2'), test.id('pt3')), 'add up to 66.66');
select test.throws('one order stands there once', format($$select pg_temp.d('a', 'admin_do', 'payment_take', '{"amount":"30","paid_from":"1010","ref":"wire S1","reason":"One transfer for three","parts":[{"target":"order:%s","amount":"10"},{"target":"order:%s","amount":"20"}]}')$$, test.id('pt2'), test.id('pt2')), 'twice');
select pg_temp.d('a', 'admin_do', 'payment_take', jsonb_build_object('amount', '100', 'paid_from', '1010', 'ref', 'wire S1', 'reason', 'One transfer for three', 'parts', jsonb_build_array(
  jsonb_build_object('target', 'order:' || test.id('pt2'), 'amount', '33.33'), jsonb_build_object('target', 'order:' || test.id('pt3'), 'amount', '33.33'), jsonb_build_object('target', 'licence:' || test.id('ptl2'), 'amount', ''))));
select test.eq('all three are paid, the last line took the rest', pg_temp.st('pt2') || ' ' || pg_temp.st('pt3') || ' ' || (select status from pb.licence_invoice where id = test.id('ptl2')), 'paid:hand:3333:true paid:hand:3333:true paid');
select app.ledger_sweep(500); select app.ledger_sweep(500);
select test.eq('the bank got 150.00, no cent more', (select string_agg((l.debit_cents)::text, ',' order by h.before_cents) || '=' || sum(l.debit_cents) from pb.hand_payment h join app.journal j on j.source_key = h.journal_key join app.journal_line l on l.journal_id = j.id and l.account_code = '1010' where h.ref = 'wire S1'), '5000,4999,5001=15000');
select test.throws('a split payment pressed twice counts once', format($$select pg_temp.d('b', 'admin_do', 'payment_take', '{"amount":"1","paid_from":"1010","ref":"wire S1","reason":"One transfer for three","parts":[{"target":"order:%s","amount":"1"}]}')$$, test.id('pt4')), 'recorded already');

-- ------------------------------------------------------------------ 4. a saved payment is split later: 80.00 due, 40.00 there, 40.00 + 20.00 comes, 20.00 was for somebody else
select pg_temp.order('pt5', 20);
select test.throws('a payment that is too big for one order is refused', format($$select pg_temp.take('a', 'order:%s', '60', 'wire M1')$$, test.id('pt4')), 'Only 40.00 USDC');
select pg_temp.take('a', 'order:' || test.id('pt4'), '40', 'wire M1');
select app.ledger_sweep(500); select app.ledger_sweep(500);
select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', pg_temp.pid('wire M1'), 'what', 'change', 'amount', '60', 'reason', 'The transfer was 60.00 for two orders', 'parts', jsonb_build_array(jsonb_build_object('target', 'order:' || test.id('pt4'), 'amount', '40'), jsonb_build_object('target', 'order:' || test.id('pt5'), 'amount', '20'))));
select test.eq('both orders are paid', pg_temp.st('pt4') || ' ' || pg_temp.st('pt5'), 'paid:hand:8000:true paid:hand:2000:true');
select app.ledger_sweep(500); select app.ledger_sweep(500);
select test.eq('nothing stays owed on any of these orders', (select coalesce(sum(l.debit_cents - l.credit_cents), 0) from app.journal_line l join app.journal j on j.id = l.journal_id where l.account_code = '1250' and (j.source_key in (select h.journal_key from pb.hand_payment h join pb.concierge_request r on r.id = h.request_id where r.cardholder_id = test.id('ptk')) or j.source_key in (select 'inv:' || i.id from pb.invoice i where i.cardholder_id = test.id('ptk')))), 0::numeric);
select test.eq('every entry is in balance', (select sum(debit_cents) - sum(credit_cents) from app.journal_line), 0::numeric);

-- ------------------------------------------------------------------ 5. above the limit a second Admin decides
update pb.setting set value = '250' where key = 'card_two_person_usd';
select pg_temp.order('pt6', 300);
select test.ok('300.00 waits for a second Admin, and why is said', pg_temp.take('c', 'order:' || test.id('pt6'), '300', 'wire B1') ->> 'say' like 'Waiting for a second Admin: it is above $250.00.%' and pg_temp.st('pt6') = 'quoted:-:0:false');
select test.throws('pressed again it does not ask twice', format($$select pg_temp.take('c', 'order:%s', '300', 'wire B1')$$, test.id('pt6')), 'waits for a second Admin');
create temp table t_ap as select id from pb.card_approval where kind = 'payment_take' and decided_at is null;
select test.eq('Payments shows it, with what it is for and who asked', (select x ->> 'say' || ':' || (x ->> 'ref') || ':' || jsonb_array_length(x -> 'parts') || ':' || (x ->> 'by') || ':' || ((x ->> 'approval')::uuid = (select id from t_ap)) from jsonb_array_elements(pg_temp.d('a', 'admin_read', 'hand_payments') -> 'open') x), '300.00 USDC:wire B1:1:Paythree:true');
select test.ok('the order is not offered again, and its row says why', not exists (select 1 from jsonb_array_elements(pg_temp.d('a', 'admin_read', 'hand_payments') -> 'targets') x where x ->> 'target' = 'order:' || test.id('pt6'))
  and (select x #>> '{pay_waiting,cents}' from jsonb_array_elements(pg_temp.d('a', 'admin_read', 'concierge') -> 'requests') x where x ->> 'id' = test.id('pt6')::text) = '30000');
select test.throws('not the one who asked', $$select pg_temp.d('c', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from t_ap), 'approve', true))$$, 'not the one who asked');
select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from t_ap), 'approve', true));
select test.eq('approved, it is paid', pg_temp.st('pt6'), 'paid:hand:30000:true');
select test.eq('and nothing waits any more', pg_temp.d('a', 'admin_read', 'hand_payments') -> 'open', '[]'::jsonb);
-- by hand: an Admin who did nothing yet. 200.00 is fine, then 51.00 makes 251.00 in 24 hours, a day later it is fine again; a currency without a rate always waits
select test.eq('one Admin is enough up to the limit', app._second_admin(test.id('staff:Payfour'), 25000, 'USD'), null);
select test.ok('one cent more is above it', app._second_admin(test.id('staff:Payfour'), 25001, 'USD') = 'it is above $250.00');
select test.ok('no rate: always a second Admin', app._second_admin(test.id('staff:Payfour'), app._usd_today(100, 'XQZ'), 'XQZ') = 'there is no rate between XQZ and US dollars today');
select pg_temp.order('pt7', 200), pg_temp.order('pt8', 51);
create temp table t_s4 as select test.mk_staff('Payfour', 'admin') as a;
select app.door(a, 'admin_do', 'payment_take', jsonb_build_object('target', 'order:' || test.id('pt7'), 'amount', '200', 'paid_from', '1010', 'ref', 'wire D1', 'reason', 'Paid by bank transfer')) from t_s4;
select test.ok('200.00 and 51.00 in one day are above it together', (select app.door(a, 'admin_do', 'payment_take', jsonb_build_object('target', 'order:' || test.id('pt8'), 'amount', '51', 'paid_from', '1010', 'ref', 'wire D2', 'reason', 'Paid by bank transfer')) ->> 'say' like 'Waiting for a second Admin: with what the same Admin did alone in the last 24 hours it is above $250.00.%' from t_s4));
-- an invoice with a payment that waits
insert into pb.sent_invoice (id, buyer_name, buyer_email, lines, currency, subtotal_cents, total_cents, due_on, pay_note) values (test.id('pti'), 'Waiting Buyer', 'buyer9@example.test', '[{"text":"Work","qty":1,"unit_cents":40000,"cents":40000}]', 'USD', 40000, 40000, app._today() + 9, 'By bank transfer');
select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', test.id('pti')));
select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', test.id('pti'), 'amount', '300', 'paid_from', '1010', 'ref', 'wire I1'));
select test.ok('the invoice shows it, 100.00 is left to record, and it is not cancelled meanwhile', (select x #>> '{waiting,cents}' = '30000' and x ->> 'paid_cents' = '0' from jsonb_array_elements(pg_temp.d('a', 'admin_read', 'sent_invoices') -> 'rows') x where x ->> 'id' = test.id('pti')::text)
  and (select x ->> 'due_cents' from jsonb_array_elements(pg_temp.d('a', 'admin_read', 'hand_payments') -> 'targets') x where x ->> 'target' = 'invoice:' || test.id('pti')) = '10000');
select test.throws('nor cancelled', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', test.id('pti'), 'reason', 'Not needed'))$$, 'waits for a second Admin');
select test.eq('and names both', (select (select name from pb.staff where id = h.by_staff) || ' and ' || (select name from pb.staff where id = a.decided_by) from pb.hand_payment h join pb.card_approval a on a.id = h.approval_id where h.ref = 'wire B1'), 'Paythree and Paytwo');
select test.ok('the payment is in the audit log', exists (select 1 from pb.audit_log where action = 'payment_recorded' and target_id = pg_temp.pid('wire B1')::text));
select test.throws('a payment is never changed in place', $$update pb.hand_payment set cents = 1 where ref = 'wire B1'$$, null);
select test.throws('and never deleted', $$delete from pb.hand_payment where ref = 'wire B1'$$, null);
select test.eq('no money left: nothing was sent to the issuer or the chain', (select count(*) from pb.issuer_cmd where cardholder_id = test.id('ptk')), 0::bigint);
select test.ok('the page lists what can be paid and the history', (select jsonb_typeof(x -> 'targets') = 'array' and (select count(*) from jsonb_array_elements(x -> 'rows') r where r ->> 'ref' = 'wire S1') = 3 from (select pg_temp.d('a', 'admin_read', 'hand_payments') x) q));
