-- 0102 (REQ-112): To do rules that PiggyBank was missing. Its own copy: this product stands alone from the other businesses.
--   A fault that comes back keeps one bug report, and a report marked fixed opens again.
--   The Admin who asked for an approval hears the answer by email.
--   A To do about the agents' budget closes when its month is over.
-- One To do per conversation, and closing it when somebody answers, were here already.
-- Test: db/tests/99_todo_rules.sql.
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

select pg_temp.patch_fn('app._heal_escalate(uuid, text, timestamptz)'::regprocedure, $o$  if v_rep is not null then
    insert into pb.bug_report$o$, $n$  -- the report already filed about this fault; one that an Admin closed without a fix stays closed
  select b.id into v_bug from pb.heal_incident h join pb.bug_report b on b.id = h.bug_report_id where h.fingerprint = i.fingerprint order by b.at desc limit 1;
  update pb.bug_report set status = 'open', what = left('The fault came back on ' || to_char(p_now at time zone 'America/Toronto', 'FMMonth FMDD') || '. ' || what, 2000) where id = v_bug and status = 'fixed';
  if v_bug is null and v_rep is not null then
    insert into pb.bug_report$n$);

select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure, $o$  update pb.todo set done_at = now(), done_by = p_staff where dedupe = 'appr:' || a.id and done_at is null;
$o$, $n$  update pb.todo set done_at = now(), done_by = p_staff where dedupe = 'appr:' || a.id and done_at is null;
  insert into pb.staff_mail (staff_id, send_after, code, vars, dedupe)
  select s.id, now(), 'staff_alert', jsonb_build_object('title', 'Your request was ' || case when coalesce((p ->> 'approve')::boolean, false) then 'approved' else 'declined' end, 'detail', 'You asked for the approval of a second Admin. Open Cards to see the result.', 'link', '/admin/cards'), 'apprans:' || a.id
    from pb.staff s where s.id = a.requested_by and s.status = 'active' on conflict (dedupe) do nothing;
$n$);

select pg_temp.patch_fn('app.job_heal(timestamptz)'::regprocedure, $o$  select * into s from pb.heal_setting;$o$, $n$  update pb.todo set done_at = p_now where done_at is null and dedupe ~ '^agent:[a-z_]+:agent_spend:.*\d{4}-\d\d-\d\d$' and right(dedupe, 10) < to_char(p_now at time zone 'UTC', 'YYYY-MM-01');
  if found then perform app._bump('todos'); end if;
  select * into s from pb.heal_setting;$n$);

update app.schema_marker set version = 102, applied_at = now();
