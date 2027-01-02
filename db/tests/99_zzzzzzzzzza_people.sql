-- People (0145): "thanks" waits for nobody, one marketing email in two days, interview invites and reminder, what the team asks an agent to send
select test.suite('people');
create temp table t_pe as select test.mk_staff('PeAdm', 'admin') as adm, test.mk_staff('PeSup', 'support') as sup;
create temp table t_pe_was as select key, value from pb.setting where key in ('postal_address', 'usage_campaign_daily_max', 'chat_on', 'chat_ai_on', 'reminders_on', 'greeting_on', 'usage_email_daily_max');
create function pg_temp.set(k text, v text) returns void language sql as $$ update pb.setting set value = v::jsonb where key = k $$;
select pg_temp.set('chat_on', 'true'), pg_temp.set('chat_ai_on', 'false');

-- 1. Telegram
create function pg_temp.tg(n bigint, t text) returns void language sql as $$ select app.tg_inbound(jsonb_build_object('update_id', 914500 + n, 'chat_id', 555145001, 'user_id', 555145001, 'first_name', 'Una', 'text', t, 'message_id', n)) $$;
create function pg_temp.open(d text) returns bigint language sql as $$ select count(*) from pb.todo where dedupe = d and done_at is null $$;
create function pg_temp.us(t text) returns void language sql as $$ insert into pb.tg_message (chat_id, direction, body, auto, at) values (555145001, 'out', t, false, now()); update pb.todo set done_at = now() where dedupe = 'tg:555145001' and done_at is null $$;
select pg_temp.tg(1, 'Which coins can I use?');
select test.eq('a question waits', pg_temp.open('tg:555145001') || ':' || (select count(*) from app._agent_waits('tg:555145001')), '1:1');
select pg_temp.tg(2, 'thanks');
select test.eq('thanks after an open question still waits', (select count(*) from app._agent_waits('tg:555145001')), 1::bigint);
select pg_temp.us('USDT and Bitcoin both work.');
select pg_temp.tg(3, 'Ok, thank you so much!!');
select test.eq('thanks after our answer waits for nobody: no To do, no agent, not on the desk', pg_temp.open('tg:555145001') || ':' || (select count(*) from app._agent_waits('tg:555145001')) || ':' || (select count(*) from app._desk_threads(test.id('staff:PeAdm'), false) where channel = 'telegram' and ref = '555145001'), '0:0:0');
select pg_temp.us('Shall I open the card for you?');
select pg_temp.tg(4, 'ok');
select test.eq('ok after a question of ours is an answer', pg_temp.open('tg:555145001') || ':' || (select count(*) from app._agent_waits('tg:555145001')), '1:1');
select pg_temp.us('Done. Anything else?');
select pg_temp.tg(5, 'Thanks, bye');
select test.eq('a goodbye is none', pg_temp.open('tg:555145001'), 0::bigint);
select pg_temp.tg(6, 'ok but where is my money');
select test.eq('a word more and it waits', pg_temp.open('tg:555145001'), 1::bigint);
update pb.tg_chat set status = 'closed' where chat_id = 555145001; update pb.todo set done_at = now() where dedupe = 'tg:555145001' and done_at is null;
-- the website chat
select app.chat_send(md5('pe') || md5('pe2'), 'How long does a top-up take?', 'pe1') ->> 'chat_id' as chat \gset
select app.door((select sup from t_pe), 'staff_do', 'chat_reply', jsonb_build_object('id', :'chat', 'body', 'A few minutes.')) \g /dev/null
select app.chat_send(md5('pe') || md5('pe2'), 'great, thanks', 'pe1') \g /dev/null
select test.eq('thanks in the chat waits for nobody', pg_temp.open('chat:' || :'chat') || ':' || (select count(*) from app._agent_waits('chat:' || :'chat')) || ':' || (select x ->> 'waiting' from jsonb_array_elements(app.door((select sup from t_pe), 'staff_read', 'chats')) x where x ->> 'id' = :'chat'), '0:0:false');
select app.chat_send(md5('pe') || md5('pe2'), 'And the fee?', 'pe1') \g /dev/null
select test.eq('the next question does', pg_temp.open('chat:' || :'chat'), 1::bigint);
update pb.chat set status = 'closed' where id = :'chat'; update pb.todo set done_at = now() where dedupe = 'chat:' || :'chat';
-- a cardholder's support messages
insert into pb.cardholder (email, terms_accepted) values ('pe-holder@people.example', (select value #>> '{}' from pb.setting where key = 'terms_version')) returning id as holder \gset
insert into pb.support_message (cardholder_id, direction, body, staff_id) values (:'holder', 'out', 'Your card is on its way.', test.id('staff:PeSup'));
insert into pb.support_message (cardholder_id, direction, body) values (:'holder', 'in', 'Perfect. Thank you!');
select test.eq('thanks to support is answered', (select status || ':' || (since is null) from app._desk_threads(test.id('staff:PeAdm'), true) where channel = 'support' and ref = :'holder') || ':' || (select count(*) from app._agent_waits('support:' || :'holder')), 'answered:true:0');

-- 2. one marketing email in two days
select pg_temp.set('usage_campaign_daily_max', '100000'), pg_temp.set('postal_address', '"1 Example Street, Example City"');
update pb.campaign set status = 'cancelled' where status in ('sending', 'scheduled');
create function pg_temp.camp(p_name text, p_promo text default null, p_holiday date default null) returns uuid language sql as $$
  insert into pb.campaign (name, subject, heading, body, status, started_at, promo_code, holiday_on) values (p_name, 'News item', 'A heading', 'A body that is long enough to pass.', 'sending', now(), p_promo, p_holiday) returning id $$;
create function pg_temp.got(p_batch jsonb, p_id uuid) returns bigint language sql as $$ select count(*) from jsonb_array_elements(p_batch) x where x ->> 'to' = 'pe-news@people.example' and x ->> 'campaign_id' = p_id::text $$;
insert into pb.lead (name, email, consent_marketing) values ('Newa Example', 'pe-news@people.example', true);
delete from pb.campaign_send where true; update pb.notification_outbox set created_at = now() - interval '9 days' where category = 'marketing';
select pg_temp.camp('Pe one') as one, pg_temp.camp('Pe two') as two \gset
select app.campaign_batch(200) as b \gset
select test.eq('two campaigns at once: one email', pg_temp.got(:'b', :'one') + pg_temp.got(:'b', :'two'), 1::bigint);
select case when pg_temp.got(:'b', :'one') = 1 then :'two' else :'one' end as later \gset
select test.eq('the other campaign waits', (select status from pb.campaign where id = :'later'), 'sending');
update pb.campaign_send set at = now() - interval '47 hours' where true;
select test.eq('47 hours later it still waits', pg_temp.got(app.campaign_batch(200), :'later'), 0::bigint);
update pb.campaign_send set at = now() - interval '49 hours' where true;
select test.eq('after two days it goes on by itself', pg_temp.got(app.campaign_batch(200), :'later'), 1::bigint);
select test.eq('and is done', (select status from pb.campaign where id = :'later'), 'sent');
select pg_temp.camp('Pe holiday', null, app._today() - 1) as hol \gset
insert into pb.promo_code (code, pct, expires_at, active) values ('PEOVER', 5, now() - interval '1 hour', true);
select pg_temp.camp('Pe promo', 'PEOVER') as prom \gset
update pb.campaign_send set at = now() - interval '49 hours' where true;
select app.campaign_batch(200) as b \gset
select test.eq('a holiday that is over and a code that ended reach nobody late', (pg_temp.got(:'b', :'hol') + pg_temp.got(:'b', :'prom')) || (select string_agg(status, '' order by name) from pb.campaign where id in (:'hol', :'prom')), '0sentsent');
-- a greeting gives way too
insert into pb.cardholder (email, last_sign_in_at) values ('pe-news@people.example', now());
insert into pb.consent (subject, channel, status) values ('pe-news@people.example', 'email', 'granted');
select pg_temp.set('greeting_on', 'true'), pg_temp.set('usage_email_daily_max', '100000');
insert into pb.campaign_send (campaign_id, email, at) values (:'hol', 'pe-news@people.example', '2032-12-24 15:00+00');
insert into pb.greeting_run (code, on_date) values ('christmas', '2032-12-25') returning id as run \gset
insert into pb.greeting_send (run_id, email, name) values (:'run', 'pe-news@people.example', 'Newa');
select count(*) as greets from jsonb_array_elements(app.greeting_next(200, '2032-12-25 17:00+00')) x where x ->> 'email' = 'pe-news@people.example' \gset
select test.eq('no greeting the day after a campaign', :'greets' || ':' || (select status || ':' || reason from pb.greeting_send where run_id = :'run' and email = 'pe-news@people.example'), '0:skipped:had another email from us in the last two days');

-- 3. interviews: the invite goes with the email, and a reminder the day before
select app.email_queue('{"to":"pe-app@people.example","code":"interview_invite","subject":"Your interview","html":"<p>x</p>","text":"x","category":"transactional","calendar":"BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"}') \g /dev/null
select test.ok('the invite waits with the email', exists (select 1 from pb.notification_outbox where to_address = 'pe-app@people.example' and calendar like 'BEGIN:VCALENDAR%'));
update pb.notification_outbox set send_after = now() - interval '100 days' where to_address = 'pe-app@people.example';
select test.ok('and is given to the sender', (select bool_or(x ->> 'calendar' like 'BEGIN:VCALENDAR%') from jsonb_array_elements(app.email_due(50)) x));
insert into pb.job_posting (slug, title, summary, body, status) values ('pe-role', 'Support person', 'Answers people who have a question.', 'x', 'open') returning id as post \gset
insert into pb.job_application (posting_id, name, email) values (:'post', 'Ivo Example', 'pe-app@people.example') returning id as app \gset
insert into pb.interview (application_id, starts_at, minutes, place, updated_at) values (:'app', now() + interval '20 hours', 30, 'https://meet.example.test/a', now() - interval '3 days') returning id as iv \gset
select pg_temp.set('reminders_on', 'true');
create function pg_temp.due() returns jsonb language sql as $$ select coalesce(jsonb_agg(x), '[]') from jsonb_array_elements(app.reminders_due()) x where x ->> 'code' = 'interview_reminder' $$;
select pg_temp.due() as d \gset
select test.eq('the day before, once, with the time and the place', jsonb_array_length(:'d'::jsonb) || (:'d'::jsonb #>> '{0,vars,when}' ~ '^[A-Z][a-z]+ \d+, \d+:\d\d (am|pm), Toronto time$')::text || (:'d'::jsonb #>> '{0,vars,place}'), '1truehttps://meet.example.test/a');
select test.eq('not twice', jsonb_array_length(pg_temp.due()), 0);
update pb.interview set starts_at = starts_at + interval '1 hour', updated_at = now() where id = :'iv';
select test.eq('one that was just moved was just told', jsonb_array_length(pg_temp.due()), 0);
update pb.interview set updated_at = now() - interval '13 hours' where id = :'iv';
select test.eq('a moved one is reminded again at its new time', jsonb_array_length(pg_temp.due()), 1);
select test.ok('the form''s 6000 letters of notes are kept', (app._interview_result(test.id('staff:PeAdm'), jsonb_build_object('id', :'iv', 'result', 'yes', 'notes', repeat('a', 6000))) ->> 'minutes')::int = 30);

-- 4. what the team asks an agent to send
insert into pb.lead (name, email, message, source, form, status, created_at) values ('Asa', 'pe-ask@people.example', 'Which coins?', 'form', 'contact', 'contacted', now() - interval '20 days') returning id as asked \gset
insert into app.agent_item (role, source, source_ref, title, status, finished_at) values ('support', 'staff', 'pe:old', 'x', 'done', now()) returning id as old \gset
insert into app.agent_call (item_id, tool, hash, target, state, at) select :'old', 'lead_answer', md5(g::text || 'pe'), :'asked', 'done', now() - g * interval '3 hours' from generate_series(1, 4) g;
select staff_id as agent from app.agent_role where role = 'support' \gset
create function pg_temp.ans(p_item uuid, p_agent uuid, p_lead uuid) returns text language plpgsql as $$ begin
  perform set_config('app.agent_item', p_item::text, true);
  return app._lead_answer(p_agent, jsonb_build_object('id', p_lead, 'body', 'Hello Asa, here is the list you asked about.')) ->> 'way';
exception when others then return sqlerrm; end $$;
update app.agent_item set status = 'done' where status = 'running' and role = 'support';
insert into app.agent_item (role, source, source_ref, title, status) values ('support', 'routine', 'pe:r', 'x', 'running') returning id as r \gset
select test.ok('by itself the agent stops after four messages', pg_temp.ans(:'r', :'agent', :'asked') like 'We wrote to this person four times%');
update app.agent_item set status = 'done' where id = :'r';
insert into app.agent_item (role, source, source_ref, title, status) values ('support', 'staff', 'pe:s', 'x', 'running') returning id as s \gset
select test.eq('asked by a person of the team, it goes', pg_temp.ans(:'s', :'agent', :'asked'), 'email');
insert into app.agent_call (item_id, tool, hash, target, state, at) values (:'s', 'lead_answer', md5('pe-s'), :'asked', 'done', now() + interval '1 second');
select test.ok('once for each request', pg_temp.ans(:'s', :'agent', :'asked') like 'We wrote to them after this was asked%');
delete from app.agent_call where item_id = :'s';
insert into pb.consent (subject, channel, status) values ('pe-ask@people.example', 'email', 'withdrawn');
select test.ok('who stopped our messages is left alone', pg_temp.ans(:'s', :'agent', :'asked') like 'This person stopped our messages%');
update app.agent_item set status = 'done', finished_at = now() where id = :'s';

-- 5. an email address for a lead from Telegram
select id as tgl from pb.lead where telegram_user_id = 555145001 \gset
create function pg_temp.add(p_who uuid, p_mail text, p_id uuid) returns jsonb language sql as $$ select app.door(p_who, 'staff_do', 'lead_email_add', jsonb_build_object('id', p_id, 'email', p_mail)) $$;
select test.throws('a typing mistake is refused', format($$select pg_temp.add(%L, 'una@gmailcom', %L)$$, (select sup from t_pe), :'tgl'), 'does not look right');
select test.throws('so is the address of another open lead', format($$select pg_temp.add(%L, 'pe-news@people.example', %L)$$, (select sup from t_pe), :'tgl'), 'Another open lead');
select pg_temp.add((select sup from t_pe), ' Una@People.example ', :'tgl') \g /dev/null
select test.eq('the address is on the lead, with who added it', (select l.email || ':' || (select count(*) from pb.lead_note n where n.lead_id = l.id and n.staff_id = test.id('staff:PeSup')) from pb.lead l where l.id = :'tgl'), 'una@people.example:1');
select test.eq('Save pressed twice is one change', pg_temp.add((select sup from t_pe), 'una@people.example', :'tgl') ->> 'again', 'true');
select test.throws('an address that is there stays', format($$select pg_temp.add(%L, 'other@people.example', %L)$$, (select sup from t_pe), :'tgl'), 'already');
select test.throws('growth has no leads', format($$select pg_temp.add(%L, 'other@people.example', %L)$$, test.mk_staff('PeGro', 'growth'), :'tgl'), null);
update pb.lead set status = 'lost' where email like '%@people.example';
update pb.setting s set value = w.value from t_pe_was w where w.key = s.key;
