select test.suite('licensing');
update pb.setting set value = 'true' where key = 'concierge_on';
update pb.setting set value = '"fake"' where key = 'payments_mode';
update pb.setting set value = '2' where key = 'pay_confirmations';
update pb.setting set value = '1' where key = 'licence_day';
create temp table t_ls as select test.mk_staff('LicLena', 'admin') as lena, test.mk_staff('LicSam', 'support') as sam, test.mk_staff('LicSue', 'super_admin') as sue;
insert into pb.business (id, slug, name) values (test.id('la'), 'lic-alpha', 'Alpha Licensee'), (test.id('lb'), 'lic-beta', 'Beta Licensee');
insert into pb.offer (id, business_id, title, summary) values (test.id('loa'), test.id('la'), 'Alpha offer', 'An offer of the first licensee.'), (test.id('lob'), test.id('lb'), 'Beta offer', 'An offer of the second licensee.');
insert into pb.pay_address (token, network, address) values ('USDT', 'lic', 'TEST-LICENCE-ADDRESS-0001');
select app.ch_login_start('ana@example.test', repeat('d', 63) || '1', 'l1');
select app.ch_login_start('licben@example.test', repeat('d', 63) || '2', 'l2');
select app.ch_login_start('cy@example.test', repeat('d', 63) || '3', 'l3');
create temp table t_lh as select app.ch_login_finish(repeat('d', 63) || '1') as ana, app.ch_login_finish(repeat('d', 63) || '2') as ben, app.ch_login_finish(repeat('d', 63) || '3') as cy;
insert into pb.business_member (business_id, cardholder_id) select test.id('la'), id from pb.cardholder where email = 'ana@example.test';
insert into pb.business_member (business_id, cardholder_id) select test.id('lb'), id from pb.cardholder where email = 'licben@example.test';

-- brand and sending domain
select test.throws('support cannot change a licensee', format($$select app.door(%L, 'admin_do', 'licensee_save', '{}')$$, (select sam from t_ls)), 'administrators');
select app.door((select lena from t_ls), 'admin_do', 'licensee_save', jsonb_build_object('id', test.id('la'), 'brand_name', 'Alpha Perks', 'brand_color', '#12AB34', 'logo_url', 'https://alpha.example.test/logo.png',
  'sending_domain', 'alpha.example.test', 'white_label', true, 'licence_fee', '250', 'licence_route', 'usdt/lic', 'billing_email', 'billing@alpha.example.test'));
select app.door((select lena from t_ls), 'admin_do', 'licensee_save', jsonb_build_object('id', test.id('lb'), 'brand_name', 'Beta Club', 'sending_domain', 'beta.example.test', 'white_label', true));
select test.throws('two licensees cannot share a sending domain', format($$select app.door(%L, 'admin_do', 'licensee_save', %L)$$, (select lena from t_ls), jsonb_build_object('id', test.id('lb'), 'sending_domain', 'alpha.example.test')), 'unique');
select test.throws('PiggyBank''s own domain is never a licensee''s', format($$select app.door(%L, 'admin_do', 'licensee_save', %L)$$, (select lena from t_ls), jsonb_build_object('id', test.id('lb'), 'sending_domain', 'mail.piggybank.cards')), 'check');
select test.throws('a logo must be an https address', format($$select app.door(%L, 'admin_do', 'licensee_save', %L)$$, (select lena from t_ls), jsonb_build_object('id', test.id('lb'), 'logo_url', 'javascript:alert(1)')), 'check');
select test.eq('the colour is kept in lower case', (select brand_color from pb.business where id = test.id('la')), '#12ab34');
select test.throws('an admin cannot verify a sending domain', format($$select app.door(%L, 'super_do', 'licensee_domain_verify', %L)$$, (select lena from t_ls), jsonb_build_object('id', test.id('la'), 'verified', true)), 'super admin');
select test.eq('unverified: the email goes out from PiggyBank''s own sender', (app.email_queue(jsonb_build_object('to', 'ana@example.test', 'code', 'concierge_quote', 'subject', 'Subject one', 'html', '<p>x</p>', 'text', 'x', 'category', 'transactional', 'business_id', test.id('la'), 'dedupe', 'lic-t1')) ->> 'status'), 'queued');
select test.ok('and carries no licensee sender', (select from_address is null and business_id = test.id('la') from pb.notification_outbox where dedupe = 'lic-t1'));
select test.eq('unverified: no licensee theme', app.email_brand(test.id('la')), null::jsonb);
select app.door((select sue from t_ls), 'super_do', 'licensee_domain_verify', jsonb_build_object('id', test.id('la'), 'verified', true));
select app.door((select sue from t_ls), 'super_do', 'licensee_domain_verify', jsonb_build_object('id', test.id('lb'), 'verified', true));
select test.eq('verified: the licensee theme', app.email_brand(test.id('la')) ->> 'name', 'Alpha Perks');
select app.email_queue(jsonb_build_object('to', 'ana@example.test', 'code', 'concierge_quote', 'subject', 'Subject two', 'html', '<p>x</p>', 'text', 'x', 'category', 'transactional', 'business_id', test.id('la'), 'dedupe', 'lic-t2'));
select test.eq('verified: the email goes out from the licensee''s own domain', (select from_address::text || '|' || from_name from pb.notification_outbox where dedupe = 'lic-t2'), 'hello@alpha.example.test|Alpha Perks');
select test.throws('an email of licensee A can never carry licensee B''s domain', $$insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, business_id, from_address)
  values ('concierge_quote', 'ana@example.test', 'Forged', 'x', 'x', 'transactional', test.id('la'), 'hello@beta.example.test')$$, 'own licensee');
