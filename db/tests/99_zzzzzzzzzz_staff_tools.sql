-- 0141: the list of leads is ordered in the database: the hottest open lead first, however old, closed ones last.
select test.suite('staff tools');
create temp table t_st as select test.mk_staff('Stu', 'support') as stu;
insert into pb.lead (name, email, status, score, level, created_at) values
  ('ST hot and old', 'st1@example.test', 'contacted', 100000, 'hot', now() - interval '200 days'), ('ST warm', 'st2@example.test', 'new', 99999, 'warm', now() - interval '2 days'),
  ('ST warm, newer', 'st3@example.test', 'new', 99999, 'warm', now() - interval '1 day'), ('ST cold and new', 'st4@example.test', 'new', -1, 'cold', now() + interval '1 minute'),
  ('ST won and hot', 'st5@example.test', 'won', 100001, 'hot', now() + interval '1 minute'), ('ST won before', 'st6@example.test', 'won', 100002, 'hot', now() - interval '900 days');
create function pg_temp.names(p_status text) returns text language sql as $$
  select string_agg(x ->> 'name', ', ' order by n) from jsonb_array_elements(app.door((select stu from t_st), 'staff_read', 'leads', jsonb_build_object('status', p_status))) with ordinality y(x, n) where x ->> 'name' like 'ST %' $$;
select test.eq('open: the hottest first, then the newest', pg_temp.names('open'), 'ST hot and old, ST warm, newer, ST warm, ST cold and new');
select test.eq('all: closed leads come after the open ones, the newest first', pg_temp.names('all'), 'ST hot and old, ST warm, newer, ST warm, ST cold and new, ST won and hot, ST won before');
select test.eq('new: the newest first, so one that just came is in sight', pg_temp.names('new'), 'ST cold and new, ST warm, newer, ST warm');
select test.eq('won: the newest first', pg_temp.names('won'), 'ST won and hot, ST won before');
insert into pb.lead (email, status, score, created_at) select 'st-many-' || n || '@example.test', 'new', 0, now() from generate_series(1, 2001) n;
select test.ok('more than 2,000 newer leads do not hide the hot old one', (select jsonb_array_length(r) = 2000 and r -> 0 ->> 'name' = 'ST hot and old' from app.door((select stu from t_st), 'staff_read', 'leads', '{"status": "open"}') r));
delete from pb.lead where email like 'st-many-%' or name like 'ST %';
