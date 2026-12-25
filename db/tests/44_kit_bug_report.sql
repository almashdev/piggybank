-- Report a bug (migration 0054, REQ-055): staff report, an Admin triages, the server role only reaches it through functions.
select test.suite('kit_bug_report');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000054b1', 'bugadmin@example.test', 'Ada Admin', 'admin', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000054b2', 'bugsam@example.test', 'Sam Support', 'support', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000054b3', 'buggone@example.test', 'Gone Staff', 'support', 'x', 'suspended');
insert into pb.session (id, staff_id, aal, expires_at) select ('00000000-0000-4000-9000-0000000054b' || i)::uuid, ('00000000-0000-4000-8000-0000000054b' || i)::uuid, 'aal2', now() + interval '1 hour' from generate_series(1, 3) i;
set role service_role;
select test.throws('the server role cannot name a person', $$select app.bug_reports_read('00000000-0000-4000-8000-0000000054b1', '{}')$$, 'permission denied');
select test.throws('a suspended person cannot report', $$select app.staff_call('00000000-0000-4000-9000-0000000054b3', 'bug_report_create', '{"happened": "The save button does nothing at all when pressed", "severity": "annoying", "page_path": "/staff"}')$$, 'Sign in again');
select test.throws('too short', $$select app.staff_call('00000000-0000-4000-9000-0000000054b2', 'bug_report_create', '{"happened": "broken", "severity": "annoying", "page_path": "/staff"}')$$, '30 characters');
select test.eq('a report gets its number', app.staff_call('00000000-0000-4000-9000-0000000054b2', 'bug_report_create', '{"happened": "The save button does nothing at all when pressed", "severity": "blocks_work", "page_path": "/staff/leads?x=1#top"}') ->> 'number' ~ '^BR-[0-9]+$', true);
reset role;
select test.eq('the query string is never kept', (select page_path from app.bug_report limit 1), '/staff/leads');
select id as br_id from app.bug_report limit 1 \gset
select test.eq('blocks work: an open Admin To do', (select count(*)::int from pb.todo where dedupe = 'bug:' || :'br_id' and done_at is null), 1);
select test.eq('every report raises one Admin alert', (select count(*)::int from pb.alert where code = 'bug_report' and admin_only and url = '/staff/bug-reports?id=' || :'br_id'), 1);
set role service_role;
select test.eq('the reporter reads their own', jsonb_array_length(app.staff_call('00000000-0000-4000-9000-0000000054b2', 'bug_reports_read', '{}') -> 'reports'), 1);
select test.throws('staff cannot triage', format($$select app.staff_call('00000000-0000-4000-9000-0000000054b2', 'bug_report_update', jsonb_build_object('id', %L, 'status', 'fixed'))$$, :'br_id'), 'Only an Admin');
select app.staff_call('00000000-0000-4000-9000-0000000054b1', 'bug_report_update', jsonb_build_object('id', :'br_id', 'status', 'fixed', 'fixed_in', 'r54'));
reset role;
select test.eq('an Admin marks it fixed', (select status from app.bug_report limit 1), 'fixed');
select test.eq('and its To do is closed', (select count(*)::int from pb.todo where dedupe = 'bug:' || :'br_id' and done_at is null), 0);
set role anon;
select test.throws('a browser role cannot read reports', $$select app.bug_reports_read('00000000-0000-4000-8000-0000000054b1', '{}')$$, 'permission denied');
reset role;