select test.throws('nor be moved to licensee B with A''s sender', format($$update pb.notification_outbox set business_id = %L where dedupe = 'lic-t2'$$, test.id('lb')), 'own licensee');
select test.throws('a sender with no licensee is refused', $$insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, from_address) values ('x', 'ana@example.test', 'Forged', 'x', 'x', 'transactional', 'hello@alpha.example.test')$$, 'own licensee');
update pb.business set sending_domain = 'alpha2.example.test' where id = test.id('la');
select test.eq('a changed domain needs verifying again', (select sending_verified from pb.business where id = test.id('la')), false);
select test.eq('and mail queued before goes out from PiggyBank''s own sender', (select count(*) from jsonb_array_elements(app.email_due(50)) e where e ->> 'subject' = 'Subject two' and e ->> 'from_address' is null), 1::bigint);
update pb.business set sending_domain = 'alpha.example.test', sending_verified = true where id = test.id('la');

-- API keys
select test.throws('support cannot make an API key', format($$select app.door(%L, 'admin_do', 'api_key_add', '{}')$$, (select sam from t_ls)), 'administrators');
select app.door((select lena from t_ls), 'admin_do', 'api_key_add', jsonb_build_object('business_id', test.id('la'), 'label', 'Alpha site', 'prefix', 'pbk_alpha001', 'key_hash', repeat('a1', 32)));
select app.door((select lena from t_ls), 'admin_do', 'api_key_add', jsonb_build_object('business_id', test.id('lb'), 'label', 'Beta site', 'prefix', 'pbk_beta0001', 'key_hash', repeat('b1', 32)));
select test.eq('a wrong key gets nothing', app.api_read(repeat('0f', 32), 'offers', 'ip1'), null::jsonb);
select test.eq('key A reads only A''s offers', (select string_agg(o ->> 'title', ',') from jsonb_array_elements(app.api_read(repeat('a1', 32), 'offers', 'ip1') -> 'offers') o), 'Alpha offer');
select test.eq('key B reads only B''s offers', (select string_agg(o ->> 'title', ',') from jsonb_array_elements(app.api_read(repeat('b1', 32), 'offers', 'ip1') -> 'offers') o), 'Beta offer');
create temp table t_lr as select app.cg_request((select cy from t_lh), test.id('loa'), 'cy at alpha') as alpha, app.cg_request((select cy from t_lh), test.id('lob'), 'cy at beta') as beta;
select test.eq('key A sees only A''s orders', (select string_agg(o ->> 'id', ',') from jsonb_array_elements(app.api_read(repeat('a1', 32), 'orders', 'ip1') -> 'orders') o), (select alpha::text from t_lr));
select test.ok('the buyer is masked', (app.api_read(repeat('a1', 32), 'orders', 'ip1') -> 'orders' -> 0 ->> 'buyer') like 'c***@example.test');
select test.ok('the key''s use is recorded', (select last_used_at is not null from pb.api_key where prefix = 'pbk_alpha001'));
select app.door((select lena from t_ls), 'admin_do', 'api_key_revoke', jsonb_build_object('id', (select id from pb.api_key where prefix = 'pbk_beta0001')));
select test.eq('a revoked key gets nothing', app.api_read(repeat('b1', 32), 'offers', 'ip1'), null::jsonb);
select test.eq('an unknown resource is refused', app.api_read(repeat('a1', 32), 'secrets', 'ip1') ->> 'error', 'unknown');
update pb.setting set value = '2' where key = 'api_hourly_max';
select app.api_read(repeat('a1', 32), 'offers', 'ip2');
select test.eq('a key over its hourly ceiling is held back', app.api_read(repeat('a1', 32), 'offers', 'ip2') ->> 'error', 'rate');
update pb.setting set value = '600' where key = 'api_hourly_max';
delete from app.rate_limit_hits where key like 'apikey:%';

