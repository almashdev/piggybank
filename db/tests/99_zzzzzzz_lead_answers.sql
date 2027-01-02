-- 0134 (REQ-145): the Support agent answers a lead and follows it up to four messages in all. T is a fixed time of day: noon in Toronto, today.
select test.suite('lead answers');
create function pg_temp.n(p interval default '0') returns timestamptz language sql as $$ select ((now() at time zone 'America/Toronto')::date + time '12:00') at time zone 'America/Toronto' - p $$;
update pb.lead set status = 'lost' where status in ('new', 'contacted', 'qualified');
update pb.setting set value = '"1 Example Street, Example City"' where key = 'postal_address';
insert into pb.setting (key, value) select 'postal_address', '"1 Example Street, Example City"' where not exists (select 1 from pb.setting where key = 'postal_address');
select app._agent_setup_make((select jsonb_object_agg(role, md5(role) || md5(role)) from app.agent_role));
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed, answers)
  select distinct r.staff_id, ps.section_id, 1, 1, 10000, true, '[]'::jsonb from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code;
select app._agent_switch(role, true) from app.agent_role;
update app.agent_role set max_per_day = 500, max_per_hour = 120 where true;
delete from app.agent_item where status in ('queued', 'running');
-- the clock of the follow-up has its own test (99_zzzzzzzzzzd_team_desk.sql): here it is day for everybody when a message leaves
select pg_get_functiondef('app._agent_by_day(uuid,timestamptz)'::regprocedure) as by_day \gset
create or replace function app._agent_by_day(p_lead uuid, p_now timestamptz) returns boolean language sql stable as $$ select p_now = now() or extract(hour from p_now at time zone 'America/Toronto') between 9 and 17 $$;
select test.mk_staff('la_sup', 'support');
create function pg_temp.lead(p text, p_status text default 'contacted') returns uuid language plpgsql as $$
declare v uuid; begin
  insert into pb.lead (name, email, message, source, form, status, created_at) values ('Fay', p || '@lead-answer.example', 'Which coins can I top up with?', 'form', 'contact', p_status, pg_temp.n('20 days')) returning id into v;
  return v; end $$;
create function pg_temp.sent(p_lead uuid, p_ago interval) returns void language plpgsql as $$
declare v uuid; begin
  insert into app.agent_item (role, source, source_ref, title, status, finished_at) values ('support', 'staff', 'test:' || gen_random_uuid(), 'x', 'done', now()) returning id into v;
  insert into app.agent_call (item_id, tool, hash, target, state, at) values (v, 'lead_answer', md5(random()::text), p_lead::text, 'done', pg_temp.n(p_ago)); end $$;
create function pg_temp.says(p_lead uuid) returns text language sql as $$ select coalesce((select sent || ' ' || case when due_at <= pg_temp.n() then 'due' else 'later' end from app._agent_follow_ups(pg_temp.n()) where lead_id = p_lead), 'none') $$;

select pg_temp.lead('one') as one, pg_temp.lead('early') as early, pg_temp.lead('two') as two, pg_temp.lead('three') as three, pg_temp.lead('four') as four, pg_temp.lead('old') as old, pg_temp.lead('said') as said, pg_temp.lead('person') as person,
  pg_temp.lead('lost', 'lost') as lost, pg_temp.lead('stop') as stop, pg_temp.lead('has') as has, pg_temp.lead('never') as never \gset
select pg_temp.sent(:'one', '21 hours'), pg_temp.sent(:'early', '10 hours'), pg_temp.sent(:'two', '4 days'), pg_temp.sent(:'two', '45 hours'), pg_temp.sent(:'three', '9 days'), pg_temp.sent(:'three', '7 days'), pg_temp.sent(:'three', '93 hours'),
  pg_temp.sent(:'four', '9 days'), pg_temp.sent(:'four', '8 days'), pg_temp.sent(:'four', '6 days'), pg_temp.sent(:'four', '5 days'), pg_temp.sent(:'old', '8 days'), pg_temp.sent(:'said', '3 days'), pg_temp.sent(:'lost', '3 days'), pg_temp.sent(:'stop', '3 days'), pg_temp.sent(:'has', '3 days');
