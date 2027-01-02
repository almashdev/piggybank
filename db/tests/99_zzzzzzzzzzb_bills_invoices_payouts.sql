select test.suite('repeating bills, invoices to anyone, payout runs and corrected payments');
create temp table t_s as select test.mk_staff('Monafour', 'admin') as a, test.mk_staff('Miafour', 'admin') as b, test.mk_staff('Cyfour', 'admin') as c, test.mk_staff('Supfour', 'support') as sup, test.mk_staff('Grofour', 'growth') as gro;
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language plpgsql as $$
declare v uuid; begin execute format('select %I from t_s', p_who) into v; return app.door(v, p_call, p_name, p); end $$;
create function pg_temp.entry(p_key text) returns text language sql as $$
  select string_agg(l.account_code || '=' || (l.debit_cents - l.credit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = p_key $$;
-- two days with a known rate: 1.40 and 1.50
insert into pb.fx_rate (day, base, quote, rate, source) select d, 'USD', 'CAD', r, 'typed' from (values (app._today() - 20, 1.4), (app._today(), 1.5)) v(d, r) on conflict (base, quote, day) do update set rate = excluded.rate;

-- ------------------------------------------------------------------ 1. bills that repeat
-- by hand: 113.00 with 13.00 tax on January 31, then February 28, March 31: cost 100.00, tax credit 13.00, owed 113.00 each
create temp table t_p as select (pg_temp.d('a', 'admin_do', 'bill_plan_save', jsonb_build_object('supplier', 'Four Hosting', 'every', 'month', 'start_on', app._today(), 'total', '113.00', 'tax', '13.00', 'currency', 'cad', 'account', '5200')) ->> 'id')::uuid id;
select test.throws('the same bill does not repeat twice', $$select pg_temp.d('b', 'admin_do', 'bill_plan_save', jsonb_build_object('supplier', ' four hosting ', 'every', 'month', 'start_on', app._today(), 'total', '113', 'tax', '13', 'currency', 'CAD', 'account', '5200'))$$, 'repeats already');
select test.throws('a bill of zero is refused', $$select pg_temp.d('a', 'admin_do', 'bill_plan_save', jsonb_build_object('supplier', 'Zero', 'every', 'month', 'start_on', app._today(), 'total', '0', 'account', '5200'))$$, 'total of the bill');
select test.throws('a first day in the past is refused', $$select pg_temp.d('a', 'admin_do', 'bill_plan_save', jsonb_build_object('supplier', 'Past', 'every', 'year', 'start_on', app._today() - 1, 'total', '5', 'account', '5200'))$$, 'from today on');
select test.throws('support cannot add one', $$select pg_temp.d('sup', 'admin_do', 'bill_plan_save', '{}')$$, 'administrators');
select app.books_tick();
select test.eq('nothing comes before it is approved', (select count(*) from pb.bill, t_p where plan_id = t_p.id), 0::bigint);
select test.throws('another Admin approves it', $$select pg_temp.d('a', 'admin_do', 'bill_plan_decide', jsonb_build_object('id', (select id from t_p), 'to', 'approved'))$$, 'Another Admin');
update pb.bill_plan set start_on = '2026-01-31', next_on = '2026-01-31' where id = (select id from t_p);
select pg_temp.d('b', 'admin_do', 'bill_plan_decide', jsonb_build_object('id', (select id from t_p), 'to', 'approved'));
select app.books_tick(); select app.books_tick();
select test.eq('the 31st becomes the last day of a short month and comes back', (select string_agg(bill_on::text, ',' order by bill_on) from (select bill_on from pb.bill, t_p where plan_id = t_p.id order by bill_on limit 3) q), '2026-01-31,2026-02-28,2026-03-31');
select test.eq('each month once, also when the job runs again', (select count(*) = count(distinct bill_on) and count(*) = (select made from pb.bill_plan, t_p where bill_plan.id = t_p.id) from pb.bill, t_p where plan_id = t_p.id), true);
select test.ok('the next date is shown and ahead', (select next_on > app._today() from pb.bill_plan, t_p where bill_plan.id = t_p.id));
select app.ledger_sweep(500);
select test.eq('it is booked by itself: cost, tax credit, owed', pg_temp.entry('bill:' || (select bill.id from pb.bill, t_p where plan_id = t_p.id and bill_on = '2026-02-28')), '1300=1300,2010=-11300,5200=10000');
select test.eq('a To do says to pay it', (select title from pb.todo where dedupe = 'billpay:' || (select bill.id from pb.bill, t_p where plan_id = t_p.id and bill_on = '2026-02-28')), 'Pay Four Hosting: 113.00 CAD');
select pg_temp.d('a', 'admin_do', 'bill_file_add', jsonb_build_object('id', (select bill.id from pb.bill, t_p where plan_id = t_p.id and bill_on = '2026-02-28'), 'file_key', 'bills/2026/02/' || gen_random_uuid() || '.pdf', 'file_type', 'application/pdf', 'file_sha256', repeat('4', 64)));
select test.throws('its receipt is added once', $$select pg_temp.d('a', 'admin_do', 'bill_file_add', jsonb_build_object('id', (select bill.id from pb.bill, t_p where plan_id = t_p.id and bill_on = '2026-02-28'), 'file_key', 'bills/2026/02/' || gen_random_uuid() || '.pdf', 'file_type', 'application/pdf', 'file_sha256', repeat('5', 64)))$$, 'file already');
select pg_temp.d('a', 'admin_do', 'bill_plan_stop', jsonb_build_object('id', (select id from t_p)));
select test.throws('stopped once', $$select pg_temp.d('a', 'admin_do', 'bill_plan_stop', jsonb_build_object('id', (select id from t_p)))$$, 'does not repeat');
select test.eq('a stopped one makes no more bills', (app.books_tick() ->> 'bills')::int, 0);

-- ------------------------------------------------------------------ 2. an invoice to anyone
-- by hand: 1.5 x 99.99 = 149.985, so 149.99; 2 x 10.00 = 20.00; together 169.99. 13% on top: 22.0987, so 22.10; total 192.09.
insert into pb.tax_rule (region, label, rate_pct, included, active) values ('ZZ-A', 'HST', 13, false, true), ('ZZ-I', 'VAT', 13, true, true);
create function pg_temp.inv(p jsonb) returns uuid language sql as $$ select (pg_temp.d('a', 'admin_do', 'sent_invoice_save', jsonb_build_object('buyer_name', 'Example Buyer Ltd', 'buyer_email', 'buyer4@example.test', 'currency', 'USD', 'pay_note', 'Bank details on request', 'due_on', app._today() + 14,
  'lines', '[{"text":"Hours of work","qty":"1.5","price":"99.99"},{"text":"Stickers","qty":"2","price":"10"},{"text":"","qty":"","price":""}]'::jsonb) || p) ->> 'id')::uuid $$;
create temp table t_i as select pg_temp.inv('{"tax_region":"ZZ-A"}') id, pg_temp.inv('{"tax_region":"ZZ-I"}') inc, pg_temp.inv('{}') free;
select test.eq('tax on top, rounded to the cent', (select subtotal_cents || ':' || tax_cents || ':' || total_cents from pb.sent_invoice s, t_i where s.id = t_i.id), '16999:2210:19209');
select test.eq('tax inside the price: 169.99 less 169.99 / 1.13 is 19.56', (select tax_cents || ':' || total_cents from pb.sent_invoice s, t_i where s.id = t_i.inc), '1956:16999');
select test.throws('an invoice of zero is refused', $$select pg_temp.inv('{"lines":[{"text":"Nothing","qty":"1","price":"0"}]}')$$, 'total is zero');
select test.throws('an address with a mistake is refused', $$select pg_temp.inv('{"buyer_email":"buyer at example"}')$$, 'email address');
select test.throws('support cannot write one', $$select pg_temp.d('sup', 'admin_do', 'sent_invoice_save', '{}')$$, 'administrators');
select test.eq('a draft has no number and is not in the books', (select count(*) from pb.sent_invoice s where s.number is not null and s.id in (select id from t_i)) + (select count(*) from app._ledger_waiting() where k like 'sinv:%'), 0::bigint);
create temp table t_no as select last_no from pb.sent_invoice_counter;
create temp table t_nw as select pg_temp.inv('{"pay_note":"  "}') id;
select test.throws('one that does not say how to pay is not sent', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select id from t_nw)))$$, 'does not say how to pay');
select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', (select id from t_nw)));
select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select id from t_i)));
select test.throws('sent once', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select id from t_i)))$$, 'sent already');
update pb.sent_invoice set due_on = app._today() - 1 where id = (select inc from t_i);
select test.throws('one that cannot be sent takes no number', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select inc from t_i)))$$, 'due date is over');
update pb.sent_invoice set due_on = app._today() + 1 where id = (select inc from t_i);
select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select inc from t_i)));
select test.eq('numbers run without a gap', (select string_agg(number, ',' order by number) from pb.sent_invoice s where s.id in (select id from t_i union select inc from t_i)), (select 'INV-' || to_char(last_no + 1, 'FM000000') || ',INV-' || to_char(last_no + 2, 'FM000000') from t_no));
select test.eq('one email goes to the buyer', (select count(*) from pb.comms_mail where code = 'invoice_sent' and to_address = 'buyer4@example.test' and vars ->> 'amount' = '192.09 USD'), 1::bigint);
select test.throws('sent again only after a while', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_again', jsonb_build_object('id', (select id from t_i)))$$, 'a moment ago');
select test.throws('a sent invoice is never changed', $$update pb.sent_invoice set total_cents = 1 where id = (select id from t_i)$$, 'never changed');
select test.throws('and never deleted', $$delete from pb.sent_invoice where id = (select id from t_i)$$, 'never deleted');
-- by hand, in the books: sent at 1.40: 268.93 owed, 30.94 tax, 237.99 income. 100.00 paid at 1.50 is 150.00 and clears 140.00; 92.09 paid is 138.14 and clears the 128.93 left
alter table pb.sent_invoice disable trigger sent_invoice_frozen;
update pb.sent_invoice set issued_at = ((app._today() - 20) + time '12:00') at time zone 'America/Toronto' where id = (select id from t_i);
alter table pb.sent_invoice enable trigger sent_invoice_frozen;
select test.throws('more than is due is refused', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '192.10', 'paid_from', '1010', 'ref', 'wire 1'))$$, 'Only 192.09 USD');
select test.throws('zero is refused', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '0', 'paid_from', '1010', 'ref', 'wire 1'))$$, 'above zero');
create temp table t_h as select (pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '100', 'paid_from', '1010', 'ref', 'wire 1')) ->> 'payment') x, null::uuid h1, null::uuid h2;
select test.throws('the same payment pressed twice is refused', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '50', 'paid_from', '1010', 'ref', 'Wire 1'))$$, 'recorded already');
select test.eq('part paid is still due', (select app._sent_invoice_json(s) ->> 'status' || ':' || (app._sent_invoice_json(s) ->> 'paid_cents') from pb.sent_invoice s, t_i where s.id = t_i.id), 'due:10000');
select test.throws('a part paid invoice is not cancelled', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', (select id from t_i), 'reason', 'wrong one'))$$, 'Part of it is paid');
select app.ledger_sweep(500);
select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '92.09', 'paid_from', '1010', 'ref', 'wire 2'));
select app.ledger_sweep(500);
update t_h set h1 = (select id from pb.hand_payment where invoice_id = (select id from t_i) and ref = 'wire 1'), h2 = (select id from pb.hand_payment where invoice_id = (select id from t_i) and ref = 'wire 2');
select test.eq('the invoice is income and tax at the rate of its day', pg_temp.entry('sinv:' || (select id from t_i)), '1250=26893,2100=-3094,4000=-23799');
select test.eq('the first part clears its share', pg_temp.entry('paid:' || (select h1 from t_h)), '1010=15000,1250=-14000,5900=-1000');
select test.eq('the last part clears what is left', pg_temp.entry('paid:' || (select h2 from t_h)), '1010=13814,1250=-12893,5900=-921');
select test.eq('it is paid', (select status from pb.sent_invoice s, t_i where s.id = t_i.id), 'paid');
select test.throws('and nothing more is due', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '1', 'paid_from', '1010', 'ref', 'wire 3'))$$, 'Nothing is due');
-- cancelled: turned around in the books, its number stays
select test.throws('a reason is needed to cancel', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', (select inc from t_i)))$$, 'Say why');
select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', (select inc from t_i), 'reason', 'Wrong buyer'));
select app.ledger_sweep(500); select app.ledger_sweep(500);
select test.eq('a cancelled invoice leaves nothing in the books', (select sum(l.debit_cents - l.credit_cents) filter (where l.account_code = '1250') || ':' || count(distinct j.id) from app.journal j join app.journal_line l on l.journal_id = j.id where j.source_key in ('sinv:' || (select inc from t_i), 'sinvvoid:' || (select inc from t_i))), '0:2');
-- late: one To do, closed by the payment
select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select free from t_i)));
alter table pb.sent_invoice disable trigger sent_invoice_frozen;
update pb.sent_invoice set due_on = app._today() - 1 where id = (select free from t_i);
alter table pb.sent_invoice enable trigger sent_invoice_frozen;
select app.books_tick(); select app.books_tick();
select test.eq('an overdue invoice makes one To do', (select count(*) from pb.todo where dedupe = 'sinvlate:' || (select free from t_i)), 1::bigint);
select test.eq('and says overdue', (select app._sent_invoice_json(s) ->> 'status' from pb.sent_invoice s, t_i where s.id = t_i.free), 'overdue');
-- the payer's page: only with its key, and nothing of ours on it
select test.eq('the page opens with its key', (app.sent_invoice_page((select page_key from pb.sent_invoice s, t_i where s.id = t_i.free), 'ip4') ->> 'total_cents')::int, 16999);
select test.ok('a wrong key shows nothing', app.sent_invoice_page(repeat('a', 40), 'ip4') is null and app.sent_invoice_page('x', 'ip4') is null);
-- paid in crypto: the exact amount on the network marks it, once; a licence invoice never gets the same amount
insert into pb.pay_address (token, network, address) values ('USDF', 'trc20', 'FOURTESTADDRESS000000001') on conflict do nothing;
select test.throws('a coin invoice names its network', $$select pg_temp.inv('{"currency":"USDF"}')$$, 'network');
create temp table t_c as select pg_temp.inv('{"currency":"USDF","route":"USDF/trc20"}') id;
update pb.setting set value = '"USD, USDT, USDC, USDF"' where key = 'ledger_usd_tokens';
select pg_temp.d('a', 'admin_do', 'sent_invoice_send', jsonb_build_object('id', (select id from t_c)));
select test.ok('the address is watched and its page shows it', app.pay_routes()::text like '%FOURTESTADDRESS000000001%' and app.sent_invoice_page((select page_key from pb.sent_invoice s, t_c where s.id = t_c.id), 'ip4') ->> 'address' = 'FOURTESTADDRESS000000001');
select test.ok('no email carries the address', not exists (select 1 from pb.comms_mail where vars::text like '%FOURTESTADDRESS%'));
select app.pay_match('USDF', 'trc20', 'fourtx00000001', (select pay_amount from pb.sent_invoice s, t_c where s.id = t_c.id), 1, null, now());
select test.eq('seen is not paid', (select status from pb.sent_invoice s, t_c where s.id = t_c.id), 'open');
select test.throws('a payment on its way stops a cancel', $$select pg_temp.d('a', 'admin_do', 'sent_invoice_void', jsonb_build_object('id', (select id from t_c), 'reason', 'not needed'))$$, 'is arriving');
select app.pay_match('USDF', 'trc20', 'fourtx00000001', (select pay_amount from pb.sent_invoice s, t_c where s.id = t_c.id), 9, null, now());
select app.pay_match('USDF', 'trc20', 'fourtx00000001', (select pay_amount from pb.sent_invoice s, t_c where s.id = t_c.id), 12, null, now());
select test.eq('confirmed is paid, once', (select s.status || ':' || (select count(*) from pb.hand_payment where invoice_id = s.id) from pb.sent_invoice s, t_c where s.id = t_c.id), 'paid:1');
select app.pay_match('USDF', 'trc20', 'fourtx00000002', 169.99, 9, null, now());
select test.eq('an amount without its tail belongs to nothing', (select status from pb.payment where txid = 'fourtx00000002'), 'unmatched');

