select test.suite('leads and telegram');
create temp table t_l as select test.mk_staff('Lee', 'support') as lee, test.mk_staff('Kim', 'support') as kim, test.mk_staff('Bo', 'admin') as bo;
update pb.setting set value = '0' where key = 'support_hours_from';
update pb.setting set value = '1440' where key = 'support_hours_until';
select test.ok('a page view is stored', app.track('{"vid":"visitor-0001","kind":"page_view","path":"/","ip_key":"k1"}'));
select test.ok('an unknown kind is dropped', not app.track('{"vid":"visitor-0001","kind":"made_up","path":"/"}'));
select test.ok('a bad path is dropped', not app.track('{"vid":"visitor-0001","kind":"page_view","path":"nope"}'));
select test.ok('a deep link token is made', app.tg_start_new('visitor-0001', '/fees', 'tok_abcdefgh12345678'));
select test.eq('the click is a signal', (select count(*) from pb.visitor_signal where visitor = 'visitor-0001' and kind = 'telegram_click'), 1::bigint);

-- /start with the token: one lead, linked to the visit
create temp table t_r as select app.tg_inbound('{"update_id":1,"chat_id":555010001,"user_id":555010001,"username":"pat_test","first_name":"Pat","text":"/start tok_abcdefgh12345678","message_id":10}') as r;
select test.eq('the start makes a lead', (select r ->> 'new_lead' from t_r), 'true');
select test.eq('the lead is linked to the visit', (select visitor from pb.lead where telegram_user_id = 555010001), 'visitor-0001');
select test.eq('the same update twice is ignored', app.tg_inbound('{"update_id":1,"chat_id":555010001,"user_id":555010001,"text":"/start tok_abcdefgh12345678"}') ->> 'duplicate', 'true');
select test.eq('still one lead', (select count(*) from pb.lead where telegram_user_id = 555010001), 1::bigint);
select test.eq('the welcome is queued for the bot', (select count(*) from pb.tg_message where chat_id = 555010001 and direction = 'out' and auto and send_status = 'queued'), 1::bigint);
select test.eq('a group chat is ignored', app.tg_inbound('{"update_id":2,"chat_id":-100123,"user_id":555010001,"text":"hi"}') ->> 'ignored', 'true');
select test.eq('a message lands in the inbox', app.tg_inbound('{"update_id":3,"chat_id":555010001,"user_id":555010001,"text":"How do I top up?","message_id":11}') ->> 'ok', 'true');
select test.eq('it is unanswered', (select (x ->> 'unanswered') from jsonb_array_elements(app.door((select lee from t_l), 'staff_read', 'inbox')) x where x ->> 'chat_id' = '555010001'), 'true');
select test.eq('a to-do is open', (select count(*) from pb.todo where dedupe = 'tg:555010001' and done_at is null), 1::bigint);
select test.ok('score counts click, start and message', (select score >= 70 and level = 'hot' from pb.lead where telegram_user_id = 555010001));
select test.eq('a hot lead raises one alert', (select count(*) from pb.alert where code = 'lead_hot'), 1::bigint);

-- a staff reply goes to the bot queue and closes the to-do
select test.lives('staff reply', format($$select app.door(%L, 'staff_do', 'inbox_reply', '{"chat_id":"555010001","body":"Open the app and choose Top up."}')$$, (select lee from t_l)));
select test.eq('the reply is queued', (select count(*) from pb.tg_message where chat_id = 555010001 and direction = 'out' and not auto and send_status = 'queued'), 1::bigint);
select test.eq('the to-do closed', (select count(*) from pb.todo where dedupe = 'tg:555010001' and done_at is null), 0::bigint);
select test.eq('the lead is contacted and owned by the replier', (select status || ':' || (owner_id = test.id('staff:Lee'))::text from pb.lead where telegram_user_id = 555010001), 'contacted:true');
select test.eq('the sender takes both queued messages', jsonb_array_length(app.tg_outbox_due(10)), 2);
select test.ok('a sent result is stored', app.tg_outbox_done((select id from pb.tg_message where chat_id = 555010001 and direction = 'out' and not auto), true, 99));
select test.eq('no longer unanswered', (select (x ->> 'unanswered') from jsonb_array_elements(app.door((select lee from t_l), 'staff_read', 'inbox')) x where x ->> 'chat_id' = '555010001'), 'false');

-- email form leads, one open lead per email, claims
create temp table t_e as select app.lead_capture('{"email":"Casey@Example.test","name":"Casey","vid":"visitor-0002","path":"/fees","form":"notify","ip_key":"k2"}') as r;
select test.eq('an email lead is created', (select r ->> 'created' from t_e), 'true');
select test.eq('the same email again updates the open lead', app.lead_capture('{"email":"casey@example.test","ip_key":"k2"}') ->> 'created', 'false');
select test.throws('a bad email is refused in plain words', $$select app.lead_capture('{"email":"nope"}')$$, 'valid email');
select test.eq('example.test leads are fenced as test data', (select is_test from pb.lead where email = 'casey@example.test'), true);
select test.lives('Lee claims', format($$select app.door(%L, 'staff_do', 'lead_claim', %L)$$, (select lee from t_l), jsonb_build_object('id', (select r ->> 'lead_id' from t_e))));
select test.throws('Kim cannot take an owned lead', format($$select app.door(%L, 'staff_do', 'lead_claim', %L)$$, (select kim from t_l), jsonb_build_object('id', (select r ->> 'lead_id' from t_e))), 'already has an owner');
select test.lives('an admin can reassign', format($$select app.door(%L, 'staff_do', 'lead_claim', %L)$$, (select bo from t_l), jsonb_build_object('id', (select r ->> 'lead_id' from t_e), 'to', test.id('staff:Kim'))));
select test.throws('rate limit on the form', $$select app.lead_capture(jsonb_build_object('email', 'r' || g || '@example.test', 'ip_key', 'k9')) from generate_series(1, 6) g$$, 'Too many');

-- unassigned alert
insert into pb.lead (email, created_at) values ('real@example.org', now() - interval '20 minutes');
select test.eq('one unclaimed lead is alerted', app.job_leads_unassigned(), 1);
select test.eq('and only once', app.job_leads_unassigned(), 0);
select test.ok('job failure alerts once', (select app.job_record('outbox', false, 5, 'boom') ->> 'alert' = 'failed' and app.job_record('outbox', false, 5, 'boom') ->> 'alert' is null));
select test.eq('job recovery is reported', app.job_record('outbox', true, 5) ->> 'alert', 'recovered');
select test.lives('purge runs', $$select app.job_purge()$$);
-- outside support hours: one auto reply, at most every 12 hours
update pb.setting set value = '0' where key = 'support_hours_until';
select app.tg_inbound('{"update_id":20,"chat_id":555010002,"user_id":555010002,"text":"hello"}');
select app.tg_inbound('{"update_id":21,"chat_id":555010002,"user_id":555010002,"text":"anyone?"}');
select test.eq('one auto reply outside hours', (select count(*) from pb.tg_message where chat_id = 555010002 and auto), 1::bigint);
