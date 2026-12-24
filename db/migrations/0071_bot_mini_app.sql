-- 0071: the account inside Telegram, the bot's profile and group protection (REQ-079).
--   /tg opens the account with Telegram's signed launch data (the server checks the signature; here: one use, one hour,
--   and five minutes for money actions, after which the PIN is asked). Groups: the bot stays only where a team admin added
--   it, and the guard (welcome, links, flood) is off until a group admin turns it on.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---------------------------------------------------------------- the account inside Telegram
alter table pb.cardholder_session add column tg_app_at timestamptz;   -- when Telegram signed the launch; null for every other session
create table pb.tg_app_open (hash text primary key check (hash ~ '^[0-9a-f]{64}$'), tg_user bigint not null, at timestamptz not null default now());
create index tg_app_open_at on pb.tg_app_open (at);
-- p: tg, hash, auth_at (unix seconds), username, first_name. The caller has checked the signature.
create function app.tg_app_login(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_tg bigint := (p ->> 'tg')::bigint; v_at timestamptz := to_timestamp((p ->> 'auth_at')::bigint); s jsonb; v_sid uuid; v_new text;
begin
  if v_tg is null or v_at is null or v_at < now() - interval '1 hour' or v_at > now() + interval '1 minute' then raise exception 'This opening has run out. Close it and open it again from the bot.' using errcode = '22023'; end if;
  if not app._rate('tgapp:' || v_tg, 30, interval '10 minutes') then raise exception 'Slow down a little and try again in a minute.' using errcode = '22023'; end if;
  delete from pb.tg_app_open where at < now() - interval '1 day';
  insert into pb.tg_app_open (hash, tg_user) values (p ->> 'hash', v_tg) on conflict do nothing returning hash into v_new;
  if v_new is null then return jsonb_build_object('used', true); end if;   -- replayed launch data signs nobody in
  s := app.bot_start(v_tg, p ->> 'username', p ->> 'first_name', null);
  if coalesce((s ->> 'closed')::boolean, false) then raise exception 'This account is closed. Message support in the bot if you think that is wrong.' using errcode = '42501'; end if;
  insert into pb.cardholder_session (cardholder_id, expires_at, tg_app_at) values ((s ->> 'id')::uuid, now() + interval '12 hours', v_at) returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = (s ->> 'id')::uuid;
  perform app._audit_write('cardholder_sign_in', 'cardholder', s ->> 'id', jsonb_build_object('by', 'telegram_app'));
  return jsonb_build_object('sid', v_sid);
end $$;
-- Is this browser session the same Telegram person? (a page reloaded inside Telegram sends the same launch data again)
create function app.tg_app_same(p_sid uuid, p_tg bigint) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where s.id = p_sid and s.revoked_at is null and s.expires_at > now() and s.view_as_staff is null and c.telegram_user_id = p_tg and c.status = 'active')
$$;
-- A one-time link from the account inside Telegram to a browser of its own.
create function app.tg_app_link(p_sid uuid, p_next text) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint;
begin
  select c.telegram_user_id into v from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where s.id = p_sid and s.revoked_at is null and s.expires_at > now() and s.view_as_staff is null and s.tg_app_at is not null and c.status = 'active';
  if v is null then raise exception 'Open your account from the bot again.' using errcode = '42501'; end if;
  return app.bot_web_link(v, p_next);
end $$;
create function app._tg_app_stale() returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._via() = 'web' and exists (select 1 from pb.cardholder_session where id::text = current_setting('app.holder_sid', true) and tg_app_at < now() - interval '5 minutes')
$$;
revoke all on function app._tg_app_stale() from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._pin_gate(pb.cardholder,jsonb,text,bigint)'::regprocedure, 'if p_cents is not null and p_cents <=', 'if p_cents is not null and not app._tg_app_stale() and p_cents <=');

