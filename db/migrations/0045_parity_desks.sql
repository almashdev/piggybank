-- Unanswered, Live now, Reports and KPIs desks (REQ-068 parity). Read-only functions behind the staff door.
-- Staff see everything waiting for a person and who is on the site now; Admins also get reports and KPIs.

-- everything that waits for a person, oldest first
create function app._d_unanswered(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.since), '[]'::jsonb) from (
    select 'chat' as kind, c.id::text as ref, '/staff/chat' as href, coalesce(c.path, 'chat') as label, c.last_in_at as since,
           round(extract(epoch from now() - c.last_in_at) / 60)::int as waiting_min
      from pb.chat c where c.status = 'open' and c.last_in_at is not null and c.last_in_at > coalesce(c.last_out_at, '-infinity')
    union all
    select 'support', m.cardholder_id::text, '/staff/cardholders', 'Cardholder message', m.at,
           round(extract(epoch from now() - m.at) / 60)::int
      from pb.support_message m
     where m.direction = 'in' and not exists (select 1 from pb.support_message o where o.cardholder_id = m.cardholder_id and o.at > m.at)
    union all
    select 'lead', l.id::text, '/staff/leads', coalesce(l.name, l.telegram_username, 'New lead'), l.created_at,
           round(extract(epoch from now() - l.created_at) / 60)::int
      from pb.lead l where l.status = 'new' and l.owner_id is null and not l.is_test
  ) x;
$$;

-- who is on the site now and which chats are open
create function app._d_live(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'visitors', (select coalesce(jsonb_agg(jsonb_build_object('id', left(v.id, 6), 'path', v.last_path, 'device', v.device, 'views', v.views, 'last_seen_at', v.last_seen_at)
                   order by v.last_seen_at desc), '[]'::jsonb) from pb.visitor v where v.last_seen_at > now() - interval '5 minutes' and not v.is_test),
    'chats', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'path', c.path, 'ai', c.ai, 'last_in_at', c.last_in_at) order by c.last_in_at desc nulls last), '[]'::jsonb)
                from pb.chat c where c.status = 'open'));
$$;

-- Admin reports: the last 30 days, one row a day
create function app._d_reports(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'visitors', (select count(*) from pb.visitor v where v.first_seen_at::date = d.day and not v.is_test),
           'leads', (select count(*) from pb.lead l where l.created_at::date = d.day and not l.is_test),
           'cardholders', (select count(*) from pb.cardholder h where h.created_at::date = d.day and not h.is_test),
           'chats', (select count(*) from pb.chat c where c.created_at::date = d.day)) order by d.day desc), '[]'::jsonb)
    from (select generate_series((current_date - 29)::timestamp, current_date::timestamp, interval '1 day')::date as day) d;
$$;

-- Admin KPIs: the last 30 days
create function app._d_kpis(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'visitors', (select count(*) from pb.visitor where first_seen_at > now() - interval '30 days' and not is_test),
    'leads', (select count(*) from pb.lead where created_at > now() - interval '30 days' and not is_test),
    'hot_leads', (select count(*) from pb.lead where created_at > now() - interval '30 days' and not is_test and level = 'hot'),
    'won', (select count(*) from pb.lead where created_at > now() - interval '30 days' and not is_test and status = 'won'),
    'cardholders', (select count(*) from pb.cardholder where status = 'active' and not is_test),
    'new_cardholders', (select count(*) from pb.cardholder where created_at > now() - interval '30 days' and not is_test),
    'chats', (select count(*) from pb.chat where created_at > now() - interval '30 days'),
    'first_reply_min', (select round(avg(extract(epoch from m.at - c.created_at)) / 60)::int from pb.chat c
                          join lateral (select min(at) as at from pb.chat_message x where x.chat_id = c.id and x.sender = 'staff') m on m.at is not null
                         where c.created_at > now() - interval '30 days'));
$$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'unanswered', '_d_unanswered'), ('staff_read', 'live_now', '_d_live'),
  ('admin_read', 'reports', '_d_reports'), ('admin_read', 'kpis', '_d_kpis');

update app.schema_marker set version = 45, applied_at = now();