-- ------------------------------------------------------------------ 3. partner commissions in one run
-- by hand: three of 3.333333 USDT are 9.999999, so 10.00 is sent. Booked at 1.40: 3.33 is 4.66 each, 13.98 together; 10.00 at 1.50 is 15.00; 1.02 is a currency difference
insert into pb.referral_partner (id, code, name, email, rate_pct, key_hash) values (test.id('f4:p1'), 'four1', 'Four Partner', 'partner4@example.test', 10, repeat('1', 64)), (test.id('f4:p2'), 'four2', 'Four Second', null, 10, repeat('2', 64));
insert into pb.cardholder (id, email) values (test.id('f4:h'), 'holder4@example.test');
create function pg_temp.com(p_who uuid, p_amount numeric, p_days int) returns bigint language plpgsql as $$
declare r uuid := gen_random_uuid(); v bigint; begin
  insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status) select r, test.id('f4:h'), o.id, o.business_id, 'cancelled' from pb.offer o limit 1;
  insert into pb.referral_commission (partner_id, request_id, base, rate_pct, amount, token, created_at) values (p_who, r, p_amount * 10, 10, p_amount, 'USDT', now() - make_interval(days => p_days)) returning id into v; return v; end $$;
update pb.referral_commission set status = 'void', voided_at = now() where status = 'owed';
select test.throws('a list of nothing is refused', $$select pg_temp.d('a', 'admin_do', 'payout_run_make')$$, 'Nothing is owed');
create temp table t_k as select pg_temp.com(test.id('f4:p1'), 3.333333, 20) a, pg_temp.com(test.id('f4:p1'), 3.333333, 20) b, pg_temp.com(test.id('f4:p1'), 3.333333, 20) c, pg_temp.com(test.id('f4:p2'), 0.001, 20) tiny, pg_temp.com(test.id('f4:p2'), 7, 1) late;
select test.throws('support cannot make a list', $$select pg_temp.d('sup', 'admin_do', 'payout_run_make')$$, 'administrators');
create temp table t_r as select (pg_temp.d('a', 'admin_do', 'payout_run_make', jsonb_build_object('until', app._today() - 5)) ->> 'id')::uuid id;
select test.throws('pressed twice: the second list is empty', $$select pg_temp.d('a', 'admin_do', 'payout_run_make', jsonb_build_object('until', app._today() - 5))$$, 'Nothing is owed');
create temp table t_st as select s.id from pb.payout_statement s, t_r where run_id = t_r.id;
select test.eq('one statement, without the later one and without the part of a cent', (select count(*) from t_st), 1::bigint);
select test.eq('the statement adds up', (pg_temp.d('a', 'admin_read', 'payout_statement', jsonb_build_object('id', (select id from t_st))) ->> 'cents'), '1000');
select test.throws('one on a list is not paid by itself', $$select pg_temp.d('a', 'admin_do', 'referral_commission_paid', jsonb_build_object('id', (select a from t_k), 'ref', 'tx-single'))$$, 'payout list');
select test.throws('a payout needs its reference', $$select pg_temp.d('a', 'admin_do', 'payout_paid', jsonb_build_object('id', (select id from t_st)))$$, 'reference of the transfer');
select app.ledger_sweep(500);
select pg_temp.d('a', 'admin_do', 'payout_paid', jsonb_build_object('id', (select id from t_st), 'ref', 'tx-four-run'));
select test.throws('and is paid once', $$select pg_temp.d('a', 'admin_do', 'payout_paid', jsonb_build_object('id', (select id from t_st), 'ref', 'tx-four-run'))$$, 'not open');
select app.ledger_sweep(500);
select test.eq('one entry for the whole payout, no cent lost', pg_temp.entry((select journal_key from pb.hand_payment where statement_id = (select id from t_st))), '1100=-1500,2000=1398,5900=102');
select test.eq('nothing is booked twice', (select count(*) from app.journal where source_key = 'commpaid:' || (select a from t_k)), 0::bigint);
select test.eq('the partner gets one email', (select count(*) from pb.comms_mail where to_address = 'partner4@example.test' and vars ->> 'amount' = '10.00 USDT'), 1::bigint);
-- above the limit of one Admin
create temp table t_big as select pg_temp.com(test.id('f4:p2'), 400, 1) id;
create temp table t_r2 as select (pg_temp.d('a', 'admin_do', 'payout_run_make') ->> 'id')::uuid id;
create temp table t_st2 as select s.id from pb.payout_statement s, t_r2 where run_id = t_r2.id;
select test.eq('above the limit it waits', (select status from pb.payout_run r, t_r2 where r.id = t_r2.id), 'waiting');
select test.throws('nothing on it is paid before', $$select pg_temp.d('b', 'admin_do', 'payout_paid', jsonb_build_object('id', (select id from t_st2), 'ref', 'tx-early'))$$, 'second Admin');
select test.throws('the one who asked does not approve', $$select pg_temp.d('a', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select approval_id from pb.payout_run r, t_r2 where r.id = t_r2.id), 'approve', true))$$, 'second Admin');
select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select approval_id from pb.payout_run r, t_r2 where r.id = t_r2.id), 'approve', false));
select test.eq('declined: everything is owed again', (select count(*) from app._payout_owed(app._today()) where cents = 40700), 1::bigint);
select test.throws('a big one is not paid by itself either', $$select pg_temp.d('a', 'admin_do', 'referral_commission_paid', jsonb_build_object('id', (select id from t_big), 'ref', 'tx-big-one'))$$, 'cannot pay this alone: it is above');
update t_r2 set id = (pg_temp.d('a', 'admin_do', 'payout_run_make') ->> 'id')::uuid;
select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select approval_id from pb.payout_run r, t_r2 where r.id = t_r2.id), 'approve', true));
select pg_temp.d('a', 'admin_do', 'payout_paid', jsonb_build_object('id', (select s.id from pb.payout_statement s, t_r2 where run_id = t_r2.id), 'ref', 'tx-approved'));
select test.eq('approved, it is paid', (select status from pb.referral_commission c, t_big where c.id = t_big.id), 'paid');
select pg_temp.com(test.id('f4:p1'), 5, 1);
update t_r2 set id = (pg_temp.d('a', 'admin_do', 'payout_run_make') ->> 'id')::uuid;
select pg_temp.d('a', 'admin_do', 'payout_run_stop', jsonb_build_object('id', (select id from t_r2)));
select test.eq('a stopped list gives back what is not paid', (select count(*) from app._payout_owed(app._today()) where cents = 500), 1::bigint);
select test.throws('and is stopped once', $$select pg_temp.d('a', 'admin_do', 'payout_run_stop', jsonb_build_object('id', (select id from t_r2)))$$, 'finished');

