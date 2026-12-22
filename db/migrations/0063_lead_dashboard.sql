-- 0063 REQ-112: one leads dashboard for every way a person reaches the business (leads, requests, wins, money, discount games; today, 7, 30,
-- 90 days and all time).
-- Kit 0.47.0 sql/lead-dashboard.sql.tmpl. Tests: db/tests, the lead dashboard file.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- The lead an account came from: the same Telegram person or the same email, in the 60 days before it was opened.
create function app._dash_lead(h pb.cardholder) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.id::text from pb.lead d where d.status <> 'spam' and not d.is_test and d.created_at <= h.created_at and d.created_at > h.created_at - interval '60 days'
     and (d.telegram_user_id = h.telegram_user_id or lower(d.email) = lower(h.email)) order by d.created_at desc limit 1 $$;
revoke all on function app._dash_lead(pb.cardholder) from public, anon, authenticated, service_role;

-- What this business counts: a lead, a win and a game play. The kit function reads the three.
create function app._dash_leads(p_from timestamptz) returns table (id text, at timestamptz, label text, followed boolean, email text, phone text)
language sql stable security definer set search_path = app, pg_temp as $$
  select d.id::text, d.created_at, case d.source when 'telegram' then 'Telegram bot' when 'game' then 'Discount games' when 'staff' then 'Added by staff' else coalesce(upper(left(btrim(d.form), 1)) || replace(substr(btrim(d.form), 2), '_', ' '), 'Website') end,
         d.claimed_at is not null or d.status not in ('new', 'spam'), d.email, null
    from pb.lead d where d.created_at >= p_from and d.status <> 'spam' and not d.is_test
  union all
  -- an account opened by someone who was no lead before
  select 'h:' || h.id, h.created_at, 'Site sign-ups', true, null, null
    from pb.cardholder h where h.created_at >= p_from and not h.is_test and app._dash_lead(h) is null $$;
create function app._dash_wins(p_from timestamptz) returns table (at timestamptz, lead_id text, email text, phone text, booked boolean, revenue_cents bigint, discount_cents bigint)
language sql stable security definer set search_path = app, pg_temp as $$
  select h.created_at, coalesce(app._dash_lead(h), 'h:' || h.id), null::text, null::text,
         exists (select 1 from pb.card c where c.cardholder_id = h.id and c.status <> 'pending_issue'),
         coalesce((select round(sum(i.total) * 100) from pb.invoice i where i.cardholder_id = h.id), 0)::bigint,
         coalesce((select round(sum(i.discount) * 100) from pb.invoice i where i.cardholder_id = h.id), 0)::bigint
    from pb.cardholder h where h.created_at >= p_from and not h.is_test $$;
create function app._dash_plays(p_from timestamptz) returns table (at timestamptz, game text, prize text, claimed boolean, lead_id text)
language sql stable security definer set search_path = app, pg_temp as $$
  select g.at, 'wheel'::text, z.label, g.redeemed_at is not null, g.lead_id::text from pb.game_play g left join pb.game_prize z on z.id = g.prize_id where g.at >= p_from $$;
revoke all on function app._dash_leads(timestamptz), app._dash_wins(timestamptz), app._dash_plays(timestamptz) from public, anon, authenticated, service_role;

