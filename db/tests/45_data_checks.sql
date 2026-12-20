-- REQ-029 data checks (migration 0056): every check finds its issue on a test person, staff answer warnings and remind,
-- the person sees their own issues, and the server role reaches nothing but the door.
select test.suite('data checks');
select test.mk_staff('dcadmin', 'admin');
select test.mk_staff('dcsam', 'support');
select test.eq('every check has its function', (select count(*) from app.data_check_unwired()), 0::bigint);
select test.eq('six checks are registered', (select count(*) from app.data_check where active), 6::bigint);

-- a Telegram-only cardholder: terms not accepted, no PIN, a card, no email
insert into pb.cardholder (id, telegram_user_id, telegram_username) values (test.id('dc-a'), 5550101, 'dcalex');
insert into pb.card (cardholder_id, kind, status) values (test.id('dc-a'), 'virtual', 'active');
select test.eq('terms, PIN and email are open on the Telegram cardholder', (select string_agg(i ->> 'key', ' ' order by i ->> 'key') from jsonb_array_elements(app.data_issues_of('cardholder', test.id('dc-a'))) i),
  'cardholder_email cardholder_pin cardholder_terms');
select test.ok('the terms check names the version', app.data_issues_of('cardholder', test.id('dc-a')) @> '[{"key": "cardholder_terms", "severity": "blocking"}]');

-- a cardholder with everything but the address for a physical card
insert into pb.cardholder (id, email, terms_accepted, pin_hash) values (test.id('dc-b'), 'dc.blake@example.test', app._setting_text('terms_version', '1'), public.crypt('123456', public.gen_salt('bf')));
insert into pb.card (id, cardholder_id, kind, status) values (test.id('dc-b-card'), test.id('dc-b'), 'physical', 'pending_ship');
insert into pb.card_shipment (card_id, status) values (test.id('dc-b-card'), 'ordered');
select test.eq('an ordered card with no address is the one open issue', (select string_agg(i ->> 'key', ' ') from jsonb_array_elements(app.data_issues_of('cardholder', test.id('dc-b'))) i), 'cardholder_shipping');
update pb.card_shipment set address_enc = 'v1.aaaa.bbbb.cccc' where card_id = test.id('dc-b-card');
select test.eq('a sealed address closes it', jsonb_array_length(app.data_issues_of('cardholder', test.id('dc-b'))), 0);

-- answers
select test.throws('a blocking issue cannot be put off', $$select app.data_check_answer_do('cardholder_terms', test.id('dc-a'), 'later', null, null)$$, 'cannot be put off');
select test.throws('the person cannot confirm a detail', $$select app.data_check_answer_do('cardholder_email', test.id('dc-a'), 'correct', 'Telegram only on purpose', null)$$, 'Only staff');
select test.throws('correct needs a reason', $$select app._data_check_answer(test.id('staff:dcsam'), jsonb_build_object('key', 'cardholder_email', 'subject_id', test.id('dc-a'), 'answer', 'correct', 'reason', 'ok'))$$, 'Say why');
select app._data_check_answer(test.id('staff:dcsam'), jsonb_build_object('key', 'cardholder_email', 'subject_id', test.id('dc-a'), 'answer', 'correct', 'reason', 'Telegram only, by choice'));
select test.ok('an answered warning leaves the list and the person''s pop-up', not app.data_issues_of('cardholder', test.id('dc-a')) @> '[{"key": "cardholder_email"}]');
select test.eq('the answer is in the audit log', (select count(*) from pb.audit_log where action = 'data_check_answer'), 1::bigint);
select app._data_check_answer(test.id('staff:dcsam'), jsonb_build_object('key', 'cardholder_pin', 'subject_id', test.id('dc-a'), 'answer', 'later'));
select test.ok('remind me later holds for the hours in settings', (select until between now() + interval '23 hours' and now() + interval '25 hours' from app.data_check_answer where key = 'cardholder_pin' and subject_id = test.id('dc-a')));

-- a partner business with no tax region and no widget sites
insert into pb.business (id, slug, name) values (test.id('dc-biz'), 'dc-partner', 'Example Partner');
select test.eq('both business checks are open', (select string_agg(i ->> 'key', ' ' order by i ->> 'key') from jsonb_array_elements(app.data_issues_of('business', test.id('dc-biz'))) i), 'business_origins business_tax_region');

