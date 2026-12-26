select test.suite('gsc_sync');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000000d7', 'gsc-admin@example.test', 'Gia Admin', 'admin', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000000d8', 'gsc-sam@example.test', 'Sam Support', 'support', 'x', 'active');
select test.eq('not connected: no sync is due', app.gsc_sync_begin('[{"path":"/fees"}]') ->> 'due', 'false');
select test.throws('only an administrator connects', $$select app.gsc_connect('tok', 'a@example.test', '00000000-0000-4000-8000-0000000000d8')$$, 'administrators');
select test.ok('without a vault the token cannot be stored, and the link stays as it was', to_regnamespace('vault') is not null or (select status from pb.gsc_link) = 'not_connected');
update pb.gsc_link set status = 'connected', account_email = 'a@example.test';
create temp table g1 as select app.gsc_sync_begin('[{"path":"/fees"},{"path":"/bad path"}]') as r;
select test.ok('connected: a sync is due, with only the clean paths to inspect', (select (r ->> 'due')::boolean and (r -> 'pages')::text = '["/fees"]' from g1));
select test.eq('a second try inside the hour is not due', app.gsc_sync_begin() ->> 'due', 'false');
create temp table fin as select app.gsc_sync_finish(jsonb_build_object('ok', true, 'property', 'sc-domain:example.test', 'window_start', '2026-11-01', 'window_end', '2026-11-28',
  'totals', jsonb_build_object('clicks', 5, 'impressions', 200, 'ctr', 0.025, 'position', 11.2),
  'pages', jsonb_build_array(jsonb_build_object('path', '/fees', 'clicks', 5, 'impressions', 200, 'ctr', 0.025, 'position', 11.2),
    jsonb_build_object('path', '/in/canada-ontario-barrie', 'clicks', 0, 'impressions', 5, 'ctr', 0, 'position', 20), jsonb_build_object('path', '/in/canada-ontario-orillia', 'clicks', 0, 'impressions', 4, 'ctr', 0, 'position', 3)),
  'rows', jsonb_build_array(jsonb_build_object('path', '/fees', 'query', 'crypto card fees', 'clicks', 5, 'impressions', 120, 'position', 9)),
  'candidates', jsonb_build_array(jsonb_build_object('path', '/fees', 'reason', 'position', 'impressions', 200, 'queries', jsonb_build_array(jsonb_build_object('query', 'Crypto Card Fees', 'impressions', 120)))),
  'inspected', jsonb_build_array(jsonb_build_object('path', '/fees', 'state', 'Submitted and indexed', 'bucket', 'indexed')))) as r;
select test.eq('the finish stores pages, queries, inspections and the queue', (select (r - 'ok')::text from fin), '{"rows": 1, "pages": 3, "queued": 1, "inspected": 1}');
select test.eq('pages people found are remembered: a click, or 5 showings at place 20 or better (0108)', app.seo_earned_paths()::text, '{/fees,/in/canada-ontario-barrie}');
select test.eq('totals are on the link', (select impressions from pb.gsc_link), 200::bigint);
select test.eq('no second sync the same day', app.gsc_sync_begin() ->> 'due', 'false');
select test.eq('the queued search is cleaned', (select queries -> 0 ->> 'query' from pb.gsc_rewrite_queue), 'crypto card fees');
select test.eq('the web role cannot read the token helpers', (select count(*) from pg_proc p where p.proname in ('_gsc_token', '_gsc_token_set') and has_function_privilege('service_role', p.oid, 'execute')), 0::bigint);
select app.gsc_sync_finish('{"ok":false,"error":"token revoked","reconnect":true}');
select test.eq('a revoked token marks the link', (select status from pb.gsc_link), 'error');
select test.eq('the Admins get one alert', (select count(*) from pb.alert where code = 'gsc_reconnect' and admin_only), 1::bigint);
select app._gsc_disconnect('00000000-0000-4000-8000-0000000000d7', '{}');
select test.eq('disconnect clears the link', (select status from pb.gsc_link), 'not_connected');
select test.eq('the Admin view reads', app._gsc_view('00000000-0000-4000-8000-0000000000d7', '{}') -> 'link' ->> 'clicks', '5');
