-- 0120 (REQ-090): waiting people, late messages, "only a person writes", what a job did. Last file: it empties the desk of the others first.
select test.suite('waiting and late');
update pb.tg_chat set status = 'closed';
update pb.chat set status = 'closed';
update pb.lead set status = 'contacted' where status = 'new';
insert into pb.support_message (cardholder_id, direction, body) select distinct cardholder_id, 'out', 'Answered.' from pb.support_message;
update pb.todo set done_at = now() where done_at is null;
update pb.setting set value = '60' where key = 'remind_waiting_minutes';
update pb.setting set value = '4' where key = 'remind_support_hours';
insert into pb.staff (id, email, name, role, status, password_hash) values (test.id('wl:sup'), 'wl-sup@example.test', 'Wait Sup', 'support', 'active', 'x'), (test.id('wl:adm'), 'wl-adm@example.test', 'Wait Adm', 'admin', 'active', 'x');
insert into pb.cardholder (id, email, telegram_user_id, terms_accepted) values (test.id('wl:a'), 'wl-a@example.test', 555090001, '1'), (test.id('wl:b'), 'wl-b@example.test', 555090002, '1');
create function pg_temp.open(p_dedupe text) returns bigint language sql as $$ select count(*) from pb.todo where dedupe = p_dedupe and done_at is null $$;
create function pg_temp.alerts(p_conv text) returns bigint language sql as $$ select count(*) from pb.alert where dedupe like 'waiting:' || p_conv || ':%' and tier = 'urgent' $$;
create function pg_temp.mails() returns bigint language sql as $$ select count(*) from pb.staff_mail where staff_id = test.id('wl:adm') and vars ->> 'title' like '%too long for an answer' $$;

-- a cardholder, a Telegram person and a contact form wait
insert into pb.support_message (cardholder_id, direction, body, at) values (test.id('wl:a'), 'in', 'Where is my card?', now() - interval '50 minutes');
select app.tg_inbound('{"update_id":99001,"chat_id":555090009,"user_id":555090009,"username":"wl_tg","text":"Hello, a question"}');
update pb.tg_message set at = now() - interval '50 minutes' where chat_id = 555090009;
insert into pb.lead (id, name, email, source, form, message, created_at) values (test.id('wl:l'), 'Wait Lead', 'wl-l@example.test', 'form', 'contact', 'Do you serve shops?', now() - interval '50 minutes');
select app.waiting_sweep();
select test.eq('50 minutes is no alert yet', (select count(*) from pb.alert where dedupe like 'waiting:%' and created_at = now()), 0::bigint);
select app._todo_close('tg:555090009');
select app.waiting_sweep(now() + interval '20 minutes');
select test.eq('after an hour each of them raises one urgent alert', pg_temp.alerts('support:' || test.id('wl:a')) || ' ' || pg_temp.alerts('tg:555090009') || ' ' || pg_temp.alerts('lead:' || test.id('wl:l')), '1 1 1');
select test.eq('and the To do is on the list, also the one an agent or a job closed', pg_temp.open('support:' || test.id('wl:a')) || ' ' || pg_temp.open('tg:555090009') || ' ' || pg_temp.open('lead:' || test.id('wl:l')), '1 1 1');
select app.waiting_sweep(now() + interval '30 minutes');
select test.eq('once for each wait', pg_temp.alerts('tg:555090009'), 1::bigint);
select test.eq('no email to the Admins yet', pg_temp.mails(), 0::bigint);
select app.waiting_sweep(now() + interval '4 hours');
select test.eq('after four hours: one email for everybody who waits', (select count(*) || ' ' || max(vars ->> 'title') from pb.staff_mail where staff_id = test.id('wl:adm') and vars ->> 'title' like '%too long%'), '1 3 people wait too long for an answer');
select test.ok('with who and how long, and no address', (select vars ->> 'detail' like 'Longest first: %5 hours%' and vars ->> 'detail' !~ 'example' from pb.staff_mail where staff_id = test.id('wl:adm') and vars ->> 'title' like '%too long%'));
select test.eq('support staff get no such email', (select count(*) from pb.staff_mail where staff_id = test.id('wl:sup') and vars ->> 'title' like '%too long%'), 0::bigint);
select app.waiting_sweep(now() + interval '10 hours');
select test.eq('not again the same day', pg_temp.mails(), 1::bigint);
select app.waiting_sweep(now() + interval '29 hours');
select test.eq('again a day later', pg_temp.mails(), 2::bigint);
select app.waiting_sweep(now() + interval '20 days');
select test.eq('and three weeks later: a wait has no end', pg_temp.mails(), 3::bigint);
-- a colleague ticks one off (no answer is needed), the others are answered
update pb.todo set done_at = now() + interval '21 days', done_by = test.id('wl:sup') where dedupe = 'tg:555090009' and done_at is null;
update pb.lead set status = 'contacted' where id = test.id('wl:l');
insert into pb.support_message (cardholder_id, direction, body) values (test.id('wl:a'), 'out', 'It is on its way.');
select app.waiting_sweep(now() + interval '22 days');
select test.eq('nobody waits: no more email, and the To do closes by itself', pg_temp.mails() || ' ' || (select count(*) from pb.todo where dedupe like 'waiting:%' and done_at is null), '3 0');

