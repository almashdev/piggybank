-- New lessons and questions in sections people have passed (0087): the pass stays, and the old answers still belong to their questions.
select test.suite('0087: new lessons ask nobody to do a section again');
begin;
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-000000870001', 'learn87-done@example.test', 'Gia Growth', 'growth', 'x', 'active'),
  ('00000000-0000-4000-8000-000000870002', 'learn87-new@example.test', 'Nia New', 'growth', 'x', 'active');
-- the five answers of each section as they were before 0087
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed, answers)
select '00000000-0000-4000-8000-000000870001', s.id, 5, 5, 10000, true, v.a::jsonb
  from (values ('pb-basics', '[2,0,0,0,0]'), ('pb-inbox', '[0,2,0,2,3]'), ('pb-cardholders', '[2,1,0,0,0]'), ('pb-cases-disputes', '[0,1,2,1,1]'),
               ('pb-growth-desk', '[0,1,2,1,0]'), ('pb-admin-setup', '[1,0,2,1,2]'), ('pb-admin-growth', '[0,2,2,1,3]'), ('pb-card-safety', '[0,2,0,0,0]')) v(slug, a)
  join app.academy_section s on s.slug = v.slug;
select (select count(*) from app.academy_attempt a cross join lateral jsonb_array_elements_text(a.answers) with ordinality x(v, n)
     join app.academy_question q on q.section_id = a.section_id and q.sort = x.n - 1 and q.answer = x.v::integer
    where a.staff_id = '00000000-0000-4000-8000-000000870001')::text as r0 \gset
select (select s ->> 'status' from jsonb_array_elements(app.learn_home('00000000-0000-4000-8000-000000870001') #> '{paths,0,sections}') s where s ->> 'slug' = 'pb-basics') as r1 \gset
select (select string_agg(s.slug, ' ' order by p.sort) from app.academy_path_section p join app.academy_section s on s.id = p.section_id where p.path_code = 'growth') as r2 \gset
select (select string_agg(g ->> 'portal', ' ') from jsonb_array_elements(app.learn_guides('00000000-0000-4000-8000-000000870002')) g) as r3 \gset
rollback;
select test.eq('every old answer is still the right one of its question', :'r0', '40');
select test.eq('a section passed with five questions is still passed with eight', :'r1', 'passed');
select test.eq('the growth path ends with its own section', :'r2', 'pb-basics pb-card-safety pb-growth-desk pb-growth-week');
select test.eq('growth reads its own guide', :'r3', 'staff growth');