-- ---------------------------------------------------------------- groups
create table pb.tg_group (
  chat_id bigint primary key check (chat_id < 0), title text not null default '' check (length(title) <= 200), active boolean not null default true, guard_on boolean not null default false,
  welcome text not null default '' check (length(welcome) <= 1000), links text not null default 'new' check (links in ('allow', 'new', 'block')), flood_max int not null default 6 check (flood_max between 2 and 50),
  mute_min int not null default 60 check (mute_min between 1 and 10080), warn_max int not null default 3 check (warn_max between 1 and 10),
  added_by uuid references pb.staff on delete set null, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index tg_group_added_by on pb.tg_group (added_by);
insert into app.audit_tables (table_name) values ('tg_group');
create table pb.tg_group_member (
  chat_id bigint not null references pb.tg_group on delete cascade on update cascade, tg_user bigint not null, joined_at timestamptz not null default now(), warns int not null default 0, primary key (chat_id, tg_user)
);
-- What happens in a group. p: chat_id, title, user_id, kind (added, removed, moved, join, message), name, links (boolean).
-- Answers known (the bot belongs here) and, when the guard has something to do, why (link or flood): the server then checks
-- that the person is not a group admin and calls bot_group_act. Messages themselves are never stored.
create function app.bot_group(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_chat bigint := (p ->> 'chat_id')::bigint; v_user bigint := (p ->> 'user_id')::bigint; g pb.tg_group; s uuid; v_joined timestamptz;
begin
  if p ->> 'kind' = 'removed' then update pb.tg_group set active = false, updated_at = now() where chat_id = v_chat; return jsonb_build_object('known', true); end if;
  if p ->> 'kind' = 'moved' then   -- Telegram gave the group a new number
    update pb.tg_group set chat_id = (p ->> 'to')::bigint, updated_at = now() where chat_id = v_chat and not exists (select 1 from pb.tg_group where chat_id = (p ->> 'to')::bigint);
    return jsonb_build_object('known', true);
  end if;
  if p ->> 'kind' = 'added' then
    select id into s from pb.staff where telegram_user_id = v_user and status = 'active' and totp_confirmed_at is not null and role in ('admin', 'super_admin');
    if s is not null then
      insert into pb.tg_group (chat_id, title, added_by) values (v_chat, left(coalesce(p ->> 'title', ''), 200), s)
        on conflict (chat_id) do update set active = true, title = excluded.title, added_by = excluded.added_by, updated_at = now();
    end if;
  end if;
  select * into g from pb.tg_group where chat_id = v_chat and active;
  if g.chat_id is null then return jsonb_build_object('known', false); end if;
  if p ->> 'kind' = 'join' then
    insert into pb.tg_group_member (chat_id, tg_user) values (v_chat, v_user) on conflict (chat_id, tg_user) do update set joined_at = now(), warns = 0;
    return jsonb_build_object('known', true, 'say', case when g.guard_on and g.welcome <> '' and app._rate('tgwelcome:' || v_chat, 5, interval '1 minute') then replace(g.welcome, '{name}', left(coalesce(p ->> 'name', 'friend'), 60)) end);
  end if;
  if p ->> 'kind' <> 'message' or not g.guard_on then return jsonb_build_object('known', true, 'guard', g.guard_on); end if;
  if not app._rate('tgflood:' || v_chat || ':' || v_user, g.flood_max, interval '10 seconds') then return jsonb_build_object('known', true, 'guard', true, 'why', 'flood'); end if;
  if coalesce((p ->> 'links')::boolean, false) and g.links <> 'allow' then
    select joined_at into v_joined from pb.tg_group_member where chat_id = v_chat and tg_user = v_user;
    if g.links = 'block' or v_joined > now() - interval '1 day' then return jsonb_build_object('known', true, 'guard', true, 'why', 'link'); end if;
  end if;
  return jsonb_build_object('known', true, 'guard', true);
end $$;
create function app._group_warn(g pb.tg_group, p_user bigint, p_name text, p_why text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  insert into pb.tg_group_member as m (chat_id, tg_user, joined_at, warns) values (g.chat_id, p_user, now() - interval '2 days', 1) on conflict (chat_id, tg_user) do update set warns = m.warns + 1 returning warns into n;
  if n >= g.warn_max then
    update pb.tg_group_member set warns = 0 where chat_id = g.chat_id and tg_user = p_user;
    return jsonb_build_object('mute', g.mute_min, 'say', p_name || ' is muted for ' || g.mute_min || ' minutes after ' || g.warn_max || ' warnings.');
  end if;
  return jsonb_build_object('say', p_name || ': ' || p_why || ' Warning ' || n || ' of ' || g.warn_max || '.');
end $$;
revoke all on function app._group_warn(pb.tg_group, bigint, text, text) from public, anon, authenticated, service_role;
create function app.bot_group_act(p_chat bigint, p_user bigint, p_name text, p_why text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g pb.tg_group; v_name text := left(coalesce(nullif(p_name, ''), 'A member'), 60);
begin
  select * into g from pb.tg_group where chat_id = p_chat and active and guard_on;
  if g.chat_id is null then return '{}'; end if;
  if p_why = 'flood' then
    return jsonb_build_object('delete', true, 'mute', g.mute_min, 'say', case when app._rate('tgfloodsay:' || p_chat || ':' || p_user, 1, interval '10 minutes') then v_name || ' is muted for ' || g.mute_min || ' minutes: too many messages at once.' end);
  end if;
  return jsonb_build_object('delete', true) || app._group_warn(g, p_user, v_name, case when g.links = 'block' then 'links are off in this group.' else 'links are open to members after one day.' end);
end $$;
-- A command by a group admin (the server has asked Telegram). Target: the person whose message was answered.
create function app.bot_group_cmd(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g pb.tg_group; v_cmd text := p ->> 'cmd'; v_arg text := btrim(coalesce(p ->> 'arg', '')); v_target bigint := (p ->> 'target')::bigint; v_name text := left(coalesce(nullif(p ->> 'target_name', ''), 'The member'), 60); v_min int;
begin
  select * into g from pb.tg_group where chat_id = (p ->> 'chat_id')::bigint and active for update;
  if g.chat_id is null then return '{}'; end if;
  if v_cmd in ('mute', 'unmute', 'ban', 'warn') and v_target is null then return jsonb_build_object('say', 'Answer the person''s message with /' || v_cmd || '.'); end if;
  case v_cmd
  when 'guard' then
    if lower(v_arg) in ('on', 'off') then update pb.tg_group set guard_on = lower(v_arg) = 'on', updated_at = now() where chat_id = g.chat_id returning * into g; end if;
    return jsonb_build_object('say', 'Guard is ' || case when g.guard_on then 'on' else 'off' end || '. Welcome: ' || case when g.welcome = '' then 'off' else 'on' end || '. Links: ' || case g.links when 'allow' then 'open' when 'new' then 'open after one day' else 'off' end
      || '. Flood: ' || g.flood_max || ' messages in 10 seconds, then ' || g.mute_min || E' minutes muted.\nAdmin commands: /guard on, /welcome text, /links on, new or off, /flood 6, and as an answer: /warn, /mute 60, /unmute, /ban.');
  when 'welcome' then
    if v_arg = '' then return jsonb_build_object('say', case when g.welcome = '' then 'No welcome is set. Send /welcome and the text; {name} is the new member.' else 'The welcome is: ' || g.welcome end); end if;
    if length(v_arg) > 1000 then return jsonb_build_object('say', 'Keep the welcome under 1000 characters.'); end if;
    update pb.tg_group set welcome = case when lower(v_arg) = 'off' then '' else v_arg end, updated_at = now() where chat_id = g.chat_id;
    return jsonb_build_object('say', case when lower(v_arg) = 'off' then 'Welcome is off.' when g.guard_on then 'Welcome saved.' else 'Welcome saved. It goes out once the guard is on: /guard on.' end);
  when 'links' then
    if lower(v_arg) not in ('on', 'new', 'off') then return jsonb_build_object('say', 'Use /links on (everyone), /links new (members after one day) or /links off.'); end if;
    update pb.tg_group set links = case lower(v_arg) when 'on' then 'allow' when 'new' then 'new' else 'block' end, updated_at = now() where chat_id = g.chat_id;
    return jsonb_build_object('say', case lower(v_arg) when 'on' then 'Links are open to everyone.' when 'new' then 'Links are open to members after one day.' else 'Links are off.' end);
  when 'flood' then
    if v_arg !~ '^[0-9]{1,2}$' or v_arg::int not between 2 and 50 then return jsonb_build_object('say', 'Use /flood and a number from 2 to 50: how many messages one person may send in 10 seconds.'); end if;
    update pb.tg_group set flood_max = v_arg::int, updated_at = now() where chat_id = g.chat_id;
    return jsonb_build_object('say', 'Flood limit: ' || v_arg || ' messages in 10 seconds.');
  when 'mute' then
    v_min := case when v_arg ~ '^[0-9]{1,5}$' then least(greatest(v_arg::int, 1), 10080) else g.mute_min end;
    return jsonb_build_object('mute', v_min, 'say', v_name || ' is muted for ' || v_min || ' minutes.');
  when 'unmute' then
    update pb.tg_group_member set warns = 0 where chat_id = g.chat_id and tg_user = v_target;
    return jsonb_build_object('unmute', true, 'say', v_name || ' can write again.');
  when 'ban' then return jsonb_build_object('ban', true, 'say', v_name || ' is removed from the group.');
  when 'warn' then return app._group_warn(g, v_target, v_name, case when v_arg = '' then 'please keep to the group rules.' else left(v_arg, 200) end);
  else return '{}';
  end case;
end $$;
-- The same settings for the team, in Admin.
create function app._adm_tg_groups(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('groups', (select coalesce(jsonb_agg(jsonb_build_object('chat_id', g.chat_id::text, 'title', g.title, 'active', g.active, 'guard_on', g.guard_on, 'welcome', g.welcome, 'links', g.links, 'flood_max', g.flood_max,
      'mute_min', g.mute_min, 'warn_max', g.warn_max, 'by', (select name from pb.staff where id = g.added_by), 'at', g.created_at) order by g.active desc, g.created_at desc), '[]') from pb.tg_group g),
    'profile_at', (select at from pb.sync_state where key = 'tg_profile'), 'linked', (select telegram_user_id is not null from pb.staff where id = p_staff))
$$;
create function app._adm_tg_group_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'links', 'new') not in ('allow', 'new', 'block') then raise exception 'Choose who may post links.' using errcode = '22023'; end if;
  if (p ->> 'flood_max')::int not between 2 and 50 then raise exception 'The flood limit is 2 to 50 messages.' using errcode = '22023'; end if;
  if (p ->> 'mute_min')::int not between 1 and 10080 then raise exception 'Mute for 1 to 10080 minutes.' using errcode = '22023'; end if;
  if (p ->> 'warn_max')::int not between 1 and 10 then raise exception 'Choose 1 to 10 warnings.' using errcode = '22023'; end if;
  if length(p ->> 'welcome') > 1000 then raise exception 'Keep the welcome under 1000 characters.' using errcode = '22023'; end if;
  update pb.tg_group set guard_on = coalesce((p ->> 'guard_on')::boolean, guard_on), welcome = coalesce(btrim(p ->> 'welcome'), welcome), links = coalesce(p ->> 'links', links), flood_max = coalesce((p ->> 'flood_max')::int, flood_max),
         mute_min = coalesce((p ->> 'mute_min')::int, mute_min), warn_max = coalesce((p ->> 'warn_max')::int, warn_max), updated_at = now() where chat_id = (p ->> 'chat_id')::bigint;
  if not found then raise exception 'That group was not found.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function app._adm_tg_groups(uuid, jsonb), app._adm_tg_group_set(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('admin_read', 'tg_groups', '_adm_tg_groups'), ('admin_do', 'tg_group_set', '_adm_tg_group_set');

revoke all on function app.tg_app_login(jsonb), app.tg_app_same(uuid, bigint), app.tg_app_link(uuid, text), app.bot_group(jsonb), app.bot_group_act(bigint, bigint, text, text), app.bot_group_cmd(jsonb) from public, anon, authenticated;
select app._lock_tables();
select app.attach_audit();
-- by name: app._grant_server() would open functions that 0059 closed to the server
grant execute on function app.tg_app_login(jsonb), app.tg_app_same(uuid, bigint), app.tg_app_link(uuid, text), app.bot_group(jsonb), app.bot_group_act(bigint, bigint, text, text), app.bot_group_cmd(jsonb) to service_role;
update app.schema_marker set version = 71, applied_at = now();
