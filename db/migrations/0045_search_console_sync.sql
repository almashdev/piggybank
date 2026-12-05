-- Search Console sync and the SEO page figures (almash REQ-068).
-- from AdRunners 0017_seo_admin (CarmaCars 2640_r42_search_console) and the kit's gsc.sql.tmpl; what changed: tables in schema pb,
-- the door reaches the Admin view through app.door_entry, and the token helpers are internal (not callable by the web role).
-- PiggyBank already sends IndexNow (0005); only the Search Console read is new here.
-- Rules held here: one sync a day, one attempt an hour; the pages inspected are this site's own sitemap paths, which the server
-- hands over; the rewrite queue only lists pages worth writing again for a person to act on.
set local check_function_bodies = off;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('gsc_sync_on',     'true', 'Read Google Search Console once a day', 'search', 'switch', false),
  ('gsc_inspect_max', '40',   'Most pages inspected a day in Search Console', 'search', 'number', false);

create table pb.gsc_link (
  id              boolean primary key default true check (id),
  status          text not null default 'not_connected' check (status in ('not_connected', 'connected', 'error')),
  account_email   text,
  property        text check (property is null or length(property) <= 300),
  connected_at    timestamptz,
  connected_by    uuid references pb.staff (id) on delete set null,
  last_attempt_at timestamptz,
  last_sync_at    timestamptz,
  last_sync_day   date,
  last_error      text,
  last_error_at   timestamptz,
  window_start    date,
  window_end      date,
  clicks          bigint not null default 0 check (clicks >= 0),
  impressions     bigint not null default 0 check (impressions >= 0),
  ctr             numeric,
  position        numeric,
  sitemap_path    text,
  sitemap_at      timestamptz,
  sitemap_error   text,
  inspected_last  integer not null default 0 check (inspected_last >= 0),
  updated_at      timestamptz not null default now()
);
insert into pb.gsc_link (id) values (true);
create index gsc_link_connected_by on pb.gsc_link (connected_by);

create table pb.gsc_page_totals (
  path         text primary key check (path ~ '^/[^ ]*$' and length(path) <= 500),
  clicks       integer not null default 0 check (clicks >= 0),
  impressions  integer not null default 0 check (impressions >= 0),
  ctr          numeric,
  position     numeric,
  window_start date not null,
  window_end   date not null,
  stored_at    timestamptz not null default now()
);

create table pb.gsc_page_queries (
  page         text not null check (page ~ '^/[^ ]*$' and length(page) <= 500),
  query        text not null check (length(query) between 1 and 300),
  clicks       integer not null default 0 check (clicks >= 0),
  impressions  integer not null default 0 check (impressions >= 0),
  ctr          numeric,
  position     numeric,
  window_start date not null,
  window_end   date not null,
  stored_at    timestamptz not null default now(),
  primary key (page, query)
);
create index gsc_page_queries_query on pb.gsc_page_queries (query);

create table pb.gsc_url_inspection (
  path           text primary key check (path ~ '^/[^ ]*$'),
  state          text not null,
  bucket         text not null check (bucket in ('indexed', 'crawled', 'discovered', 'unknown', 'other')),
  sitemap        text,
  last_crawl     timestamptz,
  inspected_at   timestamptz not null default now(),
  pings          integer not null default 0 check (pings >= 0),
  next_ping_at   timestamptz
);

-- Pages worth writing again: ranking at position 8 to 20, or shown at least 50 times with a click rate under 1%.
-- A business with a copy queue fills this from the daily sync (seo/gsc-plan.ts decides); one without may drop it.
create table pb.gsc_rewrite_queue (
  id          bigint generated always as identity primary key,
  ref         text not null check (length(ref) between 1 and 200),
  path        text not null check (path ~ '^/[^ ]*$' and length(path) <= 500),
  reason      text not null check (reason in ('position', 'low_ctr')),
  clicks      integer not null default 0 check (clicks >= 0),
  impressions integer not null default 0 check (impressions >= 0),
  ctr         numeric,
  position    numeric,
  queries     jsonb not null default '[]'::jsonb check (jsonb_typeof(queries) = 'array'),
  status      text not null default 'queued' check (status in ('queued', 'written', 'dropped')),
  queued_at   timestamptz not null default now(),
  queued_day  date not null,
  done_at     timestamptz
);
create index gsc_rewrite_queue_ref on pb.gsc_rewrite_queue (ref, queued_at desc);
create index gsc_rewrite_queue_day on pb.gsc_rewrite_queue (queued_day);



