-- Crawler watch (migration 0052): the agent's minutes are stored, bad input is skipped, problems reach the self-healing engine and are
-- escalated (no database fix can clear a crawler problem), and Admin > Self-healing reads the crawlers.
select test.suite('crawl_watch');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000000c1', 'crawl-admin@example.test', 'Cara Admin', 'admin', 'x', 'active');
select to_char(date_trunc('minute', now()) - interval '1 minute', 'YYYY-MM-DD"T"HH24:MI:00"Z"') as m1 \gset
select to_char(date_trunc('minute', now()) - interval '2 minutes', 'YYYY-MM-DD"T"HH24:MI:00"Z"') as m2 \gset
select to_char(date_trunc('minute', now()) - interval '3 minutes', 'YYYY-MM-DD"T"HH24:MI:00"Z"') as m3 \gset
select test.eq('a clean minute is stored and raises no problem', app._crawl_store(format('[{"m":"%s","e":"google","hits":40,"e5xx":0,"down":0,"app":0,"slow":0,"ms_sum":2000,"ms_max":120,"paths":[]}]', :'m1')::jsonb), 1);
select test.eq('a clean day has no problem', app._crawl_problems(), '[]'::jsonb);
select test.eq('a bad minute, a bad engine and a bad count are skipped, never the batch',
  app._crawl_store(format('[{"m":"2026-13-45T25:00:00Z","e":"google","hits":1},{"m":"%s","e":"yahoo","hits":1},{"m":"%s","e":"bing","hits":"x"},{"m":"%s","e":"bing","hits":3,"e5xx":0,"ms_sum":30,"ms_max":20}]', :'m1', :'m1', :'m1')::jsonb), 1);
select test.eq('a minute read again with fewer answers keeps the larger count', app._crawl_store(format('[{"m":"%s","e":"google","hits":10,"ms_sum":10,"ms_max":5}]', :'m1')::jsonb), 1);
select test.eq('the count stayed', (select hits from pb.crawler_minute where engine = 'google' and minute = :'m1'::timestamptz), 40);
select app._crawl_store(format('[{"m":"%s","e":"google","hits":9,"e5xx":3,"down":3,"app":0,"slow":0,"ms_sum":900,"ms_max":300,"paths":[["/fees",502,3]]}]', :'m2')::jsonb);
select test.eq('3 answers while the app did not answer raise crawler_down', (select p ->> 'key' from jsonb_array_elements(app._crawl_problems()) p), 'crawler_down');
select test.ok('the pages are named', (app._crawl_problems() -> 0 ->> 'detail') like '%/fees (502)%');
select app._crawl_store(format('[{"m":"%s","e":"bing","hits":2,"e5xx":1,"down":0,"app":1,"ms_sum":50,"ms_max":40,"paths":[["/p",500,1]]}]', :'m2')::jsonb);
select test.eq('an app error is a problem too', (select count(*)::int from jsonb_array_elements(app._crawl_problems()) p where p ->> 'key' = 'crawler_app_error'), 1);
select app._crawl_store(format('[{"m":"%s","e":"google","hits":12,"slow":6,"ms_sum":40000,"ms_max":9000}]', :'m3')::jsonb);
select test.eq('slow answers are a problem', (select count(*)::int from jsonb_array_elements(app._crawl_problems()) p where p ->> 'key' = 'crawler_slow'), 1);
-- the engine reads them and escalates: no database fix can clear a crawler problem
select test.ok('the engine opens the incidents', (app.job_heal() ->> 'opened')::int >= 3);
select test.ok('crawler_down is escalated with its pages in the To do and the bug report',
  exists (select 1 from pb.heal_incident where key = 'crawler_down' and status = 'escalated' and money = false and detail like '%/fees (502)%'));
select test.ok('the Admins get one urgent alert', exists (select 1 from pb.alert where code = 'self_heal_escalated' and admin_only and tier = 'urgent' and title like '%Google or Bing%'));
select test.eq('Admin > Self-healing carries the crawlers', (app._heal_status('00000000-0000-4000-8000-0000000000c1') -> 'crawlers' -> 'failing') @> '[{"path": "/fees", "status": 502}]'::jsonb, true);
select test.ok('and the old keys are still there', (app._heal_status('00000000-0000-4000-8000-0000000000c1') ? 'playbooks') and (app._heal_status('00000000-0000-4000-8000-0000000000c1') ? 'note'));
select test.eq('no role but the server owner reaches the crawl functions',
  has_function_privilege('anon', 'app._crawl_store(jsonb, timestamptz)', 'execute') or has_function_privilege('authenticated', 'app._crawl_store(jsonb, timestamptz)', 'execute')
  or has_function_privilege('service_role', 'app._crawl_store(jsonb, timestamptz)', 'execute') or has_function_privilege('service_role', 'app._crawl_card()', 'execute'), false);
select test.eq('the table has row level security and no grant to any role', (select relrowsecurity and not has_table_privilege('service_role', 'pb.crawler_minute', 'select') and not has_table_privilege('anon', 'pb.crawler_minute', 'select') from pg_class where oid = 'pb.crawler_minute'::regclass), true);
