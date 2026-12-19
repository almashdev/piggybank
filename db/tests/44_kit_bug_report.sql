-- Report a bug (migration 0054, REQ-055): staff report, an Admin triages, the server role only reaches it through functions.
select test.suite('kit_bug_report');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000054b1', 'bugadmin@example.test', 'Ada Admin', 'admin', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000054b2', 'bugsam@example.test', 'Sam Support', 'support', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000054b3', 'buggone@example.test', 'Gone Staff', 'support', 'x', 'suspended');
set role service_role;
select test.throws('a suspended person cannot report', $$select app.bug_report_create('00000000-0000-4000-8000-0000000054b3', '{"happened": "The save button does nothing at all when pressed", "severity": "annoying", "page_path": "/staff"}')$$, 'for staff');
select test.throws('too short', $$select app.bug_report_create('00000000-0000-4000-8000-0000000054b2', '{"happened": "broken", "severity": "annoying", "page_path": "/staff"}')$$, '30 characters');
select test.eq('a report gets its number', app.bug_report_create('00000000-0000-4000-8000-0000000054b2', '{"happened": "The save button does nothing at all when pressed", "severity": "blocks_work", "page_path": "/staff/leads?x=1#top"}') ->> 'number' ~ '^BR-[0-9]+$', true);
reset role;
select test.eq('the query string is never kept', (select page_path from app.bug_report limit 1), '/staff/leads');
select id as br_id from app.bug_report limit 1 \gset
select test.eq('blocks work: an open Admin To do', (select count(*)::int from pb.todo where dedupe = 'bug:' || :'br_id' and done_at is null), 1);
select test.eq('every report raises one Admin alert', (select count(*)::int from pb.alert where code = 'bug_report' and admin_only and url = '/staff/bug-reports?id=' || :'br_id'), 1);
set role service_role;
select test.eq('the reporter reads their own', jsonb_array_length(app.bug_reports_read('00000000-0000-4000-8000-0000000054b2', '{}') -> 'reports'), 1);
select test.throws('staff cannot triage', format($$select app.bug_report_update('00000000-0000-4000-8000-0000000054b2', jsonb_build_object('id', %L, 'status', 'fixed'))$$, :'br_id'), 'Only an Admin');
select app.bug_report_update('00000000-0000-4000-8000-0000000054b1', jsonb_build_object('id', :'br_id', 'status', 'fixed', 'fixed_in', 'r54'));
reset role;
select test.eq('an Admin marks it fixed', (select status from app.bug_report limit 1), 'fixed');
select test.eq('and its To do is closed', (select count(*)::int from pb.todo where dedupe = 'bug:' || :'br_id' and done_at is null), 0);
set role anon;
select test.throws('a browser role cannot read reports', $$select app.bug_reports_read('00000000-0000-4000-8000-0000000054b1', '{}')$$, 'permission denied');
reset role;
