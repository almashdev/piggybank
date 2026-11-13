-- 0007 cardholder accounts: magic-link sign-in, sessions, the last good copy of card data, support messages, terms,
-- deletion requests. ported in shape from carmacars 0036 (customer accounts), 0045 (magic links), 0721 (sessions),
-- 0812 (forced acceptance of updated terms), 2411 (account deletion). The card itself lives at the issuer: nothing
-- here stores a card number, a security code or a PIN (the snapshot writer refuses them), and no identity document
-- is ever asked for. The issuer connection is a setting: off, fake (built-in test issuer) or live.

create table pb.cardholder (
  id uuid primary key default gen_random_uuid(), email citext not null unique check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  issuer_ref text, status text not null default 'active' check (status in ('active', 'closed')),
  terms_accepted text, created_at timestamptz not null default now(), last_sign_in_at timestamptz,
  deletion_requested_at timestamptz, is_test boolean not null default false
);
create table pb.cardholder_login (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null, used_at timestamptz
);
create index cardholder_login_holder on pb.cardholder_login (cardholder_id);
create table pb.cardholder_session (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade,
  created_at timestamptz not null default now(), last_seen_at timestamptz not null default now(), expires_at timestamptz not null, revoked_at timestamptz
);
create index cardholder_session_holder on pb.cardholder_session (cardholder_id);
create table pb.card_snapshot (
  cardholder_id uuid primary key references pb.cardholder on delete cascade, data jsonb not null, fetched_at timestamptz not null default now()
);
create table pb.support_message (
  id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder on delete cascade,
  at timestamptz not null default now(), direction text not null check (direction in ('in', 'out')),
  body text not null check (length(body) between 1 and 4000), staff_id uuid references pb.staff
);
create index support_message_holder on pb.support_message (cardholder_id, at desc);
create index support_message_staff on pb.support_message (staff_id);
insert into app.audit_tables values ('cardholder');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('issuer_mode', '"off"', 'Card issuer connection: off, fake or live', 'issuer', 'text', true),
  ('issuer_fake_down', 'false', 'Test issuer: pretend the issuer is down', 'issuer', 'switch', false),
  ('terms_version', '"2026-11"', 'Cardholder terms version (changing it asks everyone to accept again)', 'issuer', 'text', false);
insert into pb.signal_weight (kind, points, label) values ('account_sign_in', 20, 'Signed in to the cardholder portal');

create function app.issuer_state() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('mode', case when app._setting_text('issuer_mode', 'off') in ('fake', 'live') then app._setting_text('issuer_mode') else 'off' end,
    'fake_down', app._setting_on('issuer_fake_down'), 'terms_version', app._setting_text('terms_version', '1'));
