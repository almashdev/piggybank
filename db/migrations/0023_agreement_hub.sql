-- 0023 staff agreement before the academy, and the read-only summary the Almash hub reads for its PiggyBank business card.
-- ported in shape from carmacars R48 (staff agreement: NDA and non-solicit for everyone, non-compete for contractors only,
-- signed before the academy opens). The agreement text itself lives in src/content/staff-agreement.ts and carries a version.

alter table pb.staff add column engagement text not null default 'contractor' check (engagement in ('employee', 'contractor'));
create table pb.staff_agreement (
  id         bigint generated always as identity primary key,
  staff_id   uuid not null references pb.staff on delete cascade,
  version    text not null check (length(version) between 1 and 40),
  engagement text not null check (engagement in ('employee', 'contractor')),
  typed_name text not null check (length(typed_name) between 2 and 120),
  signed_at  timestamptz not null default now(),
  ip_hash    text,
  unique (staff_id, version)
);
insert into app.audit_tables values ('staff_agreement');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('staff_agreement_version', '"2026-11"', 'Staff agreement version (changing it asks every team member to sign again before the academy)', 'team', 'text', false),
  ('staff_agreement_required', 'true', 'Team members must sign the staff agreement before the academy opens', 'team', 'switch', false)
on conflict (key) do nothing;

create function app._agreement_state(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('version', app._setting_text('staff_agreement_version', '1'), 'required', app._setting_on('staff_agreement_required'), 'engagement', s.engagement,
    'signed', exists (select 1 from pb.staff_agreement a where a.staff_id = s.id and a.version = app._setting_text('staff_agreement_version', '1')),
    'signed_at', (select max(a.signed_at) from pb.staff_agreement a where a.staff_id = s.id and a.version = app._setting_text('staff_agreement_version', '1')))
  from pb.staff s where s.id = p_staff;
$$;
create function app._agreement_sign(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff; v_name text := btrim(coalesce(p ->> 'typed_name', ''));
begin
  select * into s from pb.staff where id = p_staff;
  if length(v_name) < 2 then raise exception 'Type your full name to sign.' using errcode = '22023'; end if;
  if lower(v_name) <> lower(s.name) then raise exception 'Type your name exactly as it is on your account: %.', s.name using errcode = '22023'; end if;
  if coalesce(p ->> 'agree', '') <> 'true' then raise exception 'Tick the box to confirm you read and agree.' using errcode = '22023'; end if;
  insert into pb.staff_agreement (staff_id, version, engagement, typed_name, ip_hash) values (s.id, app._setting_text('staff_agreement_version', '1'), s.engagement, v_name, nullif(p ->> 'ip_hash', ''))
  on conflict (staff_id, version) do nothing;
  return jsonb_build_object('ok', true);
end $$;
create function app._agreement_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', s.name, 'role', s.role, 'engagement', s.engagement, 'signed_at', a.signed_at, 'version', app._setting_text('staff_agreement_version', '1')) order by s.name), '[]')
    from pb.staff s left join pb.staff_agreement a on a.staff_id = s.id and a.version = app._setting_text('staff_agreement_version', '1') where s.status in ('active', 'invited');
$$;
create function app._staff_engagement_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'engagement', '') not in ('employee', 'contractor') then raise exception 'Choose employee or contractor.' using errcode = '22023'; end if;
  update pb.staff set engagement = p ->> 'engagement' where id = (p ->> 'id')::uuid;
  if not found then raise exception 'That team member does not exist.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'agreement', '_agreement_state'), ('staff_do', 'agreement_sign', '_agreement_sign'),
  ('admin_read', 'agreements', '_agreement_list'), ('super_do', 'staff_engagement_set', '_staff_engagement_set');

-- The Almash hub's business card for PiggyBank: counts and money in the books, nothing personal. The hub's read-only key
-- is checked by the route (internal/v1/summary) in constant time; this function only returns numbers.
create function app.hub_summary() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('brand', 'piggybank', 'as_of', now(), 'schema', (select version from app.schema_marker),
    'cardholders', (select count(*) from pb.cardholder where status = 'active' and not is_test),
    'leads_30d', (select count(*) from pb.lead where created_at > now() - interval '30 days'),
    'orders_paid_30d', (select count(*) from pb.concierge_request where status = 'paid' and paid_at > now() - interval '30 days'),
    'orders_open', (select count(*) from pb.concierge_request where status in ('requested', 'quoted')),
    'commissions_owed', (select coalesce(sum(amount), 0) from pb.referral_commission where status = 'owed'),
    'revenue_cents_30d', (select coalesce(sum(l.credit_cents - l.debit_cents), 0) from app.journal_line l join app.journal j on j.id = l.journal_id join app.ledger_account a on a.code = l.account_code
                           where a.type = 'revenue' and j.posted_on > ((now() at time zone 'America/Toronto')::date - 30)),
    'todos_open', (select count(*) from pb.todo where done_at is null),
    'unanswered_chats', (select count(*) from pb.tg_chat where status = 'open' and last_in_at is not null and (last_out_at is null or last_out_at < last_in_at)),
    'health_ok', coalesce((select ok from pb.job_run where job = 'health' order by at desc limit 1), true));
$$;

-- phone alert tokens from the native app (APNs on iPhone, FCM on Android). Collected from day one; sending waits for the keys.
create table pb.native_push (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade,
  token text not null unique check (length(token) between 20 and 400 and token !~ '\s'), platform text not null check (platform in ('ios', 'android')),
  device text check (length(device) <= 80), created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), gone_at timestamptz
);
create index native_push_holder on pb.native_push (cardholder_id);
create function app.ch_native_push_put(p_sid uuid, p_token text, p_platform text, p_device text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  insert into pb.native_push (cardholder_id, token, platform, device) values (c.id, p_token, p_platform, left(p_device, 80))
  on conflict (token) do update set cardholder_id = c.id, last_seen_at = now(), gone_at = null, platform = excluded.platform, device = excluded.device;
  return true;
end $$;
create function app.ch_native_push_remove(p_sid uuid, p_token text default null) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); n int;
begin
  update pb.native_push set gone_at = now() where cardholder_id = c.id and gone_at is null and (p_token is null or token = p_token);
  get diagnostics n = row_count;
  return n;
end $$;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 23, applied_at = now();