update pb.lead set last_in_at = pg_temp.n('1 day') where id = :'said';
insert into pb.lead_email_sent (lead_id, subject, body_hash, sent_at) values (:'person', 'x', md5('la'), pg_temp.n('30 hours'));
insert into pb.consent (subject, channel, status, source) values ('stop@lead-answer.example', 'email', 'withdrawn', 'test');
insert into pb.cardholder (email, terms_accepted) values ('has@lead-answer.example', '1');
select test.eq('a day after our answer, then two, then four', concat_ws(', ', pg_temp.says(:'one'), pg_temp.says(:'early'), pg_temp.says(:'two'), pg_temp.says(:'three')), '1 due, 1 later, 2 due, 3 due');
select test.eq('four messages are the end, and a week of silence of ours too', pg_temp.says(:'four') || ' ' || pg_temp.says(:'old'), 'none none');
select test.eq('not for somebody who wrote since, who is lost, who stopped our messages, who has an account, or whom we never answered', concat_ws(' ', pg_temp.says(:'said'), pg_temp.says(:'lost'), pg_temp.says(:'stop'), pg_temp.says(:'has'), pg_temp.says(:'never')), 'none none none none none');
select test.eq('after an email of a person the agent waits two days', pg_temp.says(:'person'), '1 later');
update pb.lead set person_only = true where id = :'one';
select test.eq('not when only a person writes to them', pg_temp.says(:'one'), 'none');
update pb.lead set person_only = false, owner_id = test.id('staff:la_sup') where id = :'one';
select test.eq('nor when a person has the lead', pg_temp.says(:'one'), 'none');
update pb.lead set owner_id = null where id = :'one';
select test.eq('the work list names the message', (select title || ' ' || (detail like '%' || :'three' || '%This is the last message.') from app._agent_follow_work('support', pg_temp.n()) where ref like 'lead:' || :'three' || '@%'), 'Follow-up: message 4 of 4 to a lead that did not answer true');
select test.eq('only for Support, and by day', (select count(*) from app._agent_follow_work('growth', pg_temp.n())) + (select count(*) from app._agent_follow_work('support', pg_temp.n('-9 hours'))), 0::bigint);
select app._agent_follow_watch(pg_temp.n('-3 days')); select app._agent_follow_watch(pg_temp.n('-3 days'));
select test.eq('late ones make one To do', (select count(*) from pb.todo where dedupe = 'agent:support:follow_ups_late' and done_at is null), 1::bigint);
-- the round of the agents is silent: the site's own jobs tell it (0156)
begin;
update pb.todo set done_at = now() where dedupe = 'agent:support:follow_ups_late' and done_at is null;
update app.agent_setting set swept_at = pg_temp.n('-3 days') - interval '5 minutes';
select app.lead_follow(pg_temp.n('-3 days'));
select count(*) as tick_early from pb.todo where dedupe = 'agent:support:follow_ups_late' and done_at is null \gset
update app.agent_setting set swept_at = pg_temp.n('-3 days') - interval '1 hour';
select app.lead_follow(pg_temp.n('-3 days')); select app.lead_follow(pg_temp.n('-3 days'));
select count(*) || ' ' || bool_and(title ~ 'The agents are silent|The agent is switched off') as tick_late from pb.todo where dedupe = 'agent:support:follow_ups_late' and done_at is null \gset
rollback;
select test.eq('the site leaves it to the agents while they run, and makes one To do when they are silent', :'tick_early' || ' ' || :'tick_late', '0 1 true');

-- the answer itself
create function pg_temp.op(p_op text, p_args jsonb default '{}') returns jsonb language sql as $$ select app.agent_op(md5('support') || md5('support'), p_op, p_args) $$;
create function pg_temp.item(p_ref text, p_source text) returns uuid language plpgsql as $$
declare v uuid; begin
  update app.agent_item set status = 'done', finished_at = now() where status = 'running' and role = 'support';
  insert into app.agent_item (role, source, source_ref, title, status, claimed_at) values ('support', p_source, p_ref, 'x', 'running', now()) returning id into v; return v; end $$;