-- ------------------------------------------------------------------ 4. a payment corrected by hand
-- by hand: 113.00 paid from the bank was really paid from the wallet: bank back to 0, wallet 113.00 less, still one debt cleared
create temp table t_b as select bill.id from pb.bill, t_p where plan_id = t_p.id and bill_on = '2026-02-28';
select pg_temp.d('b', 'admin_do', 'bill_paid', jsonb_build_object('id', (select id from t_b), 'paid_from', '1010', 'paid_on', app._today() - 2));
select test.ok('the To do to pay it is done', (select done_at is not null from pb.todo where dedupe = 'billpay:' || (select id from t_b)));
create temp table t_f as select h.id, h.journal_key from pb.hand_payment h, t_b where bill_id = t_b.id;
select test.throws('not before it is in the books', $$select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from t_f), 'what', 'undo', 'reason', 'Never sent'))$$, 'not in the books yet');
select app.ledger_sweep(500);
select test.throws('support cannot correct', $$select pg_temp.d('sup', 'admin_do', 'payment_fix', '{}')$$, 'administrators');
select test.throws('a reason is needed', $$select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from t_f), 'what', 'undo', 'reason', ' '))$$, 'Say why');
select test.throws('a change that changes nothing is refused', $$select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from t_f), 'what', 'change', 'paid_from', '1010', 'reason', 'No change'))$$, 'Nothing changes');
select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from t_f), 'what', 'change', 'paid_from', '1100', 'reason', 'Paid from the wallet'));
select test.throws('pressed twice is refused', $$select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from t_f), 'what', 'change', 'paid_from', '1100', 'reason', 'Paid from the wallet'))$$, 'corrected already');
select app.ledger_sweep(500);
create function pg_temp.sums(p_bill uuid) returns text language sql as $$ select string_agg(a || '=' || c, ',' order by a) from (select l.account_code a, sum(l.debit_cents - l.credit_cents) c from app.journal_line l join app.journal j on j.id = l.journal_id
  where j.source_key in (select journal_key from pb.hand_payment where bill_id = p_bill) group by 1) q $$;