-- licence invoices
create temp table t_lj as select app.job_licence_invoices() as out;
select test.eq('one invoice for the licensee with a fee, none for the one without', (select count(*)::text || ':' || min(business_id::text) from pb.licence_invoice), '1:' || test.id('la'));
select test.eq('its admins and billing address are told', (select string_agg(e ->> 'to', ',' order by e ->> 'to') from t_lj, jsonb_array_elements(out) e), 'ana@example.test,billing@alpha.example.test');
select test.eq('a second run this month issues nothing', jsonb_array_length(app.job_licence_invoices()), 0);
select test.ok('the amount ends in the licence range, never a quote''s', (select pay_amount - amount between 0.009001 and 0.009999 and amount = 250 from pb.licence_invoice));
select test.eq('the licensee sees its invoice with where to pay', (app.biz_licence((select ana from t_lh)) -> 'invoices' -> 0 ->> 'address'), 'TEST-LICENCE-ADDRESS-0001');
select test.eq('another licensee does not', jsonb_array_length(app.biz_licence((select ben from t_lh)) -> 'invoices'), 0);
select test.throws('another licensee cannot pay it with a test payment', format($$select app.biz_licence_fake_pay(%L, %L)$$, (select ben from t_lh), (select id from pb.licence_invoice)), 'Nothing to pay');

-- payment matching on one shared address: two quotes, a licence invoice and a stray transfer
create temp table t_lq as select app.biz_quote((select ana from t_lh), (select alpha from t_lr), 40, 'USDT', 'lic') as a, app.biz_quote((select ben from t_lh), (select beta from t_lr), 60, 'USDT', 'lic') as b;
select test.eq('the quote says which licensee it belongs to', (select a ->> 'business_id' from t_lq), test.id('la')::text);
select app.fake_pay((select cy from t_lh), (select beta from t_lr));
select app.fake_pay((select cy from t_lh), (select alpha from t_lr));
select app.biz_licence_fake_pay((select ana from t_lh), (select id from pb.licence_invoice));
insert into pb.fake_chain_tx (txid, address, token, network, amount) values ('stray-transfer-0001', 'TEST-LICENCE-ADDRESS-0001', 'USDT', 'lic', 12.5);
select test.eq('one route to watch for the licence invoice (routes other tests left open are not counted)', (select count(*) from jsonb_array_elements(app.pay_routes()) r where r ->> 'address' = 'TEST-LICENCE-ADDRESS-0001'), 1::bigint);
create temp table t_lt as select * from jsonb_to_recordset(app.fake_chain_find('TEST-LICENCE-ADDRESS-0001', 'USDT', 'lic')) as x(txid text, amount numeric, confirmations int);
select app.pay_match('USDT', 'lic', txid, amount, confirmations) from t_lt;
select test.eq('each transfer goes to its own target: no mismatch', (select count(*) from pb.payment where txid in (select txid from t_lt) and status = 'mismatch'), 0::bigint);
select test.eq('the stray transfer is recorded as unmatched with a to-do', (select status from pb.payment where txid = 'stray-transfer-0001') || ':' || (select count(*) from pb.todo where dedupe = 'payunmatched:stray-transfer-0001'), 'unmatched:1');
delete from t_lt;
insert into t_lt select * from jsonb_to_recordset(app.fake_chain_find('TEST-LICENCE-ADDRESS-0001', 'USDT', 'lic')) as x(txid text, amount numeric, confirmations int);
create temp table t_lm as select txid, app.pay_match('USDT', 'lic', txid, amount, confirmations) as r from t_lt;
select test.eq('both orders paid at the confirmations setting', (select string_agg(status, ',') from pb.concierge_request where id in ((select alpha from t_lr), (select beta from t_lr))), 'paid,paid');
select test.eq('the licence invoice paid', (select status from pb.licence_invoice), 'paid');
select test.eq('the paid licence answer names who to tell', (select r -> 'emails' from t_lm where r ->> 'kind' = 'licence'), '["ana@example.test", "billing@alpha.example.test"]'::jsonb);
select test.eq('the paid order answer names its licensee', (select r ->> 'business_id' from t_lm where r ->> 'request_id' = (select beta::text from t_lr)), test.id('lb')::text);
select test.eq('a transfer seen again keeps its target', (select app.pay_match('USDT', 'lic', 'stray-transfer-0001', 12.5, 9) ->> 'kind'), 'unmatched');
select test.eq('the licensee API shows the paid invoice', app.api_read(repeat('a1', 32), 'licence', 'ip1') -> 'invoices' -> 0 ->> 'status', 'paid');
select test.throws('a paid invoice cannot be voided', format($$select app.door(%L, 'admin_do', 'licence_invoice_void', %L)$$, (select lena from t_ls), jsonb_build_object('id', (select id from pb.licence_invoice))), 'open invoice');

-- risk list
update pb.setting set value = '1' where key = 'risk_flag_score';
select app.cg_cancel((select cy from t_lh), app.cg_request((select cy from t_lh), test.id('loa'), 'again'));
select test.eq('a cancelled request puts the cardholder on the risk list', (select count(*) from jsonb_array_elements(app.door((select sam from t_ls), 'staff_read', 'risk', '{}')) e where e ->> 'email' = 'cy@example.test'), 1::bigint);
update pb.setting set value = '3' where key = 'risk_flag_score';
select test.eq('nothing here ships a fee, key or domain', (select count(*) from pb.business where slug not like 'lic-%' and (licence_fee is not null or sending_domain is not null)), 0::bigint);
