-- A new academy section keeps the portal open for staff who had finished (kit learn-new-section, REQ-112). Undone at the end.
select test.suite('kit 0.50.0: new academy section');
begin;
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-000000500003', 'k50-done@example.test', 'Dana Done', 'support', 'x', 'active'),
  ('00000000-0000-4000-8000-000000500005', 'k50-half@example.test', 'Hal Half', 'support', 'x', 'active');
create function pg_temp.seed(p_sections jsonb) returns jsonb language sql as $$
  select app.learn_seed(jsonb_build_object('academy', jsonb_build_object('paths', jsonb_build_array(jsonb_build_object('code', 'k50', 'title', 'Support', 'roles', '["support"]'::jsonb, 'sections', p_sections)),
    'sections', (select jsonb_agg(jsonb_build_object('slug', s, 'title', s, 'lessons', '[]'::jsonb, 'questions', (select jsonb_agg(jsonb_build_object('prompt', 'Question ' || i, 'options', '["Right", "Wrong"]'::jsonb, 'answer', 0)) from generate_series(1, 5) i))) from unnest(array['k50-one', 'k50-two']) s)))) $$;
create function pg_temp.blocked(p text) returns text language sql as $$ select app.learn_gate(('00000000-0000-4000-8000-0000005000' || p)::uuid) ->> 'blocked' $$;
select pg_temp.seed('["k50-one"]');
update app.learn_setting set gate = true where id;
select app.learn_attempt('00000000-0000-4000-8000-000000500003', 'k50-one', '{"answers": [0, 0, 0, 0, 0]}');
select pg_temp.blocked('03') || ' ' || pg_temp.blocked('05') as was \gset
select pg_temp.seed('["k50-one", "k50-two"]');
insert into pb.staff (id, email, name, role, password_hash, status) values ('00000000-0000-4000-8000-000000500004', 'k50-new@example.test', 'Kai New', 'support', 'x', 'active');
select pg_temp.blocked('03') || ' ' || pg_temp.blocked('05') || ' ' || pg_temp.blocked('04') as now \gset
rollback;
select test.eq('before: finished is open, not finished is held', :'was', 'false true');
select test.eq('after a new section: finished stays open, the others and a new person are held', :'now', 'false true true');
select test.eq('no server or browser role reads or writes the list around the door', has_table_privilege('service_role', 'app.academy_excused', 'select') or has_table_privilege('service_role', 'app.academy_excused', 'insert') or has_table_privilege('anon', 'app.academy_excused', 'select'), false);
