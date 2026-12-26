-- Live map (0098, kit live-map): what a visit keeps, who may open the map, a lead takes its place from the visit, 8 days.
select test.suite('live map');
insert into pb.staff (id, email, name, role, password_hash, status, totp_confirmed_at) values ('00000000-0000-4000-8000-0000000066b1', 'map-support@example.test', 'Mapa Support', 'support', 'x', 'active', now());
insert into pb.visitor (id, last_path, last_seen_at) values ('map-visitor-01', '/fees', now() - interval '1 hour');
insert into pb.lead (id, name, email, source, status, level, visitor) values
  ('00000000-0000-4000-8000-0000000066a1', 'Vera Visitor', 'vera@example.test', 'form', 'new', 'cold', 'map-visitor-01'),
  ('00000000-0000-4000-8000-0000000066a2', 'Wanda Won', 'wanda@example.test', 'telegram', 'won', 'hot', null),
  ('00000000-0000-4000-8000-0000000066a3', 'Lars Lost', 'lars@example.test', 'form', 'lost', 'hot', null);
set role service_role;
select test.eq('a page is kept', app.visit_seen('{"session": "map-visitor-01", "visitor": "map-visitor-01", "event": "page", "path": "/fees?x=1", "country": "CA", "region": "ON", "city": "Toronto", "lat": "43.6532", "lng": "-79.3832"}'), true);
reset role;
select test.ok('the server cannot read the map around the door', not has_function_privilege('service_role', 'app._live_map_data()', 'execute') and not has_table_privilege('service_role', 'pb.visit_live', 'select'));
create temp table t_map as select app._live_map('00000000-0000-4000-8000-0000000066b1', '{}') as m;
select test.eq('the lead stands where its visit is, rounded to about 10 km', (select concat_ws('|', x ->> 'kind', x ->> 'title', x ->> 'level', x ->> 'city', x ->> 'lat', x ->> 'lng', x ->> 'path', x ->> 'live', x ->> 'href')
  from t_map, jsonb_array_elements(m -> 'pins') x where x ->> 'id' = 'lead:00000000-0000-4000-8000-0000000066a1'), 'lead|Website form|cool|Toronto|43.7|-79.4|/fees|true|/staff/leads/00000000-0000-4000-8000-0000000066a1');
select test.eq('a won lead is a new customer, a lost one is not on the map', (select string_agg(x ->> 'kind', ',') from t_map, jsonb_array_elements(m -> 'pins') x where x ->> 'id' like '%0066a2' or x ->> 'id' like '%0066a3'), 'order');
select test.ok('no name and no email is in it', (select m::text !~* 'vera|wanda|example\.test' from t_map));
select test.eq('every role of the team reads it through the door', (select call || ' ' || fn from app.door_entry where name = 'live_map'), 'staff_read _live_map');
select set_config('app.staff_role', 'growth', false);
select test.eq('a growth person sees the same dots and no way to a lead', (select (jsonb_array_length(app._live_map(null, '{}') -> 'pins') = jsonb_array_length(m -> 'pins'))::text || '|' || (app._live_map(null, '{}')::text !~ '/staff/leads|0066a')::text || '|' ||
  (select count(*) from app.role_door where role = 'growth' and name = 'live_map') from t_map), 'true|true|1');
select test.eq('the small read names the same dots for growth', (select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(app._live_map(null, '{"part": "now"}') -> 'now') x),
  (select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(app._live_map(null, '{}') -> 'pins') x where (x ->> 'live')::boolean));
select test.ok('and shows no way to a lead', app._live_map(null, '{"part": "now"}')::text !~ '/staff/leads|0066a');
select set_config('app.staff_role', '', false);
-- the small read (0105): the dots that are live and nobody else, and a mark that moves with a new lead
create temp table t_now as select app._live_map(null, '{"part": "now"}') as n;
select test.eq('it names exactly the dots that are live', (select array_agg(x ->> 'id' order by x ->> 'id') from t_now, jsonb_array_elements(n -> 'now') x),
  (select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(app._live_map(null, '{}') -> 'pins') x where (x ->> 'live')::boolean));
select test.eq('and counts them the same', (select n ->> 'live_now' from t_now), app._live_map(null, '{}') ->> 'live_now');
select test.ok('no name and no email is in the small read', (select n::text !~* 'vera|wanda|example\.test' from t_now));
insert into pb.lead (id, name, email, source, status, level) values ('00000000-0000-4000-8000-0000000066a4', 'Nia New', 'nia@example.test', 'form', 'new', 'cold');
select test.ok('its mark moves with a new lead', app._live_map(null, '{"part": "now"}') ->> 'mark' <> (select n ->> 'mark' from t_now));
select test.ok('the server cannot read it around the door', not has_function_privilege('service_role', 'app._live_map_now()', 'execute'));
select test.throws('no session, no map', $$select app.door('00000000-0000-4000-8000-0000000066ff', 'staff_read', 'live_map', '{}')$$, '');
select test.eq('Visitors, Live now and the map agree on who is here', (select (select x ->> 'live' from jsonb_array_elements(app._visitors(null, '{}') -> 'rows') x where x ->> 'id' = 'map-visitor-01') || '|' ||
  (select count(*) from jsonb_array_elements(app._d_live(null, '{}') -> 'visitors') x where x ->> 'id' = 'map-vi')), 'true|1');
update pb.visit_live set last_seen = now() - interval '1 minute' where visitor = 'map-visitor-01';
select app.visit_seen('{"session": "map-visitor-01", "visitor": "map-visitor-01", "event": "beat", "path": "/fees"}');
select test.ok('a sign of life keeps the list under the map fresh', (select last_seen_at > now() - interval '1 second' from pb.visitor where id = 'map-visitor-01'));
select app.visit_seen('{"session": "map-visitor-01", "visitor": "map-visitor-01", "event": "end", "path": "/fees"}');
select test.eq('who closes the site leaves at once', (select x ->> 'live' from jsonb_array_elements(app._visitors(null, '{}') -> 'rows') x where x ->> 'id' = 'map-visitor-01'), 'false');
update pb.visit_live set last_seen = now() - interval '9 days' where visitor = 'map-visitor-01';
select app.job_purge();
select test.eq('the daily clean-up removes a visit after 8 days', (select count(*) from pb.visit_live where visitor = 'map-visitor-01'), 0::bigint);
-- a day is a Toronto day (0111), and Today, Visitors and the map give one number for it
create temp table t_day as select (app._live_map_data() ->> 'today')::int as n;
insert into pb.visit_live (session, visitor, path, first_seen, last_seen) values
  ('day-visit-in', 'day-visitor-in', '/', date_trunc('day', now(), 'America/Toronto'), date_trunc('day', now(), 'America/Toronto')),
  ('day-visit-out', 'day-visitor-out', '/', date_trunc('day', now(), 'America/Toronto') - interval '1 second', date_trunc('day', now(), 'America/Toronto') - interval '1 second');
select test.eq('a visit just after midnight in Toronto is today, one just before is not', (app._live_map_data() ->> 'today')::int, (select n + 1 from t_day));
select test.eq('Today and Visitors say the same as the map', (app._dashboard(null, '{}') ->> 'visitors_today') || '|' || (app._visitors(null, '{}') ->> 'today'), (select (n + 1) || '|' || (n + 1) from t_day));
select test.eq('the report ends on the day it is in Toronto', app._d_reports(null, '{}') -> 0 ->> 'day', (now() at time zone 'America/Toronto')::date::text);
