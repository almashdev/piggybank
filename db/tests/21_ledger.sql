select test.suite('ledger');
-- the coin is booked at the stored rate of its day (0077): a rate of 1 keeps the round numbers of this suite; 77_books.sql tests other rates
insert into pb.fx_rate (day, base, quote, rate, source) select d, 'USD', 'CAD', 1, 'typed' from unnest(array[date '2026-02-28', app._today()]) d;
-- security: the books are reached through the door, never by the server role
set role service_role;
select test.throws('the server role cannot post to the books', $$select app.ledger_post('x:1', 'manual', current_date, null, 'x', '[]')$$, 'permission denied');
select test.throws('the server role cannot read a report', $$select app.ledger_report('{}')$$, 'permission denied');
select test.lives('the server role can run the sweep', $$select app.ledger_sweep(10)$$);
reset role;
select test.eq('the starter chart and PiggyBank accounts exist', (select count(*) from app.ledger_account where code in ('1100', '2000', '2100', '4010', '5100')), 5::bigint);

create temp table t_l as select test.mk_staff('LedgerLena', 'admin') as adm, test.mk_staff('LedgerSam', 'support') as sup;
select test.throws('support cannot open the books', format($$select app.door(%L, 'admin_read', 'accounting', '{"view":"tb"}')$$, (select sup from t_l)), 'administrators');
select test.eq('an admin opens the trial balance', app.door((select adm from t_l), 'admin_read', 'accounting', '{"view":"tb"}') ->> 'view', 'tb');

-- one entry always balances and is never changed
select test.throws('an unbalanced entry is refused', $$select app.ledger_post('t:bad', 'manual', current_date, null, 'bad', '[{"a":"1100","cents":500},{"a":"4010","cents":-400}]')$$, 'balance');
select test.ok('a balanced entry posts', app.ledger_post('t:ok', 'manual', current_date, null, 'ok', '[{"a":"1100","cents":500},{"a":"4010","cents":-500}]') is not null);
select test.eq('the same event posts once', app.ledger_post('t:ok', 'manual', current_date, null, 'ok', '[{"a":"1100","cents":500},{"a":"4010","cents":-500}]'), null::bigint);
select test.throws('an entry cannot be changed', $$update app.journal set memo = 'changed' where source_key = 't:ok'$$, 'reversing');
select test.throws('an entry cannot be removed', $$delete from app.journal_line$$, 'reversing');
select test.eq('odd cents are kept when an amount is split', (select sum((x ->> 'cents')::bigint) from jsonb_array_elements(app.ledger_alloc(1001, '[{"a":"4010","cents":1},{"a":"2100","cents":1},{"a":"2000","cents":1}]')) x), 1001::numeric);

-- a manual entry through the door, then its reversal
select app.door((select adm from t_l), 'admin_do', 'ledger_entry', '{"memo":"Opening float","account_1":"1100","debit_1":"10.00","account_2":"3000","credit_2":"10.00"}');
-- (the earlier test entry is dated by the database clock and the view runs on Toronto's date, so the two agree only part of the day: count this entry by its memo)
select test.eq('the manual entry is in the journal view', (select count(*) from jsonb_array_elements(app.door((select adm from t_l), 'admin_read', 'accounting', '{"view":"journal"}') -> 'rows') r where r ->> 'memo' = 'Opening float'), 1::bigint);
select test.throws('debits must equal credits', format($$select app.door(%L, 'admin_do', 'ledger_entry', '{"memo":"Off","account_1":"1100","debit_1":"10","account_2":"3000","credit_2":"9"}')$$, (select adm from t_l)), 'must be equal');
select app.door((select adm from t_l), 'admin_do', 'ledger_entry', jsonb_build_object('action', 'reverse', 'id', (select id from app.journal where memo = 'Opening float')));
select test.eq('a reversed entry nets to zero', (select sum(debit_cents) - sum(credit_cents) from app.journal_line l join app.journal j on j.id = l.journal_id where j.memo like '%Opening float%' and l.account_code = '1100'), 0::numeric);

-- concierge invoice, referral commission and its payment post once, on the Toronto day
insert into pb.cardholder (id, email) values (test.id('ledger-lc'), 'ledger@example.test');
insert into pb.business (id, slug, name) values (test.id('ledger-lb'), 'ledger-co', 'Ledger Co');
insert into pb.offer (id, business_id, title, summary) values (test.id('ledger-lo'), test.id('ledger-lb'), 'Ledger offer', 'An offer used by the ledger tests.');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, token, network, address, pay_amount, quoted_at, expires_at, paid_at)
  values (test.id('ledger-lr'), test.id('ledger-lc'), test.id('ledger-lo'), test.id('ledger-lb'), 'paid', 113, 'USDT', 'ledger', 'TEST-LEDGER-ADDRESS-00001', 113.001, now(), now() + interval '1 hour', now());
