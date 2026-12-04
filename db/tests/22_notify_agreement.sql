select test.suite('notify preferences and staff agreement');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select app.ch_login_start('np@example.test', repeat('7', 63) || '1', 'np1');
select app.ch_login_start('nq@example.test', repeat('7', 63) || '2', 'np2');
create temp table t_n as select app.ch_login_finish(repeat('7', 63) || '1') as np, app.ch_login_finish(repeat('7', 63) || '2') as nq;
-- routing: default sends; a locked kind always sends
select test.eq('by default an update email is sent', app.notice_route('{"code":"cardholder_support_reply","to":"np@example.test"}') ->> 'email', 'send');
select test.eq('a code that is not a notice is always sent', app.notice_route('{"code":"cardholder_magic_link","to":"np@example.test"}') ->> 'email', 'send');
select app.ch_notify_set((select np from t_n), '{"frequency":"instant","prefs":{"support.email":false,"concierge.email":false}}');
select test.eq('a switched-off topic skips the email', app.notice_route('{"code":"cardholder_support_reply","to":"np@example.test"}') ->> 'email', 'skip');
select test.eq('a locked price or payment notice still sends', app.notice_route('{"code":"concierge_paid","to":"np@example.test"}') ->> 'email', 'send');
select test.eq('a security notice still sends', app.notice_route('{"code":"cardholder_security_notice","to":"np@example.test"}') ->> 'email', 'send');
select test.eq('another person is not affected', app.notice_route('{"code":"cardholder_support_reply","to":"nq@example.test"}') ->> 'email', 'send');
-- digest
select app.ch_notify_set((select np from t_n), '{"frequency":"daily","prefs":{"support.email":true}}');
select test.eq('a daily digest holds the email', app.notice_route('{"code":"cardholder_support_reply","to":"np@example.test"}') ->> 'email', 'hold');
select app.notice_after_email('{"code":"cardholder_support_reply","to":"np@example.test","vars":{},"dedupe":"np-d1"}');
select test.eq('the held update is in the portal and waits for the digest', (select held from pb.holder_notice where dedupe = 'np-d1'), true);
select test.eq('the digest is due once with the count', (select (x ->> 'count') from jsonb_array_elements(app.notify_digest_due()) x where x ->> 'to' = 'np@example.test'), '1');
select test.eq('and not again', (select count(*) from jsonb_array_elements(app.notify_digest_due()) x where x ->> 'to' = 'np@example.test'), 0::bigint);
select test.eq('listed notices are released', (select held from pb.holder_notice where dedupe = 'np-d1'), false);
-- quiet hours: a window around the current Toronto hour holds push and Telegram, never a locked kind
create temp table t_q as select extract(hour from now() at time zone 'America/Toronto')::int as h;
select app.ch_notify_set((select np from t_n), jsonb_build_object('frequency', 'instant', 'quiet_from', (select h from t_q), 'quiet_to', ((select h from t_q) + 2) % 24));
select test.eq('quiet hours hold a push', app._notify_allows((select id from pb.cardholder where email = 'np@example.test'), 'support', 'push', false), false);
select test.eq('quiet hours hold a Telegram message', app._notify_allows((select id from pb.cardholder where email = 'np@example.test'), 'support', 'telegram', false), false);
select test.eq('quiet hours never hold a locked notice', app._notify_allows((select id from pb.cardholder where email = 'np@example.test'), 'account', 'push', true), true);
select test.eq('quiet hours do not hold email', app._notify_allows((select id from pb.cardholder where email = 'np@example.test'), 'support', 'email', false), true);
select test.eq('a window that wraps midnight works', app._quiet_now(22, 7, 'America/Toronto', '2026-06-01 05:00:00-04'), true);
select test.eq('and ends on time', app._quiet_now(22, 7, 'America/Toronto', '2026-06-01 07:00:00-04'), false);
-- bad input
select test.throws('an unknown frequency is refused', format($$select app.ch_notify_set(%L, '{"frequency":"hourly"}')$$, (select np from t_n)), 'instant, daily or weekly');
select test.throws('half a quiet window is refused', format($$select app.ch_notify_set(%L, '{"frequency":"instant","quiet_from":"3"}')$$, (select np from t_n)), 'both ends');
select test.throws('an unknown topic is refused', format($$select app.ch_notify_set(%L, '{"prefs":{"x.email":false}}')$$, (select np from t_n)), 'does not exist');
select test.throws('a stranger cannot read the choices', $$select app.ch_notify_get(gen_random_uuid())$$, 'sign-in');
select test.eq('the choices read back', (select (app.ch_notify_get((select np from t_n)) ->> 'frequency')), 'instant');
-- alerts stopped: the last push device is dropped
insert into pb.push_subscription (endpoint, endpoint_hash, cardholder_id) values ('https://fcm.googleapis.com/send/np-test-1', repeat('a', 64), (select id from pb.cardholder where email = 'np@example.test'));
insert into pb.push_notice (subscription_id, topic, title, body, url) select id, 'support', 'x', 'y', '/account' from pb.push_subscription where endpoint_hash = repeat('a', 64);
select app.push_done((select id from pb.push_notice order by id desc limit 1), false, true);
select test.eq('a dropped last device leaves an alerts-stopped update', (select count(*) from pb.holder_notice where code = 'alerts_stopped' and cardholder_id = (select id from pb.cardholder where email = 'np@example.test')), 1::bigint);
-- stale Telegram notices are dropped, not sent late
-- earlier suites leave messages queued; this check looks only at its own two
update pb.tg_message set send_status = 'sent' where send_status = 'queued';
insert into pb.tg_chat (chat_id, status) values (990001, 'open');
insert into pb.tg_message (chat_id, direction, body, send_status, notice_code, at, auto) values (990001, 'out', 'old notice', 'queued', 'cardholder_security_notice', now() - interval '7 hours', true), (990001, 'out', 'fresh notice', 'queued', 'cardholder_security_notice', now(), true);
select test.eq('only the fresh notice is handed out', (select string_agg(x ->> 'body', ',') from jsonb_array_elements(app.tg_outbox_due(10)) x where (x ->> 'chat_id')::bigint = 990001), 'fresh notice');
select test.eq('the old one is marked dropped', (select error from pb.tg_message where body = 'old notice'), 'dropped: too old to send');
-- staff controls and the agreement
create temp table t_a as select test.mk_staff('Anabel', 'admin') as adm, test.mk_staff('Suzy', 'support') as sup, test.mk_staff('Sofia', 'super_admin') as sup2;
select app.door((select sup from t_a), 'staff_do', 'notify_prefs_set', '{"push_on":false,"quiet_from":"22","quiet_to":"7"}');
select test.eq('staff choices read back', (select app.door((select sup from t_a), 'staff_read', 'notify_prefs') ->> 'push_on'), 'false');
select test.throws('half a staff quiet window is refused', format($$select app.door(%L, 'staff_do', 'notify_prefs_set', '{"quiet_from":"4"}')$$, (select sup from t_a)), 'both ends');
select test.eq('the agreement is unsigned at first', (select app.door((select sup from t_a), 'staff_read', 'agreement') ->> 'signed'), 'false');
select test.throws('a wrong name cannot sign', format($$select app.door(%L, 'staff_do', 'agreement_sign', '{"typed_name":"Someone Else","agree":"true"}')$$, (select sup from t_a)), 'exactly');
select test.throws('signing needs the box ticked', format($$select app.door(%L, 'staff_do', 'agreement_sign', '{"typed_name":"Suzy"}')$$, (select sup from t_a)), 'Tick');
select test.throws('a typed name alone is refused: the signature is drawn (REQ-186)', format($$select app.door(%L, 'staff_do', 'agreement_sign', '{"typed_name":"Suzy","agree":"true"}')$$, (select sup from t_a)), 'Draw your signature');
select app.door((select sup from t_a), 'staff_do', 'agreement_sign', jsonb_build_object('typed_name', 'suzy', 'agree', 'true', 'drawn', 'data:image/png;base64,' || repeat('A', 300)));
select app.door((select sup from t_a), 'staff_do', 'agreement_sign', jsonb_build_object('typed_name', 'Suzy', 'agree', 'true', 'drawn', 'data:image/png;base64,' || repeat('A', 300)));
select test.eq('signed once, however often it is pressed', (select count(*) from pb.staff_agreement where staff_id = (select id from pb.staff where name = 'Suzy')), 1::bigint);
select test.eq('the agreement now reads signed', (select app.door((select sup from t_a), 'staff_read', 'agreement') ->> 'signed'), 'true');
update pb.setting set value = '"2099-01"' where key = 'staff_agreement_version';
select test.eq('a new version asks again', (select app.door((select sup from t_a), 'staff_read', 'agreement') ->> 'signed'), 'false');
select test.throws('support cannot list the signatures', format($$select app.door(%L, 'admin_read', 'agreements')$$, (select sup from t_a)), 'administrators');
select test.ok('an admin lists who has signed', jsonb_array_length(app.door((select adm from t_a), 'admin_read', 'agreements')) >= 3);
select test.throws('only the super admin sets the engagement', format($$select app.door(%L, 'super_do', 'staff_engagement_set', %L)$$, (select adm from t_a), jsonb_build_object('id', (select id from pb.staff where name = 'Suzy'), 'engagement', 'employee')), 'super admin');
select app.door((select sup2 from t_a), 'super_do', 'staff_engagement_set', jsonb_build_object('id', (select id from pb.staff where name = 'Suzy'), 'engagement', 'employee'));
select test.eq('the engagement is kept', (select engagement from pb.staff where name = 'Suzy'), 'employee');
-- the hub's card: numbers only
select test.eq('the hub summary names the brand', app.hub_summary() ->> 'brand', 'piggybank');
select test.ok('the hub summary carries no email address', app.hub_summary()::text !~ '@');
-- native app tokens
select test.eq('a phone token is stored for the signed-in cardholder', app.ch_native_push_put((select np from t_n), repeat('t', 40), 'ios', 'Test phone'), true);
select test.eq('the same token again moves nothing and adds nothing', (app.ch_native_push_put((select np from t_n), repeat('t', 40), 'ios', 'Test phone') and (select count(*) from pb.native_push) = 1), true);
select test.throws('a stranger cannot register a token', $$select app.ch_native_push_put(gen_random_uuid(), repeat('u', 40), 'ios')$$, 'sign-in');
select test.eq('sign-out of alerts retires the token', app.ch_native_push_remove((select np from t_n), repeat('t', 40)), 1);
