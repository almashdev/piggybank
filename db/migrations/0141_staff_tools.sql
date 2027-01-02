-- 0141_staff_tools: the list of leads is hottest first in the database, so its cut never hides an old hot lead (platform REQ-046).
-- Test: db/tests/99_zzzzzzzzzz_staff_tools.sql. See docs/changes.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- open leads first, the highest interest first, then the newest; closed ones after them, the newest first.
-- The list of new leads stays newest first: one that just came is never out of sight (the Admin agent reads the first 30)
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)'::regprocedure, $o$order by l.created_at desc), '[]')$o$,
  $n$order by case when coalesce(p ->> 'status', 'open') <> 'new' and l.status in ('new', 'contacted', 'qualified') then l.score end desc nulls last, l.created_at desc, l.id), '[]')$n$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)'::regprocedure, $o$order by l.created_at desc limit 2000$o$,
  $n$order by case when coalesce(p ->> 'status', 'open') <> 'new' and l.status in ('new', 'contacted', 'qualified') then l.score end desc nulls last, l.created_at desc, l.id limit 2000$n$);

update app.schema_marker set version = 141, applied_at = now();
