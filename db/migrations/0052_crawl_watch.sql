-- 0052 Crawler watch (ported from carmacars 6020_req785_crawler_errors and kit 0.4.11 sql/crawl-watch.sql.tmpl; REQ-074 in the Almash list).
-- Googlebot and Bingbot never meet a server error without the site knowing the same minute. The server's crawl agent
-- (infra/lib/crawl.sh, `pb crawl` every minute) reads Caddy's access log, keeps the answers to crawlers whose address passes reverse
-- and forward DNS, counts them per minute and stores them with app._crawl_store. The self-healing engine reads the problems of the
-- last 10 minutes as signals: crawler_down (3 or more answers 502 to 504), crawler_slow (5 or more answers of 5 s or more, or an
-- average over 3 s on 20 pages), crawler_app_error (any other 5xx). PiggyBank's self-healing has database fixes only and no server
-- agent, so none of the three has a fix: each is escalated at once (an urgent Admin alert, one To do, one bug report with the pages).
-- Admin > Self-healing shows the card "Search engine crawlers (24 hours)".
-- Changed for PiggyBank: tables in schema pb with no grant to any role, functions in schema app, called by the server's crawl
-- agent as the cluster superuser (`pb crawl`), never by the site.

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

create table pb.crawler_minute (
  minute    timestamptz not null,
  engine    text not null check (engine in ('google', 'bing')),
  hits      integer not null default 0 check (hits >= 0),
  e5xx      integer not null default 0 check (e5xx >= 0),
  down      integer not null default 0 check (down >= 0),
  app       integer not null default 0 check (app >= 0),
  slow      integer not null default 0 check (slow >= 0),
  ms_sum    bigint not null default 0 check (ms_sum >= 0),
  ms_max    integer not null default 0 check (ms_max >= 0),
  paths     jsonb not null default '[]'::jsonb check (jsonb_typeof(paths) = 'array'),
  primary key (minute, engine)
);
alter table pb.crawler_minute enable row level security;
revoke all on pb.crawler_minute from public, anon, authenticated, service_role;
comment on table pb.crawler_minute is 'REQ-074: what the website answered verified Google and Bing crawlers, per minute (down = 502, 503 or 504, app = any other 5xx, slow = 5 s or more). Written by app._crawl_store.';

