select test.suite('concierge');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
create temp table t_k as select test.mk_staff('Kai', 'admin') as adm, test.mk_staff('Sol', 'super_admin') as sup;
create function pg_temp.adm(p_name text, p jsonb) returns jsonb language sql as $$ select app.door((select adm from t_k), 'admin_do', p_name, p) $$;
create function pg_temp.signin(p_email text, p_c text) returns uuid language plpgsql as $$ begin perform app.ch_login_start(p_email, repeat(p_c, 64), 'k' || p_c); return app.ch_login_finish(repeat(p_c, 64)); end $$;
create temp table t_b as select (pg_temp.adm('business_save', '{"slug":"alpha-co","name":"Alpha Co","origins":"https://alpha.example.test"}') ->> 'id')::uuid as alpha,
  (pg_temp.adm('business_save', '{"slug":"beta-co","name":"Beta Co"}') ->> 'id')::uuid as beta;
select test.throws('an origin must be https', $$select pg_temp.adm('business_save', '{"slug":"bad-co","name":"Bad","origins":"http://x.example.test"}')$$, 'allowed origin');
select pg_temp.adm('business_member_add', jsonb_build_object('business_id', (select alpha from t_b), 'email', 'alice@example.test'));
select pg_temp.adm('business_member_add', jsonb_build_object('business_id', (select beta from t_b), 'email', 'bob@example.test'));
create temp table t_u as select pg_temp.signin('alice@example.test', 'd') as alice, pg_temp.signin('bob@example.test', 'e') as bob, pg_temp.signin('cara@example.test', 'f') as cara;
create temp table t_o as select app.biz_offer_save((select alice from t_u), jsonb_build_object('business_id', (select alpha from t_b), 'title', 'Alpha test offer', 'summary', 'A test offer from Alpha for the suite.')) as a,
  app.biz_offer_save((select bob from t_u), jsonb_build_object('business_id', (select beta from t_b), 'title', 'Beta test offer', 'summary', 'A test offer from Beta for the suite.')) as b;
