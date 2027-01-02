-- REQ-094: a repair that switched itself off comes back, failures are counted for a day, a finished month's calendar asks nobody (0138).
select test.suite('heal back on');
select now() + interval '30 days' as t0 \gset
select id as pb_auto from pb.heal_playbook where key = 'queue.outbox' \gset
select id as pb_hand from pb.heal_playbook where key <> 'queue.outbox' order by key limit 1 \gset
update pb.heal_setting set enabled = true where id;
-- one the breaker switched off, one an Admin did
update pb.heal_playbook set enabled = true where id in (:'pb_auto', :'pb_hand');
update pb.heal_playbook set consecutive_failures = (select breaker_failures from pb.heal_setting) where id = :'pb_auto';
select test.ok('the breaker switches it off', app._heal_breaker(:'pb_auto', :'t0'::timestamptz));
update pb.heal_playbook set enabled = false, disabled_at = :'t0', disabled_reason = 'Switched off by an Admin' where id = :'pb_hand';
select test.eq('and leaves a To do', (select count(*)::int from pb.todo where dedupe = 'heal_breaker:' || :'pb_auto' and done_at is null), 1);
select app.job_heal(:'t0'::timestamptz + interval '6 days') \g /dev/null
select test.eq('six days later it is still off', (select enabled from pb.heal_playbook where id = :'pb_auto'), false);
select app.job_heal(:'t0'::timestamptz + interval '8 days') \g /dev/null
select test.eq('a week later it is on again', (select enabled from pb.heal_playbook where id = :'pb_auto'), true);
select test.eq('its To do is closed', (select count(*)::int from pb.todo where dedupe = 'heal_breaker:' || :'pb_auto' and done_at is null), 0);
select test.eq('what an Admin switched off stays off', (select enabled from pb.heal_playbook where id = :'pb_hand'), false);
update pb.heal_playbook set consecutive_failures = consecutive_failures + 1 where id = :'pb_auto';
select test.ok('one more failure switches it off again', app._heal_breaker(:'pb_auto', :'t0'::timestamptz + interval '9 days'));
update pb.heal_playbook set enabled = true, disabled_at = null, disabled_reason = null, consecutive_failures = 0 where id in (:'pb_auto', :'pb_hand');
-- a job of every minute: three failures, then well for a day
select app.heal_tick_report(jsonb_build_array(jsonb_build_object('name', 'probe_0138', 'ok', false)), :'t0'::timestamptz + make_interval(mins => m)) from generate_series(0, 2) m \g /dev/null
select test.eq('three failures are counted', (select fails_24h from pb.heal_tick_run where job = 'probe_0138'), 3);
select app.heal_tick_report(jsonb_build_array(jsonb_build_object('name', 'probe_0138', 'ok', true)), :'t0'::timestamptz + make_interval(hours => h)) from generate_series(1, 20) h \g /dev/null
select test.eq('they count while the day lasts', (select fails_24h from pb.heal_tick_run where job = 'probe_0138'), 3);
select app.heal_tick_report(jsonb_build_array(jsonb_build_object('name', 'probe_0138', 'ok', true)), :'t0'::timestamptz + make_interval(hours => h)) from generate_series(21, 26) h \g /dev/null
select test.eq('a day later the job has no failures', (select fails_24h from pb.heal_tick_run where job = 'probe_0138'), 0);
delete from pb.heal_tick_run where job = 'probe_0138';
-- the calendar of a month that is over, and the one of this month
insert into pb.todo (title, url, source, dedupe) values ('Old calendar', '/admin/social', 'social', 'socialcal:2031-03-01'), ('New calendar', '/admin/social', 'social', 'socialcal:2031-04-01');
select app.job_heal('2031-04-01 02:00+00') \g /dev/null
select test.eq('on the evening before the month ends both wait', (select count(*)::int from pb.todo where dedupe like 'socialcal:2031-%' and done_at is null), 2);
select app.job_heal('2031-04-01 12:00+00') \g /dev/null
select test.eq('then only the new month waits', (select string_agg(dedupe, ' ') from pb.todo where dedupe like 'socialcal:2031-%' and done_at is null), 'socialcal:2031-04-01');
delete from pb.todo where dedupe like 'socialcal:2031-%';