$$;
-- Sign-in step 1: a single-use link token (the server emails the link; only its hash is stored). The answer is the
-- same whether or not the address is known. 5 an hour per address key, 3 an hour per email. Closed while the issuer is off.
create function app.ch_login_start(p_email text, p_token_hash text, p_ip_key text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_email citext := lower(trim(p_email))::citext; v_id uuid;
begin
  if app.issuer_state() ->> 'mode' = 'off' then raise exception 'The cardholder portal is not open yet.' using errcode = '22023'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if not app._rate('chlogin-ip:' || coalesce(p_ip_key, '-'), 5, interval '1 hour') or not app._rate('chlogin:' || v_email, 3, interval '1 hour') then
    raise exception 'Too many tries. Wait an hour, then ask for a new link.' using errcode = '22023';
  end if;
  insert into pb.cardholder (email, is_test) values (v_email, v_email like '%@example.test') on conflict (email) do nothing;
  select id into v_id from pb.cardholder where email = v_email and status = 'active';
  if v_id is null then return jsonb_build_object('send', false); end if;
  insert into pb.cardholder_login (token_hash, cardholder_id, expires_at) values (p_token_hash, v_id, now() + interval '20 minutes');
  return jsonb_build_object('send', true, 'email', v_email);
end $$;
-- Sign-in step 2: the link is used once, within 20 minutes; it opens a 30-day session (idle 7 days).
create function app.ch_login_finish(p_token_hash text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.cardholder_login; v_sid uuid;
begin
  update pb.cardholder_login set used_at = now() where token_hash = p_token_hash and used_at is null and expires_at > now() returning * into l;
  if not found then return null; end if;
  if not exists (select 1 from pb.cardholder where id = l.cardholder_id and status = 'active') then return null; end if;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (l.cardholder_id, now() + interval '30 days') returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = l.cardholder_id;
  perform app._audit_write('cardholder_sign_in', 'cardholder', l.cardholder_id::text, '{}');
  return v_sid;
end $$;
-- The cardholder behind a session, or nothing. Every cardholder function starts here, so one person can only ever
-- reach their own rows.
create function app._ch(p_sid uuid) returns pb.cardholder language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; s pb.cardholder_session;
begin
  select * into s from pb.cardholder_session where id = p_sid and revoked_at is null and expires_at > now() and last_seen_at > now() - interval '7 days';
  if not found then return null; end if;
  select * into c from pb.cardholder where id = s.cardholder_id and status = 'active';
  if not found then return null; end if;
  if s.last_seen_at < now() - interval '5 minutes' then update pb.cardholder_session set last_seen_at = now() where id = p_sid; end if;
  return c;
end $$;
create function app._ch_need(p_sid uuid) returns pb.cardholder language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch(p_sid);
begin
  if c.id is null then raise exception 'Your sign-in has ended. Ask for a new link.' using errcode = '42501'; end if;
  return c;
end $$;
create function app.ch_session(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch(p_sid);
begin
  if c.id is null then return null; end if;
  return jsonb_build_object('id', c.id, 'email', c.email, 'issuer_ref', c.issuer_ref, 'terms_ok', c.terms_accepted is not distinct from app._setting_text('terms_version', '1'),
    'deletion_requested', c.deletion_requested_at is not null);
end $$;
create function app.ch_sign_out(p_sid uuid) returns boolean language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update pb.cardholder_session set revoked_at = now() where id = p_sid and revoked_at is null returning true;
$$;
create function app.ch_terms_accept(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  update pb.cardholder set terms_accepted = app._setting_text('terms_version', '1') where id = c.id;
  insert into pb.consent (subject, channel, status, source) values (c.id::text, 'email', 'granted', 'terms ' || app._setting_text('terms_version', '1'));
  return true;
end $$;
-- Anything that looks like a full card number, a security code or a PIN is refused before it can be stored.
create function app._card_safe(p jsonb) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p::text !~ '[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{4}[ -]?[0-9]{3,4}' and p::text !~* '"(pan|number|card_number|cvv|cvc|cvv2|pin|security_code)"\s*:';
$$;
-- The last good copy of what the issuer said about this person's card (already masked by the server).
create function app.ch_snapshot_put(p_sid uuid, p_data jsonb, p_issuer_ref text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if not app._card_safe(p_data) then raise exception 'Card data must be masked before it is stored.' using errcode = '22023'; end if;
  insert into pb.card_snapshot (cardholder_id, data) values (c.id, p_data) on conflict (cardholder_id) do update set data = excluded.data, fetched_at = now();
  if p_issuer_ref is not null and c.issuer_ref is null then update pb.cardholder set issuer_ref = left(p_issuer_ref, 80) where id = c.id; end if;
  return true;
end $$;
create function app.ch_snapshot_get(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return (select jsonb_build_object('data', data, 'fetched_at', fetched_at) from pb.card_snapshot where cardholder_id = c.id);
end $$;
create function app.ch_support(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('at', at, 'direction', direction, 'body', body) order by id) from pb.support_message where cardholder_id = c.id), '[]');
end $$;
create function app.ch_support_send(p_sid uuid, p_body text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if length(trim(coalesce(p_body, ''))) < 1 or length(p_body) > 4000 then raise exception 'Write a message of up to 4000 characters.' using errcode = '22023'; end if;
  if not app._rate('chsupport:' || c.id, 20, interval '1 hour') then raise exception 'Too many messages. Wait a little.' using errcode = '22023'; end if;
  insert into pb.support_message (cardholder_id, direction, body) values (c.id, 'in', trim(p_body));
  perform app._todo('Reply to a cardholder', '/staff/cardholders/' || c.id, 'support', 'support:' || c.id);
  perform app._alert('support_message', 'normal', 'A cardholder wrote to support', null, '/staff/cardholders/' || c.id, 'support:' || c.id || ':' || to_char(now(), 'YYYYMMDDHH24'));
  perform app._bump('support');
  return true;
end $$;
-- Deletion is a request a person on the team completes (the card must be closed at the issuer first).
create function app.ch_delete_request(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  update pb.cardholder set deletion_requested_at = coalesce(deletion_requested_at, now()) where id = c.id;
  perform app._todo('Account deletion requested', '/staff/cardholders/' || c.id, 'privacy', 'delete:' || c.id);
  return true;
end $$;

create function app._cardholders(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select c.id, c.email, c.status, c.created_at, c.last_sign_in_at, c.deletion_requested_at, c.is_test,
           (select count(*) from pb.support_message m where m.cardholder_id = c.id and m.direction = 'in'
              and not exists (select 1 from pb.support_message o where o.cardholder_id = c.id and o.direction = 'out' and o.id > m.id)) as waiting
      from pb.cardholder c order by c.created_at desc limit 300) x;
$$;
-- The whole person: account, messages and the lead with the same email. Card data is not shown to staff from here.
create function app._cardholder_get(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('cardholder', jsonb_build_object('id', c.id, 'email', c.email, 'status', c.status, 'created_at', c.created_at, 'last_sign_in_at', c.last_sign_in_at,
      'deletion_requested_at', c.deletion_requested_at, 'terms_accepted', c.terms_accepted),
    'lead_id', (select l.id from pb.lead l where l.email = c.email order by l.created_at desc limit 1),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'direction', m.direction, 'body', m.body, 'by', (select s.name from pb.staff s where s.id = m.staff_id)) order by m.id) from pb.support_message m where m.cardholder_id = c.id), '[]'))
    from pb.cardholder c where c.id = (p ->> 'id')::uuid;
$$;
-- A staff reply: stored, and returned with the address so the server emails it in the brand theme.
create function app._cardholder_reply(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_body text := trim(coalesce(p ->> 'body', ''));
begin
  select * into c from pb.cardholder where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such cardholder.' using errcode = 'P0002'; end if;
  if length(v_body) < 1 or length(v_body) > 4000 then raise exception 'Write a reply of up to 4000 characters.' using errcode = '22023'; end if;
  insert into pb.support_message (cardholder_id, direction, body, staff_id) values (c.id, 'out', v_body, p_staff);
  perform app._todo_close('support:' || c.id);
  perform app._log('support_reply', 'Replied to a cardholder', '/staff/cardholders/' || c.id);
  perform app._bump('support');
  return jsonb_build_object('email', c.email, 'body', v_body);
end $$;
-- Close an account (an Admin, after the card is closed at the issuer): sessions end, the card copy is removed.
create function app._cardholder_close(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder set status = 'closed' where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such cardholder.' using errcode = 'P0002'; end if;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = (p ->> 'id')::uuid and revoked_at is null;
  delete from pb.card_snapshot where cardholder_id = (p ->> 'id')::uuid;
  perform app._todo_close('delete:' || (p ->> 'id'));
  return jsonb_build_object('ok', true);
end $$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'cardholders', '_cardholders'), ('staff_read', 'cardholder', '_cardholder_get'),
  ('staff_do', 'cardholder_reply', '_cardholder_reply'), ('admin_do', 'cardholder_close', '_cardholder_close');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 7, applied_at = now();
