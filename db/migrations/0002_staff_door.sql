-- 0002 staff, sessions, second factor and the door.
-- ported from the platform hub 0002_staff and 0003_sessions_sso (sign-in, lockout, TOTP, recovery codes), without
-- memberships or SSO: this app is standalone and staff sign in here. Roles: super_admin, admin, support.
-- Passwords (scrypt) and TOTP codes are checked in the Node server; the database decides every other rule.

create table pb.staff (
  id              uuid primary key default gen_random_uuid(),
  email           citext not null unique check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  name            text not null check (length(name) between 1 and 120),
  role            text not null default 'support' check (role in ('super_admin', 'admin', 'support')),
  password_hash   text not null,
  status          text not null default 'invited' check (status in ('invited', 'active', 'suspended', 'ended')),
  totp_secret_enc text,
  totp_confirmed_at timestamptz,
  totp_last_step  bigint,
  failed_count    int not null default 0,
  locked_until    timestamptz,
  password_set_at timestamptz,
  created_at      timestamptz not null default now(),
  ended_at        timestamptz
);
create table pb.staff_recovery_code (
  staff_id uuid not null references pb.staff on delete cascade,
  code_hash text not null, used_at timestamptz, primary key (staff_id, code_hash)
);
create table pb.session (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references pb.staff,
  aal         text not null check (aal in ('aal1', 'aal2')),
  second_factor_at timestamptz,
  created_at  timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at  timestamptz not null,
  ip_hash     text, user_agent text check (length(user_agent) <= 300),
  revoked_at  timestamptz, revoke_reason text
);
create index session_staff on pb.session (staff_id) where revoked_at is null;
insert into app.audit_tables values ('staff');

-- A live session: not revoked, not past 12 hours, not idle 30 minutes, staff not suspended or ended.
create function app._session_live(p_sid uuid) returns pb.session language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session;
begin
  select x.* into s from pb.session x join pb.staff st on st.id = x.staff_id
   where x.id = p_sid and x.revoked_at is null and x.expires_at > now() and st.status in ('invited', 'active');
  if not found then return null; end if;
  if s.last_seen_at < now() - interval '30 minutes' then
    update pb.session set revoked_at = now(), revoke_reason = 'idle' where id = p_sid;
    return null;
  end if;
  return s;
end $$;

-- The first account, once: only while no staff exists (scripts/bootstrap-owner.mjs).
create function app.bootstrap_owner(p_email citext, p_name text, p_password_hash text) returns uuid language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if exists (select 1 from pb.staff) then raise exception 'Staff already exist. Invite from the Staff page.' using errcode = '42501'; end if;
  insert into pb.staff (email, name, role, password_hash, status, password_set_at)
  values (p_email, p_name, 'super_admin', p_password_hash, 'invited', now()) returning id into v;
  perform app._audit_write('staff_invite', 'staff', v::text, jsonb_build_object('role', 'super_admin', 'bootstrap', true));
  return v;
end $$;

-- Sign-in step 1: the stored hash. 20 attempts an hour per address. An unknown email returns no hash.
create function app.signin_start(p_email citext, p_ip_hash text) returns jsonb language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff;
begin
  if not app._rate('signin-ip:' || coalesce(p_ip_hash, '-'), 20, interval '1 hour') then
    return jsonb_build_object('error', 'rate_limited');
  end if;
  select * into s from pb.staff where email = p_email;
  if not found then return jsonb_build_object('staff_id', null); end if;
  return jsonb_build_object('staff_id', s.id, 'password_hash', s.password_hash);
end $$;

-- Sign-in step 2: the result of the password check. 5 wrong in 15 minutes locks for 15 minutes.
create function app.signin_finish(p_staff uuid, p_ok boolean, p_ip_hash text, p_user_agent text) returns jsonb language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff; v_sid uuid;
begin
  select * into s from pb.staff where id = p_staff for update;
  if not found then return jsonb_build_object('ok', false); end if;
  perform app._act(p_staff);
  if s.locked_until > now() then
    perform app._audit_write('sign_in_failed', 'staff', p_staff::text, jsonb_build_object('reason', 'locked'), p_ip_hash);
    return jsonb_build_object('ok', false, 'locked', true);
  end if;
  if not coalesce(p_ok, false) or s.status not in ('invited', 'active') then
    update pb.staff set failed_count = failed_count + 1 where id = p_staff;
    if not app._rate('pwfail:' || p_staff, 4, interval '15 minutes') then
      update pb.staff set locked_until = now() + interval '15 minutes' where id = p_staff;
    end if;
    perform app._audit_write('sign_in_failed', 'staff', p_staff::text,
                             jsonb_build_object('reason', case when p_ok then 'status_' || s.status else 'password' end), p_ip_hash);
    return jsonb_build_object('ok', false);
  end if;
  update pb.staff set failed_count = 0, locked_until = null where id = p_staff;
  insert into pb.session (staff_id, aal, expires_at, ip_hash, user_agent)
  values (p_staff, 'aal1', now() + interval '12 hours', p_ip_hash, left(p_user_agent, 300)) returning id into v_sid;
  perform app._act(p_staff, v_sid);
  perform app._audit_write('sign_in', 'session', v_sid::text, jsonb_build_object('aal', 'aal1'), p_ip_hash);
  return jsonb_build_object('ok', true, 'sid', v_sid, 'enrolled', s.totp_confirmed_at is not null);
