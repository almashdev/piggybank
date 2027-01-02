-- 0150 (REQ-003): the site walks through its own public pages at night, and a business books a call about the licence from set hours.
-- See docs/changes/2027-01-02-0150_walk_and_calls.md. Test: db/tests/99_zzzzzzzzzzb_walk_and_calls.sql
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

-- ---------------------------------------------------------------- 1. the night walk
-- One row for a fault of a page that is there now. A page that was walked again without the fault loses the row.
create table pb.page_fault (
  path     text not null check (path ~ '^/' and length(path) <= 300),
  kind     text not null check (kind in ('status', 'title', 'h1', 'noindex', 'link', 'slow')),
  target   text not null default '' check (length(target) <= 300),
  detail   text not null check (length(detail) <= 200),
  first_at timestamptz not null default now(),
  last_at  timestamptz not null default now(),
  primary key (path, kind, target)
);
-- One row a night: how far the walk is, and how long the pages took
create table pb.page_walk (
  night       date primary key,
  pos         integer not null default 0 check (pos >= 0),
  pages       integer not null default 0 check (pages >= 0),
  ms_sum      bigint not null default 0 check (ms_sum >= 0),
  started_at  timestamptz not null default now(),
  finished_at timestamptz
);
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole) values
  ('page_walk_max', '1500', 'Public pages the site walks through at night to find faults (0 stops it)', 'search', 'number', 0, 5000, true),
  ('page_walk_slow_seconds', '3', 'A public page is slow when it takes longer than this many seconds, twice in a row', 'search', 'number', 1, 60, true);

-- The phones stay quiet at night: the To dos of the walk send no phone alert of their own. In the morning there is one alert for what is new, and the
-- same fault is told once (pb.reminder keeps what was told for 90 days, also when it was gone for some nights).
select pg_temp.patch_fn('app._staff_phone_notice()'::regprocedure, $o$'lead', 'support') then$o$, $n$'lead', 'support', 'page_walk') then$n$);
create function app._page_walk_tell(p_now timestamptz) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_local timestamp := p_now at time zone 'America/Toronto'; v_keys text[]; v_titles text[]; n integer;
begin
  if extract(hour from v_local) not between 8 and 20 then return 0; end if;
  select array_agg(t.dedupe order by t.created_at, t.dedupe), array_agg(t.title order by t.created_at, t.dedupe) into v_keys, v_titles from pb.todo t
   where t.dedupe like 'walk:%' and t.done_at is null and t.created_at > p_now - interval '60 days' and not exists (select 1 from pb.reminder r where r.kind = 'page_walk' and r.key = t.dedupe);
  n := coalesce(cardinality(v_keys), 0);
  if n = 0 or not app._alert('health', 'normal', case when n = 1 then 'The night check found a problem on the site' else 'The night check found ' || n || ' problems on the site' end,
      array_to_string(v_titles[1:3], E'\n') || case when n > 3 then E'\nand ' || n - 3 || ' more' else '' end, '/admin/health#walk', 'walk:' || v_local::date, true) then return 0; end if;
  insert into pb.reminder (kind, key) select 'page_walk', k from unnest(v_keys) k on conflict do nothing;
  return n;
end $$;

