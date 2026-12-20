-- 0057 Data check review fixes (REQ-029). app._data_check_remind (0056) keyed the notice dedupe with a minute stamp, so it
-- never held a repeat back: the key is now the person and the day ('dc:<cardholder>:<YYYYMMDD>'), for a cardholder and
-- for each business admin. A bad id in a reminder or an answer is refused in plain words instead of a cast error.
-- docs/changes/0057_data_check_review.md.

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.patch_fn('app._data_check_remind(uuid, jsonb)'::regprocedure, $o$v_id uuid := (p ->> 'id')::uuid;$o$, $n$v_id uuid;$n$);
select pg_temp.patch_fn('app._data_check_remind(uuid, jsonb)'::regprocedure, $o$'YYYYMMDDHH24MI'$o$, $n$'YYYYMMDD'$n$);
select pg_temp.patch_fn('app._data_check_remind(uuid, jsonb)'::regprocedure, $o$'dc:cardholder:' || v_id || ':' || v_stamp$o$, $n$'dc:' || v_id || ':' || v_stamp$n$);
select pg_temp.patch_fn('app._data_check_remind(uuid, jsonb)'::regprocedure, $o$'dc:business:' || v_id || ':' || m || ':' || v_stamp$o$, $n$'dc:' || m || ':' || v_stamp$n$);
select pg_temp.patch_fn('app._data_check_remind(uuid, jsonb)'::regprocedure, $o$begin
  if v_subject is null or$o$, $n$begin
  begin v_id := (p ->> 'id')::uuid; exception when invalid_text_representation then v_id := null; end;
  if v_id is null then raise exception 'That record was not found.' using errcode = 'P0001'; end if;
  if v_subject is null or$n$);

select pg_temp.patch_fn('app._data_check_answer(uuid, jsonb)'::regprocedure, $o$begin
  perform app.data_check_answer_do(p ->> 'key', (p ->> 'subject_id')::uuid,$o$, $n$declare v_sid uuid;
begin
  begin v_sid := (p ->> 'subject_id')::uuid; exception when invalid_text_representation then v_sid := null; end;
  if v_sid is null then raise exception 'That record was not found.' using errcode = 'P0001'; end if;
  perform app.data_check_answer_do(p ->> 'key', v_sid,$n$);

update app.schema_marker set version = 57, applied_at = now();
