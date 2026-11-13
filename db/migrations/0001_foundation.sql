-- 0001 foundation: schemas, applied migrations, schema marker, hash-chained audit log, rate limits, settings, the door.
-- ported from the platform hub 0001_foundation (audit chain, rate limits, table lock, server grants) and the kit's
-- platform.sql.tmpl (schema marker, live topics) and door.sql.tmpl (the door), cut to one standalone app.
-- Tables live in schema pb, functions in schema app. The server role service_role has no table
-- privileges anywhere (the app connects as a login role that is a member of it): it calls an asserted list of app.* functions (db/tests/02_security.sql pins the list).

create schema if not exists pb;
create schema if not exists app;
revoke all on schema pb from public;
revoke all on schema app from public;
grant usage on schema app to service_role;
-- nothing for the browser roles: no table, no function, no schema
revoke all on schema pb, app from anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema app revoke execute on functions from anon, authenticated;
alter default privileges in schema pb revoke all on tables from public;

create table app.schema_migrations (
  number     int primary key,
  name       text not null,
  sha256     text not null,
  applied_at timestamptz not null default now(),
  applied_by text not null default current_user
);
create table app.schema_marker (
  id         boolean primary key default true check (id),
  version    integer not null,
  applied_at timestamptz not null default now()
);
insert into app.schema_marker (version) values (1);

-- ------------------------------------------------------------------------------------------------ audit
create table pb.audit_log (
  id bigserial primary key, at timestamptz not null default now(),
  actor_staff uuid, sid uuid,
  action text not null,
  target_kind text, target_id text, ip_hash text,
  detail jsonb not null default '{}',
  prev_hash text not null, hash text not null
);
create index audit_log_actor on pb.audit_log (actor_staff, at desc);
create index audit_log_at on pb.audit_log (at desc);

create function app._audit_frozen() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  raise exception 'The audit log is append only.' using errcode = '42501';
end $$;
create trigger audit_log_frozen before update or delete on pb.audit_log for each row execute function app._audit_frozen();
create trigger audit_log_no_truncate before truncate on pb.audit_log for each statement execute function app._audit_frozen();

create function app._audit_canon(r pb.audit_log) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'id', r.id, 'at', to_char(r.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'actor_staff', r.actor_staff, 'sid', r.sid, 'action', r.action,
    'target_kind', r.target_kind, 'target_id', r.target_id, 'ip_hash', r.ip_hash, 'detail', r.detail)::text
$$;

-- The one writer. hash = sha256(prev_hash || canonical row); a transaction lock keeps the chain linear.
create function app._audit_write(p_action text, p_target_kind text default null, p_target_id text default null,
                                 p_detail jsonb default '{}', p_ip_hash text default null)
returns bigint language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  r pb.audit_log;
begin
  perform pg_advisory_xact_lock(7710001);
  r.id := nextval(pg_get_serial_sequence('pb.audit_log', 'id'));
  r.at := clock_timestamp();
  r.actor_staff := nullif(current_setting('app.actor', true), '')::uuid;
  r.sid := nullif(current_setting('app.sid', true), '')::uuid;
  r.action := p_action; r.target_kind := p_target_kind; r.target_id := p_target_id;
  r.ip_hash := p_ip_hash; r.detail := coalesce(p_detail, '{}');
  r.prev_hash := coalesce((select a.hash from pb.audit_log a order by a.id desc limit 1), 'genesis');
  r.hash := encode(public.digest(r.prev_hash || app._audit_canon(r), 'sha256'), 'hex');
  insert into pb.audit_log select r.*;
  return r.id;
end $$;

create function app.audit_chain_ok() returns boolean language plpgsql stable security definer
set search_path = pg_catalog, public, pg_temp as $$
declare
  r pb.audit_log; v_prev text := 'genesis';
begin
  for r in select * from pb.audit_log order by id loop
    if r.prev_hash <> v_prev then return false; end if;
    if r.hash <> encode(public.digest(r.prev_hash || app._audit_canon(r), 'sha256'), 'hex') then return false; end if;
    v_prev := r.hash;
  end loop;
  return true;
end $$;

create function app._act(p_staff uuid, p_sid uuid default null) returns void language sql set search_path = pg_catalog, public, pg_temp as $$
  select set_config('app.actor', coalesce(p_staff::text, ''), true), set_config('app.sid', coalesce(p_sid::text, ''), true);
$$;

-- Row trigger for sensitive tables: before and after with secrets removed.
create function app._audit_row() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_secret text[] := array['password_hash', 'totp_secret_enc', 'code_hash', 'totp_last_step'];
  v_noise text[] := array['last_seen_at'];
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - v_secret end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - v_secret end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - v_noise) = (to_jsonb(new) - v_noise) then return null; end if;
  perform app._audit_write('row_' || lower(tg_op), tg_table_name,
                           coalesce(v_row ->> 'id', v_row ->> 'key', v_row ->> 'code', v_row ->> 'slug'),
                           jsonb_strip_nulls(jsonb_build_object('before', v_old, 'after', v_new)));
  return null;
end $$;

-- Only the tables named here carry the row trigger (settings, staff, anything an Admin edits). High-volume tables
-- (signals, messages, outbox) are audited by their functions instead. db/tests/02_security.sql asserts the list.
create table app.audit_tables (table_name text primary key);
create function app.attach_audit() returns void language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'pb' and c.relkind = 'r' and c.relname in (select table_name from app.audit_tables)
       and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'audit_row')
  loop
    execute format('create trigger audit_row after insert or update or delete on pb.%I for each row execute function app._audit_row()', t.relname);
  end loop;
