-- Watch more (0144): a failed job stays, Google that stopped reading, slow team pages, milestones
select test.suite('watch');
-- 1. a failed job stays visible until it runs well, and a job out of the plan is forgotten
select app.heal_tick_report('[{"plan":["weekly_0144"]},{"name":"weekly_0144","ok":false,"error":"no answer"}]', now() - interval '9 hours') \g /dev/null
select test.ok('a job that failed nine hours ago is still a problem', exists (select 1 from app._heal_signals(now()) where key = 'weekly_0144'));
select app.heal_tick_report('[{"plan":["other_0144"]}]') \g /dev/null
select test.ok('a job that left the plan is forgotten', not exists (select 1 from pb.heal_tick_run where job = 'weekly_0144'));
select app.heal_tick_report('[{"name":"weekly_0144","ok":false,"error":"no answer"}]', now() - interval '9 hours') \g /dev/null
select app.heal_tick_report('[{"plan":["weekly_0144"]},{"name":"weekly_0144","ok":true}]') \g /dev/null
select test.ok('a good run ends the problem', not exists (select 1 from app._heal_signals(now()) where key = 'weekly_0144'));

-- 2. Google reads far fewer pages (a far day, so no other test's minutes count)
insert into pb.crawler_minute (minute, engine, hits) select timestamptz '2031-05-01 12:00+00' - make_interval(days => d), 'google', 110 from generate_series(7, 13) d;
select test.ok('a week of almost nothing after a week of 770 is a problem', app._crawl_problems('2031-05-01 13:00+00')::text like '%crawler_gone%');
insert into pb.crawler_minute (minute, engine, hits) values ('2031-04-30 12:00+00', 'google', 200);
select test.ok('a fifth of the best week or more is none', app._crawl_problems('2031-05-01 13:00+00')::text not like '%crawler_gone%');
delete from pb.crawler_minute where minute >= '2031-01-01';

-- 3. slow team pages
select test.eq('times are stored, a wrong row is skipped', app.page_time_add('[{"route":"/staff/leads/[id]","ms":9000},{"route":"https://x","ms":1},{"route":"/staff/leads?q=ann","ms":9000},{"route":"/staff","ms":"a"},{"route":"/staff","ms":-4}]'), 1);
delete from pb.page_time;
insert into pb.page_time (at, route, ms) select timestamptz '2031-05-01 16:00+00', '/staff/leads/[id]', 9000 from generate_series(1, 6);
insert into pb.page_time (at, route, ms) select timestamptz '2031-05-01 16:00+00', '/admin/cards', 20000 from generate_series(1, 4);
insert into pb.page_time (at, route, ms) select timestamptz '2031-05-01 16:00+00', '/staff', 300 from generate_series(1, 9);
select test.eq('only the page that was slow five times or more counts', app.slow_pages_tick('2031-05-02 16:00+00'), 1);
select test.eq('the To do says it in words', (select title from pb.todo where dedupe = 'slow_pages' and done_at is null), 'Slow team pages on May 1: /staff/leads/[id] 9.0 seconds (opened 6 times)');
select test.ok('the To do is for the Admins', (select admin_only from pb.todo where dedupe = 'slow_pages' and done_at is null));
select test.eq('a day is told once', app.slow_pages_tick('2031-05-02 17:00+00'), 0);
insert into pb.page_time (at, route, ms) select timestamptz '2031-05-02 16:00+00', '/staff/desk', 5000 from generate_series(1, 5);
select app.slow_pages_tick('2031-05-03 16:00+00') \g /dev/null
select test.eq('the open To do gets the new words, there is no second one', (select string_agg(title, '|') from pb.todo where dedupe = 'slow_pages' and done_at is null), 'Slow team pages on May 2: /staff/desk 5.0 seconds (opened 5 times)');
update pb.todo set done_at = now() where dedupe = 'slow_pages';
delete from pb.page_time; delete from pb.page_time_day where day >= '2031-01-01';

-- 4. milestones
insert into pb.visitor (id, last_seen_at, is_test) select 'ms0144' || lpad(g::text, 20, '0'), '2031-05-01 15:58+00', g > 11 from generate_series(1, 30) g;
select test.eq('eleven visitors tell the step of ten once, not five and ten', app.milestone_tick('2031-05-01 16:00+00'), 1);
select test.eq('in plain words', (select title || ' ' || body || ' ' || url from pb.alert where dedupe = 'milestone:live:2031-05-01:10'), '10 visitors on the site at once 11 are on the site now. /staff/live-now');
select test.eq('the same step is not told again that day', app.milestone_tick('2031-05-01 16:01+00'), 0);
select test.eq('visitors who left do not count', app.milestone_tick('2031-05-02 16:00+00'), 0);
insert into pb.lead (name, email, source, created_at) select 'Milo Test', 'milo' || g || '@example.test', 'form', '2031-05-02 15:00+00' from generate_series(1, 5) g;
insert into pb.lead (name, email, source, created_at) select 'Gina Test', 'gina' || g || '@example.test', 'game', '2031-05-02 15:00+00' from generate_series(1, 9) g;
select test.eq('five requests are a milestone, players of a game are not requests', app.milestone_tick('2031-05-02 16:00+00'), 1);
select test.ok('and it opens the leads', exists (select 1 from pb.alert where dedupe = 'milestone:requests:2031-05-02:5' and title = '5 requests in one day' and url = '/staff/leads'));
delete from pb.lead where created_at >= '2031-01-01'; delete from pb.visitor where id like 'ms0144%'; delete from pb.alert where code = 'milestone'; delete from pb.reminder where kind = 'milestone';