-- the Admin list, through the door as the server
set role service_role;
select test.ok('staff list the cardholder with open issues', app.door(test.id('sid:dcsam'), 'staff_read', 'data_checks', '{}') -> 'cardholders' @> jsonb_build_array(jsonb_build_object('id', test.id('dc-a'))));
select test.ok('and the business', app.door(test.id('sid:dcsam'), 'staff_read', 'data_checks', '{}') -> 'businesses' @> jsonb_build_array(jsonb_build_object('id', test.id('dc-biz'), 'name', 'Example Partner')));
select test.ok('the cardholder page carries the issues', jsonb_array_length(app.door(test.id('sid:dcsam'), 'staff_read', 'cardholder', jsonb_build_object('id', test.id('dc-a'))) -> 'data_checks') >= 1);
select test.throws('the server role cannot run a check itself', $$select app.data_issues_of('cardholder', gen_random_uuid())$$, 'permission denied');
select test.throws('nor answer outside the door', $$select app.data_check_answer_do('cardholder_pin', gen_random_uuid(), 'later', null, null)$$, 'permission denied');
reset role;

-- reminders: once a day, by the cardholder's channels
select test.eq('the reminder reopens a later answer and reaches the cardholder', app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'cardholder', 'id', test.id('dc-a'))) ->> 'sent', '1');
select test.ok('a portal update names what to check', (select body like 'Your account: 2 details to check.%' from pb.holder_notice where cardholder_id = test.id('dc-a') and code = 'data_check'));
select test.eq('the later answer was reopened', (select count(*) from app.data_check_answer where key = 'cardholder_pin' and subject_id = test.id('dc-a')), 0::bigint);
select test.throws('a second reminder the same day is refused', $$select app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'cardholder', 'id', test.id('dc-a')))$$, 'last day');
-- 0057: the notice dedupe is the person and the day, so a repeat the same day is held back; a bad id is refused
select test.ok('the dedupe key is the person and the day', exists (select 1 from pb.holder_notice where cardholder_id = test.id('dc-a') and code = 'data_check' and dedupe = 'dc:' || test.id('dc-a') || ':' || to_char(now() at time zone 'UTC', 'YYYYMMDD')));
update app.data_check_reminder set sent_at = now() - interval '21 hours' where subject = 'cardholder' and subject_id = test.id('dc-a');
select test.eq('a second reminder to the same person that day sends nothing', app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'cardholder', 'id', test.id('dc-a'))) ->> 'sent', '0');
select test.eq('one portal update that day', (select count(*) from pb.holder_notice where cardholder_id = test.id('dc-a') and code = 'data_check'), 1::bigint);
select test.throws('a bad id in a reminder is refused in plain words', $$select app._data_check_remind(test.id('staff:dcadmin'), '{"subject":"cardholder","id":"nope"}'::jsonb)$$, 'not found');
select test.throws('a bad id in an answer is refused in plain words', $$select app._data_check_answer(test.id('staff:dcadmin'), '{"key":"cardholder_pin","subject_id":"nope","answer":"later"}'::jsonb)$$, 'not found');
select test.throws('nothing open, no reminder', $$select app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'cardholder', 'id', test.id('dc-b')))$$, 'Nothing is open');
select test.throws('a business needs someone to remind', $$select app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'business', 'id', test.id('dc-biz')))$$, 'no business admin');
insert into pb.business_member (business_id, cardholder_id) values (test.id('dc-biz'), test.id('dc-b'));
select test.eq('a business reminder reaches its business admin', app._data_check_remind(test.id('staff:dcadmin'), jsonb_build_object('subject', 'business', 'id', test.id('dc-biz'))) ->> 'sent', '1');
select test.ok('by email too (card mail)', exists (select 1 from pb.card_mail where cardholder_id = test.id('dc-b') and code = 'data_check' and vars ->> 'what' = 'Example Partner'));

-- the person's own view
select test.ok('the business admin sees the business issues', app._op_data_checks((select c from pb.cardholder c where c.id = test.id('dc-b')), '{}') -> 'businesses' -> 0 -> 'issues' @> '[{"key": "business_tax_region"}]');
select test.eq('the cardholder op is a web read', (select kind || ' ' || web || ' ' || bot from app.holder_op where op = 'data_checks'), 'read true false');
update pb.business set tax_region = 'CA-ON', allowed_origins = array['https://partner.example.test'] where id = test.id('dc-biz');
select test.eq('fixed details close the business issues', jsonb_array_length(app.data_issues_of('business', test.id('dc-biz'))), 0);
select app._grant_server();
select test.ok('a later grant keeps the kit functions off the server role', not has_function_privilege('service_role', 'app.data_issues_of(text, uuid)', 'execute') and not has_function_privilege('service_role', 'app.dc_cardholder_pin(uuid)', 'execute'));
