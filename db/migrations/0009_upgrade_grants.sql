-- 0009 grants re-asserted (kit 0.1.1, "fail closed and tighten grants").
-- ported from the kit's upgrade-grants.sql.tmpl, adapted to this database's layout. The template grants the server
-- role table privileges on the kit's app.* tables; this database is stricter by design (tables in schema pb, the
-- server role holds no table privilege at all and calls functions only), so the template is not applied word for
-- word: that would loosen it. What the template is for is asserted here instead, for every object that exists today:
-- nothing for the browser roles, no table privilege for the server role, every function's search_path fixed with
-- pg_temp last, the server role's function grants made on purpose, the audit log refusing change and TRUNCATE, and
-- an index on every foreign key (the migration stops if one is missing).
revoke all on schema pb, app from public, anon, authenticated;
grant usage on schema app to service_role;
revoke all on all tables in schema pb from public, anon, authenticated, service_role;
revoke all on all tables in schema app from public, anon, authenticated, service_role;
revoke all on all sequences in schema pb from public, anon, authenticated, service_role;
revoke all on all functions in schema app from public, anon, authenticated, service_role;
alter default privileges in schema pb revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema app revoke all on tables from anon, authenticated, service_role;

do $$
declare f record; n int;
begin
  -- every function in app: a fixed search_path, pg_temp last
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'app' and p.prokind = 'f'
              and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c = 'search_path=pg_catalog, public, pg_temp') loop
    execute format('alter function %s set search_path = pg_catalog, public, pg_temp', f.sig);
  end loop;
  select count(*) into n from pg_constraint c join pg_namespace ns on ns.oid = c.connamespace
   where ns.nspname = 'pb' and c.contype = 'f' and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0] = c.conkey[1]);
  if n > 0 then raise exception 'A foreign key has no index (% found). Add the index in this migration.', n; end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'pb.audit_log'::regclass and tgname = 'audit_log_no_truncate')
     or not exists (select 1 from pg_trigger where tgrelid = 'pb.audit_log'::regclass and tgname = 'audit_log_frozen') then
    raise exception 'The audit log must refuse change and TRUNCATE.';
  end if;
end $$;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 9, applied_at = now();
