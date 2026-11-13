select test.suite('signin and door');
select test.lives('first owner', $$select app.bootstrap_owner('owner@example.test', 'Owner', 'scrypt$x')$$);
select test.throws('bootstrap works once', $$select app.bootstrap_owner('two@example.test', 'Two', 'scrypt$x')$$, 'already exist');
select test.eq('unknown email returns no hash', app.signin_start('nobody@example.test', 'ip1') ->> 'password_hash', null);
create temp table t_ctx as select (select id from pb.staff where email = 'owner@example.test') as owner, null::uuid as sid;
select test.eq('wrong password is refused', app.signin_finish((select owner from t_ctx), false, 'ip1', 'ua') ->> 'ok', 'false');
update t_ctx set sid = (app.signin_finish(owner, true, 'ip1', 'ua') ->> 'sid')::uuid;
select test.eq('a new session is aal1', app.session_get((select sid from t_ctx)) ->> 'aal', 'aal1');
select test.throws('the door needs the second step', format($$select app.door(%L, 'staff_read', 'whoami')$$, (select sid from t_ctx)), 'second step');
select test.ok('enrol secret stored', app.totp_enrol_secret((select sid from t_ctx), 'c2VhbGVk'));
select test.eq('enrolment needs ten recovery codes', app.totp_pass((select sid from t_ctx), 100, array['a']) ->> 'error', 'recovery_codes_needed');
select test.eq('right code passes', app.totp_pass((select sid from t_ctx), 100, array['a','b','c','d','e','f','g','h','i','j']) ->> 'ok', 'true');
select test.eq('a used code is refused', app.totp_pass((select sid from t_ctx), 100) ->> 'error', 'reused');
select test.eq('the door answers after the second step', app.door((select sid from t_ctx), 'staff_read', 'whoami') ->> 'role', 'super_admin');
select test.throws('an unknown name is refused', format($$select app.door(%L, 'staff_read', 'nope')$$, (select sid from t_ctx)), 'not available');
select test.throws('a name under the wrong call is refused', format($$select app.door(%L, 'staff_read', 'staff_invite')$$, (select sid from t_ctx)), 'not available');
select test.eq('recovery code works once', app.recovery_use((select sid from t_ctx), 'a') ->> 'ok', 'true');
select test.eq('recovery code is single use', app.recovery_use((select sid from t_ctx), 'a') ->> 'ok', 'false');

-- roles
create temp table t_s as select test.mk_staff('Sam', 'support') as support, test.mk_staff('Ada', 'admin') as admin;
select test.throws('support cannot read settings', format($$select app.door(%L, 'admin_read', 'settings')$$, (select support from t_s)), 'administrators');
select test.throws('admin cannot manage staff', format($$select app.door(%L, 'super_read', 'staff')$$, (select admin from t_s)), 'super admin');
select test.lives('admin sets a setting', format($$select app.door(%L, 'admin_do', 'setting_set', '{"key":"telegram_bot","value":"PiggyTestBot"}')$$, (select admin from t_s)));
select test.throws('a number setting refuses text', format($$select app.door(%L, 'admin_do', 'setting_set', '{"key":"seo_min_facts","value":"x"}')$$, (select admin from t_s)), 'number');
select test.ok('a write through the door is in the audit log', exists (select 1 from pb.audit_log where action = 'admin_do' and target_id = 'setting_set'));
select test.ok('the setting row change is audited', exists (select 1 from pb.audit_log where action = 'row_update' and target_kind = 'setting' and target_id = 'telegram_bot'));

-- suspension ends access within one request
select test.lives('owner suspends support', format($$select app.door(%L, 'super_do', 'staff_set_status', %L)$$, (select sid from t_ctx), jsonb_build_object('id', test.id('staff:Sam'), 'status', 'suspended')));
select test.throws('a suspended person is out on the next call', format($$select app.door(%L, 'staff_read', 'whoami')$$, (select support from t_s)), 'sign-in has ended');
select test.eq('their session is gone', app.session_get((select support from t_s)), null);
select test.throws('nobody changes their own status', format($$select app.door(%L, 'super_do', 'staff_set_status', %L)$$, (select sid from t_ctx), jsonb_build_object('id', (select owner from t_ctx), 'status', 'ended')), 'your own');

-- lockout: 5 wrong passwords lock the account
select app.signin_finish(test.id('staff:Ada'), false, 'ip2', 'ua') from generate_series(1, 5);
select test.eq('locked after 5 wrong passwords', app.signin_finish(test.id('staff:Ada'), true, 'ip2', 'ua') ->> 'locked', 'true');
update pb.session set last_seen_at = now() - interval '31 minutes' where id = (select admin from t_s);
select test.eq('a session idle 31 minutes is ended', app.session_get((select admin from t_s)), null);
select test.ok('the audit chain still verifies', app.audit_chain_ok());