create function app._crawl_store(p jsonb, p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
  v_paths jsonb;
  n int := 0;
  v_m timestamptz;
  v_int constant text := '^[0-9]{1,9}$';
begin
  if jsonb_typeof(p) = 'array' then
    for t in select x from jsonb_array_elements(p) x limit 60 loop
      continue when coalesce(t.x ->> 'm', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:00(\.000)?Z$' or coalesce(t.x ->> 'e', '') not in ('google', 'bing');
      begin
        v_m := (t.x ->> 'm')::timestamptz;
      exception when others then continue;   -- a minute like 25:00 is skipped, never the whole batch
      end;
      continue when v_m < p_now - interval '3 hours' or v_m > p_now + interval '5 minutes';
      continue when not (coalesce(t.x ->> 'hits', '') ~ v_int and coalesce(t.x ->> 'e5xx', '0') ~ v_int and coalesce(t.x ->> 'down', '0') ~ v_int
        and coalesce(t.x ->> 'app', '0') ~ v_int and coalesce(t.x ->> 'slow', '0') ~ v_int
        and coalesce(t.x ->> 'ms_sum', '0') ~ '^[0-9]{1,15}$' and coalesce(t.x ->> 'ms_max', '0') ~ v_int);
      select coalesce(jsonb_agg(jsonb_build_array(left(q ->> 0, 200), (q ->> 1)::int, (q ->> 2)::int)), '[]'::jsonb) into v_paths
        from (select q from jsonb_array_elements(case when jsonb_typeof(t.x -> 'paths') = 'array' then t.x -> 'paths' else '[]'::jsonb end) q
               where jsonb_typeof(q) = 'array' and q ->> 0 like '/%' and coalesce(q ->> 1, '') ~ '^[0-9]{1,3}$' and coalesce(q ->> 2, '') ~ v_int limit 10) z;
      -- the agent reads the last 3 minutes every minute: a minute read again replaces itself, never with fewer answers
      insert into pb.crawler_minute as c (minute, engine, hits, e5xx, down, app, slow, ms_sum, ms_max, paths)
      values (v_m, t.x ->> 'e', (t.x ->> 'hits')::int, coalesce((t.x ->> 'e5xx')::int, 0), coalesce((t.x ->> 'down')::int, 0), coalesce((t.x ->> 'app')::int, 0),
              coalesce((t.x ->> 'slow')::int, 0), coalesce((t.x ->> 'ms_sum')::bigint, 0), coalesce((t.x ->> 'ms_max')::int, 0), v_paths)
      on conflict (minute, engine) do update set hits = excluded.hits, e5xx = excluded.e5xx, down = excluded.down, app = excluded.app,
        slow = excluded.slow, ms_sum = excluded.ms_sum, ms_max = excluded.ms_max, paths = excluded.paths
        where excluded.hits >= c.hits;
      n := n + 1;
    end loop;
  end if;
  delete from pb.crawler_minute where minute < p_now - interval '35 days';
  return n;
end $$;

-- the problems of the last 10 minutes, one per cause (the engine's fingerprint is server:<key>)
create function app._crawl_problems(p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(pr), '[]'::jsonb) from (
    with w as (
      select coalesce(sum(hits), 0) hits, coalesce(sum(down), 0) down, coalesce(sum(app), 0) app, coalesce(sum(slow), 0) slow,
             coalesce(sum(ms_sum), 0) ms_sum, string_agg(distinct engine, ' and ') filter (where e5xx > 0 or slow > 0) engines
        from pb.crawler_minute where minute >= date_trunc('minute', p_now) - interval '10 minutes'),
    pth as (
      select coalesce(jsonb_agg(jsonb_build_object('path', path, 'status', status, 'count', cnt) order by cnt desc), '[]'::jsonb) top,
             string_agg(path || ' (' || status::text || ')', ', ' order by cnt desc) words
        from (select q ->> 0 path, (q ->> 1)::int status, sum((q ->> 2)::int) cnt
                from pb.crawler_minute c, jsonb_array_elements(c.paths) q
               where c.minute >= date_trunc('minute', p_now) - interval '10 minutes'
               group by 1, 2 order by 3 desc limit 5) z)
    select jsonb_build_object('key', 'crawler_down', 'title', 'Google or Bing reached the website while it did not answer (502 to 504)',
             'detail', format('%s answers in 10 minutes (%s). Pages: %s', w.down, w.engines, left(coalesce(pth.words, '-'), 300)), 'state', 'down', 'paths', pth.top) pr
      from w, pth where w.down >= 3
    union all
    select jsonb_build_object('key', 'crawler_app_error', 'title', 'Pages failed for Google or Bing with a server error',
             'detail', format('%s answers in 10 minutes (%s). Pages: %s', w.app, w.engines, left(coalesce(pth.words, '-'), 300)), 'state', 'app_error', 'paths', pth.top)
      from w, pth where w.app >= 1
    union all
    select jsonb_build_object('key', 'crawler_slow', 'title', 'Google or Bing waited too long for pages',
             'detail', format('%s answers of 5 s or more in 10 minutes, %s ms on average (%s). Pages: %s', w.slow,
                              round(w.ms_sum::numeric / greatest(w.hits, 1)), coalesce(w.engines, 'both'), left(coalesce(pth.words, '-'), 300)),
             'state', 'slow', 'paths', pth.top)
      from w, pth where w.slow >= 5 or (w.hits >= 20 and w.ms_sum > 3000 * w.hits)
  ) z
$$;

-- Admin > Self-healing shows the crawlers: 24 hours by engine, 14 days of Googlebot, the failing pages
create function app._crawl_card() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'last_minute', (select max(minute) from pb.crawler_minute),
    'day', coalesce((select jsonb_agg(jsonb_build_object('engine', engine, 'hits', hits, 'e5xx', e5xx, 'down', down, 'app', app, 'slow', slow, 'avg_ms', avg_ms) order by engine)
                      from (select engine, sum(hits) hits, sum(e5xx) e5xx, sum(down) down, sum(app) app, sum(slow) slow,
                                   round(sum(ms_sum)::numeric / greatest(sum(hits), 1)) avg_ms
                              from pb.crawler_minute where minute > now() - interval '24 hours' group by engine) d), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'hits', hits, 'e5xx', e5xx, 'slow', slow, 'avg_ms', avg_ms) order by day desc)
                       from (select (minute at time zone 'America/Toronto')::date as day, sum(hits) hits, sum(e5xx) e5xx, sum(slow) slow,
                                    round(sum(ms_sum)::numeric / greatest(sum(hits), 1)) avg_ms
                               from pb.crawler_minute where engine = 'google' and minute > now() - interval '14 days' group by 1) d), '[]'::jsonb),
    'failing', coalesce((select jsonb_agg(jsonb_build_object('path', path, 'status', status, 'count', cnt, 'last', last) order by cnt desc)
                          from (select q ->> 0 path, (q ->> 1)::int status, sum((q ->> 2)::int) cnt, max(c.minute) last
                                  from pb.crawler_minute c, jsonb_array_elements(c.paths) q
                                 where c.minute > now() - interval '24 hours' group by 1, 2 order by 3 desc limit 20) f), '[]'::jsonb));
$$;

-- the engine's incidents and fixes may now come from the server (crawler problems; the library has no server fix here)
alter table pb.heal_incident drop constraint heal_incident_source_check, add constraint heal_incident_source_check check (source in ('tick', 'queue', 'site_error', 'server'));
alter table pb.heal_playbook drop constraint heal_playbook_source_check, add constraint heal_playbook_source_check check (source in ('tick', 'queue', 'site_error', 'server'));

-- the engine reads the crawler problems as signals, and the Admin status carries the card
select pg_temp.patch_fn('app._heal_signals(timestamptz)'::regprocedure,
  E'bool_or(e.kind = ''server'')$q$ using p_now, s.error_window_minutes, s.error_spike_count;\n  end if;\n',
  E'bool_or(e.kind = ''server'')$q$ using p_now, s.error_window_minutes, s.error_spike_count;\n  end if;\n  -- crawler problems from the server''s crawl agent (migration 0052)\n  return query\n    select ''server''::text, p ->> ''key'', ''server:'' || (p ->> ''key''), p ->> ''title'', left(p ->> ''detail'', 500), p ->> ''state'', null::text, p\n      from jsonb_array_elements(app._crawl_problems(p_now)) p;\n');
select pg_temp.patch_fn('app._heal_status(uuid, jsonb)'::regprocedure, '''note'', ''The site fixes what', '''crawlers'', app._crawl_card(), ''note'', ''The site fixes what');

-- no grant to any role: the server's crawl agent calls these as the cluster superuser
revoke all on function app._crawl_store(jsonb, timestamptz), app._crawl_problems(timestamptz), app._crawl_card() from public, anon, authenticated, service_role;
update app.schema_marker set version = 52, applied_at = now();
