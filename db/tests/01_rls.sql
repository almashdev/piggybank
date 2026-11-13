select test.suite('rls');
select test.eq('every table has row level security', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('pb', 'app') and c.relkind = 'r' and not c.relrowsecurity), 0::bigint);
select test.eq('no policy opens a table', (select count(*) from pg_policies where schemaname in ('pb', 'app')), 0::bigint);
select test.eq('browser and server roles hold no table privilege', (select count(*) from information_schema.role_table_grants where table_schema in ('pb', 'app') and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC', 'pb_server')), 0::bigint);
select test.eq('every foreign key has an index', (
  select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace
   where n.nspname = 'pb' and c.contype = 'f' and not exists (
     select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0] = c.conkey[1])), 0::bigint);
set role service_role;
select test.eq('the server role cannot read a table', test.visible('select 1 from pb.staff'), -1::bigint);
select test.throws('the server role cannot call an internal function', $$select app._audit_write('x')$$, 'permission denied');
select test.lives('the server role can call a listed function', $$select app.db_schema()$$);
reset role;
set role anon;
select test.throws('anon cannot call anything', $$select app.db_schema()$$, 'permission denied');
select test.throws('anon cannot track directly', $$select app.track('{}')$$, 'permission denied');
reset role;
set role authenticated;
select test.throws('authenticated cannot call the door', $$select app.door(gen_random_uuid(), 'staff_read', 'whoami')$$, 'permission denied');
reset role;
