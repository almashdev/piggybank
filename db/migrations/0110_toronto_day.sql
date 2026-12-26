-- 0110 (REQ-112): a day is a Toronto day on Today, Visitors, the live map and the 30 day report. They counted from midnight UTC, so
-- from 19:00 in Toronto (20:00 in summer) "today" was empty again, and Today and the map gave two numbers for the same visitors.
-- Usage, status and invoices keep their UTC days: those are ledgers, not something a person reads as "today".
-- Test: db/tests/98_live_map.sql.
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

select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$(select count(*) from pb.visitor where last_seen_at >= date_trunc('day', now()))$o$,
  $n$(select count(distinct x.visitor) from pb.visit_live x where x.last_seen >= date_trunc('day', now(), 'America/Toronto'))$n$);
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$(select count(*) from pb.visitor where last_seen_at >= date_trunc('day', now()))$o$,
  $n$(select count(distinct x.visitor) from pb.visit_live x where x.last_seen >= date_trunc('day', now(), 'America/Toronto'))$n$);
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$at >= date_trunc('day', now()))$o$,
  $n$at >= date_trunc('day', now(), 'America/Toronto'))$n$);
select pg_temp.patch_fn('app._live_map_data()'::regprocedure, $o$select ((now() at time zone 'UTC')::date) as today$o$,
  $n$select ((now() at time zone 'America/Toronto')::date) as today$n$);
select pg_temp.patch_fn('app._live_map_data()'::regprocedure, $o$(today - 6)::timestamp at time zone 'UTC'$o$,
  $n$(today - 6)::timestamp at time zone 'America/Toronto'$n$);
select pg_temp.patch_fn('app._live_map_data()'::regprocedure, $o$(v.last_seen at time zone 'UTC')::date = span.today$o$,
  $n$(v.last_seen at time zone 'America/Toronto')::date = span.today$n$);
select pg_temp.patch_fn('app._live_map_data()'::regprocedure, $o$(v.last_seen at time zone 'UTC')::date = g::date$o$,
  $n$(v.last_seen at time zone 'America/Toronto')::date = g::date$n$);
select pg_temp.patch_fn('app._live_map_now()'::regprocedure, $o$((now() at time zone 'UTC')::date - 6)::timestamp at time zone 'UTC'$o$,
  $n$((now() at time zone 'America/Toronto')::date - 6)::timestamp at time zone 'America/Toronto'$n$);
select pg_temp.patch_fn('app._d_reports(uuid, jsonb)'::regprocedure, $o$v.first_seen_at::date = d.day$o$,
  $n$(v.first_seen_at at time zone 'America/Toronto')::date = d.day$n$);
select pg_temp.patch_fn('app._d_reports(uuid, jsonb)'::regprocedure, $o$l.created_at::date = d.day$o$,
  $n$(l.created_at at time zone 'America/Toronto')::date = d.day$n$);
select pg_temp.patch_fn('app._d_reports(uuid, jsonb)'::regprocedure, $o$h.created_at::date = d.day$o$,
  $n$(h.created_at at time zone 'America/Toronto')::date = d.day$n$);
select pg_temp.patch_fn('app._d_reports(uuid, jsonb)'::regprocedure, $o$c.created_at::date = d.day$o$,
  $n$(c.created_at at time zone 'America/Toronto')::date = d.day$n$);
select pg_temp.patch_fn('app._d_reports(uuid, jsonb)'::regprocedure, $o$generate_series((current_date - 29)::timestamp, current_date::timestamp,$o$,
  $n$generate_series(((now() at time zone 'America/Toronto')::date - 29)::timestamp, (now() at time zone 'America/Toronto')::date::timestamp,$n$);

update app.schema_marker set version = 110, applied_at = now();
