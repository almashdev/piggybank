-- 0015: automatic answers wait while a person is talking with the customer (the reference platform's r43 and 2814 rule).
select test.suite('15 automatic answers wait for a person');
select test.mk_staff('Wanda', 'support');
create temp table t_aw as select test.id('staff:Wanda') as wanda;
insert into pb.visitor (id) values ('visit-aw-0001');
insert into pb.lead (name, email, source, visitor) values ('Ava Wait', 'ava.wait@example.test', 'form', 'visit-aw-0001');
insert into pb.tg_chat (chat_id, first_name, lead_id, visitor) values (99001, 'Ava', (select id from pb.lead where email = 'ava.wait@example.test'), null);
select test.eq('no person replied: the automatic answers may go', app._person_replied((select id from pb.lead where email = 'ava.wait@example.test'), 'visit-aw-0001'), false);
insert into pb.tg_message (chat_id, direction, body, staff_id, auto) values (99001, 'out', 'Hi Ava, I am on it.', (select wanda from t_aw), false);
select test.eq('a person replied in Telegram: they wait, matched by the lead', app._person_replied((select id from pb.lead where email = 'ava.wait@example.test'), null), true);
select test.eq('a visit with no Telegram link is not matched to it', app._person_replied(null, 'visit-aw-0001'), false);
select test.eq('an automatic message is not a person', (select count(*) from pb.tg_message where auto and chat_id = 99001), 0::bigint);
update pb.tg_message set at = now() - interval '31 minutes' where chat_id = 99001;
select test.eq('after the wait the automatic answers may go again', app._person_replied((select id from pb.lead where email = 'ava.wait@example.test'), 'visit-aw-0001'), false);
-- the web chat: a staff reply to the same person elsewhere makes the AI hand the chat to a person
update pb.setting set value = 'true' where key = 'chat_ai_on';
update pb.tg_message set at = now() where chat_id = 99001;
select test.eq('the web chat of that person does not get an AI answer while a person is talking with them',
  app.chat_send(repeat('d', 63) || '1', 'Is my card ready?', 'aw1', 'visit-aw-0001', '/') ->> 'ai', 'false');
select test.eq('a new visitor still gets the AI', app.chat_send(repeat('d', 63) || '2', 'Which coins do you take?', 'aw2', null, '/') ->> 'ai', 'true');
update pb.setting set value = 'false' where key = 'chat_ai_on';