end $$;

-- RLS on with no policy for any role: only the owner (through functions) reads and writes.
create function app._lock_tables() returns void language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  t record;
begin
  for t in select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname in ('pb', 'app') and c.relkind = 'r' and not c.relrowsecurity loop
    execute format('alter table %I.%I enable row level security', t.nspname, t.relname);
  end loop;
end $$;

-- Server-callable functions: every app function whose name does not start with "_".
create function app._grant_server() returns void language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname not like '\_%' and p.prokind = 'f'
              and p.proname not in ('attach_audit') and p.prorettype <> 'trigger'::regtype loop
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- ------------------------------------------------------------------------------------------------ rate limits
create table app.rate_limit_hits (key text not null, window_start timestamptz not null, hits int not null default 1,
  primary key (key, window_start));
create index rate_limit_hits_age on app.rate_limit_hits (window_start);

-- Counts this hit in a fixed window; true while within the limit. Keys carry hashes, never an address.
create function app._rate(p_key text, p_limit int, p_window interval) returns boolean language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_w double precision := extract(epoch from p_window);
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / v_w) * v_w);
  v_hits int;
begin
  insert into app.rate_limit_hits as h (key, window_start) values (p_key, v_start)
  on conflict (key, window_start) do update set hits = h.hits + 1
  returning hits into v_hits;
  return v_hits <= p_limit;
end $$;
-- The server's own limiter for routes with no database rule of their own (text window, for example '1 minute').
create function app.rate_check(p_key text, p_limit int, p_window text) returns boolean language sql
security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._rate('srv:' || left(p_key, 200), least(greatest(p_limit, 1), 100000), p_window::interval);
$$;

create function app.db_schema() returns int language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select version from app.schema_marker;
$$;

-- ------------------------------------------------------------------------------------------------ settings
-- Everything an Admin may change (wording, limits, switches) is a row here, never a constant in code.
create table pb.setting (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,62}$'),
  value      jsonb not null,
  label      text not null,
  grp        text not null default 'general',
  kind       text not null default 'text' check (kind in ('text', 'longtext', 'number', 'switch', 'url', 'list')),
  is_public  boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into app.audit_tables values ('setting');

create function app._setting(p_key text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select value from pb.setting where key = p_key;
$$;
create function app._setting_text(p_key text, p_default text default null) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(nullif((select value #>> '{}' from pb.setting where key = p_key), ''), p_default);
$$;
create function app._setting_on(p_key text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select value = 'true'::jsonb from pb.setting where key = p_key), false);
$$;
create function app._setting_num(p_key text, p_default numeric) returns numeric language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select (value #>> '{}')::numeric from pb.setting where key = p_key and jsonb_typeof(value) = 'number'), p_default);
$$;
-- What the public site may read: only rows marked public.
create function app.public_settings() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from pb.setting where is_public;
$$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('brand_name', '"PiggyBank"', 'Brand name', 'brand', 'text', true),
  ('telegram_bot', '""', 'Telegram bot username (without @)', 'telegram', 'text', true),
  ('support_email', '""', 'Support email shown on the site', 'brand', 'text', true),
  ('legal_entity', '""', 'Legal name shown in the footer and emails', 'brand', 'text', true),
  ('postal_address', '""', 'Postal address for email footers', 'brand', 'text', true),
  ('support_hours_from', '540', 'Support opens (minutes after midnight, UTC)', 'support', 'number', false),
  ('support_hours_until', '1260', 'Support closes (minutes after midnight, UTC)', 'support', 'number', false),
  ('support_auto_reply', '"Thanks for your message. Our team is offline right now and will reply when support opens."', 'Auto reply outside support hours', 'support', 'longtext', false),
  ('bot_welcome', '"Welcome to PiggyBank. Tell us what you need and a person will reply here."', 'Bot reply to /start', 'telegram', 'longtext', false),
  ('lead_unassigned_minutes', '10', 'Alert when a new lead is unclaimed after (minutes)', 'leads', 'number', false),
  ('search_scope', '"core"', 'Search scope (core or full)', 'search', 'text', false),
  ('site_closed_to_search', 'false', 'Close the whole site to search engines (staging)', 'search', 'switch', false);

-- ------------------------------------------------------------------------------------------------ live topics
create table app.live_topic (topic text primary key, version bigint not null default 0, bumped_at timestamptz not null default now());
create function app._bump(variadic p_topics text[]) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into app.live_topic as t (topic, version) select distinct x, 1 from unnest(p_topics) x
  on conflict (topic) do update set version = t.version + 1, bumped_at = now();
$$;

-- ------------------------------------------------------------------------------------------------ the door registry
-- One entry for staff. A call is dispatched only when (call, name) is a row here; the function name comes from the row,
-- never from the request. Handlers share one signature: (p_staff uuid, p jsonb) returns jsonb. Tiers:
--   staff_*  every active staff member; admin_*  admin and super_admin; super_*  super_admin only.
create table app.door_entry (
  call text not null check (call in ('staff_read', 'staff_do', 'admin_read', 'admin_do', 'super_read', 'super_do')),
  name text not null check (name ~ '^[a-z][a-z0-9_]{1,62}$'),
  fn   text not null check (fn ~ '^_[a-z][a-z0-9_]{1,62}$'),
  primary key (call, name)
);

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 1, applied_at = now();
