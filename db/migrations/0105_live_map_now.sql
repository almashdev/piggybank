-- 0105 (REQ-112): the live map stays a few seconds behind the site instead of 30 (kit 0.74.0, sql/live-map-now.sql.tmpl). A small read says who
-- is on the site at this moment; the page asks for the whole map again when its `mark` says that a lead or a new customer came in.
-- A growth person's pins now have an id that stays the same between two reads, still no lead's own id and no way to a lead.
-- Test: db/tests/98_live_map.sql.
create function app._live_map_now() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with
  mine as materialized (select m.id, m.kind, m.visitor, m.at from app._live_map_pins(((now() at time zone 'UTC')::date - 6)::timestamp at time zone 'UTC') m where m.kind in ('lead', 'order')),
  person as (select distinct on (x.visitor) x.* from pb.visit_live x where x.ended_at is null and x.last_seen > now() - interval '2 minutes' order by x.visitor, x.last_seen desc),
  who as (select distinct on (m.visitor) m.visitor, m.kind, m.id from mine m where m.visitor in (select visitor from person) order by m.visitor, m.at desc nulls last, m.id),
  here as (
    select coalesce(w.kind || ':' || w.id, 'visit:' || p.id) as id, coalesce(w.kind, 'visitor') as kind, p.lat, p.lng, p.city, p.region, p.country, true as live, p.path, p.device, p.source,
      extract(epoch from now() - p.first_seen)::integer as seconds, p.last_seen as at
      from person p left join who w on w.visitor = p.visitor order by p.last_seen desc limit 600)
  select jsonb_build_object('at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'live_now', (select count(*) from person),
    'mark', coalesce((select string_agg(concat_ws(' ', q.kind, extract(epoch from q.at), q.n), ' ' order by q.kind) from (select kind, max(at) as at, count(distinct id) as n from mine group by kind) q), ''),
    'now', coalesce((select jsonb_agg(to_jsonb(here) order by at desc) from here), '[]'::jsonb))
$$;

create or replace function app._live_map(p_staff uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when coalesce(current_setting('app.staff_role', true), '') <> 'growth' then m
              else jsonb_set(m, array[k], coalesce((select jsonb_agg(case when x ->> 'kind' = 'visitor' then x
                       else x || jsonb_build_object('id', (x ->> 'kind') || ':' || left(encode(sha256(convert_to(x ->> 'id', 'UTF8')), 'hex'), 16), 'href', null) end order by n)
                                                      from jsonb_array_elements(m -> k) with ordinality z(x, n)), '[]'::jsonb)) end
    from (select case when p ->> 'part' = 'now' then app._live_map_now() else app._live_map_data() end as m,
                 case when p ->> 'part' = 'now' then 'now' else 'pins' end as k) d $$;
revoke all on function app._live_map_now(), app._live_map(uuid, jsonb) from public, anon, authenticated, service_role;

update app.schema_marker set version = 105, applied_at = now();