-- What to walk now: null by day, when the night is done, or when the walk is off. 02:00 to 05:00 in Toronto.
create function app.page_walk_due(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_local timestamp := p_now at time zone 'America/Toronto'; v_max int := app._setting_num('page_walk_max', 1500)::int; w pb.page_walk;
begin
  perform app._page_walk_tell(p_now);
  if v_max = 0 or extract(hour from v_local) not between 2 and 4 then return null; end if;
  insert into pb.page_walk (night, started_at) values (v_local::date, p_now) on conflict (night) do nothing;
  select * into w from pb.page_walk where night = v_local::date;
  if w.finished_at is not null then return null; end if;
  return jsonb_build_object('night', w.night, 'pos', w.pos, 'max', v_max, 'slow_ms', app._setting_num('page_walk_slow_seconds', 3) * 1000, 'closed', app._setting_on('site_closed_to_search'),
    'known', (select coalesce(jsonb_agg(x.path), '[]') from (select path from pb.page_fault group by path order by min(last_at), path limit 300) x));
end $$;

-- The open To dos follow the faults: pages of one family with the same fault are one problem, a broken link is one problem however many
-- pages carry it. New: a To do. Changed: its words. Cured: it closes.
create function app._page_walk_todos() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g record; v_title text; v_key text; v_now text[] := '{}'; n integer := 0;
begin
  for g in select f.kind, x.grp, count(distinct f.path) as pages, min(f.path) as path, (array_agg(f.detail order by f.path))[1] as detail
             from pb.page_fault f, lateral (select case when f.kind = 'link' then f.target else '/' || split_part(f.path, '/', 2) end as grp) x group by 1, 2 loop
    v_title := left(case when g.kind = 'link' then format('A link to %s is broken, on %s%s', g.grp, g.path, case when g.pages > 1 then format(' and %s more', g.pages - 1) else '' end)
      when g.pages > 1 then format('%s pages under %s: %s. One is %s', g.pages, g.grp, g.detail, g.path) else format('Page %s: %s', g.path, g.detail) end, 200);
    v_key := 'walk:' || g.kind || ':' || md5(g.grp); v_now := v_now || v_key;
    update pb.todo set title = v_title where dedupe = v_key and done_at is null;
    if not found then perform app._todo(v_title, '/admin/health#walk', 'page_walk', v_key); n := n + 1; end if;
  end loop;
  update pb.todo t set done_at = now() where t.dedupe like 'walk:%' and t.done_at is null and not t.dedupe = any (v_now);
  if found or n > 0 then perform app._bump('todos'); end if;
  return n;
end $$;

-- p: night, pos (where the walk goes on), end, pages [{path, ms, faults [{kind, target, detail}]}]. Answers how many new To dos it made.
create function app.page_walk_store(p jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g jsonb; f jsonb; v_now timestamptz := clock_timestamp(); v_pages int := 0; v_ms bigint := 0;
begin
  for g in select x from jsonb_array_elements(p -> 'pages') x limit 500 loop
    for f in select x from jsonb_array_elements(g -> 'faults') x loop
      insert into pb.page_fault (path, kind, target, detail, first_at, last_at) values (left(g ->> 'path', 300), f ->> 'kind', left(coalesce(f ->> 'target', ''), 300), left(f ->> 'detail', 200), v_now, v_now)
        on conflict (path, kind, target) do update set detail = excluded.detail, last_at = excluded.last_at;
    end loop;
    delete from pb.page_fault where path = left(g ->> 'path', 300) and last_at < v_now;
    v_pages := v_pages + 1; v_ms := v_ms + greatest(coalesce((g ->> 'ms')::numeric, 0), 0)::bigint;
  end loop;
  update pb.page_walk set pos = greatest(pos, (p ->> 'pos')::int), pages = pages + v_pages, ms_sum = ms_sum + v_ms,
      finished_at = case when (p ->> 'end')::boolean then v_now end where night = (p ->> 'night')::date;
  delete from pb.page_walk where night < (p ->> 'night')::date - 60;
  return app._page_walk_todos();
end $$;
select pg_temp.patch_fn('app._health(uuid,jsonb)'::regprocedure, $o$'owner_steps', coalesce($o$,
  $n$'page_walk', (select jsonb_build_object('night', w.night, 'pages', w.pages, 'ms', round(w.ms_sum::numeric / greatest(w.pages, 1)), 'finished_at', w.finished_at,
      'faults', (select coalesce(jsonb_agg(jsonb_build_object('path', f.path, 'kind', f.kind, 'target', f.target, 'detail', f.detail, 'first_at', f.first_at) order by f.first_at desc, f.path), '[]') from (select * from pb.page_fault order by first_at desc, path limit 300) f))
    from pb.page_walk w order by w.night desc limit 1), 'owner_steps', coalesce($n$);

-- ---------------------------------------------------------------- 2. a call about the licence
create table pb.licence_call (
  id           uuid primary key default gen_random_uuid(),
  lead_id      uuid not null references pb.lead (id) on delete cascade,
  starts_at    timestamptz not null,
  ends_at      timestamptz not null check (ends_at > starts_at),
  tz           text not null default 'America/Toronto' check (length(tz) <= 64),
  status       text not null default 'planned' check (status in ('planned', 'cancelled')),
  cancelled_by text check (cancelled_by in ('guest', 'team')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- two calls never overlap, whoever writes them
  constraint licence_call_apart exclude using gist (tstzrange(starts_at, ends_at) with &&) where (status = 'planned')
);
create index licence_call_lead on pb.licence_call (lead_id, starts_at desc);
insert into app.audit_tables (table_name) values ('licence_call') on conflict do nothing;
create trigger audit_row after insert or update or delete on pb.licence_call for each row execute function app._audit_row();
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole, hint) values
  ('call_hours', '""', 'Hours a business can book a call about the licence, in Toronto time, such as Mon-Fri 10:00-12:00, Tue 14:00-16:30 (empty: no calls)', 'licensing', 'longtext', null, null, false, 'Write days and hours like Mon-Fri 10:00-12:00, Tue 14:00-16:30.'),
  ('call_link', '""', 'Where the call takes place: the link of your video room (empty: no calls)', 'licensing', 'url', null, null, false, null),
  ('call_minutes', '30', 'Minutes a call about the licence takes', 'licensing', 'number', 10, 120, true, null),
  ('call_notice_hours', '12', 'A call can be booked until this many hours before it starts', 'licensing', 'number', 1, 168, true, null);
select app._lock_tables();

-- "Mon-Fri 10:00-12:00, Tue 14:00-16:30" as one row for each day and window; anything else is refused
create function app._call_windows(p_text text) returns table (dow int, from_t time, to_t time)
language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v_part text; m text[]; v_days constant text[] := array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']; a int; b int;
begin
  foreach v_part in array regexp_split_to_array(lower(coalesce(p_text, '')), '[,\n]') loop
    continue when btrim(v_part, E' \t\r') = '';
    m := regexp_match(v_part, '^\s*(mon|tue|wed|thu|fri|sat|sun)(?:\s*-\s*(mon|tue|wed|thu|fri|sat|sun))?\s+((?:[01]?[0-9]|2[0-3]):[0-5][0-9])\s*-\s*((?:[01]?[0-9]|2[0-3]):[0-5][0-9])\s*$');
    if m is null or m[3]::time >= m[4]::time then raise exception 'Write days and hours like Mon-Fri 10:00-12:00, Tue 14:00-16:30.' using errcode = '22023'; end if;
    a := array_position(v_days, m[1]); b := coalesce(array_position(v_days, m[2]), a);
    if b < a then raise exception 'Write days and hours like Mon-Fri 10:00-12:00, Tue 14:00-16:30.' using errcode = '22023'; end if;
    return query select d, m[3]::time, m[4]::time from generate_series(a, b) d;
  end loop;
end $$;
select pg_temp.patch_fn('app._setting_check(pb.setting,jsonb)'::regprocedure, $o$    if s.key = 'social_tz' and$o$, $n$    if s.key = 'call_hours' then perform app._call_windows(t); end if;
    if s.key = 'social_tz' and$n$);

-- The free times of the next two weeks: inside the open hours, far enough ahead, and apart from every other call
create function app._call_free(p_now timestamptz default now(), p_except uuid default null) returns setof timestamptz
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with s as (select make_interval(mins => app._setting_num('call_minutes', 30)::int) as len, p_now + make_interval(hours => app._setting_num('call_notice_hours', 12)::int) as earliest)
  select distinct c.at from s, generate_series(0, 14) d cross join lateral (select (p_now at time zone 'America/Toronto')::date + d as day) y
    join app._call_windows(app._setting_text('call_hours')) w on w.dow = extract(isodow from y.day)::int
    cross join lateral (select g at time zone 'America/Toronto' as at from generate_series(y.day + w.from_t, y.day + w.to_t - s.len, s.len) g) c
   where app._setting_text('call_link') is not null and c.at >= s.earliest
     and not exists (select 1 from pb.licence_call k where k.status = 'planned' and k.id is distinct from p_except and tstzrange(k.starts_at, k.ends_at) && tstzrange(c.at, c.at + s.len))
   order by c.at $$;
create function app.call_slots(p_except uuid default null) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('on', app._setting_text('call_link') is not null and exists (select 1 from app._call_windows(app._setting_text('call_hours'))),
    'minutes', app._setting_num('call_minutes', 30)::int, 'slots', (select coalesce(jsonb_agg(x order by x), '[]') from app._call_free(now(), p_except) x)) $$;
-- one call as its emails and its private page need it
create function app._call_json(k pb.licence_call) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', k.id, 'lead_id', k.lead_id, 'at', k.starts_at, 'minutes', round(extract(epoch from k.ends_at - k.starts_at) / 60)::int, 'tz', k.tz, 'status', k.status, 'over', k.ends_at < now(),
    'name', l.name, 'to', l.email, 'link', app._setting_text('call_link')) from pb.lead l where l.id = k.lead_id $$;
create function app._call_when(p_at timestamptz) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$ select to_char(p_at at time zone 'America/Toronto', 'FMDay, FMMonth FMDD, FMHH12:MI am') || ', Toronto time' $$;
-- the team hears of a call, and the lead keeps its history
create function app._call_told(k pb.licence_call, p_title text, p_note text, p_key text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_who text := (select coalesce(l.name, l.email::text) from pb.lead l where l.id = k.lead_id);
begin
  perform app.lead_say(k.lead_id, p_note);
  if p_title is not null then
    perform app._alert('lead_call', 'normal', p_title || ': ' || v_who, app._call_when(k.starts_at), '/staff/leads/' || k.lead_id, 'lead_call:' || k.id || ':' || p_key);
    perform app._push_staff(app._alert_event('lead_call'), 'leads', p_title, app._call_when(k.starts_at), '/staff/leads/' || k.lead_id);
  end if;
  perform app._bump('leads');
end $$;
create function app._call_tz(p_tz text) returns text
language sql stable set search_path = pg_catalog, public, pg_temp as $$ select coalesce((select name from pg_timezone_names where name = left(p_tz, 64)), 'America/Toronto') $$;

-- the history and Activity name the form in plain words
select pg_temp.patch_fn('app.lead_form_name(text)'::regprocedure, $o$when 'licensing' then 'business form'$o$, $n$when 'licensing' then 'business form' when 'licensing_call' then 'call booking form' when 'chat' then 'website chat' when 'game' then 'prize game'$n$);
select pg_temp.patch_fn('app.lead_capture(jsonb)'::regprocedure, $o$coalesce(p ->> 'form', 'site') || ' form'$o$, $n$app.lead_form_name(p ->> 'form')$n$);
-- Book: the person is a lead like from every other form, with one call ahead at a time
create function app._call_book(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_at timestamptz; v_email citext := app._email_norm(p ->> 'email')::citext; v_lead jsonb; k pb.licence_call;
begin
  if not (app.call_slots() ->> 'on')::boolean then raise exception 'Calls cannot be booked right now. Send us a message and we find a time.' using errcode = '22023'; end if;
  if btrim(coalesce(p ->> 'name', '')) = '' then raise exception 'Enter your name.' using errcode = '22023'; end if;
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  begin v_at := (p ->> 'at')::timestamptz; exception when others then v_at := null; end;
  if v_at is null then raise exception 'Choose a day and a time.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('app.licence_call', 0));
  if not exists (select 1 from app._call_free() x where x = v_at) then raise exception 'That time was just taken. Choose another one.' using errcode = '22023'; end if;
  -- an address that has a call gets the email of that call again. The form says the same either way
  select c.* into k from pb.licence_call c join pb.lead l on l.id = c.lead_id where l.email = v_email and c.status = 'planned' and c.ends_at > now() order by c.starts_at limit 1;
  if k.id is not null then return app._call_json(k) || '{"again": true}'; end if;
  v_lead := app.lead_capture(p || jsonb_build_object('source', 'form', 'form', 'licensing_call'));
  insert into pb.licence_call (lead_id, starts_at, ends_at, tz) values ((v_lead ->> 'lead_id')::uuid, v_at, v_at + make_interval(mins => app._setting_num('call_minutes', 30)::int), app._call_tz(p ->> 'tz')) returning * into k;
  perform app._call_told(k, 'A call is booked', 'Booked a call for ' || app._call_when(v_at) || '.', 'new');
  return app._call_json(k) || jsonb_build_object('created', v_lead -> 'created');
end $$;
-- Every try counts, a refused one too: a refusal is an answer here, never an error that takes the count back. First the visitor: who is over that limit
-- uses up nothing of anybody else. One visitor has fewer tries a day than an email address has, so nobody closes another person's address alone.
-- Last, for the app, which has no bot check, all of its bookings together.
create function app.call_book(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_email text := coalesce(left(app._email_norm(p ->> 'email'), 254), ''); v_from text := coalesce(p ->> 'ip_key', v_email); v_ok boolean;
begin
  v_ok := app._rate('call:' || v_from, 5, interval '1 hour');
  if v_ok then v_ok := app._rate('callday:' || v_from, 6, interval '1 day'); end if;
  if v_ok then v_ok := app._rate('callto:' || v_email, 10, interval '1 day'); end if;
  if v_ok and (p ->> 'app') is not distinct from 'true' then v_ok := app._rate('callapp', 20, interval '1 hour'); end if;
  if not v_ok then return jsonb_build_object('refused', 'Too many tries. Wait a while, or send us a message.'); end if;
  -- a block of its own: a refusal must not undo the counts above
  begin return app._call_book(p); exception when invalid_parameter_value then return jsonb_build_object('refused', sqlerrm); end;
end $$;
-- The private page of a call. The server has checked the link.
create function app.call_get(p_id uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select app._call_json(k) from pb.licence_call k where k.id = p_id $$;
-- Move or cancel, by the guest (p_team false: only to a free time) or the team (any time ahead that is free of other calls)
create function app._call_change(p_id uuid, p_at timestamptz, p_cancel boolean, p_team boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.licence_call; v_by text := case when p_team then ' by the team' else ' by the guest' end; v_was text;
begin
  perform pg_advisory_xact_lock(hashtextextended('app.licence_call', 0));
  select * into k from pb.licence_call where id = p_id for update;
  if k.id is null then raise exception 'That call was not found.' using errcode = 'P0002'; end if;
  if k.status <> 'planned' then raise exception 'This call was cancelled.' using errcode = '22023'; end if;
  if k.starts_at <= now() then raise exception 'This call has started or is over.' using errcode = '22023'; end if;
  v_was := app._call_when(k.starts_at);
  if p_cancel then
    update pb.licence_call set status = 'cancelled', cancelled_by = case when p_team then 'team' else 'guest' end, updated_at = now() where id = k.id returning * into k;
    perform app._call_told(k, case when not p_team then 'A call was cancelled' end, 'The call on ' || v_was || ' was cancelled' || v_by || '.', 'off');
    return app._call_json(k);
  end if;
  if p_at is null then raise exception 'Choose a day and a time.' using errcode = '22023'; end if;
  if p_at = k.starts_at then return app._call_json(k) || '{"same": true}'; end if;
  if p_at <= now() then raise exception 'Choose a time that is still ahead.' using errcode = '22023'; end if;
  if not p_team and not exists (select 1 from app._call_free(now(), k.id) x where x = p_at) then raise exception 'That time was just taken. Choose another one.' using errcode = '22023'; end if;
  if exists (select 1 from pb.licence_call o where o.status = 'planned' and o.id <> k.id and tstzrange(o.starts_at, o.ends_at) && tstzrange(p_at, p_at + (k.ends_at - k.starts_at))) then
    raise exception 'Another call is at that time. Choose another one.' using errcode = '22023'; end if;
  update pb.licence_call set starts_at = p_at, ends_at = p_at + (ends_at - starts_at), updated_at = now() where id = k.id returning * into k;
  perform app._call_told(k, case when not p_team then 'A call was moved' end, 'The call on ' || v_was || ' was moved' || v_by || ' to ' || app._call_when(p_at) || '.', extract(epoch from p_at)::bigint::text);
  return app._call_json(k);
end $$;
create function app.call_change(p_id uuid, p_at text, p_cancel boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_at timestamptz;
begin
  if not app._rate('callmove:' || p_id, 10, interval '1 day') then raise exception 'Too many changes today. Answer our email and we find a time.' using errcode = '22023'; end if;
  begin v_at := p_at::timestamptz; exception when others then v_at := null; end;
  return app._call_change(p_id, v_at, coalesce(p_cancel, false), false);
end $$;
-- the team: the time is Toronto time, as for an interview
create function app._call_team(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_at timestamptz;
begin
  begin v_at := (nullif(p ->> 'at', '')::timestamp) at time zone 'America/Toronto'; exception when others then v_at := null; end;
  return app._call_change((p ->> 'id')::uuid, v_at, coalesce((p ->> 'cancel')::boolean, false), true);
end $$;
insert into app.door_entry (call, name, fn) values ('staff_do', 'licence_call', '_call_team');

-- Where the team sees it: the lead, the list of leads, Today
select pg_temp.patch_fn('app._lead_json(pb.lead)'::regprocedure, $o$'person_only', l.person_only)$o$, $n$'person_only', l.person_only, 'call_at', (select min(k.starts_at) from pb.licence_call k where k.lead_id = l.id and k.status = 'planned' and k.ends_at > now()))$n$);
select pg_temp.patch_fn('app._lead_get(uuid,jsonb)'::regprocedure, $o$'notes', coalesce($o$, $n$'calls', coalesce((select jsonb_agg(app._call_json(k) order by k.starts_at desc) from pb.licence_call k where k.lead_id = l.id), '[]'), 'notes', coalesce($n$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)'::regprocedure, $o$or (p ->> 'status' = 'hot'$o$, $n$or (p ->> 'status' = 'calls' and exists (select 1 from pb.licence_call k where k.lead_id = l.id and k.status = 'planned' and k.ends_at > now())) or (p ->> 'status' = 'hot'$n$);
select pg_temp.patch_fn('app._work_list(uuid,jsonb)'::regprocedure, $o$    union all select 'deposit', $o$, $n$    -- a call of today or tomorrow, until it is over
    union all select 'call', k.id::text, coalesce(l.name, l.email::text), 'Call about the licence, ' || round(extract(epoch from k.ends_at - k.starts_at) / 60)::int || ' minutes', k.created_at, k.starts_at, '/staff/leads/' || l.id, 'Open', false, false
      from pb.licence_call k join pb.lead l on l.id = k.lead_id where k.status = 'planned' and k.ends_at > now() and k.starts_at < ((now() at time zone 'America/Toronto')::date + 2)::timestamp at time zone 'America/Toronto'
    union all select 'deposit', $n$);
select pg_temp.patch_fn('app._lead_merge(uuid,jsonb)'::regprocedure, $o$  update pb.tg_chat set lead_id = k.id where lead_id = o.id;$o$, $n$  update pb.licence_call set lead_id = k.id where lead_id = o.id;
  update pb.tg_chat set lead_id = k.id where lead_id = o.id;$n$);
select pg_temp.patch_fn('app._lead_merge(uuid,jsonb)'::regprocedure, $o$'games', (select$o$, $n$'calls', (select jsonb_agg(id) from pb.licence_call where lead_id = o.id), 'games', (select$n$);
-- the day before. A call that was booked or moved in the last 12 hours was only just told; the server writes the words and the private link
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$  -- the daily team summary, once$o$, $n$  for r in select k.id, k.starts_at, app._call_json(k) as j from pb.licence_call k where k.status = 'planned' and k.starts_at > now() and k.starts_at < now() + interval '24 hours' and k.updated_at < now() - interval '12 hours' loop
    insert into pb.reminder (kind, key) values ('licence_call', r.id || ':' || extract(epoch from r.starts_at)::bigint) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'call_reminder', 'to', r.j ->> 'to', 'vars', r.j, 'dedupe', 'remind:call:' || r.id || ':' || extract(epoch from r.starts_at)::bigint); end if;
  end loop;
  -- the daily team summary, once$n$);

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('page_walk_due', '_page_walk_todos', 'page_walk_store', '_call_windows', '_call_free', 'call_slots', '_call_json', '_call_when', '_call_told', '_call_tz', '_call_book', '_page_walk_tell', 'call_book', 'call_get', '_call_change', 'call_change', '_call_team') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
grant execute on function app.page_walk_due(timestamptz), app.page_walk_store(jsonb), app.call_slots(uuid), app.call_book(jsonb), app.call_get(uuid), app.call_change(uuid, text, boolean) to service_role;

update app.schema_marker set version = 150, applied_at = now();
