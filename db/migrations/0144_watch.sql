-- 0144 (REQ-003): a failed job stays visible until it runs well, an alert when Google stops reading the site, slow staff pages are named once
-- a day, and a milestone of visitors or requests is told. See docs/changes/2027-01-02-0144_watch.md. Test: db/tests/99_zzzzzzzzzz_watch.sql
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

-- 1. A failed job left the list of problems after two hours, before a job of once a day or a week ever ran again. It stays until its next good
--    run. A job that was taken out of the plan is forgotten: the tick sends the names of all its jobs first.
select pg_temp.patch_fn('app._heal_signals(timestamptz)'::regprocedure, $o$where not t.ok and t.at > p_now - interval '2 hours' and t.job <> 'heal'$o$, $n$where not t.ok and t.job <> 'heal'$n$);
select pg_temp.patch_fn('app._heal_signals(timestamptz)'::regprocedure, 'a job whose latest run failed in the last 2 hours', 'a job whose latest run failed');
select pg_temp.patch_fn('app.heal_tick_report(jsonb, timestamptz)'::regprocedure, $o$    continue when coalesce(r ->> 'name', '')$o$, $n$    if jsonb_typeof(r -> 'plan') = 'array' and r -> 'plan' <> '[]' then delete from pb.heal_tick_run t where not t.ok and not (r -> 'plan' ? t.job); end if;
    continue when coalesce(r ->> 'name', '')$n$);
-- the longest pace is a day: an older failure belongs to a job that is gone
-- locks-ok: one row for each job of the minute tick, a few dozen
delete from pb.heal_tick_run where not ok and at < now() - interval '8 days';

-- 2. Google reads far fewer pages than before: one alert, closed when the numbers are back
select pg_temp.patch_fn('app._crawl_problems(timestamptz)'::regprocedure, $o$      from w, pth where w.slow >= 5 or (w.hits >= 20 and w.ms_sum > 3000 * w.hits)$o$, $n$      from w, pth where w.slow >= 5 or (w.hits >= 20 and w.ms_sum > 3000 * w.hits)
    union all
    select jsonb_build_object('key', 'crawler_gone', 'title', 'Google reads far fewer pages than before',
             'detail', format('%s pages in the last 7 days, and %s in the best of the three weeks before. Search Console, Settings, Crawl stats says why.', g.now7, g.best), 'state', 'gone', 'paths', '[]'::jsonb)
      from (select coalesce(sum(hits) filter (where wk = 0), 0) now7, coalesce(max(hits) filter (where wk > 0), 0) best
              from (select floor(extract(epoch from p_now - minute) / 604800)::int wk, sum(hits) hits from pb.crawler_minute
                     where engine = 'google' and minute > p_now - interval '28 days' group by 1) k) g
     where g.best >= 700 and g.now7 * 5 < g.best$n$);

-- 3. How long each staff page took to open: its pattern and nothing else, kept seven days. One To do a day names the slowest (kit page-time)
create table pb.page_time (
  id    bigint generated always as identity primary key,
  at    timestamptz not null default now(),
  route text not null check (route ~ '^/[A-Za-z0-9/_.\[\]-]{1,119}$'),
  ms    integer not null check (ms between 0 and 600000)
);
create index page_time_at on pb.page_time (at);
-- the days that were looked at, so that a day is never told twice
create table pb.page_time_day (day date primary key, pages jsonb not null, at timestamptz not null default now());
select app._lock_tables();
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole) values
  ('slow_page_seconds', '4', 'A team page is slow when a quarter of its openings took longer than this many seconds', 'general', 'number', 1, 60, true);

