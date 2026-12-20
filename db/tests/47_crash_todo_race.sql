-- A crash report that meets an open crash To do it did not find (the second of two reports at the same moment) gives
-- way on the dedupe key and counts on that To do (migration 0058).
select test.suite('47 crash todo race');
select test.eq('a first report is logged', app.site_error_log('{"kind":"crash","path":"/race","message":"Race check error"}'), 'ok');
-- the state the second report sees: the open To do exists, its crash group was not visible when it looked
delete from pb.crash_group where todo_id = (select id from pb.todo where source = 'crash' and done_at is null and title like '%Race check error%');
select test.eq('a report that meets the open To do is still logged', app.site_error_log('{"kind":"crash","path":"/race","message":"Race check error"}'), 'ok');
select test.eq('still one open To do for that error', (select count(*) from pb.todo where source = 'crash' and done_at is null and title like '%Race check error%'), 1::bigint);
select test.eq('its crash group is back and counts the report', (select g.reports from pb.crash_group g join pb.todo t on t.id = g.todo_id where t.title like '%Race check error%'), 1);
