select test.suite('security audit');
-- checklist 20: one email reader
select test.eq('fullwidth letters read as ASCII', app._email_norm(' ＡＤＡ@Example.test '), 'ada@example.test');
select test.eq('the Kelvin sign reads as k', app._email_norm(E'Kim@example.test'), 'kim@example.test');
select test.eq('a Cyrillic look-alike is refused', app._email_norm(E'аda@example.test'), null);
select test.eq('more than 254 characters is refused', app._email_norm(repeat('a', 250) || '@example.test'), null);
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select app.ch_login_start('sec-one@example.test', repeat('5', 63) || 'a', 'sa1');
select app.ch_login_start('ＳＥＣ-ONE@example.test', repeat('5', 63) || 'b', 'sa2');
select test.eq('asking for a link makes no account', (select count(*) from pb.cardholder where email::text like 'sec-one%'), 0::bigint);
select app.ch_login_finish(repeat('5', 63) || 'a');
select app.ch_login_finish(repeat('5', 63) || 'b');
select test.eq('a look-alike address signs in to the same account, not a new one', (select count(*) from pb.cardholder where email::text like '%sec-one%' or email::text like '%ＳＥＣ%'), 1::bigint);
select test.throws('a Cyrillic look-alike makes no account', format($$select app.ch_login_start(%L, %L, 'sa3')$$, E'sec-оne@example.test', repeat('5', 63) || 'c'), 'valid email');
select test.throws('the table refuses a look-alike written directly', $$insert into pb.cardholder (email) values (E'аdmin@example.test')$$, 'valid email');
insert into pb.cardholder (email) values ('ＭＩＸ@Example.TEST');
select test.eq('the table stores the plain address', (select count(*) from pb.cardholder where email = 'mix@example.test'), 1::bigint);
select test.ok('staff sign-in finds the account by a fullwidth address', app.signin_start('ＳＡＭ-sec@example.test', 'ss1') ->> 'staff_id' is null);
insert into pb.staff (email, name, role, password_hash, status) values ('sam-sec@example.test', 'Sam Sec', 'support', 'scrypt$x', 'active');
select test.ok('a staff look-alike reaches the same staff row', app.signin_start('ＳＡＭ-sec@example.test', 'ss2') ->> 'staff_id' is not null);

-- referrals: only a proven address is tied to a partner
update pb.setting set value = 'true' where key = 'referrals_on';
insert into pb.referral_partner (code, name, rate_pct, key_hash) values ('secpal', 'Sec Pal', 10, repeat('6', 64));
select app.ch_login_start('sec-victim@example.test', repeat('5', 63) || 'd', 'sa4');
select test.eq('asking for a link for somebody else ties nothing', app.ref_attach('secpal', 'account', 'sec-victim@example.test'), false);
select app.ch_login_finish(repeat('5', 63) || 'd');
select test.eq('the owner opening the link ties the new account', app.ref_attach('secpal', 'account', 'sec-victim@example.test'), true);

-- test payments: test accounts only
update pb.setting set value = '"fake"' where key = 'payments_mode';
insert into pb.cardholder (id, email, is_test) values (test.id('sec-real'), 'sec-real@example.test', false);
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('sec-real-sid'), test.id('sec-real'), now() + interval '1 hour');
select test.throws('a real cardholder cannot pay with the test chain', format($$select app.fake_pay(%L, gen_random_uuid())$$, test.id('sec-real-sid')), 'test accounts only');
select test.throws('a real licensee cannot pay an invoice with the test chain', format($$select app.biz_licence_fake_pay(%L, gen_random_uuid())$$, test.id('sec-real-sid')), 'test accounts only');

-- card data: the table refuses a full number in any layout
select test.ok('a 4-6-5 card number is not safe', not app._card_safe('{"note":"3782 822463 10005"}'));
select test.ok('a 16-digit number with dashes is not safe', not app._card_safe('{"x":"4111-1111-1111-1111"}'));
select test.ok('a security code field is not safe', not app._card_safe('{"cvc2":"123"}'));
select test.ok('a masked card with dates and amounts is safe', app._card_safe('{"last4":"1111","balance":"10.00","transactions":[{"at":"2026-11-10T09:30:00Z","amount":"-12.50"}]}'));
select test.throws('the table refuses a full number written directly', format($$insert into pb.card_snapshot (cardholder_id, data) values (%L, '{"n":"378282246310005"}')$$, test.id('sec-real')), 'card_snapshot_masked');