create function app.page_time_add(p jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  insert into pb.page_time (route, ms)
  select x ->> 'route', least((x ->> 'ms')::numeric, 600000)::integer
    from (select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]' end) x limit 1000) q
   where x ->> 'route' ~ '^/[A-Za-z0-9/_.\[\]-]{1,119}$' and case when jsonb_typeof(x -> 'ms') = 'number' then (x ->> 'ms')::numeric >= 0 else false end;
  get diagnostics n = row_count;
  return n;
end $$;
-- every hour: looks once at the day before. Fewer than five openings say nothing. An open To do gets the new words, there is never a second one
create function app.slow_pages_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (p_now at time zone 'America/Toronto')::date - 1; v_pages jsonb; v_title text; v_limit numeric := app._setting_num('slow_page_seconds', 4) * 1000;
begin
  select coalesce(jsonb_agg(jsonb_build_object('route', q.route, 'ms', q.ms, 'openings', q.n) order by q.ms desc, q.route), '[]') into v_pages
    from (select t.route, count(*) as n, round(percentile_cont(0.75) within group (order by t.ms))::integer as ms from pb.page_time t
           where t.at >= v_day::timestamp at time zone 'America/Toronto' and t.at < (v_day + 1)::timestamp at time zone 'America/Toronto'
           group by t.route having count(*) >= 5) q where q.ms > v_limit;
  insert into pb.page_time_day (day, pages) values (v_day, v_pages) on conflict (day) do nothing;
  if not found then return 0; end if;
  delete from pb.page_time where at < p_now - interval '7 days';
  delete from pb.page_time_day where day < v_day - 30;
  if v_pages = '[]' then return 0; end if;
  select left(format('Slow team pages on %s: %s', to_char(v_day, 'FMMonth FMDD'), string_agg(format('%s %s seconds (opened %s times)', x ->> 'route', round((x ->> 'ms')::numeric / 1000, 1), x ->> 'openings'), ', ' order by n)), 200)
    into v_title from jsonb_array_elements(v_pages) with ordinality y(x, n) where n <= 3;
  update pb.todo set title = v_title where dedupe = 'slow_pages' and done_at is null;
  if not found then perform app._todo(v_title, '/admin/health', 'slow_pages', 'slow_pages'); end if;
  return jsonb_array_length(v_pages);
end $$;

-- 4. Milestones: visitors on the site at once and requests in one day (leads and concierge requests). Each step is told once a day, and a count
--    that jumps past several steps is told once, at the highest. The numbers name nobody.
create function app.milestone_tick(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (p_now at time zone 'America/Toronto')::date; v_from timestamptz := v_day::timestamp at time zone 'America/Toronto'; m record; v_step integer; v_title text; n integer := 0;
begin
  for m in select 'live' as metric, '/staff/live-now' as url, (select count(*) from pb.visitor v where v.last_seen_at > p_now - interval '5 minutes' and v.last_seen_at <= p_now and not v.is_test)::integer as total
           union all select 'requests', '/staff/leads', ((select count(*) from pb.lead l where l.created_at >= v_from and l.created_at <= p_now and not l.is_test and l.source not in ('game', 'unfinished_form'))
             + (select count(*) from pb.concierge_request r join pb.cardholder c on c.id = r.cardholder_id where r.created_at >= v_from and r.created_at <= p_now and not c.is_test))::integer loop
    select max(s) into v_step from unnest(array[5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000]) s where s <= m.total;
    continue when v_step is null or exists (select 1 from pb.reminder r where r.kind = 'milestone' and r.key like m.metric || ':' || v_day || ':%' and split_part(r.key, ':', 3)::integer >= v_step);
    insert into pb.reminder (kind, key, at) values ('milestone', m.metric || ':' || v_day || ':' || v_step, p_now) on conflict do nothing;
    continue when not found;   -- another tick told it first
    v_title := case m.metric when 'live' then v_step || ' visitors on the site at once' else v_step || ' requests in one day' end;
    perform app._alert('milestone', 'normal', v_title, case m.metric when 'live' then m.total || ' are on the site now.' else m.total || ' so far today.' end, m.url, 'milestone:' || m.metric || ':' || v_day || ':' || v_step);
    perform app._push_staff(app._alert_event('milestone'), 'alerts', v_title, null, m.url);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app.page_time_add(jsonb), app.slow_pages_tick(timestamptz), app.milestone_tick(timestamptz) from public, anon, authenticated;
grant execute on function app.page_time_add(jsonb), app.slow_pages_tick(timestamptz), app.milestone_tick(timestamptz) to service_role;

update app.schema_marker set version = 144, applied_at = now();