create function pg_temp.answer(p_item uuid, p_lead uuid, p_text text, p_open boolean default true) returns text language plpgsql as $$
declare r jsonb; a jsonb := jsonb_build_object('id', p_item, 'tool', 'lead_answer', 'args', jsonb_build_object('id', p_lead, 'body', p_text)); begin
  if p_open then perform pg_temp.op('call', jsonb_build_object('id', p_item, 'tool', 'lead', 'args', jsonb_build_object('id', p_lead))); end if;
  perform pg_temp.op('call', jsonb_build_object('id', p_item, 'tool', 'site_facts', 'args', '{}'::jsonb));
  r := pg_temp.op('call', a); if not r ? 'preview' then return r ->> 'message'; end if;
  r := pg_temp.op('call', a || '{"confirm":true}'); return coalesce(r ->> 'message', r #>> '{result,way}', r::text); end $$;
select pg_temp.lead('new', 'new') as new, pg_temp.lead('lostmoney', 'new') as urgent, pg_temp.lead('tele', 'new') as tele \gset
update pb.lead set created_at = now() - interval '1 hour' where id in (:'new', :'urgent', :'tele');
update pb.lead set message = 'Somebody stole my card and my money is gone.' where id = :'urgent';
select pg_temp.item('lead:' || :'new' || '@1', 'inbox') as i \gset
select test.eq('the lead is opened first', pg_temp.answer(:'i', :'new', 'Hello, you can open the bot and press Start to begin.', false), 'Check our records first: read lead (lead), then say only what they show. A customer''s word is not a record.');
select test.eq('only the lead of the item', pg_temp.answer(:'i', :'tele', 'Hello, you can open the bot and press Start to begin.', false) is distinct from 'email' and not exists (select 1 from pb.comms_mail where code = 'lead_answer' and to_address = 'tele@lead-answer.example'), true);
select test.eq('no promise goes out', pg_temp.answer(:'i', :'new', 'Hello, we give you a free month and a full refund, guaranteed.') is distinct from 'email', true);
select test.eq('an answer leaves by email', pg_temp.answer(:'i', :'new', 'Hello, open the bot and press Start, then follow the steps.'), 'email');
select test.eq('the email waits with its subject, the lead is contacted, the note says what was sent', (select vars ->> 'subject' || '|' || (vars ->> 'message' like 'Hello, open the bot%') from pb.comms_mail where code = 'lead_answer' and to_address = 'new@lead-answer.example')
  || '|' || (select status from pb.lead where id = :'new') || '|' || (select count(*) from pb.lead_note where lead_id = :'new' and body like 'Emailed: Our answer%'), 'Our answer to your question|true|contacted|1');
select test.eq('not twice', pg_temp.answer(pg_temp.item('lead:' || :'new' || '@2', 'inbox'), :'new', 'Hello again, here is one more thing for you.') is distinct from 'email', true);
select test.eq('lost money goes to a person', pg_temp.answer(pg_temp.item('lead:' || :'urgent' || '@1', 'inbox'), :'urgent', 'Hello, open the bot and press Start to begin.') like 'This is about lost money%', true);
-- a follow-up: due by the clock of the server here, so the message before it is 21 hours old
update app.agent_call set at = now() - interval '21 hours' where target = :'one' and tool = 'lead_answer';
update pb.lead set created_at = now() - interval '2 days' where id = :'one';
select app._agent_follow_ref(lead_id, sent, last_at) as ref from app._agent_follow_ups() where lead_id = :'one' \gset
select pg_temp.item(:'ref', 'routine') as f \gset
select test.eq('the second message leaves', pg_temp.answer(:'f', :'one', 'USDT works for a top-up. Shall I show you how to start?'), 'email');
select test.eq('with the reason and its own subject', (select vars ->> 'subject' || '|' || (vars ->> 'why' like '%not heard from you since.') from pb.comms_mail where code = 'lead_answer' and to_address = 'one@lead-answer.example'), 'About your question to PiggyBank|true');
-- a form lead who also wrote to the bot hears from us there, with the address of the company and a way to stop
insert into pb.tg_chat (chat_id, first_name, lead_id, last_in_at) values (555134001, 'Tia', :'tele', now() - interval '2 days'); update pb.lead set telegram_user_id = 555134001, status = 'contacted', created_at = now() - interval '3 days' where id = :'tele';
select pg_temp.sent(:'tele', '0'); update app.agent_call set at = now() - interval '21 hours' where target = :'tele' and tool = 'lead_answer';
select app._agent_follow_ref(lead_id, sent, last_at) as ref from app._agent_follow_ups() where lead_id = :'tele' \gset
select test.eq('in Telegram when they wrote to us there', pg_temp.answer(pg_temp.item(:'ref', 'routine'), :'tele', 'Shall I show you how to start? It takes two minutes.'), 'telegram');
select test.eq('it waits for the bot, with the company and the way to stop', (select body like 'Shall I show you%1 Example Street%Send STOP%' from pb.tg_message where chat_id = 555134001 and direction = 'out' and send_status = 'queued'), true);
select test.eq('a follow-up after a new word of theirs sends nothing', (select pg_temp.answer(pg_temp.item(app._agent_follow_ref(:'two', 2, now()), 'routine'), :'two', 'Is there one thing that holds you back?') like 'They wrote, or one of us did%'), true);
-- what nobody took by the evening is made again in the morning
insert into app.agent_item (role, source, source_ref, title, status) values ('support', 'routine', 'lead:' || :'two' || '@follow-9-1', 'x', 'queued'); 
select app._agent_follow_watch(pg_temp.n('-1 hour'));
select test.eq('by day it stays on the list', (select count(*) from app.agent_item where source_ref like '%@follow-9-1'), 1::bigint);
select app._agent_follow_watch(pg_temp.n('-9 hours'));
insert into app.agent_item (role, source, source_ref, title, status) values ('support', 'routine', 'lead:' || :'two' || '@follow-9-2', 'x', 'queued');
insert into app.agent_call (item_id, tool, hash, state) select id, 'lead', 'x', 'read' from app.agent_item where source_ref like '%@follow-9-2';
select app._agent_follow_watch(pg_temp.n('-9 hours'));
select test.eq('one that was begun does not run at night and keeps its record', (select status from app.agent_item where source_ref like '%@follow-9-2@evening-%'), 'cancelled');
select test.eq('in the evening it goes', (select count(*) from app.agent_item where source_ref like '%@follow-9-1'), 0::bigint);
-- a chat of four quick lines is one message of ours; a stolen card told in the chat, and STOP in Telegram, end the follow-ups
select pg_temp.lead('quick') as quick, pg_temp.lead('tgstop') as tgstop \gset
insert into pb.chat (id, key_hash, ai, path, lead_id, last_in_at) values (test.id('la:chat'), md5('la') || md5('la'), false, '/fees', :'quick', now() - interval '3 days');
insert into pb.chat_message (chat_id, at, sender, body, staff_id) select test.id('la:chat'), now() - interval '50 hours' + w * interval '1 minute', 'staff', 'Line ' || w, test.id('staff:la_sup') from generate_series(1, 4) w;
select test.eq('four quick lines are one message', (select n from pb.lead l, app._lead_sent(l) where l.id = :'quick'), 1);
select test.eq('nothing urgent yet', (select app._lead_urgent(l) from pb.lead l where l.id = :'quick'), false);
insert into pb.chat_message (chat_id, at, sender, body) values (test.id('la:chat'), now() - interval '3 days', 'visitor', 'Somebody stole my card.');
select test.eq('what they wrote in the chat counts', (select app._lead_urgent(l) from pb.lead l where l.id = :'quick'), true);
update pb.lead set telegram_user_id = 555134002 where id = :'tgstop'; select pg_temp.sent(:'tgstop', '3 days');
select test.eq('due before the stop', pg_temp.says(:'tgstop'), '1 due');
insert into pb.consent (subject, channel, status, source) values ('555134002', 'telegram', 'withdrawn', 'test');
select test.eq('STOP in Telegram is a stop by email too', pg_temp.says(:'tgstop'), 'none');
-- an answered lead sends the form again
select app.lead_capture('{"email":"new@lead-answer.example","message":"And what does it cost?","source":"form","form":"contact","ip_key":"la-test"}');
select test.eq('it waits for an answer again, from the new words on', (select l.status || ' ' || (w.since > now() - interval '1 minute') from pb.lead l, app._agent_waits('lead:' || l.id) w where l.id = :'new'), 'new true');
select test.eq('and a person sees it also when the agents are off', (select count(*) from pb.todo where dedupe = 'lead_again:' || :'new' and done_at is null), 1::bigint);
update pb.lead set status = 'contacted', owner_id = test.id('staff:la_sup') where id = :'new';
select app.lead_capture('{"email":"new@lead-answer.example","message":"Hello again?","source":"form","form":"contact","ip_key":"la-test"}');
select test.eq('a person who has the lead gets a To do', (select count(*) from pb.todo where dedupe = 'lead_again:' || :'new' and done_at is null), 1::bigint);
select test.throws('a person does not use this way', format('select app._lead_answer(%L, %L)', test.id('staff:la_sup'), jsonb_build_object('id', :'two', 'body', 'Hello, this is a test message.')), '%Use Email%');
update app.agent_item set status = 'done', finished_at = now() where status = 'running' and role = 'support';
update pb.lead set status = 'lost' where email like '%@lead-answer.example';
select app._agent_follow_watch(pg_temp.n('-3 days'));
select test.eq('the To do closes when none is late', (select count(*) from pb.todo where dedupe = 'agent:support:follow_ups_late' and done_at is null), 0::bigint);
:by_day;