select test.throws('a business admin cannot add an offer to another business', format($$select app.biz_offer_save(%L, %L)$$, (select alice from t_u), jsonb_build_object('business_id', (select beta from t_b), 'title', 'Sneaky offer', 'summary', 'Not allowed to exist here.')), 'not your business');
select test.eq('offers are hidden while concierge is off', jsonb_array_length(app.concierge_offers() -> 'offers'), 0);
select test.throws('requests are refused while off', format($$select app.cg_request(%L, %L, 'hi')$$, (select cara from t_u), (select a from t_o)), 'closed');
select pg_temp.adm('setting_set', '{"key":"concierge_on","value":true}');
select test.eq('offers show when on', jsonb_array_length(app.concierge_offers() -> 'offers'), 2);
select test.eq('the widget list is one business only', jsonb_array_length(app.concierge_offers('alpha-co') -> 'offers'), 1);
create temp table t_r as select app.cg_request((select cara from t_u), (select a from t_o), 'Two seats please') as ra, app.cg_request((select cara from t_u), (select b from t_o), null) as rb;
select test.throws('one open request per offer', format($$select app.cg_request(%L, %L, 'again')$$, (select cara from t_u), (select a from t_o)), 'already have');
-- a business admin sees only their own business
select test.eq('Alpha sees one request', jsonb_array_length(app.biz_home((select alice from t_u)) -> 'requests'), 1);
select test.eq('Alpha sees its own request', app.biz_home((select alice from t_u)) -> 'requests' -> 0 ->> 'id', (select ra::text from t_r));
select test.ok('the requester is masked for the business', app.biz_home((select alice from t_u)) -> 'requests' -> 0 ->> 'who' = 'c***@example.test');
select test.throws('Alpha cannot quote Beta''s request', format($$select app.biz_quote(%L, %L, 10, 'USDT', 'trc20')$$, (select alice from t_u), (select rb from t_r)), 'not yours');
select test.throws('a quote needs a receiving address', format($$select app.biz_quote(%L, %L, 10, 'USDT', 'trc20')$$, (select alice from t_u), (select ra from t_r)), 'No receiving address');
select test.throws('an admin cannot set a receiving address', $$select pg_temp.adm('pay_address_set', '{"token":"USDT","network":"trc20","address":"TEST-ADDRESS-0000000000000001"}')$$, 'not available');
select app.door((select sup from t_k), 'super_do', 'pay_address_set', '{"token":"usdt","network":"TRC20","address":"TEST-ADDRESS-0000000000000001"}');
create temp table t_q as select app.biz_quote((select alice from t_u), (select ra from t_r), 25, 'usdt', 'TRC20') as q;
select test.ok('the amount to pay is the price plus a unique remainder', (select (q ->> 'pay_amount')::numeric > 25 and (q ->> 'pay_amount')::numeric < 25.01 from t_q));
select test.throws('one quote per request', format($$select app.biz_quote(%L, %L, 30, 'USDT', 'trc20')$$, (select alice from t_u), (select ra from t_r)), 'already has an answer');
select test.eq('the cardholder sees the address and amount', (select x ->> 'address' from jsonb_array_elements(app.cg_my((select cara from t_u))) x where x ->> 'status' = 'quoted'), 'TEST-ADDRESS-0000000000000001');
select test.eq('another cardholder sees none of it', jsonb_array_length(app.cg_my((select alice from t_u))), 0);
-- payment on the test chain
select test.throws('nobody else can pay for the request', format($$select app.fake_pay(%L, %L)$$, (select bob from t_u), (select ra from t_r)), 'Nothing to pay');
select app.fake_pay((select cara from t_u), (select ra from t_r));
select test.eq('the watcher lists the open quote', jsonb_array_length(app.pay_watch()), 1);
create temp table t_x as select x ->> 'txid' as txid, (x ->> 'amount')::numeric as amount from jsonb_array_elements(app.fake_chain_find('TEST-ADDRESS-0000000000000001', 'USDT', 'trc20')) x;
select test.eq('one confirmation is seen, not paid', app.pay_seen((select ra from t_r), (select txid from t_x), (select amount from t_x), 1) ->> 'status', 'seen');
select test.eq('still quoted below the confirmations setting', (select status from pb.concierge_request where id = (select ra from t_r)), 'quoted');
select test.eq('at 3 confirmations the order is paid', app.pay_seen((select ra from t_r), (select txid from t_x), (select amount from t_x), 3) ->> 'paid_now', 'true');
select test.eq('the request is paid', (select status from pb.concierge_request where id = (select ra from t_r)), 'paid');
select test.eq('the same transfer again changes nothing', app.pay_seen((select ra from t_r), (select txid from t_x), (select amount from t_x), 9) ->> 'paid_now', 'false');
select test.eq('one ledger row with chain, token and transaction id', (select count(*) || ':' || min(token) || ':' || min(network) from pb.payment where request_id = (select ra from t_r)), '1:USDT:trc20');
-- wrong amount and expiry
select app.biz_quote((select bob from t_u), (select rb from t_r), 40, 'USDT', 'trc20');
select test.eq('an underpayment is a mismatch', app.pay_seen((select rb from t_r), 'faketx_under_0001', 39.5, 5) ->> 'status', 'mismatch');
select test.eq('and stays unpaid with a to-do for a person', (select status from pb.concierge_request where id = (select rb from t_r)) || ':' || (select count(*) from pb.todo where source = 'payments' and done_at is null), 'quoted:1');
select test.eq('a transfer cannot pay two requests', app.pay_seen((select rb from t_r), (select txid from t_x), 40, 5) ->> 'ok', 'false');
create temp table t_r2 as select app.cg_request((select alice from t_u), (select b from t_o), null) as rc;
select app.biz_quote((select bob from t_u), (select rc from t_r2), 5, 'USDT', 'trc20');
update pb.concierge_request set expires_at = now() - interval '1 minute' where id = (select rc from t_r2);
select app.pay_watch();
select test.eq('a quote past its time expires', (select status from pb.concierge_request where id = (select rc from t_r2)), 'expired');
select pg_temp.adm('setting_set', '{"key":"payments_mode","value":"live"}');
select test.throws('test payments refuse in live mode', format($$select app.fake_pay(%L, %L)$$, (select cara from t_u), (select rb from t_r)), 'off');
select test.eq('the test chain answers nothing in live mode', jsonb_array_length(app.fake_chain_find('TEST-ADDRESS-0000000000000001', 'USDT', 'trc20')), 0);
select test.ok('the audit chain verifies', app.audit_chain_ok());