-- 03:30 UTC on 1 March is 22:30 on 28 February in Toronto
insert into pb.invoice (number, request_id, cardholder_id, business_id, issued_at, seller, buyer_email, description, price, discount, tax_label, tax_rate, tax_amount, total, paid, token, network)
  values ('PB-900001', test.id('ledger-lr'), test.id('ledger-lc'), test.id('ledger-lb'), '2026-03-01 03:30:00+00', 'Ledger Co', 'ledger@example.test', 'Ledger offer', 100, 0, 'HST', 13, 13, 113, 113.001, 'USDT', 'ledger');
insert into pb.referral_partner (id, code, name, rate_pct, key_hash) values (test.id('ledger-lp'), 'ledg1', 'Ledger Pal', 10, repeat('9', 64));
insert into pb.referral_commission (partner_id, request_id, base, rate_pct, amount, token) values (test.id('ledger-lp'), test.id('ledger-lr'), 100, 10, 10, 'USDT');
select test.eq('the sweep posts the invoice and the commission', app.ledger_sweep(100) ->> 'posted', '2');
select test.eq('a second sweep posts nothing', app.ledger_sweep(100) ->> 'posted', '0');
select test.eq('the invoice is dated on the Toronto day, not the UTC day', (select posted_on::text from app.journal where source_key = 'inv:' || (select id from pb.invoice where number = 'PB-900001')), '2026-02-28');
select test.eq('revenue is the total less tax', (select credit_cents from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = 'inv:' || (select id from pb.invoice where number = 'PB-900001') and l.account_code = '4010'), 10000::bigint);
select test.eq('tax is held as payable', (select credit_cents from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = 'inv:' || (select id from pb.invoice where number = 'PB-900001') and l.account_code = '2100'), 1300::bigint);
select test.eq('the partner is owed the commission', (select sum(credit_cents - debit_cents) from app.journal_line where account_code = '2000' and party_id = test.id('ledger-lp')), 1000::numeric);
update pb.referral_commission set status = 'paid', paid_at = now() where partner_id = test.id('ledger-lp');
select test.eq('a paid commission posts once and clears what is owed', app.ledger_sweep(100) ->> 'posted', '1');
select test.eq('nothing is owed after payment', (select coalesce(sum(credit_cents - debit_cents), 0) from app.journal_line where account_code = '2000'), 0::numeric);
select test.eq('the trial balance balances', (select sum(debit_cents) - sum(credit_cents) from app.journal_line), 0::numeric);
select test.eq('the tax return shows the tax collected on line 103', (select (x ->> 'cents')::bigint from jsonb_array_elements(app.ledger_report('{"view":"tax","from":"2026-02-01","to":"2026-02-28"}') -> 'lines') x where x ->> 'line' = '103'), 1300::bigint);

-- month close and lock: an automatic entry in a closed month lands in the next open one; a manual one is refused
select app.door((select adm from t_l), 'admin_do', 'ledger_period', '{"month":"2026-02-01"}');
select test.throws('a manual entry in a closed month is refused', $$select app.ledger_post('t:closed', 'manual', '2026-02-10', null, 'closed', '[{"a":"1100","cents":1},{"a":"4010","cents":-1}]')$$, 'closed');
select test.ok('an automatic entry in a closed month is posted', app.ledger_post('t:auto', 'invoice', '2026-02-10', null, 'auto', '[{"a":"1100","cents":1},{"a":"4010","cents":-1}]') is not null);
select test.eq('it moves to the next open month and keeps its event date', (select posted_on::text || ' ' || event_on::text from app.journal where source_key = 't:auto'), '2026-03-01 2026-02-10');
select test.throws('support cannot reopen a month', format($$select app.door(%L, 'admin_do', 'ledger_period', '{"action":"reopen","month":"2026-02-01"}')$$, (select sup from t_l)), 'administrators');
select app.door((select adm from t_l), 'admin_do', 'ledger_period', '{"action":"reopen","month":"2026-02-01"}');
select test.eq('the actions are in the audit log', (select count(*) from pb.audit_log where action in ('ledger.entry', 'ledger.reverse', 'ledger.close', 'ledger.reopen')) >= 3, true);