-- only a person writes to them
create temp table wl_s as select test.id('wl:sup') as sup;
select app._person_only_set(test.id('wl:sup'), jsonb_build_object('kind', 'cardholder', 'id', test.id('wl:b'), 'on', true));
insert into pb.lead (id, name, email, source, consent_marketing) values (test.id('wl:lb'), 'Same Person', 'wl-b@example.test', 'form', true), (test.id('wl:lc'), 'Other Person', 'wl-c@example.test', 'form', true);
select app._person_only_set(test.id('wl:sup'), jsonb_build_object('kind', 'lead', 'id', test.id('wl:lb'), 'on', true));
select test.ok('the mark holds for the lead and the account of one person', (select person_only from pb.lead where id = test.id('wl:lb')) and (select person_only from pb.cardholder where id = test.id('wl:b')) and app._person_only(null, null, 555090002, null));
select test.eq('campaigns leave them out, and only them', (select string_agg(a::text, ' ') from app._campaign_audience('all') a where a in ('wl-b@example.test', 'wl-c@example.test')), 'wl-c@example.test');
select test.ok('no notice they can switch off; security, and a colleague''s answer, still go', not app._notify_allows(test.id('wl:b'), 'rewards', 'email', false) and app._notify_allows(test.id('wl:b'), 'account', 'email', true) and app._notify_allows(test.id('wl:b'), 'support', 'email', false));
update pb.setting set value = '0' where key in ('support_hours_from', 'support_hours_until');
insert into pb.setting (key, value, label, grp, kind, is_public) values ('support_auto_reply', '"We are away."', 'x', 'telegram', 'text', false) on conflict (key) do update set value = '"We are away."';
select app.tg_inbound('{"update_id":99002,"chat_id":555090002,"user_id":555090002,"text":"Are you there?"}');
select app.tg_inbound('{"update_id":99003,"chat_id":555090003,"user_id":555090003,"text":"Are you there?"}');
select test.eq('the automatic answer goes to others, not to them', (select string_agg(chat_id::text, ' ') from pb.tg_message where chat_id in (555090002, 555090003) and body = 'We are away.'), '555090003');
select test.eq('an agent gets the others as work, not them', (select string_agg(split_part(split_part(ref, '@', 1), ':', 2), ' ') from (select * from app._agent_work('support') where source = 'inbox') w where ref ~ '^tg:55509000[23]@'), null::text);
update pb.tg_message set at = now() - interval '30 minutes' where chat_id in (555090002, 555090003);
select test.eq('after ten minutes too', (select string_agg(split_part(split_part(ref, '@', 1), ':', 2), ' ') from (select * from app._agent_work('support') where source = 'inbox') w where ref ~ '^tg:55509000[23]@'), '555090003');
select test.eq('they still count as waiting for the team', (select count(*) from app._agent_waits('tg:555090002')), 1::bigint);
select app._person_only_set(test.id('wl:sup'), jsonb_build_object('kind', 'cardholder', 'id', test.id('wl:b'), 'on', false));
select test.ok('switched off again for both', not app._person_only(null, 'wl-b@example.test', 555090002, null));
select test.throws('an unknown person is refused', format($$select app._person_only_set(%L, %L)$$, test.id('wl:sup'), jsonb_build_object('kind', 'lead', 'id', test.id('wl:none'), 'on', true)), 'not found');

-- too late to send
update pb.notification_outbox set status = 'sent' where status = 'queued';
select app.email_queue('{"to":"wl-a@example.test","code":"concierge_quote_reminder","subject":"Runs out","html":"<p>x</p>","text":"x","category":"transactional","dedupe":"wl:1","good_until":"2026-01-01T00:00:00Z"}');
select app.email_queue(jsonb_build_object('to', 'wl-a@example.test', 'code', 'concierge_quote_reminder', 'subject', 'In time', 'html', '<p>x</p>', 'text', 'x', 'category', 'transactional', 'dedupe', 'wl:2', 'good_until', now() + interval '5 minutes'));
select test.eq('only the email whose time is not over goes out', (select string_agg(x ->> 'subject', ',') from jsonb_array_elements(app.email_due(50)) x), 'In time');
select test.eq('the other says why', (select status || ' ' || last_error from pb.notification_outbox where dedupe = 'wl:1'), 'failed Not sent: its time was over. ');
insert into pb.native_push (cardholder_id, token, platform) values (test.id('wl:a'), 'wl-' || repeat('w', 40), 'ios');
update pb.native_push_outbox set status = 'sent' where status = 'queued';
select app._push(test.id('wl:a'), 'rewards', 'Points', null, '/account', true), app._push(test.id('wl:a'), 'funding', 'Top-up', null, '/account');
insert into pb.native_push_outbox (device_id, topic, payload, created_at) select id, 'funding', '{"title": "Old"}', now() - interval '7 hours' from pb.native_push where token = 'wl-' || repeat('w', 40);
select test.eq('an alert of seven hours ago is not pushed; one that can wait is marked quiet, a payment is not', (select string_agg((x -> 'payload' ->> 'title') || coalesce(x -> 'payload' ->> 'quiet', ''), ',' order by x -> 'payload' ->> 'title') from jsonb_array_elements(app.native_push_due(50)) x), 'Pointstrue,Top-up');
select test.eq('nothing about security, money or an answer can wait', (select string_agg(code, ' ') from pb.notice_kind where can_wait and (urgent or topic in ('transactions', 'funding', 'support', 'cases'))), null::text);

-- what a job did
select app.job_record('wl_job', true, 5, null, 3), app.job_record('wl_job', true, 5, null, 0), app.job_record('wl_job', false, 5, 'the provider said no');
select test.eq('Health shows the last run and the last time it had work', (select (x ->> 'ok') || ' ' || (x ->> 'did') || ' ' || (x ->> 'error') from jsonb_array_elements(app._health(test.id('wl:adm'), '{}') -> 'jobs') x where x ->> 'job' = 'wl_job'), 'false 3 the provider said no');
select app.job_record('wl_job', true, 5), app.job_record('wl_job', false, 5, 'again');
select test.eq('a queue that fails again within the hour is one alert', (select count(*) from pb.alert where code = 'job_failed' and title like '%wl_job'), 1::bigint);
