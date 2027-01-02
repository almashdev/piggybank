-- 0154: each week the team is told when visits from search, or the place in AI answers, went down
select test.suite('search_weeks');
delete from pb.search_day where true;
create function pg_temp.jobs(p_week date) returns text language sql as $$ select coalesce(string_agg(title || ' > ' || url, ' | ' order by key), 'none') from pb.growth_job where week = p_week and (key = 'search_drop' or key like 'ai_drop%') $$;
select test.eq('without figures nothing is said', app._search_week_look('2031-05-07'), 0);

-- the daily reading of Search Console keeps the sum of its last day
update pb.gsc_link set status = 'connected' where id;
select app.gsc_sync_finish('{"ok": true, "property": "sc-domain:example.test", "window_start": "2031-03-30", "window_end": "2031-04-26", "totals": {"clicks": 400, "impressions": 9000, "ctr": 0.04, "position": 9}}') \g /dev/null
select test.eq('the sum of the day is kept', (select clicks || '/' || impressions from pb.search_day where day = '2031-04-26'), '400/9000');
insert into pb.search_day (day, clicks, impressions) values ('2031-05-03', 380, 8900);
select test.eq('a small move says nothing', app._search_week_look('2031-05-06'), 0);
insert into pb.search_day (day, clicks, impressions) values ('2031-05-04', 300, 8900);
select test.eq('a clear drop is one job', app._search_week_look('2031-05-07'), 1);
select test.eq('in plain words, and it opens the search figures', pg_temp.jobs('2031-05-05'), 'Visits from Google went down: 300 in 28 days, 400 a week ago. Find the pages that lost visits > /staff/growth?view=search');
select test.ok('the Admins get one To do', (select count(*) = 1 and bool_and(admin_only and url = '/admin/seo') from pb.todo where dedupe like 'search_drop:%'));
select test.eq('the same week it is said once', app._search_week_look('2031-05-08'), 0);
insert into pb.search_day (day, clicks, impressions) values ('2031-05-11', 290, 8900);
select test.eq('the next week the same drop is no news', app._search_week_look('2031-05-14'), 0);
insert into pb.search_day (day, clicks, impressions) values ('2031-05-18', 240, 8900);
select test.eq('it is when it goes on falling', app._search_week_look('2031-05-21'), 1);
-- a slow slide, and fewer showings
delete from pb.search_day where true;
insert into pb.search_day (day, clicks, impressions) values ('2031-06-01', 500, 9000), ('2031-06-22', 410, 9000), ('2031-06-29', 390, 9000);
select app._search_week_look('2031-07-02') \g /dev/null
select test.ok('a slow slide over four weeks is seen', pg_temp.jobs('2031-06-30') like 'Visits from Google went down: 390 in 28 days, 500 four weeks ago.%');
delete from pb.search_day where true;
insert into pb.search_day (day, clicks, impressions) values ('2031-07-20', 20, 5000), ('2031-07-27', 10, 4000);
select app._search_week_look('2031-07-30') \g /dev/null
select test.ok('a handful of visits says nothing, fewer showings do', pg_temp.jobs('2031-07-28') = 'Google shows the site less: 4000 times in 28 days, 5000 a week ago. Find the pages it shows less > /staff/growth?view=search');
-- old figures are no news
select test.eq('figures that stopped weeks ago say nothing', app._search_week_look('2031-09-10'), 0);

-- the AI answers the growth person wrote down
insert into pb.growth_question (question) values ('Which card can I load with coins for the test?');
insert into pb.growth_ai_answer (question_id, engine, on_day, appears) select id, e, d, a from pb.growth_question, (values ('ChatGPT', date '2031-09-20', true), ('ChatGPT', date '2031-09-27', false), ('Gemini', date '2031-09-20', false), ('Gemini', date '2031-09-27', false), ('Claude', date '2031-09-27', true)) v(e, d, a)
 where question = 'Which card can I load with coins for the test?';
select test.eq('an answer we dropped out of is one job', app._search_week_look('2031-09-28'), 1);
select test.eq('with its engine and question', pg_temp.jobs('2031-09-22'), 'One AI answer no longer names us: ChatGPT, "Which card can I load with coins for the test?" > /staff/growth?view=ai');
select test.ok('the Admins are told too', exists (select 1 from pb.todo where dedupe = 'ai_drop:2031-09-28' and admin_only));
insert into pb.growth_ai_answer (question_id, engine, on_day, appears) select id, 'Claude', '2031-09-28', false from pb.growth_question where question = 'Which card can I load with coins for the test?';
select test.eq('a second one the same day waits', app._search_week_look('2031-09-28'), 0);
select test.eq('and is told the next day, alone', app._search_week_look('2031-09-29') || pg_temp.jobs('2031-09-29'), '1One AI answer no longer names us: Claude, "Which card can I load with coins for the test?" > /staff/growth?view=ai');
select test.ok('the weekly round calls it', pg_get_functiondef('app.growth_tick(jsonb)'::regprocedure) like '%_search_week_look%');