end $$;

-- The session for a request (touched at most once a minute). Null when it is not live.
create function app.session_get(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session; st pb.staff;
begin
  s := app._session_live(p_sid);
  if s.id is null then return null; end if;
  select * into st from pb.staff where id = s.staff_id;
  if s.last_seen_at < now() - interval '1 minute' then update pb.session set last_seen_at = now() where id = p_sid; end if;
  return jsonb_build_object('sid', s.id, 'staff_id', st.id, 'email', st.email, 'name', st.name, 'role', st.role,
    'aal', s.aal, 'enrolled', st.totp_confirmed_at is not null, 'expires_at', s.expires_at);
end $$;

create function app.totp_enrol_secret(p_sid uuid, p_secret_enc text) returns boolean language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session;
begin
  s := app._session_live(p_sid);
  if s.id is null then return false; end if;
  update pb.staff set totp_secret_enc = p_secret_enc, totp_last_step = null where id = s.staff_id and totp_confirmed_at is null;
  return found;
end $$;

create function app.totp_material(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session; st pb.staff;
begin
  s := app._session_live(p_sid);
  if s.id is null then return null; end if;
  select * into st from pb.staff where id = s.staff_id;
  return jsonb_build_object('secret_enc', st.totp_secret_enc, 'last_step', st.totp_last_step,
                            'enrolled', st.totp_confirmed_at is not null);
end $$;

-- A right code at time step p_step. A step at or before the last accepted one is a reuse and refused. On enrolment
-- the ten recovery code hashes are stored and an invited account becomes active.
create function app.totp_pass(p_sid uuid, p_step bigint, p_recovery_hashes text[] default null) returns jsonb language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session; st pb.staff;
begin
  s := app._session_live(p_sid);
  if s.id is null then return jsonb_build_object('ok', false, 'error', 'no_session'); end if;
  select * into st from pb.staff where id = s.staff_id for update;
  perform app._act(st.id, p_sid);
  if st.totp_secret_enc is null then return jsonb_build_object('ok', false, 'error', 'no_secret'); end if;
  if st.totp_last_step is not null and p_step <= st.totp_last_step then
    perform app._audit_write('second_factor_failed', 'session', p_sid::text, jsonb_build_object('reason', 'reused'));
    return jsonb_build_object('ok', false, 'error', 'reused');
  end if;
  if st.totp_confirmed_at is null then
    if coalesce(array_length(p_recovery_hashes, 1), 0) <> 10 then
      return jsonb_build_object('ok', false, 'error', 'recovery_codes_needed');
    end if;
    delete from pb.staff_recovery_code where staff_id = st.id;
    insert into pb.staff_recovery_code (staff_id, code_hash) select st.id, h from unnest(p_recovery_hashes) h;
    update pb.staff set totp_confirmed_at = now(), status = case when status = 'invited' then 'active' else status end where id = st.id;
    perform app._audit_write('second_factor_enrol', 'staff', st.id::text, '{}');
  end if;
  update pb.staff set totp_last_step = p_step where id = st.id;
  update pb.session set aal = 'aal2', second_factor_at = now(), last_seen_at = now() where id = p_sid;
  perform app._audit_write('second_factor_pass', 'session', p_sid::text, '{}');
  return jsonb_build_object('ok', true);
end $$;

-- A wrong code: 5 per session, then the session ends.
create function app.totp_fail(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session; v_ended boolean := false;
begin
  s := app._session_live(p_sid);
  if s.id is null then return jsonb_build_object('ended', true); end if;
  perform app._act(s.staff_id, p_sid);
  if not app._rate('totp:' || p_sid, 4, interval '12 hours') then
    update pb.session set revoked_at = now(), revoke_reason = 'second_factor_failures' where id = p_sid;
    v_ended := true;
  end if;
  perform app._audit_write('second_factor_failed', 'session', p_sid::text, jsonb_build_object('ended', v_ended));
  return jsonb_build_object('ended', v_ended);
end $$;

create function app.recovery_use(p_sid uuid, p_code_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session; v_left int;
begin
  s := app._session_live(p_sid);
  if s.id is null then return jsonb_build_object('ok', false); end if;
  perform app._act(s.staff_id, p_sid);
  update pb.staff_recovery_code set used_at = now()
   where staff_id = s.staff_id and code_hash = p_code_hash and used_at is null
     and exists (select 1 from pb.staff where id = s.staff_id and totp_confirmed_at is not null);
  if not found then
    perform app.totp_fail(p_sid);
    return jsonb_build_object('ok', false);
  end if;
  update pb.session set aal = 'aal2', second_factor_at = now(), last_seen_at = now() where id = p_sid;
  select count(*) into v_left from pb.staff_recovery_code where staff_id = s.staff_id and used_at is null;
  perform app._audit_write('second_factor_pass', 'session', p_sid::text, jsonb_build_object('recovery_code', true, 'left', v_left));
  return jsonb_build_object('ok', true, 'left', v_left);
end $$;

create function app.signout(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_staff uuid;
begin
  update pb.session set revoked_at = now(), revoke_reason = 'sign_out' where id = p_sid and revoked_at is null returning staff_id into v_staff;
  if v_staff is null then return false; end if;
  perform app._act(v_staff, p_sid);
  perform app._audit_write('sign_out', 'session', p_sid::text, '{}');
  return true;
end $$;

-- ------------------------------------------------------------------------------------------------ the door
-- The server passes the session id from the signed cookie; the database checks that the session is live, has passed
-- the second step, and that the person's role may make the call. A suspended person fails here on the next request.
create function app.door(p_sid uuid, p_call text, p_name text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s pb.session; v_role text; v_fn text; v_out jsonb;
  v_tier text := split_part(p_call, '_', 1);
begin
  s := app._session_live(p_sid);
  if s.id is null then raise exception 'Your sign-in has ended. Sign in again.' using errcode = '42501'; end if;
  if s.aal <> 'aal2' then raise exception 'Confirm your second step to continue.' using errcode = '42501'; end if;
  select role into v_role from pb.staff where id = s.staff_id and status = 'active';
  if v_role is null then raise exception 'You do not have access.' using errcode = '42501'; end if;
  if v_tier = 'admin' and v_role not in ('admin', 'super_admin') then raise exception 'This is for administrators.' using errcode = '42501'; end if;
  if v_tier = 'super' and v_role <> 'super_admin' then raise exception 'This is for the super admin.' using errcode = '42501'; end if;
  select fn into v_fn from app.door_entry where call = p_call and name = p_name;
  if v_fn is null then raise exception 'That action is not available.' using errcode = '42883'; end if;
  perform app._act(s.staff_id, p_sid);
  perform set_config('app.staff_role', v_role, true);
  if p_call like '%\_do' then
    perform app._audit_write(p_call, 'door', p_name,
      jsonb_build_object('keys', (select coalesce(jsonb_agg(k), '[]') from jsonb_object_keys(coalesce(p, '{}')) k)));
  end if;
  execute format('select app.%I($1, $2)', v_fn) into v_out using s.staff_id, coalesce(p, '{}');
  return v_out;
end $$;

-- ------------------------------------------------------------------------------------------------ staff admin
create function app._whoami(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', id, 'name', name, 'email', email, 'role', role) from pb.staff where id = p_staff;
$$;
create function app._staff_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'email', s.email, 'role', s.role, 'status', s.status,
           'enrolled', s.totp_confirmed_at is not null, 'created_at', s.created_at,
           'last_seen_at', (select max(x.last_seen_at) from pb.session x where x.staff_id = s.id)) order by s.created_at desc), '[]')
    from pb.staff s;
$$;
create function app._staff_invite(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if coalesce(p ->> 'role', 'support') not in ('admin', 'support') then raise exception 'Choose admin or support.' using errcode = '22023'; end if;
  if length(coalesce(p ->> 'password_hash', '')) < 20 then raise exception 'A first password is needed.' using errcode = '22023'; end if;
  insert into pb.staff (email, name, role, password_hash, password_set_at)
  values ((p ->> 'email')::citext, p ->> 'name', coalesce(p ->> 'role', 'support'), p ->> 'password_hash', now()) returning id into v;
  return jsonb_build_object('id', v);
end $$;
-- Suspend, end or reactivate. Suspending or ending revokes every session in the same transaction.
create function app._staff_set_status(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := (p ->> 'id')::uuid; v_status text := p ->> 'status';
begin
  if v_status not in ('active', 'suspended', 'ended') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  if v_id = p_staff then raise exception 'You cannot change your own status.' using errcode = '42501'; end if;
  update pb.staff set status = case when v_status = 'active' and totp_confirmed_at is null then 'invited' else v_status end,
         ended_at = case when v_status = 'ended' then now() end
   where id = v_id;
  if not found then raise exception 'No such staff member.' using errcode = 'P0002'; end if;
  if v_status in ('suspended', 'ended') then
    update pb.session set revoked_at = now(), revoke_reason = 'staff_' || v_status where staff_id = v_id and revoked_at is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._staff_set_role(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if (p ->> 'id')::uuid = p_staff then raise exception 'You cannot change your own role.' using errcode = '42501'; end if;
  if p ->> 'role' not in ('admin', 'support') then raise exception 'Choose admin or support.' using errcode = '22023'; end if;
  update pb.staff set role = p ->> 'role' where id = (p ->> 'id')::uuid and role <> 'super_admin';
  if not found then raise exception 'No such staff member.' using errcode = 'P0002'; end if;
  update pb.session set revoked_at = now(), revoke_reason = 'role_change' where staff_id = (p ->> 'id')::uuid and revoked_at is null;
  return jsonb_build_object('ok', true);
end $$;
-- A lost device: sessions end and the person enrols again at the next sign-in.
create function app._second_factor_reset(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := (p ->> 'id')::uuid;
begin
  update pb.staff set totp_secret_enc = null, totp_confirmed_at = null, totp_last_step = null,
         status = case when status = 'active' then 'invited' else status end where id = v_id;
  if not found then raise exception 'No such staff member.' using errcode = 'P0002'; end if;
  delete from pb.staff_recovery_code where staff_id = v_id;
  update pb.session set revoked_at = now(), revoke_reason = 'second_factor_reset' where staff_id = v_id and revoked_at is null;
  return jsonb_build_object('ok', true);
end $$;

create function app._settings_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', key, 'value', value, 'label', label, 'grp', grp, 'kind', kind, 'updated_at', updated_at) order by grp, key), '[]') from pb.setting;
$$;
create function app._setting_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.setting; v jsonb := p -> 'value';
begin
  select * into s from pb.setting where key = p ->> 'key';
  if not found then raise exception 'No such setting.' using errcode = 'P0002'; end if;
  if s.kind = 'switch' and jsonb_typeof(v) <> 'boolean' then raise exception 'Choose on or off.' using errcode = '22023'; end if;
  if s.kind = 'number' and jsonb_typeof(v) <> 'number' then raise exception 'Enter a number.' using errcode = '22023'; end if;
  if s.kind in ('text', 'longtext', 'url') and (jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 4000) then raise exception 'Enter text of up to 4000 characters.' using errcode = '22023'; end if;
  if s.kind = 'url' and v #>> '{}' <> '' and v #>> '{}' !~ '^https://[^\s]+$' then raise exception 'Enter a full https address.' using errcode = '22023'; end if;
  update pb.setting set value = v, updated_at = now() where key = s.key;
  perform app._bump('settings');
  return jsonb_build_object('ok', true);
end $$;
create function app._audit_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('chain_ok', app.audit_chain_ok(), 'rows', coalesce((select jsonb_agg(x order by x.id desc) from (
    select a.id, a.at, a.action, a.target_kind, a.target_id, (select s.name from pb.staff s where s.id = a.actor_staff) as actor
      from pb.audit_log a where (p ->> 'staff') is null or a.actor_staff = (p ->> 'staff')::uuid
     order by a.id desc limit 200) x), '[]'));
$$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'whoami', '_whoami'),
  ('super_read', 'staff', '_staff_list'), ('super_do', 'staff_invite', '_staff_invite'),
  ('super_do', 'staff_set_status', '_staff_set_status'), ('super_do', 'staff_set_role', '_staff_set_role'),
  ('super_do', 'second_factor_reset', '_second_factor_reset'),
  ('admin_read', 'settings', '_settings_list'), ('admin_do', 'setting_set', '_setting_set'),
  ('admin_read', 'audit', '_audit_list');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 2, applied_at = now();