-- The refresh token lives in the vault only (internal functions: the web role cannot call them).
create function app._gsc_token_set(p_token text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid;
begin
  if to_regnamespace('vault') is null then
    if p_token is null then return; end if;
    raise exception 'The vault is not available on this database' using errcode = '55000';
  end if;
  execute 'select id from vault.secrets where name = $1' into v_id using 'google_search_console_refresh_token';
  if p_token is null then
    if v_id is not null then execute 'delete from vault.secrets where id = $1' using v_id; end if;
  elsif v_id is null then
    execute 'select vault.create_secret($1, $2, $3)' using p_token, 'google_search_console_refresh_token', 'Google Search Console for the daily SEO sync';
  else
    execute 'select vault.update_secret($1, $2)' using v_id, p_token;
  end if;
end $$;
create function app._gsc_token() returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text;
begin
  if to_regnamespace('vault') is null then return null; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v using 'google_search_console_refresh_token';
  return v;
end $$;

-- p_pages: the paths of the sitemap, as the server builds it (fixed pages, areas, articles, gated search pages).
create function app.gsc_sync_begin(p_pages jsonb default '[]'::jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.gsc_link; v_today date := (now() at time zone 'America/Toronto')::date; v_ok boolean;
begin
  select * into l from pb.gsc_link where id;
  if l.status is distinct from 'connected' or not coalesce(app.setting_bool('gsc_sync_on'), true) or l.last_sync_day = v_today then
    return jsonb_build_object('due', false, 'connected', coalesce(l.status = 'connected', false));
  end if;
  update pb.gsc_link set last_attempt_at = now(), updated_at = now()
   where id and (last_attempt_at is null or last_attempt_at < now() - interval '1 hour') returning true into v_ok;
  if not coalesce(v_ok, false) then return jsonb_build_object('due', false, 'connected', true); end if;
  return jsonb_build_object('due', true, 'connected', true, 'refresh_token', app._gsc_token(), 'property', l.property,
    'inspect_max', coalesce(app.setting_int('gsc_inspect_max'), 40), 'rewrite_on', true,
    'pages', coalesce((select jsonb_agg(x.path order by x.seen nulls first, x.path) from (
        select s.path, u.inspected_at seen from (select distinct e ->> 'path' as path from jsonb_array_elements(case when jsonb_typeof(p_pages) = 'array' then p_pages else '[]'::jsonb end) e) s
        left join pb.gsc_url_inspection u on u.path = s.path
        where s.path ~ '^/[a-z0-9/._-]*$' and (u.inspected_at is null or u.inspected_at < now() - interval '14 days')
        order by u.inspected_at nulls first, s.path limit 400) x), '[]'::jsonb));
end $$;

-- The job ends. p as the kit's runGscSync sends it: ok, and either error (and reconnect) or property, window_start,
-- window_end, totals, pages, rows, candidates, inspected, sitemap, warning.
create function app.gsc_sync_finish(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_start date; v_end date; v_pages integer := 0; v_rows integer := 0; v_inspected integer := 0; v_queued integer := 0; v_day date := (now() at time zone 'America/Toronto')::date;
begin
  if not coalesce((p ->> 'ok')::boolean, false) then
    update pb.gsc_link set last_error = left(coalesce(nullif(p ->> 'error', ''), 'The Search Console sync failed'), 300), last_error_at = now(),
      status = case when coalesce((p ->> 'reconnect')::boolean, false) and status = 'connected' then 'error' else status end, updated_at = now() where id;
    if coalesce((p ->> 'reconnect')::boolean, false) then perform app._alert('gsc_reconnect', 'urgent', 'Google Search Console needs to be connected again', 'Open SEO and press Connect.', '/admin/seo', 'gsc_reconnect', true); end if;
    return jsonb_build_object('ok', false);
  end if;
  if not exists (select 1 from pb.gsc_link where status = 'connected') then return jsonb_build_object('ok', false, 'reason', 'not connected'); end if;
  v_start := nullif(p ->> 'window_start', '')::date; v_end := nullif(p ->> 'window_end', '')::date;
  if v_start is null or v_end is null or v_end < v_start then raise exception 'The sync names no date range.' using errcode = 'P0001'; end if;

  delete from pb.gsc_page_totals where true;
  insert into pb.gsc_page_totals (path, clicks, impressions, ctr, position, window_start, window_end)
  select x ->> 'path', greatest(coalesce((x ->> 'clicks')::numeric, 0), 0)::int, greatest(coalesce((x ->> 'impressions')::numeric, 0), 0)::int,
         nullif(x ->> 'ctr', '')::numeric, nullif(x ->> 'position', '')::numeric, v_start, v_end
    from jsonb_array_elements(case when jsonb_typeof(p -> 'pages') = 'array' then p -> 'pages' else '[]'::jsonb end) x
   where (x ->> 'path') ~ '^/[^ ]*$' and length(x ->> 'path') <= 500
  on conflict (path) do nothing;
  get diagnostics v_pages = row_count;

  delete from pb.gsc_page_queries where true;
  insert into pb.gsc_page_queries (page, query, clicks, impressions, ctr, position, window_start, window_end)
  select x ->> 'path', left(x ->> 'query', 300), greatest(coalesce((x ->> 'clicks')::numeric, 0), 0)::int, greatest(coalesce((x ->> 'impressions')::numeric, 0), 0)::int,
         nullif(x ->> 'ctr', '')::numeric, nullif(x ->> 'position', '')::numeric, v_start, v_end
    from jsonb_array_elements(case when jsonb_typeof(p -> 'rows') = 'array' then p -> 'rows' else '[]'::jsonb end) x
   where (x ->> 'path') ~ '^/[^ ]*$' and length(x ->> 'path') <= 500 and coalesce(x ->> 'query', '') <> ''
  on conflict (page, query) do nothing;
  get diagnostics v_rows = row_count;

  insert into pb.gsc_url_inspection (path, state, bucket, sitemap, last_crawl, inspected_at)
  select x ->> 'path', left(coalesce(x ->> 'state', 'unknown'), 200), case when x ->> 'bucket' in ('indexed', 'crawled', 'discovered', 'unknown', 'other') then x ->> 'bucket' else 'other' end,
         left(x ->> 'sitemap', 300), nullif(x ->> 'last_crawl', '')::timestamptz, now()
    from jsonb_array_elements(case when jsonb_typeof(p -> 'inspected') = 'array' then p -> 'inspected' else '[]'::jsonb end) x where (x ->> 'path') ~ '^/[^ ]*$'
  on conflict (path) do update set state = excluded.state, bucket = excluded.bucket, sitemap = excluded.sitemap, last_crawl = excluded.last_crawl, inspected_at = now();
  get diagnostics v_inspected = row_count;

  -- pages worth writing again: listed for a person, once per 28 days
  update pb.gsc_rewrite_queue set status = 'dropped', done_at = now() where status = 'queued' and queued_at < now() - interval '28 days';
  insert into pb.gsc_rewrite_queue (ref, path, reason, clicks, impressions, ctr, position, queries, queued_day)
  select x ->> 'path', x ->> 'path', x ->> 'reason', greatest(coalesce((x ->> 'clicks')::numeric, 0), 0)::int, greatest(coalesce((x ->> 'impressions')::numeric, 0), 0)::int,
         nullif(x ->> 'ctr', '')::numeric, nullif(x ->> 'position', '')::numeric,
         coalesce((select jsonb_agg(jsonb_build_object('query', btrim(regexp_replace(left(lower(e ->> 'query'), 80), '[^[:alnum:] ''&.+-]', ' ', 'g')), 'impressions', (e ->> 'impressions')::numeric))
                   from jsonb_array_elements(case when jsonb_typeof(x -> 'queries') = 'array' then x -> 'queries' else '[]'::jsonb end) with ordinality u(e, n) where n <= 8), '[]'::jsonb), v_day
    from jsonb_array_elements(case when jsonb_typeof(p -> 'candidates') = 'array' then p -> 'candidates' else '[]'::jsonb end) with ordinality c(x, n)
   where n <= 50 and (x ->> 'reason') in ('position', 'low_ctr') and (x ->> 'path') ~ '^/[^ ]*$' and length(x ->> 'path') <= 200
     and not exists (select 1 from pb.gsc_rewrite_queue q where q.path = x ->> 'path' and q.queued_at > now() - interval '28 days');
  get diagnostics v_queued = row_count;
  delete from pb.gsc_rewrite_queue where queued_at < now() - interval '400 days';

  update pb.gsc_link set property = left(nullif(p ->> 'property', ''), 300), last_sync_at = now(), last_sync_day = v_day, window_start = v_start, window_end = v_end,
    clicks = greatest(coalesce((p #>> '{totals,clicks}')::numeric, 0), 0)::bigint, impressions = greatest(coalesce((p #>> '{totals,impressions}')::numeric, 0), 0)::bigint,
    ctr = nullif(p #>> '{totals,ctr}', '')::numeric, position = nullif(p #>> '{totals,position}', '')::numeric,
    sitemap_path = left(nullif(p #>> '{sitemap,path}', ''), 300),
    sitemap_at = case when coalesce((p #>> '{sitemap,ok}')::boolean, false) then now() else sitemap_at end,
    sitemap_error = case when coalesce((p #>> '{sitemap,ok}')::boolean, false) then null else left(nullif(p #>> '{sitemap,error}', ''), 300) end,
    inspected_last = v_inspected, last_error = left(nullif(p ->> 'warning', ''), 300), last_error_at = case when nullif(p ->> 'warning', '') is null then null else now() end,
    updated_at = now() where id;
  perform app._bump('seo');
  return jsonb_build_object('ok', true, 'pages', v_pages, 'rows', v_rows, 'queued', v_queued, 'inspected', v_inspected);
end $$;

-- An Admin finished Google's consent screen: the token goes to the vault, the link is marked connected.
create function app.gsc_connect(p_token text, p_email text, p_staff uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select 1 from pb.staff where id = p_staff and status = 'active' and role in ('admin', 'super_admin')) then raise exception 'This is for administrators.' using errcode = '42501'; end if;
  if nullif(p_token, '') is null then raise exception 'Google sent no token. Connect again and allow access when Google asks.' using errcode = 'P0001'; end if;
  perform app._gsc_token_set(p_token);
  update pb.gsc_link set status = 'connected', account_email = left(lower(p_email), 254), connected_at = now(), connected_by = p_staff, last_error = null, last_error_at = null,
    last_attempt_at = null, last_sync_day = null, updated_at = now() where id;
  perform app._audit_write('admin_do', 'door', 'gsc_connect', '{}'::jsonb);
  perform app._bump('seo');
  return jsonb_build_object('ok', true);
end $$;


-- ---------------------------------------------------------------- the Admin view and disconnect (through the door)
create function app._gsc_view(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'link', (select jsonb_build_object('status', status, 'account_email', account_email, 'property', property, 'connected_at', connected_at, 'last_sync_at', last_sync_at,
               'last_error', last_error, 'last_error_at', last_error_at, 'window_start', window_start, 'window_end', window_end, 'clicks', clicks, 'impressions', impressions,
               'ctr', ctr, 'position', position, 'sitemap_at', sitemap_at, 'sitemap_error', sitemap_error, 'inspected_last', inspected_last) from pb.gsc_link where id),
    'vault', to_regnamespace('vault') is not null,
    'pages', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('path', path, 'clicks', clicks, 'impressions', impressions, 'ctr', ctr, 'position', position) x
               from pb.gsc_page_totals order by clicks desc, impressions desc, path limit 50) q),
    'queries', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('query', query, 'page', page, 'clicks', clicks, 'impressions', impressions, 'position', position) x
               from pb.gsc_page_queries order by clicks desc, impressions desc, query limit 50) q),
    'coverage', (select coalesce(jsonb_object_agg(bucket, n), '{}') from (select bucket, count(*) n from pb.gsc_url_inspection group by bucket) c),
    'not_indexed', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('path', path, 'state', state, 'inspected_at', inspected_at) x
               from pb.gsc_url_inspection where bucket <> 'indexed' order by inspected_at desc limit 50) q),
    'rewrite', (select coalesce(jsonb_agg(x), '[]') from (select jsonb_build_object('path', path, 'reason', reason, 'impressions', impressions, 'position', position, 'queries', queries, 'queued_at', queued_at) x
               from pb.gsc_rewrite_queue where status = 'queued' order by impressions desc limit 30) q)) $$;

create function app._gsc_disconnect(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._gsc_token_set(null);
  update pb.gsc_link set status = 'not_connected', account_email = null, property = null, connected_at = null, connected_by = null, last_error = null, last_error_at = null, updated_at = now() where id;
  perform app._bump('seo');
  return jsonb_build_object('ok', true);
end $$;

insert into app.door_entry (call, name, fn) values ('admin_read', 'gsc', '_gsc_view'), ('admin_do', 'gsc_disconnect', '_gsc_disconnect');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 45, applied_at = now();