select test.eq('three entries: the old one, its reversal and the new one', (select count(*) from app.journal where source_key in (select journal_key from pb.hand_payment h, t_b where bill_id = t_b.id)), 3::bigint);
select test.eq('the bank is back, the wallet paid, one debt is cleared', pg_temp.sums((select id from t_b)), '1010=0,1100=-11300,2010=11300');
select test.eq('the bill shows the right account', (select paid_from from pb.bill, t_b where bill.id = t_b.id), '1100');
select test.ok('the audit log has the reason', exists (select 1 from pb.audit_log where action = 'payment_corrected' and detail ->> 'reason' = 'Paid from the wallet'));
select test.throws('a recorded payment is never changed', $$update pb.hand_payment set cents = 1 where id = (select id from t_f)$$, 'never changed');
select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select h.id from pb.hand_payment h, t_b where bill_id = t_b.id and replaces is not null), 'what', 'undo', 'reason', 'It was another bill'));
select test.eq('undone: the bill is not paid and the books are at zero', (select (paid_on is null)::text from pb.bill, t_b where bill.id = t_b.id) || ':' || pg_temp.sums((select id from t_b)), 'true:1010=0,1100=0,2010=0');
select pg_temp.d('b', 'admin_do', 'bill_paid', jsonb_build_object('id', (select id from t_b), 'paid_from', '1010', 'paid_on', app._today() - 1));
select app.ledger_sweep(500);
select test.eq('paid again later it is booked again', pg_temp.sums((select id from t_b)), '1010=-11300,1100=0,2010=11300');
-- part of an invoice: 100.00 was really 90.00, so the invoice is due again and 10.00 is missing; then moved to another invoice
select pg_temp.d('c', 'admin_do', 'payment_fix', jsonb_build_object('id', (select h1 from t_h), 'what', 'change', 'amount', '90', 'reason', 'The bank shows 90.00'));
select test.eq('an invoice is due again when less arrived', (select status || ':' || app._sent_invoice_paid(s.id) from pb.sent_invoice s, t_i where s.id = t_i.id), 'open:18209');
select app.ledger_sweep(500);
select pg_temp.d('c', 'admin_do', 'sent_invoice_pay', jsonb_build_object('id', (select id from t_i), 'amount', '10', 'paid_from', '1010', 'ref', 'wire 4'));
select app.ledger_sweep(500);
select test.eq('and the last part clears it to the cent', (select sum(l.debit_cents - l.credit_cents) from app.journal_line l join app.journal j on j.id = l.journal_id where l.account_code = '1250' and (j.source_key = 'sinv:' || (select id from t_i) or j.source_key in (select journal_key from pb.hand_payment where invoice_id = (select id from t_i)))), 0::numeric);
select test.throws('more than is due on the other invoice is refused', $$select pg_temp.d('c', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from pb.hand_payment where ref = 'wire 4'), 'what', 'change', 'amount', '170', 'invoice', (select free from t_i), 'reason', 'For the other one'))$$, 'Only 169.99 USD');
select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select h.id from pb.hand_payment h, t_b where bill_id = t_b.id and app._pay_live(h)), 'what', 'change', 'paid_on', app._today(), 'reason', 'One day later'));
-- above the limit in one day: the sum counts (three corrections of 113.00 CAD are 226.00 USD at 1.50, and 92.09 more), a second Admin decides
select test.eq('above the limit it waits for a second Admin', (pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select h2 from t_h), 'what', 'change', 'invoice', (select free from t_i), 'amount', '92.09', 'reason', 'Meant for the other one')) ->> 'waiting'), 'true');
select test.throws('asked once', $$select pg_temp.d('b', 'admin_do', 'payment_fix', jsonb_build_object('id', (select h2 from t_h), 'what', 'undo', 'reason', 'Again please'))$$, 'waits for a second Admin');
select test.eq('nothing changed yet', (select app._pay_live(h) from pb.hand_payment h, t_h where h.id = t_h.h2), true);
select test.throws('not by the one who asked', $$select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from pb.card_approval where kind = 'payment_fix' and decided_at is null), 'approve', true))$$, 'second Admin');
select pg_temp.d('a', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from pb.card_approval where kind = 'payment_fix' and decided_at is null), 'approve', true));
select app.ledger_sweep(500);
select test.eq('approved: the payment is on the other invoice', (select string_agg(status || '=' || app._sent_invoice_paid(s.id), ',' order by s.created_at, s.total_cents desc) from pb.sent_invoice s, t_i where s.id = t_i.id) || ';' || (select app._sent_invoice_paid(free) from t_i), 'open=10000;9209');
-- a payout taken back: the commissions are owed again, and the debt is back in the books
select test.throws('a payment matched on the network is not changed', $$select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from pb.hand_payment where on_chain and ref = 'fourtx00000001'), 'what', 'undo', 'reason', 'Try this'))$$, 'on the network');
select pg_temp.d('a', 'admin_do', 'payment_fix', jsonb_build_object('id', (select id from pb.hand_payment where statement_id = (select id from t_st)), 'what', 'undo', 'reason', 'The transfer failed'));
select test.eq('a payout that failed is owed again', (select string_agg(status, ',') from pb.referral_commission, t_k where id in (t_k.a, t_k.b, t_k.c)), 'owed,owed,owed');
select pg_temp.d('a', 'admin_do', 'payout_paid', jsonb_build_object('id', (select id from t_st), 'ref', 'tx-four-again'));
select app.ledger_sweep(500);
select test.eq('and is paid again on the same statement', (select paid_ref || ':' || cents from pb.payout_statement s, t_st where s.id = t_st.id), 'tx-four-again:1000');
select test.eq('no entry is out of balance', (select sum(debit_cents) - sum(credit_cents) from app.journal_line), 0::numeric);
select test.eq('nothing of this failed to post', (select count(*) from pb.todo where source = 'ledger_failed' and done_at is null and dedupe ~ '^ledger:(sinv|paid|bill)'), 0::bigint);
select test.ok('the pages read', pg_temp.d('a', 'admin_read', 'bill_plans') ? 'rows' and pg_temp.d('a', 'admin_read', 'sent_invoices') ? 'rows' and pg_temp.d('a', 'admin_read', 'payouts') ? 'runs' and pg_temp.d('a', 'admin_read', 'hand_payments') ? 'rows');
select test.throws('growth sees none of it', $$select pg_temp.d('gro', 'admin_read', 'hand_payments')$$, 'administrators');
update pb.setting set value = '"USD, USDT, USDC"' where key = 'ledger_usd_tokens';
