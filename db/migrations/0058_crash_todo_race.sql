-- 0058 Crash To do race (REQ-001, platform REQ-033; source commit ddfd7354: a raised To do gives way on its dedupe key).
-- app.site_error_log (0042) looks for the open crash To do, then inserts one when none is found. Two reports of the same
-- error at the same moment both find none, and the second insert failed on todo_open_dedupe, so the crash was not logged.
-- The insert now gives way on that key and takes the open To do's id; its crash group gives way on its key the same way.
-- docs/changes/0058_crash_todo_race.md.

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.patch_fn('app.site_error_log(jsonb)'::regprocedure,
  $o$'crash', 'crash:' || md5(v_sig)) returning id into v_todo;
    insert into pb.crash_group (todo_id, signature, message) values (v_todo, v_sig, v_msg);$o$,
  $n$'crash', 'crash:' || md5(v_sig))
      on conflict (dedupe) where done_at is null and dedupe is not null do update set url = excluded.url
      returning id into v_todo;
    insert into pb.crash_group (todo_id, signature, message) values (v_todo, v_sig, v_msg) on conflict (todo_id) do nothing;$n$);

update app.schema_marker set version = 58, applied_at = now();
