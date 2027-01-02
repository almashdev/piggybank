-- 0138 (REQ-094): a repair comes back by itself, failures are counted for a day, last month's calendar asks nobody. See docs/changes/2027-01-02-0138_heal_back_on.md.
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

-- 1. A repair that switched itself off stayed off for good, and its To do waited for an Admin. It comes back after seven days, and one
--    more failure switches it off again. What an Admin switched off stays off.
create function app._heal_back_on(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p record; n integer := 0;
begin
  for p in update pb.heal_playbook b set enabled = true, disabled_at = null, disabled_reason = null, updated_at = p_now,
                  consecutive_failures = greatest((select breaker_failures from pb.heal_setting) - 1, 0)
            where not b.enabled and b.disabled_reason like '%circuit breaker%' and b.disabled_at < p_now - interval '7 days' returning b.id loop
    perform app._heal_audit('heal_back_on', 'heal_playbook:' || p.id, '{}'::jsonb);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app._heal_back_on(timestamptz) from public, anon, authenticated, service_role;

-- a repair that is on again, by itself or by an Admin, asks nobody any more
create function app._heal_on_again() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.todo set done_at = now() where dedupe = 'heal_breaker:' || new.id and done_at is null;
  if found then perform app._bump('todos'); end if;
  return null;
end $$;
revoke all on function app._heal_on_again() from public, anon, authenticated, service_role;
create trigger heal_on_again after update of enabled on pb.heal_playbook for each row when (new.enabled and not old.enabled) execute function app._heal_on_again();

select pg_temp.patch_fn('app._heal_breaker(uuid, timestamptz)'::regprocedure, 'Self-healing no longer runs it until you switch it on.', 'Self-healing tries it again in seven days, or when you switch it on.');

-- 2. A job that runs every minute never lost its old failures: the count was cleared only after a day without a run. Counted by the hour now.
alter table pb.heal_tick_run add column fail_hours jsonb not null default '{}'::jsonb check (jsonb_typeof(fail_hours) = 'object');
create function app._fail_hours(p_hours jsonb, p_ok boolean, p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(k, n), '{}'::jsonb) from (
    select k, sum(n) as n from (
      select key as k, value::integer as n from jsonb_each_text(p_hours) where key > to_char((p_now - interval '24 hours') at time zone 'UTC', 'YYYY-MM-DD"T"HH24')
      union all select to_char(p_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24'), 1 where not p_ok) x group by k) y
$$;
revoke all on function app._fail_hours(jsonb, boolean, timestamptz) from public, anon, authenticated, service_role;
-- locks-ok: one row for each job of the minute tick, a few dozen
update pb.heal_tick_run set fails_24h = 0 where fails_24h <> 0;
select pg_temp.patch_fn('app.heal_tick_report(jsonb, timestamptz)'::regprocedure, $o$       fails_24h = case when excluded.ok then t.fails_24h * (case when t.at > p_now - interval '24 hours' then 1 else 0 end)
                        else (case when t.at > p_now - interval '24 hours' then t.fails_24h else 0 end) + 1 end;$o$, $n$       fail_hours = app._fail_hours(t.fail_hours, excluded.ok, p_now),
       fails_24h = (select coalesce(sum(h.value::integer), 0) from jsonb_each_text(app._fail_hours(t.fail_hours, excluded.ok, p_now)) h);$n$);
select pg_temp.patch_fn('app.heal_tick_report(jsonb, timestamptz)'::regprocedure, '(job, ok, error, at, fails_24h)', '(job, ok, error, at, fail_hours, fails_24h)');
select pg_temp.patch_fn('app.heal_tick_report(jsonb, timestamptz)'::regprocedure, $o$left(r ->> 'error', 300), p_now, case$o$, $n$left(r ->> 'error', 300), p_now, app._fail_hours('{}', coalesce((r ->> 'ok')::boolean, false), p_now), case$n$);

-- 3. "The calendar for December is ready for review" ends with December, as a To do about the month's budget does (0103).
select pg_temp.patch_fn('app.job_heal(timestamptz)'::regprocedure, $o$  select * into s from pb.heal_setting;$o$, $n$  update pb.todo set done_at = p_now where done_at is null and dedupe ~ '^socialcal:\d{4}-\d\d-\d\d$' and right(dedupe, 10) < to_char(p_now at time zone 'America/Toronto', 'YYYY-MM-01');
  if found then perform app._bump('todos'); end if;
  perform app._heal_back_on(p_now);
  select * into s from pb.heal_setting;$n$);

update app.schema_marker set version = 138, applied_at = now();
