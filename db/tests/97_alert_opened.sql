-- 0097: two of the team, one opens a waiting conversation, the numbers of both drop and it still waits for an answer; an alert opened on
-- one device is seen on the other, for that person only.
select test.suite('alert opened');
create temp table t_o as select test.mk_staff('Ola', 'support') as ola, test.mk_staff('Pia', 'support') as pia, test.mk_staff('Oadm', 'admin') as adm;
create function pg_temp.bell(p_sid uuid) returns integer language sql as $$ select (app.door(p_sid, 'staff_read', 'dashboard') ->> 'alerts_unseen')::integer $$;
create function pg_temp.both() returns text language sql as $$ select pg_temp.bell(ola) || ' ' || pg_temp.bell(pia) from t_o $$;
select app.door(ola, 'staff_do', 'alerts_seen'), app.door(pia, 'staff_do', 'alerts_seen') from t_o;
select test.eq('nothing new', pg_temp.both(), '0 0');
insert into pb.cardholder (id, email) values ('00000000-0000-4000-8000-0000000094c1', 'opened@example.test');
select app._todo('Reply to a cardholder', '/staff/cardholders/00000000-0000-4000-8000-0000000094c1', 'support', 'support:94c1');
select app._alert('support_message', 'normal', 'A cardholder wrote to support', null, '/staff/cardholders/00000000-0000-4000-8000-0000000094c1', 'support:94c1:1');
select test.eq('a cardholder writes: one each', pg_temp.both(), '1 1');
select app.door(ola, 'staff_read', 'cardholder', '{"id":"00000000-0000-4000-8000-0000000094c1"}') from t_o;
select test.eq('one opens it: gone for both', pg_temp.both(), '0 0');
select test.eq('and it still waits for an answer', (select count(*) from pb.todo where dedupe = 'support:94c1' and done_at is null), 1::bigint);
select app._alert('support_message', 'normal', 'A cardholder wrote to support', null, '/staff/cardholders/00000000-0000-4000-8000-0000000094c1', 'support:94c1:1');
select test.eq('they write again inside the hour: it counts again', pg_temp.both(), '1 1');
select app.door(pia, 'staff_read', 'cardholder', '{"id":"00000000-0000-4000-8000-0000000094c1"}') from t_o;
select app._alert('lead_hot', 'urgent', 'A lead is hot', 'x', '/staff/leads/00000000-0000-4000-8000-0000000094aa', 'hot:94aa');
select app._alert('job_failed', 'urgent', 'A job failed', 'x', '/admin/health', null, true);
select test.eq('an alert each', pg_temp.both(), '1 1');
select test.eq('another page reads nothing', (select app.door(ola, 'staff_read', 'alert_opened', '{"path":"/staff/leads"}') from t_o), '0'::jsonb);
select test.eq('one opens the page on a phone', (select app.door(ola, 'staff_read', 'alert_opened', '{"path":"/staff/leads/00000000-0000-4000-8000-0000000094aa"}') from t_o), '1'::jsonb);
select test.eq('seen on the computer too, for that person only', pg_temp.both(), '0 1');
select test.eq('the list and the number agree', (select count(*)::integer from t_o, jsonb_array_elements(app.door(pia, 'staff_read', 'alerts')) x where not (x ->> 'seen')::boolean), (select pg_temp.bell(pia) from t_o));
select test.eq('support cannot mark an alert for admins', (select app.door(pia, 'staff_read', 'alert_opened', '{"path":"/admin/health"}') from t_o), '0'::jsonb);
