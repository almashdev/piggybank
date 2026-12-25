-- 0098 Live map (REQ-112): the team sees who is on the site now, today and in the last 7 days on a map of the world, with the week's
-- leads. Kit sql/live-map.sql.tmpl, with this brand's own rules: the place is rounded to about 10 km (the kit keeps 1 km), no
-- name, email, Telegram name or address is in it, a visit goes after 8 days, and the staff read goes through the door. The privacy
-- notice says so (src/features/site/content.ts). Tests: db/tests/98_live_map.sql.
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

-- An open request is a lead; one that was won is a new customer. The title is where it came from, never who it is.
create function app._live_map_pins(p_from timestamptz) returns table (id text, kind text, at timestamptz, level text, visitor text, title text, href text, source text,
  lat double precision, lng double precision, city text, region text, country text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.id::text, case when l.status = 'won' then 'order' else 'lead' end, l.created_at, case l.level when 'cold' then 'cool' else l.level end, l.visitor,
         case l.source when 'telegram' then 'Telegram bot' when 'game' then 'Prize game' when 'staff' then 'Added by the team' else 'Website form' end,
         '/staff/leads/' || l.id, null::text, null::double precision, null::double precision, null::text, null::text, null::text
    from pb.lead l where l.created_at >= p_from and not l.is_test and l.status in ('new', 'contacted', 'qualified', 'won') $$;

create table pb.visit_live (
  id         bigint generated always as identity primary key,
  session    text not null check (session ~ '^[A-Za-z0-9_-]{8,64}$'),
  visitor    text not null check (visitor ~ '^[A-Za-z0-9_-]{8,64}$'),
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  ended_at   timestamptz,
  path       text not null check (path ~ '^/[^?#[:space:]]*$' and length(path) <= 300),
  source     text check (source ~ '^[a-z0-9_]{1,20}$'),
  device     text check (device in ('phone', 'tablet', 'desktop')),
  country    text check (country ~ '^[A-Z]{2}$'),
  region     text check (region ~ '^[A-Z0-9]{1,3}$'),
  city       text check (length(city) <= 80),
  lat        numeric(3, 1) check (lat between -90 and 90),
  lng        numeric(4, 1) check (lng between -180 and 180),
  pages      integer not null default 1,
  check ((lat is null) = (lng is null))
);
create index visit_live_session on pb.visit_live (session, last_seen desc);
create index visit_live_visitor on pb.visit_live (visitor, last_seen desc);
create index visit_live_seen on pb.visit_live (last_seen desc);
comment on table pb.visit_live is 'The Live map: one visit (a new one after 30 quiet minutes). The visitor key is the daily anonymous hash; the place is rounded to 0.1 degree (about 10 km). Deleted after 8 days.';
alter table pb.visit_live enable row level security;
revoke all on pb.visit_live from public, anon, authenticated, service_role;

-- One sign of life from a page: event page (opened), beat (still open, every 45 seconds) or end (closed). Called by the brand's
-- beacon route after the bot check; false when it was not kept. One address starts at most 40 visits and opens 600 pages an hour.
create function app.visit_seen(p jsonb) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_session text := p ->> 'session';
  v_visitor text := p ->> 'visitor';
  v_event text := coalesce(p ->> 'event', 'page');
  v_path text := regexp_replace(split_part(split_part(coalesce(p ->> 'path', ''), '?', 1), '#', 1), '/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,})', '/private', 'gi');
  v_lat numeric := case when p ->> 'lat' ~ '^-?\d{1,2}(\.\d+)?$' then round((p ->> 'lat')::numeric, 1) end;
  v_lng numeric := case when p ->> 'lng' ~ '^-?\d{1,3}(\.\d+)?$' then round((p ->> 'lng')::numeric, 1) end;
  r pb.visit_live;
begin
  if v_event not in ('page', 'beat', 'end') or v_session is null or v_visitor is null
     or v_session !~ '^[A-Za-z0-9_-]{8,64}$' or v_visitor !~ '^[A-Za-z0-9_-]{8,64}$' then return false; end if;
  v_path := left(v_path, 300);
  if v_path !~ '^/[^?#[:space:]]*$' then v_path := null; end if;
  if v_lat is null or v_lng is null or abs(v_lat) > 90 or abs(v_lng) > 180 then v_lat := null; v_lng := null; end if;
  perform pg_advisory_xact_lock(hashtextextended('visit:' || v_session, 0));
  select * into r from pb.visit_live where session = v_session and visitor = v_visitor and last_seen > now() - interval '30 minutes' order by last_seen desc limit 1;
  if v_event = 'end' then
    if r.id is null or r.ended_at is not null then return false; end if;
    update pb.visit_live set ended_at = now(), last_seen = now() where id = r.id;
    perform app._bump('visitors');
    return true;
  end if;
  if r.id is null then
    if v_path is null or not app._rate('visit-new:' || v_visitor, 40, interval '1 hour') then return false; end if;
    insert into pb.visit_live (session, visitor, path, source, device, country, region, city, lat, lng) values (v_session, v_visitor, v_path,
      case when p ->> 'source' ~ '^[a-z0-9_]{1,20}$' then p ->> 'source' end, case when p ->> 'device' in ('phone', 'tablet', 'desktop') then p ->> 'device' end,
      case when p ->> 'country' ~ '^[A-Z]{2}$' then p ->> 'country' end, case when p ->> 'region' ~ '^[A-Z0-9]{1,3}$' then p ->> 'region' end,
      nullif(left(btrim(p ->> 'city'), 80), ''), v_lat, v_lng);
    perform app._bump('visitors');
    return true;
  end if;
  -- a beat: at most one write in 15 seconds, and it says nothing new unless the person had left the map
  if v_event = 'beat' then
    if r.ended_at is null and r.last_seen > now() - interval '15 seconds' then return true; end if;
    update pb.visit_live set last_seen = now(), ended_at = null where id = r.id;
    update pb.visitor set last_seen_at = now() where id = v_visitor;   -- the list under the map says the same
    if r.ended_at is not null or r.last_seen < now() - interval '2 minutes' then perform app._bump('visitors'); end if;
    return true;
  end if;
  if not app._rate('visit:' || v_visitor, 600, interval '1 hour') then return false; end if;
  update pb.visit_live set last_seen = now(), ended_at = null, path = coalesce(v_path, path), pages = pages + 1,
    lat = coalesce(lat, v_lat), lng = case when lat is null then v_lng else lng end, city = coalesce(city, nullif(left(btrim(p ->> 'city'), 80), '')) where id = r.id;
  perform app._bump('visitors');
  return true;
end $$;

-- What the map shows. No sign-in check here: only app._live_map below calls it.
create function app._live_map_data() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with
  tz as (select ((now() at time zone 'UTC')::date) as today),
  span as (select (today - 6)::timestamp at time zone 'UTC' as from_at, today from tz),
  v as materialized (select x.*, (x.ended_at is null and x.last_seen > now() - interval '2 minutes') as live from pb.visit_live x, span where x.last_seen >= span.from_at),
  person as materialized (select distinct on (visitor) * from v order by visitor, live desc, last_seen desc),
  mine as materialized (select * from (select m.*, row_number() over (partition by m.kind, m.id) as n from app._live_map_pins((select from_at from span)) m where m.kind in ('lead', 'order')) q where q.n = 1 order by q.at desc nulls last limit 400),
  pins as (
    select m.kind || ':' || m.id as id, m.kind, coalesce(round(m.lat::numeric, 1), p.lat) as lat, coalesce(round(m.lng::numeric, 1), p.lng) as lng,
      case when m.lat is null then p.city else m.city end as city, case when m.lat is null then p.region else m.region end as region, case when m.lat is null then p.country else m.country end as country,
      case when m.level in ('hot', 'warm', 'cool') then m.level end as level, coalesce(p.live, false) and row_number() over (partition by m.visitor order by m.at desc nulls last, m.id) = 1 as live, p.path, left(m.title, 120) as title,
      case when m.href ~ '^/[^/\\]' then m.href end as href, extract(epoch from (case when p.live then now() else p.last_seen end) - p.first_seen)::integer as seconds, p.device,
      coalesce(m.source, p.source) as source, m.at, 0 as ord
      from mine m left join person p on p.visitor = m.visitor
    union all
    select * from (
      select 'visit:' || p.id, 'visitor', p.lat, p.lng, p.city, p.region, p.country, null, p.live, p.path, null, null,
        extract(epoch from (case when p.live then now() else p.last_seen end) - p.first_seen)::integer, p.device, p.source, p.last_seen, 1
        from person p where not exists (select 1 from mine m where m.visitor = p.visitor) order by p.live desc, p.last_seen desc limit 600) q)
  select jsonb_build_object('at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'stale', false,
    'live_now', (select count(distinct visitor) from v where live),
    'today', (select count(distinct visitor) from v, span where (v.last_seen at time zone 'UTC')::date = span.today),
    'days', (select jsonb_agg(jsonb_build_object('day', d.day, 'n', d.n) order by d.day) from (
               select g::date as day, count(distinct v.visitor) as n from span, generate_series(span.today - 6, span.today, interval '1 day') g
                 left join v on (v.last_seen at time zone 'UTC')::date = g::date group by 1) d),
    'unplaced', (select count(*) from pins where lat is null or lng is null),
    'pins', coalesce((select jsonb_agg(to_jsonb(pins) - 'ord' order by live desc, ord, at desc nulls last) from pins), '[]'::jsonb))
$$;

-- Part of the daily clean-up (app.job_purge): visits older than 8 days go. Returns how many.
create function app._visit_live_purge() returns integer
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with d as (delete from pb.visit_live where last_seen < now() - interval '8 days' returning 1) select count(*)::integer from d $$;

-- Who is on the site now: the same rule for the map, Visitors, Live now and Today.
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$(select count(*) from pb.visitor where last_seen_at > now() - interval '5 minutes')$o$,
  $n$(select count(distinct x.visitor) from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes')$n$);
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$v.last_seen_at > now() - interval '5 minutes' as live$o$, $n$v.id in (select x.visitor from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes') as live$n$);
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$count(*) filter (where v.last_seen_at > now() - interval '5 minutes') l$o$, $n$count(*) filter (where v.id in (select x.visitor from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes')) l$n$);
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$(select count(*) from pb.visitor where last_seen_at > now() - interval '5 minutes')$o$,
  $n$(select count(distinct x.visitor) from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes')$n$);
select pg_temp.patch_fn('app._d_live(uuid, jsonb)'::regprocedure, $o$v.last_seen_at > now() - interval '5 minutes' and$o$, $n$v.id in (select x.visitor from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes') and$n$);
select pg_temp.patch_fn('app.job_purge()'::regprocedure, $o$  delete from pb.reminder where$o$, $n$  perform app._visit_live_purge();
  delete from pb.reminder where$n$);

-- The staff read, through the door like every other: the door checks the session, the second step and the role.
create function app._live_map(p_staff uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when coalesce(current_setting('app.staff_role', true), '') <> 'growth' then m
              else jsonb_set(m, '{pins}', coalesce((select jsonb_agg(case when x ->> 'kind' = 'visitor' then x else x || jsonb_build_object('id', (x ->> 'kind') || ':' || n, 'href', null) end order by n)
                                                      from jsonb_array_elements(m -> 'pins') with ordinality z(x, n)), '[]'::jsonb)) end
    from (select app._live_map_data() as m) d $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'live_map', '_live_map');
-- Visitors is a page of the growth role too: the same map, without the way to a person's page
insert into app.role_door (role, call, name) values ('growth', 'staff_read', 'live_map');

revoke all on function app._live_map_pins(timestamptz), app.visit_seen(jsonb), app._live_map_data(), app._visit_live_purge(), app._live_map(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function app.visit_seen(jsonb) to service_role;
update app.schema_marker set version = 98, applied_at = now();
