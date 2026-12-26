-- 0110: each person's order of each list, and one rule for a late case: the number on Today is the list behind it.
select test.suite('list_sorts');
select app.list_sort_save('person-a', 'stays', 'az'), app.list_sort_save('person-a', 'stays', 'oldest'), app.list_sort_save('person-b', 'tasks-sales', 'newest');
select test.eq('one sort for each list, the last one', app.list_sorts('person-a'), '{"stays": "oldest"}'::jsonb);
select test.eq('each person has their own', app.list_sorts('person-b'), '{"tasks-sales": "newest"}'::jsonb);
select test.eq('a person who chose nothing has none', app.list_sorts('person-c'), '{}'::jsonb);
select test.throws('an unknown sort is refused', $$select app.list_sort_save('person-a', 'stays', 'random')$$, 'list_sort_sort_check');
select test.throws('a list name with other signs is refused', $$select app.list_sort_save('person-a', 'Stays; drop', 'az')$$, 'list_sort_list_check');
select app.list_sort_save('person-d', 'list-' || n, 'az') from generate_series(1, 310) n;
select test.eq('at most 300 lists a person', (select count(*) from app.list_sort where person = 'person-d'), 300::bigint);
select test.ok('no browser role reads or saves one', not has_table_privilege('anon', 'app.list_sort', 'select') and not has_table_privilege('authenticated', 'app.list_sort', 'select')
  and not has_function_privilege('anon', 'app.list_sorts(text)', 'execute') and not has_function_privilege('authenticated', 'app.list_sort_save(text, text, text)', 'execute'));
select test.ok('the server writes only through the function', not has_table_privilege('service_role', 'app.list_sort', 'insert') and has_function_privilege('service_role', 'app.list_sort_save(text, text, text)', 'execute'));
create temp table t_l as select test.mk_staff('Lea', 'support') as sup, test.mk_staff('Ladm', 'admin') as adm, test.mk_staff('Lgro', 'growth') as gro;
create function pg_temp.late(p_sid uuid) returns text language sql as $$
  select (app.door(p_sid, 'staff_read', 'dashboard') ->> 'cases_late') || ' ' || jsonb_array_length(app.door(p_sid, 'staff_read', 'card_cases', '{"status":"late"}')) $$;
create temp table t_was as select split_part(pg_temp.late(sup), ' ', 1)::integer as n from t_l;
select test.eq('the number and the list agree', pg_temp.late(sup), n || ' ' || n) from t_l, t_was;
insert into pb.cardholder (id, email) values ('00000000-0000-4000-8000-000000011001', 'late@example.test');
insert into pb.card_case (cardholder_id, type, reason, status, first_reply_due, first_reply_at, decision_due, decided_at)
select '00000000-0000-4000-8000-000000011001', 'support', 'support', s, now() + f * interval '1 hour', case when a then now() end, now() + d * interval '1 hour', case when s = 'decided' then now() end
  from (values ('open', -1, false, 9), ('open', -1, true, 9), ('waiting_on_you', -9, true, -1), ('open', 1, false, 9), ('decided', -9, true, -1)) v (s, f, a, d);
select test.eq('two more are late: no first reply, and no decision while we wait on the person', pg_temp.late(sup), (n + 2) || ' ' || (n + 2)) from t_l, t_was;
select test.eq('an Admin sees the same', pg_temp.late(adm), (n + 2) || ' ' || (n + 2)) from t_l, t_was;
select test.eq('Cards counts the same', app.door(adm, 'admin_read', 'card_overview') ->> 'cases_late', (n + 2)::text) from t_l, t_was;
select test.ok('every row of the list says late', (select bool_and((x ->> 'late')::boolean) from t_l, jsonb_array_elements(app.door(sup, 'staff_read', 'card_cases', '{"status":"late"}')) x));
select test.throws('growth cannot read cases', format($$select app.door(%L, 'staff_read', 'card_cases', '{"status":"late"}')$$, (select gro from t_l)), 'growth role');