-- The leads dashboard (REQ-112, reference platform REQ-1249 and 1254): one read for every way a person reaches the business, by
-- the hour today and by the day for 7, 30 and 90 days, by the month for all time. The kit function does the counting; the brand
-- first creates the three functions it reads, each from its own tables:
--   app._dash_leads(p_from)  one row per lead (spam and merged ones left out): id, at, label (the source in words), followed (a
--                           person took it up), email, phone
--   app._dash_wins(p_from)   one row per order, booking or sale: at (when it was asked for), lead_id (when it is known), email,
--                           phone, booked (won and not cancelled), revenue_cents, discount_cents
--   app._dash_plays(p_from)  one row per game play: at, game, prize, claimed, lead_id
-- A win belongs to the lead it names, else to the latest lead with the same email or phone in the 60 days before it: one lead per
-- win, so a person with two leads is not counted twice. Each lead counts once, with its best win.
create function app._lead_dashboard_read(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare
  v_range text := case when p ->> 'range' in ('today', '7', '30', '90', 'all') then p ->> 'range' else '30' end;
  v_tz constant text := 'America/Toronto';
  v_today date := (now() at time zone v_tz)::date;
  v_from timestamptz := case v_range when 'today' then v_today::timestamp at time zone v_tz when 'all' then '2000-01-01'::timestamptz
                                     else (v_today - (v_range::integer - 1))::timestamp at time zone v_tz end;
  v_unit text := case v_range when 'today' then 'hour' when 'all' then 'month' else 'day' end;
  v jsonb;
begin
  with
  people as materialized (select l.id, l.at, l.label, l.followed, nullif(lower(btrim(l.email)), '') as email, nullif(right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10), '') as phone from app._dash_leads(v_from) l),
  wins as materialized (select row_number() over () as n, w.at, w.lead_id, nullif(lower(btrim(w.email)), '') as email, nullif(right(regexp_replace(coalesce(w.phone, ''), '\D', '', 'g'), 10), '') as phone, w.booked, w.revenue_cents, w.discount_cents from app._dash_wins(v_from) w),
  cand as (
    select p.id, p.at as lead_at, w.* from people p join wins w on w.lead_id = p.id
    union all select p.id, p.at, w.* from people p join wins w on w.lead_id is null and w.email = p.email and w.at >= p.at and w.at < p.at + interval '60 days'
    union all select p.id, p.at, w.* from people p join wins w on w.lead_id is null and w.phone = p.phone and w.at >= p.at and w.at < p.at + interval '60 days'),
  one as (select distinct on (c.n) c.* from cand c order by c.n, c.lead_at desc, c.id),
  best as (select distinct on (c.id) c.id, c.booked, c.revenue_cents, c.discount_cents from one c order by c.id, c.booked desc, c.at),
  plays as materialized (select * from app._dash_plays(v_from)),
  ev as (
    select 'Discount games'::text as label, pl.at, 1 as seen, 0 as captured, 0 as followed, 0 as requested, 0 as booked, 0::bigint as revenue, 0::bigint as discount from plays pl
    union all
    select pe.label, pe.at, 0, 1, pe.followed::int, (b.id is not null)::int, coalesce(b.booked, false)::int, case when b.booked then coalesce(b.revenue_cents, 0) else 0 end, case when b.booked then coalesce(b.discount_cents, 0) else 0 end
      from people pe left join best b on b.id = pe.id),
  src as (select label, sum(seen)::int as seen, sum(captured)::int as captured, sum(followed)::int as followed, sum(requested)::int as requested, sum(booked)::int as booked, sum(revenue)::bigint as revenue_cents, sum(discount)::bigint as discount_cents from ev group by label),
  buckets as (select gs as b from generate_series(date_trunc(v_unit, (case when v_range = 'all' then coalesce((select min(at) from ev), now()) else v_from end) at time zone v_tz), date_trunc(v_unit, now() at time zone v_tz), ('1 ' || v_unit)::interval) gs),
  ser as (select bk.b, coalesce(sum(e.seen), 0)::int as seen, coalesce(sum(e.captured), 0)::int as captured, coalesce(sum(e.requested), 0)::int as requested, coalesce(sum(e.booked), 0)::int as booked
            from buckets bk left join ev e on date_trunc(v_unit, e.at at time zone v_tz) = bk.b group by bk.b)
  select jsonb_build_object('range', v_range, 'unit', v_unit,
    'sources', coalesce((select jsonb_agg(to_jsonb(s) order by s.captured desc, s.label) from src s), '[]'::jsonb),
    'totals', (select jsonb_build_object('seen', coalesce(sum(seen), 0), 'captured', coalesce(sum(captured), 0), 'followed', coalesce(sum(followed), 0), 'requested', coalesce(sum(requested), 0), 'booked', coalesce(sum(booked), 0),
                 'revenue_cents', coalesce(sum(revenue_cents), 0), 'discount_cents', coalesce(sum(discount_cents), 0)) from src),
    'series', coalesce((select jsonb_agg(jsonb_build_object('at', to_char(b, 'YYYY-MM-DD"T"HH24:MI'), 'seen', seen, 'captured', captured, 'requested', requested, 'booked', booked) order by b) from ser), '[]'::jsonb),
    'games', jsonb_build_object('plays', (select count(*) from plays), 'claims', (select count(*) from plays where claimed),
      'by_game', coalesce((select jsonb_agg(to_jsonb(g) order by g.plays desc, g.game) from (select pl.game, count(*)::int as plays, (count(*) filter (where pl.claimed))::int as claims, (count(*) filter (where b.booked))::int as booked
                   from plays pl left join best b on b.id = pl.lead_id group by pl.game) g), '[]'::jsonb),
      'by_prize', coalesce((select jsonb_agg(to_jsonb(g) order by g.claims desc, g.prize) from (select pl.prize, count(*)::int as plays, (count(*) filter (where pl.claimed))::int as claims, (count(*) filter (where b.booked))::int as booked
                   from plays pl left join best b on b.id = pl.lead_id where pl.prize is not null group by pl.prize) g), '[]'::jsonb)))
    into v;
  return v;
end $$;
revoke all on function app._lead_dashboard_read(jsonb) from public, anon, authenticated;
revoke all on function app._lead_dashboard_read(jsonb) from service_role; -- read through the door only

create function app._lead_dashboard(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  -- it shows money, which only administrators read here
  if coalesce(current_setting('app.staff_role', true), '') not in ('admin', 'super_admin') then raise exception 'This is for administrators.' using errcode = '42501'; end if;
  return app._lead_dashboard_read(p);
end $$;
revoke all on function app._lead_dashboard(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('staff_read', 'lead_dashboard', '_lead_dashboard');

update app.schema_marker set version = 63, applied_at = now();
