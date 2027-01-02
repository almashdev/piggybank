-- 0151 (REQ-003): the team's desk. Several roles for one person, leads offered in waves, a morning, evening and weekly summary for each
-- role, and the last rules of the agents (what the team asks goes out, a follow-up leaves by day where the person lives).
-- See docs/changes/2027-01-02-0151_team_desk.md. Test: db/tests/99_zzzzzzzzzzd_team_desk.sql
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

-- ---------------------------------------------------------------- 1. several roles
-- role stays the first role, so the release before this one still runs. The only real mix is Support with Growth: an Admin has both already.
alter table pb.staff add column extra_roles text[] not null default '{}';
alter table pb.staff add constraint staff_extra_roles check (extra_roles = '{}' or (role = 'support' and extra_roles = array['growth']));

create function app._roles(p_staff uuid) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_prepend(role, extra_roles) from pb.staff where id = p_staff and status = 'active' $$;

-- What a super admin chose: one role, or two with a comma ("support,growth"). Admin holds the work of Support and Growth already.
create function app._roles_of(p jsonb) returns text[]
language plpgsql immutable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text[] := string_to_array(coalesce(p ->> 'role', ''), ',');
begin
  if cardinality(v) = 0 or not v <@ array['admin', 'support', 'growth'] then raise exception 'Choose admin, support or growth.' using errcode = '22023'; end if;
  return case when 'admin' = any (v) then array['admin'] when 'support' = any (v) then array_remove(array['support', case when 'growth' = any (v) then 'growth' end], null) else array['growth'] end;
end $$;

select pg_temp.patch_fn('app._staff_set_role(uuid,jsonb)'::regprocedure, $o$AS $function$
begin$o$, $n$AS $function$
declare v text[] := app._roles_of(p);
begin$n$);
select pg_temp.patch_fn('app._staff_set_role(uuid,jsonb)'::regprocedure, $o$  if p ->> 'role' not in ('admin', 'support', 'growth') then raise exception 'Choose admin, support or growth.' using errcode = '22023'; end if;
  update pb.staff set role = p ->> 'role' where$o$, $n$  update pb.staff set role = v[1], extra_roles = v[2:] where$n$);
select pg_temp.patch_fn('app._staff_invite(uuid,jsonb)'::regprocedure, $o$declare v uuid;$o$, $n$declare v uuid; v_roles text[] := app._roles_of('{"role":"support"}' || p);$n$);
select pg_temp.patch_fn('app._staff_invite(uuid,jsonb)'::regprocedure, $o$  if coalesce(p ->> 'role', 'support') not in ('admin', 'support', 'growth') then raise exception 'Choose admin, support or growth.' using errcode = '22023'; end if;
$o$, '');
select pg_temp.patch_fn('app._staff_invite(uuid,jsonb)'::regprocedure, $o$(email, name, role, password_hash, password_set_at)$o$, $n$(email, name, role, extra_roles, password_hash, password_set_at)$n$);
select pg_temp.patch_fn('app._staff_invite(uuid,jsonb)'::regprocedure, $o$coalesce(p ->> 'role', 'support'), p ->> 'password_hash'$o$, $n$v_roles[1], v_roles[2:], p ->> 'password_hash'$n$);

-- The last super admin stays. Two who take each other's access away at the same moment come one after the other here.
create function app._last_owner_guard() returns trigger
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if old.role = 'super_admin' and old.status = 'active' and not app._agent_is(old.id) and (tg_op = 'DELETE' or new.role <> 'super_admin' or new.status <> 'active') then
    perform pg_advisory_xact_lock(hashtextextended('app.last_owner', 0));
    if not exists (select 1 from pb.staff s where s.id <> old.id and s.role = 'super_admin' and s.status = 'active' and not app._agent_is(s.id)) then
      raise exception 'This is the last super admin. Give somebody else that role first.' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger last_owner_guard before update of role, status or delete on pb.staff for each row execute function app._last_owner_guard();

-- every grant of the growth role
select pg_temp.patch_fn('app._growth_need()'::regprocedure, $o$not in ('growth', 'admin', 'super_admin') then$o$, $n$not in ('growth', 'admin', 'super_admin')
     and not coalesce('growth' = any (app._roles(nullif(current_setting('app.actor', true), '')::uuid)), false) then$n$);
select pg_temp.patch_fn('app._growth(uuid,jsonb)'::regprocedure, $o$role in ('growth', 'admin', 'super_admin')$o$, $n$(role in ('growth', 'admin', 'super_admin') or 'growth' = any (extra_roles))$n$);
select pg_temp.patch_fn('app._growth_link_save(uuid,jsonb)'::regprocedure, $o$role in ('growth', 'admin', 'super_admin')$o$, $n$(role in ('growth', 'admin', 'super_admin') or 'growth' = any (extra_roles))$n$);
select pg_temp.patch_fn('app._social_writer(uuid)'::regprocedure, $o$'growth') or social_approver$o$, $n$'growth') or 'growth' = any (extra_roles) or social_approver$n$);
-- the agents
select pg_temp.patch_fn('app.agent_desk_do(uuid,text,jsonb)'::regprocedure, $o$and e.role = app.learn_role(p_staff)$o$, $n$and e.role = any (app._roles(p_staff))$n$);
select pg_temp.patch_fn('app.agent_desk_do(uuid,text,jsonb)'::regprocedure, $o$r.role is distinct from app.learn_role(p_staff)$o$, $n$r.role <> all (app._roles(p_staff))$n$);
select pg_temp.patch_fn('app.agent_overview(uuid)'::regprocedure, $o$v_admin or r.role = app.learn_role(p_staff)$o$, $n$v_admin or r.role = any (app._roles(p_staff))$n$);
select pg_temp.patch_fn('app.agent_overview(uuid)'::regprocedure, $o$and i.role = app.learn_role(p_staff)$o$, $n$and i.role = any (app._roles(p_staff))$n$);
-- the Guide and the Academy
select pg_temp.patch_fn('app.learn_gate(uuid)'::regprocedure, $o$v_role = any (p.roles)$o$, $n$app._roles(p_staff) && p.roles$n$);
select pg_temp.patch_fn('app.learn_gate(uuid)'::regprocedure, $o$declare v_gate boolean; v_role text := app.learn_role(p_staff);
begin$o$, $n$declare v_gate boolean;
begin
  perform app.learn_role(p_staff);$n$);
select pg_temp.patch_fn('app.learn_home(uuid)'::regprocedure, $o$v_role = any (p.roles)$o$, $n$app._roles(p_staff) && p.roles$n$);
select pg_temp.patch_fn('app.learn_guides(uuid)'::regprocedure, $o$array['staff', v_role]$o$, $n$(array['staff'] || app._roles(p_staff))$n$);
select pg_temp.patch_fn('app.learn_guides(uuid)'::regprocedure, $o$declare v_role text := app.learn_role(p_staff); v_admin boolean := app.learn_is_admin(p_staff);
begin$o$, $n$declare v_admin boolean := app.learn_is_admin(p_staff);
begin
  perform app.learn_role(p_staff);$n$);
select pg_temp.patch_fn('app.learn_section_status(uuid,uuid)'::regprocedure, $o$app.learn_role(p_staff) = any (p.roles)$o$, $n$app._roles(p_staff) && p.roles$n$);
select pg_temp.patch_fn('app.learn_admin(uuid)'::regprocedure, $o$s.role = any (p.roles)$o$, $n$array_prepend(s.role, s.extra_roles) && p.roles$n$);
select pg_temp.patch_fn('app.learn_admin(uuid)'::regprocedure, $o$'role', s.role,$o$, $n$'role', s.role, 'roles', array_prepend(s.role, s.extra_roles),$n$);
select pg_temp.patch_fn('app.learn_seed(jsonb)'::regprocedure, $o$s.role = any (p.roles)$o$, $n$array_prepend(s.role, s.extra_roles) && p.roles$n$);
-- PDFs to sign: the desk of each role. "support,growth" stands for both; a document of theirs belongs to the first desk
select pg_temp.patch_fn('app.sign_doc_may(text,text)'::regprocedure, $o$or (p_role in ('support', 'growth') and p_desk = p_role)$o$, $n$or (p_role in ('support', 'growth', 'support,growth') and (p_desk = p_role or p_desk = any (string_to_array(p_role, ','))))$n$);
select pg_temp.patch_fn('app._sign_door(text,uuid,jsonb)'::regprocedure, $o$then 'admin' else v_role end$o$, $n$then 'admin' when v_role = 'support' then array_to_string(app._roles(p_staff), ',') else v_role end$n$);
select pg_temp.patch_fn('app.sign_people(text)'::regprocedure, $o$where p_role in ('admin', 'support')$o$, $n$where p_role in ('admin', 'support', 'support,growth')$n$);
select pg_temp.patch_fn('app.sign_people(text)'::regprocedure, $o$null, null, p_role,$o$, $n$null, null, split_part(p_role, ',', 1),$n$);
select pg_temp.patch_fn('app.sign_people(text)'::regprocedure, $o$null::text, null::text, p_role,$o$, $n$null::text, null::text, split_part(p_role, ',', 1),$n$);
select pg_temp.patch_fn('app.sign_doc_new(jsonb,uuid,text)'::regprocedure, $o$v_title, p_role, p ->> 'file_key'$o$, $n$v_title, split_part(p_role, ',', 1), p ->> 'file_key'$n$);
select pg_temp.patch_fn('app.sign_doc_new(jsonb,uuid,text)'::regprocedure, $o$p_role, p_role);
  update$o$, $n$p_role, split_part(p_role, ',', 1));
  update$n$);
-- what a screen learns about a person
select pg_temp.patch_fn('app.session_get(uuid)'::regprocedure, $o$'role', st.role,$o$, $n$'role', st.role, 'roles', array_prepend(st.role, st.extra_roles),$n$);
select pg_temp.patch_fn('app._whoami(uuid,jsonb)'::regprocedure, $o$'role', role,$o$, $n$'role', role, 'roles', array_prepend(role, extra_roles),$n$);
select pg_temp.patch_fn('app._staff_list(uuid,jsonb)'::regprocedure, $o$'role', s.role,$o$, $n$'role', s.role, 'roles', array_prepend(s.role, s.extra_roles),$n$);
select pg_temp.patch_fn('app._agreement_list(uuid,jsonb)'::regprocedure, $o$'role', s.role,$o$, $n$'role', s.role, 'roles', array_prepend(s.role, s.extra_roles),$n$);
select pg_temp.patch_fn('app._staff_view_as_end()'::regprocedure, $o$or new.role is distinct from old.role$o$, $n$or new.role is distinct from old.role or new.extra_roles is distinct from old.extra_roles$n$);
select pg_temp.patch_fn('app._agent_staff_guard()'::regprocedure, $o$(new.role, new.email$o$, $n$(new.role, new.extra_roles, new.email$n$);
select pg_temp.patch_fn('app._agent_staff_guard()'::regprocedure, $o$(old.role, old.email$o$, $n$(old.role, old.extra_roles, old.email$n$);
select pg_temp.patch_fn('app.glance_facts(text)'::regprocedure, $o$'approvals', case when v_role in$o$, $n$'posts', case when 'growth' = any (app._roles(v)) then (select count(distinct post_id) from pb.social_variant where status in ('changes', 'failed', 'missed', 'manual_task')) end, 'approvals', case when v_role in$n$);

-- ---------------------------------------------------------------- 2. alerts: the union of the roles, and an alert for named people only
create function app._staff_hears(st pb.staff, p_url text, p_event text, p_channel text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._staff_allows(st.role, p_event, p_channel) or ('growth' = any (st.extra_roles) and app._growth_url(p_url) and app._staff_allows('growth', p_event, p_channel)) $$;
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $o$app._staff_allows(s.role, app._alert_event(p_dedupe), 'telegram')$o$, $n$app._staff_hears(s, p_url, app._alert_event(p_dedupe), 'telegram')$n$);
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $o$app._staff_allows(s.role, app._alert_event(p_dedupe), 'email')$o$, $n$app._staff_hears(s, p_url, app._alert_event(p_dedupe), 'email')$n$);

alter table pb.alert add column staff_ids uuid[];
drop function app._push_staff(text, text, text, text, text);
create function app._push_staff(p_event text, p_topic text, p_title text, p_body text, p_url text, p_only uuid[] default null) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s record; n int := 0;
begin
  if not app._setting_on('push_on') then return 0; end if;
  for s in select x.id from pb.push_subscription x join pb.staff st on st.id = x.staff_id where x.gone_at is null and st.status = 'active' and (p_only is null or st.id = any (p_only)) and (st.role <> 'growth' or app._growth_url(p_url)) and app._staff_hears(st, p_url, p_event, 'push')
            and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz))) loop
    if not app._usage_allow('push') then exit; end if;
    insert into pb.push_notice (subscription_id, topic, title, body, url) values (s.id, p_topic, left(p_title, 80), left(p_body, 200), p_url);
    n := n + 1;
  end loop;
  return n;
end $$;
drop function app._staff_phone_event(text, text, text, boolean, text);
create function app._staff_phone_event(p_event text, p_title text, p_url text, p_admin boolean, p_tag text, p_only uuid[] default null) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.native_push_outbox (device_id, topic, payload)
    select d.id, 'staff', jsonb_build_object('title', left(regexp_replace(p_title, '\$[0-9][0-9.,]*', 'an amount', 'g'), 80), 'body', 'Open PiggyBank to read it.', 'url', coalesce(p_url, '/staff'), 'tag', left(p_tag, 64))
      from pb.native_push d join pb.staff st on st.id = d.staff_id
     where d.gone_at is null and st.status = 'active' and (p_only is null or st.id = any (p_only)) and (not p_admin or st.role in ('admin', 'super_admin')) and (st.role <> 'growth' or app._growth_url(p_url)) and app._staff_hears(st, p_url, p_event, 'push')
       and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz))) $$;
select pg_temp.patch_fn('app._staff_phone_notice()'::regprocedure, $o$left(new.id::text, 8)); end if;
  -- a manual$o$, $n$left(new.id::text, 8), new.staff_ids); end if;
  -- a manual$n$);

-- An alert in the list and on the phone of these people, and of nobody else
create function app._alert_to(p_only uuid[], p_code text, p_title text, p_body text, p_url text, p_dedupe text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(cardinality(p_only), 0) = 0 then return; end if;
  insert into pb.alert (code, tier, title, body, url, dedupe, staff_ids) values (p_code, 'normal', left(p_title, 200), left(p_body, 1000), p_url, p_dedupe, p_only) on conflict do nothing;
  if not found then return; end if;
  perform app._push_staff(app._alert_event(p_code), 'alerts', p_title, p_body, p_url, p_only);
  perform app._bump('alerts');
end $$;
select pg_temp.patch_fn('app._alerts(uuid,jsonb)'::regprocedure, $o$from pb.alert a where (not a.admin_only$o$, $n$from pb.alert a where (a.staff_ids is null or p_staff = any (a.staff_ids)) and (not a.admin_only$n$);
select pg_temp.patch_fn('app._alerts(uuid,jsonb)'::regprocedure, $o$from pb.alert b where not exists$o$, $n$from pb.alert b where (b.staff_ids is null or p_staff = any (b.staff_ids)) and not exists$n$);
select pg_temp.patch_fn('app._alert_opened(uuid,jsonb)'::regprocedure, $o$     and (not a.admin_only$o$, $n$     and (a.staff_ids is null or p_staff = any (a.staff_ids)) and (not a.admin_only$n$);
select pg_temp.patch_fn('app._dashboard(uuid,jsonb)'::regprocedure, $o$        and (not a.admin_only$o$, $n$        and (a.staff_ids is null or p_staff = any (a.staff_ids)) and (not a.admin_only$n$);

-- ---------------------------------------------------------------- 3. a new lead goes out in waves, and a claim is a promise
alter table pb.lead add column pool_at timestamptz, add column wave smallint not null default 0 check (wave between 0 and 3),
  add column offered_to uuid references pb.staff (id) on delete set null, add column offered_until timestamptz, add column claim_ends_at timestamptz; -- locks-ok: a few thousand leads, no value is computed
create index lead_offered on pb.lead (offered_to) where offered_to is not null; -- locks-ok: the same small table
create index lead_claim_ends on pb.lead (claim_ends_at) where claim_ends_at is not null; -- locks-ok: the same small table
-- who had which lead on offer, so that the next one goes to the person who waited longest
create table pb.lead_offer (
  lead_id  uuid not null references pb.lead (id) on delete cascade,
  staff_id uuid not null references pb.staff (id) on delete cascade,
  at       timestamptz not null default now(),
  primary key (lead_id, staff_id)
);
create index lead_offer_staff on pb.lead_offer (staff_id, at desc);
alter table pb.lead_offer enable row level security;
-- what waited before this release was told already
-- locks-ok: the same small table, a few rows
update pb.lead set wave = 3 where unassigned_alerted_at is not null; -- locks-ok: the same small table, a few rows

insert into pb.setting (key, value, label, grp, kind, lo, hi, whole, hint) values
  ('lead_wave_minutes', '4', 'A new lead is on offer to one person for (minutes), then to all of Support', 'leads', 'number', 0, 1440, true, '0 tells all of Support at once.'),
  ('lead_claim_minutes', '120', 'A claimed lead that nobody answers goes back to the team after (minutes, counted from 9:00 to 20:00 in Toronto)', 'leads', 'number', 0, 10080, true, '0 keeps it with the person who claimed it.');
update pb.setting set label = 'A new lead that nobody claimed goes to everyone and the Admins after (minutes)' where key = 'lead_unassigned_minutes';

-- p_min minutes of the day further on: the clock runs from 9:00 to 20:00 in Toronto
create function app._day_plus(p_from timestamptz, p_min integer) returns timestamptz
language plpgsql stable set search_path = pg_catalog, public, pg_temp as $$
declare t timestamp := p_from at time zone 'America/Toronto'; v_left integer := p_min; v_room integer;
begin
  loop
    if t::time < '09:00' then t := t::date + time '09:00'; elsif t::time >= '20:00' then t := t::date + 1 + time '09:00'; end if;
    v_room := floor(extract(epoch from t::date + time '20:00' - t) / 60);
    if v_left <= v_room then return (t + make_interval(mins => v_left)) at time zone 'America/Toronto'; end if;
    v_left := v_left - v_room; t := t::date + 1 + time '09:00';
  end loop;
end $$;

create function app._lead_team(p_admins boolean) returns uuid[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(s.id order by s.created_at, s.id), '{}') from pb.staff s where s.status = 'active' and not app._agent_is(s.id) and (s.role = 'support' or p_admins and s.role in ('admin', 'super_admin')) $$;

-- Back to the team: the waves start again, and the person who had it comes last in the next round
create function app._lead_pool(p_lead uuid, p_was uuid, p_now timestamptz) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_was is not null then insert into pb.lead_offer (lead_id, staff_id, at) values (p_lead, p_was, p_now) on conflict (lead_id, staff_id) do update set at = excluded.at; end if;
  update pb.lead set owner_id = null, claimed_at = null, claim_ends_at = null, offered_to = null, offered_until = null, pool_at = p_now, updated_at = now(), unassigned_times = 0, unassigned_last_at = p_now,
         wave = case when cardinality(app._lead_team(true)) > 1 then 0 else 3 end, unassigned_alerted_at = case when cardinality(app._lead_team(true)) > 1 then null else p_now end where id = p_lead;
end $$;

-- Who can open the people pages: an active person, and not one with the growth role alone
create function app._staff_works(p_staff uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select exists (select 1 from pb.staff s where s.id = p_staff and s.status = 'active' and s.role <> 'growth') $$;

-- Somebody acted on a claimed lead: a note of its owner, an answer on any channel (email, Telegram, website chat, support), or a call that is planned
create function app._lead_acted(p_lead uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.lead l where l.id = p_lead and (
    exists (select 1 from pb.lead_note t where t.lead_id = l.id and t.staff_id = l.owner_id and t.at >= l.claimed_at)
    or exists (select 1 from app._lead_ours(l, l.claimed_at - interval '1 second') o where o.person)
    or exists (select 1 from pb.support_message m join pb.cardholder h on h.id = m.cardholder_id where m.direction = 'out' and m.at >= l.claimed_at and m.staff_id is not null and not app._agent_is(m.staff_id)
      and (h.email = l.email or h.telegram_user_id = l.telegram_user_id))
    or exists (select 1 from pb.licence_call k where k.lead_id = l.id and k.status = 'planned' and k.ends_at > now()))) $$;

create function app._lead_waves(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l record; v_base timestamptz; v_age interval; v_to uuid; v_key text; v_who text; n int := 0;
  v_one interval := make_interval(mins => app._setting_num('lead_wave_minutes', 4)::int); v_all interval := make_interval(mins => app._setting_num('lead_unassigned_minutes', 10)::int);
  v_team uuid[] := app._lead_team(false); v_every uuid[] := app._lead_team(true); v_first uuid[] := case when cardinality(v_team) > 0 then v_team else v_every end;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('app.lead_waves', 0)) then return 0; end if;
  -- a claim that nobody acted on ends
  for l in select x.*, s.name as owner from pb.lead x join pb.staff s on s.id = x.owner_id where x.claim_ends_at <= p_now order by x.claim_ends_at limit 50 for update of x skip locked loop
    if l.status <> 'new' or app._inbox_lead_done(l.id) or cardinality(array_remove(v_every, l.owner_id)) = 0 or l.follow_up_at > p_now or app._lead_acted(l.id) then
      update pb.lead set claim_ends_at = null where id = l.id; continue;
    end if;
    v_who := coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead');
    perform app._lead_pool(l.id, l.owner_id, p_now);
    perform app.lead_say(l.id, l.owner || ' claimed this lead and nobody answered it in time, so it went back to the team.');
    perform app._log('lead_back', 'A lead went back to the team: nobody answered it in time', '/staff/leads/' || l.id);
    perform app._alert_to(array[l.owner_id], 'lead_back', 'A lead you claimed went back to the team', v_who, '/staff/leads/' || l.id, 'leadback:' || l.id || ':' || extract(epoch from p_now)::bigint);
    n := n + 1;
  end loop;
  for l in select * from pb.lead where status = 'new' and owner_id is null and unassigned_alerted_at is null and not is_test and not app._inbox_lead_done(id) order by created_at limit 200 for update skip locked loop
    v_base := coalesce(l.pool_at, l.created_at); v_age := p_now - v_base; v_key := l.id || ':' || extract(epoch from v_base)::bigint;
    v_who := coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead');
    if v_age >= v_all or cardinality(v_every) <= 1 then
      perform app._alert('lead_unassigned', 'normal', 'A lead is waiting for an owner', v_who, '/staff/leads/' || l.id, 'unassigned:' || case when l.pool_at is null then l.id::text else v_key end);
      perform app._todo('Claim the lead: ' || v_who, '/staff/leads/' || l.id, 'lead', 'lead:' || l.id);
      update pb.lead set unassigned_alerted_at = p_now, wave = 3, offered_to = null, offered_until = null where id = l.id;
    elsif v_age >= v_one and l.wave < 2 and cardinality(array_remove(v_team, l.offered_to)) > 0 then
      perform app._alert_to(array_remove(v_team, l.offered_to), 'lead_wave', 'A new lead: the first to claim it has it', v_who, '/staff/leads/' || l.id, 'leadwave:' || v_key);
      update pb.lead set wave = 2, offered_to = null, offered_until = null where id = l.id;
    elsif v_age < v_one and l.wave = 0 then
      -- awake people first, then who did not have this lead before, then who waited longest for an offer
      select s.id into v_to from pb.staff s left join pb.staff_notify q on q.staff_id = s.id where s.id = any (v_first)
       order by app._quiet_now(q.quiet_from, q.quiet_to, q.tz, p_now), exists (select 1 from pb.lead_offer o where o.lead_id = l.id and o.staff_id = s.id), (select max(o.at) from pb.lead_offer o where o.staff_id = s.id) nulls first, s.created_at, s.id limit 1;
      insert into pb.lead_offer (lead_id, staff_id, at) values (l.id, v_to, clock_timestamp()) on conflict (lead_id, staff_id) do update set at = excluded.at;
      perform app._alert_to(array[v_to], 'lead_offer', 'A new lead is on offer to you', v_who, '/staff/leads/' || l.id, 'leadoffer:' || v_key);
      update pb.lead set wave = 1, offered_to = v_to, offered_until = v_base + v_one where id = l.id;
    else continue;
    end if;
    perform app._bump('leads');
    n := n + 1;
  end loop;
  return n;
end $$;
create or replace function app.job_leads_unassigned() returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int := app._lead_waves(now());
begin
  if extract(minute from now())::int % 15 = 0 then perform app._leads_cool(); end if;
  return n;
end $$;

select pg_temp.patch_fn('app._lead_claim(uuid,jsonb)'::regprocedure, $o$  if not exists (select 1 from pb.staff where id = v_to$o$, $n$  if l.owner_id is null and l.offered_to <> p_staff and l.offered_until > now() and current_setting('app.staff_role', true) not in ('admin', 'super_admin') then
    raise exception 'This lead is on offer to % until %. After that anybody can claim it.', (select name from pb.staff where id = l.offered_to), to_char(l.offered_until at time zone 'America/Toronto', 'FMHH12:MI am') using errcode = '42501';
  end if;
  if not app._staff_works(v_to) and exists (select 1 from pb.staff where id = v_to and status = 'active') then raise exception 'That person has the growth role alone and cannot open leads. Choose somebody else.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.staff where id = v_to$n$);
-- an owner who cannot open leads any more does not keep one
select pg_temp.patch_fn('app._lead_claim(uuid,jsonb)'::regprocedure, $o$if l.owner_id is not null and l.owner_id <> p_staff and$o$, $n$if app._staff_works(l.owner_id) and l.owner_id <> p_staff and$n$);
-- a second press by the same person does not win more time
select pg_temp.patch_fn('app._lead_claim(uuid,jsonb)'::regprocedure, $o$set owner_id = v_to, claimed_at = now(), updated_at = now() where id = l.id;$o$, $n$set owner_id = v_to, claimed_at = case when l.owner_id = v_to then l.claimed_at else now() end, offered_to = null, offered_until = null, updated_at = now(),
         claim_ends_at = case when l.owner_id = v_to then l.claim_ends_at when l.status = 'new' and app._setting_num('lead_claim_minutes', 120) > 0 then app._day_plus(now(), app._setting_num('lead_claim_minutes', 120)::int) end where id = l.id;
  delete from pb.alert where code in ('lead_offer', 'lead_wave', 'lead_back') and url = '/staff/leads/' || l.id;
  if v_to <> p_staff and l.owner_id is distinct from v_to then
    perform app._alert_to(array[v_to], 'lead_given', 'A lead is yours now', coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead'), '/staff/leads/' || l.id, 'leadgiven:' || l.id || ':' || extract(epoch from clock_timestamp())::bigint);
  end if;$n$);
select pg_temp.patch_fn('app._lead_set_status(uuid,jsonb)'::regprocedure, $o$set status = p ->> 'status', updated_at = now()$o$, $n$set status = p ->> 'status', claim_ends_at = null, updated_at = now()$n$);
select pg_temp.patch_fn('app._lead_release(uuid,jsonb)'::regprocedure, $o$AS $function$
begin
  update pb.lead$o$, $n$AS $function$
declare l pb.lead;
begin
  select * into l from pb.lead where id = (p ->> 'id')::uuid and (owner_id = p_staff or current_setting('app.staff_role', true) in ('admin', 'super_admin')) for update;
  if l.status = 'new' and l.owner_id is not null then
    perform app._lead_pool(l.id, l.owner_id, now());
    insert into pb.lead_note (lead_id, staff_id, body) values (l.id, p_staff, 'Gave the lead back to the team.');
    perform app._bump('leads');
    return jsonb_build_object('ok', true);
  end if;
  update pb.lead$n$);
select pg_temp.patch_fn('app._lead_json(pb.lead)'::regprocedure, $o$'why', (select h.why$o$, $n$'claim_ends_at', l.claim_ends_at, 'offered_to', case when l.offered_until > now() then l.offered_to end, 'offered', case when l.offered_until > now() then (select s.name from pb.staff s where s.id = l.offered_to) end, 'offered_until', case when l.offered_until > now() then l.offered_until end, 'why', (select h.why$n$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)'::regprocedure, $o$p ->> 'status' = 'mine' and l.owner_id = p_staff$o$, $n$p ->> 'status' = 'mine' and (l.owner_id = p_staff or l.offered_to = p_staff and l.offered_until > now())$n$);
-- the list of work: an offer shows its end to the person who has it, and a claimed lead its own
select pg_temp.patch_fn('app._work_list(uuid,jsonb)'::regprocedure, $o$coalesce(h.why, left(l.message, 160), 'A new lead without an owner')$o$, $n$case when l.offered_until > now() then case when l.offered_to = p_staff then 'On offer to you: ' else 'On offer to ' || (select s.name from pb.staff s where s.id = l.offered_to) || ': ' end else '' end || coalesce(h.why, left(l.message, 160), 'A new lead without an owner')$n$);
select pg_temp.patch_fn('app._work_list(uuid,jsonb)'::regprocedure, $o$'A new lead without an owner'), l.created_at, null, '/staff/leads/' || l.id, 'Claim', false$o$, $n$'A new lead without an owner'), l.created_at, case when l.offered_to = p_staff and l.offered_until > now() then l.offered_until end, '/staff/leads/' || l.id, case when l.offered_to <> p_staff and l.offered_until > now() and not (select me.admin from me) then 'Open' else 'Claim' end, false$n$);
select pg_temp.patch_fn('app._work_list(uuid,jsonb)'::regprocedure, $o$    -- a call of today or tomorrow$o$, $n$    union all select 'lead', l.id::text, coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead'), 'Your lead: answer it before it goes back to the team', l.claimed_at, l.claim_ends_at, '/staff/leads/' || l.id, 'Open', false, l.level = 'hot'
      from pb.lead l where l.owner_id = p_staff and l.status = 'new' and l.claim_ends_at is not null
    -- a call of today or tomorrow$n$);

-- One person answers a lead: who owns it, or who has it on offer now. An Admin may step in, the agents have their own rule, and a person who waited too long gets
-- an answer from anybody. The row is locked, so two answers at one moment come one after the other.
create function app._lead_taken(p_staff uuid, p_lead uuid, p_since timestamptz) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead; v_name text;
begin
  if p_lead is null or app._agent_is(p_staff) then return; end if;
  select * into l from pb.lead where id = p_lead for update;
  if l.status not in ('new', 'contacted', 'qualified') or exists (select 1 from pb.staff where id = p_staff and role in ('admin', 'super_admin')) then return; end if;
  if l.owner_id is null and l.offered_to <> p_staff and l.offered_until > now() then
    raise exception 'This lead is on offer to % until %. After that anybody can answer it.', (select name from pb.staff where id = l.offered_to), to_char(l.offered_until at time zone 'America/Toronto', 'FMHH12:MI am') using errcode = '42501';
  end if;
  if l.owner_id is null or l.owner_id = p_staff or p_since < now() - make_interval(mins => app._setting_num('remind_waiting_minutes', 60)::int) then return; end if;
  select name into v_name from pb.staff s where s.id = l.owner_id and app._staff_works(s.id) and not app._agent_is(s.id);
  if v_name is not null then raise exception '% has this lead and answers it. Ask them, or ask an Admin to give it to you.', v_name using errcode = '42501'; end if;
end $$;
select pg_temp.patch_fn('app._inbox_reply(uuid,jsonb)'::regprocedure, $o$  v_id := app._tg_queue($o$, $n$  perform app._lead_taken(p_staff, c.lead_id, (select w.since from app._agent_waits('tg:' || c.chat_id) w));
  v_id := app._tg_queue($n$);
-- the website chat: the lead this visitor left is answered with it, as on the other channels
select pg_temp.patch_fn('app._chat_reply(uuid,jsonb)'::regprocedure, $o$declare v_id uuid := (p ->> 'id')::uuid;$o$, $n$declare v_id uuid := (p ->> 'id')::uuid; v_lead uuid := (select x.id from pb.chat c join pb.lead x on x.id = c.lead_id or (c.lead_id is null and x.visitor = c.visitor) where c.id = v_id order by x.created_at desc limit 1);$n$);
select pg_temp.patch_fn('app._chat_reply(uuid,jsonb)'::regprocedure, $o$  insert into pb.chat_message ($o$, $n$  perform app._lead_taken(p_staff, v_lead, (select w.since from app._agent_waits('chat:' || v_id) w));
  insert into pb.chat_message ($n$);
select pg_temp.patch_fn('app._chat_reply(uuid,jsonb)'::regprocedure, $o$  perform app._bump('chat');$o$, $n$  if v_lead is not null and v_body <> app._agent_hold_text() then
    update pb.lead set status = case when status = 'new' then 'contacted' else status end, owner_id = case when app._agent_is(p_staff) then owner_id else coalesce(owner_id, p_staff) end, claimed_at = coalesce(claimed_at, now()), updated_at = now() where id = v_lead;
    perform app._todo_close('lead:' || v_lead); perform app._bump('leads');
  end if;
  perform app._bump('chat');$n$);
select pg_temp.patch_fn('app._mail_reply(uuid,jsonb)'::regprocedure, $o$  if not app._rate('mail-out:'$o$, $n$  perform app._lead_taken(p_staff, t.lead_id, (select w.since from app._agent_waits('mail:' || t.id) w));
  if not app._rate('mail-out:'$n$);
select pg_temp.patch_fn('app.lead_email_send(uuid,jsonb)'::regprocedure, $o$  if not app.rate_check('lead_email:'$o$, $n$  perform app._lead_taken(p_staff, (select l.id from pb.lead l where l.id::text = v_id), null);
  if not app.rate_check('lead_email:'$n$);

-- ---------------------------------------------------------------- 4. a morning, an evening and a weekly summary
alter table pb.staff_notify add column digest_morning boolean not null default true, add column digest_evening boolean not null default true, add column digest_weekly boolean not null default true;
select pg_temp.patch_fn('app._staff_notify_get(uuid,jsonb)'::regprocedure, $o$'email_on', true,$o$, $n$'email_on', true, 'digest_morning', true, 'digest_evening', true, 'digest_weekly', true,$n$);
select pg_temp.patch_fn('app._staff_notify_set(uuid,jsonb)'::regprocedure, $o$tz = excluded.tz, updated_at = now();$o$, $n$tz = excluded.tz, updated_at = now();
  -- an older screen does not name the summaries: they stay as they were
  update pb.staff_notify set digest_morning = coalesce((p ->> 'digest_morning')::boolean, digest_morning), digest_evening = coalesce((p ->> 'digest_evening')::boolean, digest_evening), digest_weekly = coalesce((p ->> 'digest_weekly')::boolean, digest_weekly) where staff_id = p_staff;$n$);
delete from pb.setting where key = 'digest_hour_utc';
update pb.setting set label = 'Send the team its morning, evening and weekly summaries' where key = 'digest_on';
update pb.setting set label = 'Send reminders and the summaries of the team' where key = 'reminders_on';
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole, hint) values
  ('digest_morning_hour', '8', 'Hour the morning summary goes out (Toronto)', 'reminders', 'number', 4, 11, true, null),
  ('digest_evening_hour', '18', 'Hour the evening summary goes out (Toronto)', 'reminders', 'number', 15, 20, true, 'On Sunday the weekly summary goes out in its place.');
insert into pb.admin_email_rule (template, mode, label) select x.t, r.mode, x.l from pb.admin_email_rule r, (values ('staff_digest_morning', 'The morning summary'), ('staff_digest_evening', 'The evening summary'), ('staff_digest_weekly', 'The weekly summary')) x(t, l) where r.template = 'staff_daily_digest';
delete from pb.admin_email_rule where template = 'staff_daily_digest';
update pb.staff_alert_event set label = 'The morning, evening and weekly summary' where event = 'digest';
insert into pb.staff_alert_rule (event, role, channel, enabled) select 'digest', x, 'push', true from unnest(array['super_admin', 'admin', 'support']) x on conflict do nothing;

-- What waits for one person, and nothing else: the list of work of their own desk, the concierge for Admins, the growth desk for Growth.
-- Every row opens the exact item.
create function app._digest_rows(p_staff uuid, p_now timestamptz) returns table (title text, url text, since timestamptz, late boolean)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare v text[] := app._roles(p_staff); v_was text := coalesce(current_setting('app.staff_role', true), ''); v_list jsonb := '[]';
begin
  if v is null then return; end if;
  if v[1] <> 'growth' then
    perform set_config('app.staff_role', v[1], true);
    v_list := app._work_list(p_staff, '{}') -> 'rows';
    perform set_config('app.staff_role', v_was, true);
    return query select left(case when x.r ->> 'kind' = 'todo' then '' else (x.r ->> 'who') || ': ' end || (x.r ->> 'line'), 160), x.r ->> 'href', (x.r ->> 'since')::timestamptz, (x.r ->> 'late')::boolean from jsonb_array_elements(v_list) with ordinality x(r, n) order by x.n;
    if v[1] in ('admin', 'super_admin') then
      return query select left('Concierge request: ' || o.title, 160), '/admin/concierge?on=' || q.id, q.created_at, false from pb.concierge_request q join pb.offer o on o.id = q.offer_id where q.status = 'requested' order by q.created_at limit 50;
      return query select t.title, coalesce(t.url, '/admin/social'), t.created_at, false from pb.todo t where t.done_at is null and (t.snoozed_until is null or t.snoozed_until < p_now) and t.dedupe ~ '^soc(ial)?[a-z]+:' and t.dedupe not like 'socinbox:%' and app._todo_for(p_staff, t) order by t.created_at limit 50;
    end if;
  end if;
  if 'growth' = any (v) then
    return query select j.title, coalesce(j.url, '/staff/growth?view=week'), j.created_at, j.week < date_trunc('week', p_now at time zone 'America/Toronto')::date from pb.growth_job j
      where j.done_at is null and j.week between date_trunc('week', p_now at time zone 'America/Toronto')::date - 21 and (p_now at time zone 'America/Toronto')::date order by j.week, j.created_at limit 50;
    return query select left('Community post: ' || g.title || case when g.status = 'changes' then ' (an Admin asks for a change)' else ' (put it up today)' end, 160), '/staff/growth?view=community&on=' || g.id, coalesce(g.decided_at, g.created_at), false from pb.growth_post g
      where g.status = 'changes' or (g.status = 'approved' and coalesce(g.plan_on, '-infinity') <= (p_now at time zone 'America/Toronto')::date) order by g.created_at limit 50;
    return query select left('Post ' || coalesce('"' || nullif(s.title, '') || '" ', '') || 'on ' || c.name || case x.status when 'changes' then ': an Admin asks for a change' when 'manual_task' then ': post it by hand' when 'missed' then ': it missed its time' else ': it did not go out' end, 160), '/staff/social?view=queue&id=' || x.id, x.updated_at, false
      from pb.social_variant x join pb.social_post s on s.id = x.post_id join pb.social_channel c on c.id = x.channel_id where x.status in ('changes', 'failed', 'missed', 'manual_task') and x.updated_at > p_now - interval '40 days' order by x.updated_at limit 50;
  end if;
end $$;

-- What was done since a moment, in numbers a person of this role may see
create function app._digest_facts(p_staff uuid, p_from timestamptz) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_array(x.l, x.n) order by x.o), '[]') from (
    select 1 as o, 'New leads' as l, (select count(*) from pb.lead where created_at >= p_from and not is_test) as n where (app._roles(p_staff))[1] <> 'growth'
    union all select 2, 'Leads won', (select count(distinct url) from pb.activity where kind = 'lead_status' and summary = 'Lead marked won' and at >= p_from) where (app._roles(p_staff))[1] <> 'growth'
    union all select 3, 'New sign-ups', (select count(*) from pb.cardholder where created_at >= p_from and not is_test)
    union all select 4, 'To dos you finished', (select count(*) from pb.todo where done_by = p_staff and done_at >= p_from) where (app._roles(p_staff))[1] <> 'growth'
    union all select 5, 'Jobs you finished', (select count(*) from pb.growth_job where done_by = p_staff and done_at >= p_from) where 'growth' = any (app._roles(p_staff))
    union all select 6, 'Posts published', (select count(distinct post_id) from pb.social_variant where published_at >= p_from) where app._roles(p_staff) && array['growth', 'admin', 'super_admin']) x where x.n > 0 $$;

-- Once for each person, kind and Toronto day. An hour that was missed is made up for within three hours, then it is too late to be of use.
create function app._staff_digests(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff; q pb.staff_notify; v_local timestamp := p_now at time zone 'America/Toronto'; h int := extract(hour from v_local); v_am int := app._setting_num('digest_morning_hour', 8)::int; v_pm int := app._setting_num('digest_evening_hour', 18)::int;
  v_kind text; v_rows jsonb; v_n int; v_facts jsonb; v_url text; v_home text; v_out jsonb := '[]'; v_title text;
begin
  if not app._setting_on('digest_on') or not (h between v_am and v_am + 2 or h between v_pm and v_pm + 2) then return v_out; end if;
  for s in select * from pb.staff x where x.status = 'active' and not app._agent_is(x.id) order by x.created_at loop
    select * into q from pb.staff_notify where staff_id = s.id;
    v_kind := case when h between v_am and v_am + 2 then 'morning' when extract(isodow from v_local) = 7 and coalesce(q.digest_weekly, true) then 'weekly' else 'evening' end;
    continue when v_kind = 'morning' and not coalesce(q.digest_morning, true) or v_kind = 'evening' and not coalesce(q.digest_evening, true);
    -- told already today: the lists below are not read again every minute
    continue when exists (select 1 from pb.reminder where kind = 'staff_digest' and key = v_local::date || ':' || v_kind || ':' || s.id);
    v_home := case when s.role = 'growth' then '/staff/growth' else '/staff' end;
    select coalesce(jsonb_agg(jsonb_build_object('title', x.title, 'url', x.url, 'note', case when x.late then 'late' when p_now - x.since >= interval '2 days' then extract(day from p_now - x.since)::int || ' days' when p_now - x.since >= interval '1 day' then '1 day'
             when p_now - x.since >= interval '2 hours' then (extract(epoch from p_now - x.since) / 3600)::int || ' hours' else 'new' end) order by x.n) filter (where x.n <= 12), '[]'), count(*) into v_rows, v_n
      from app._digest_rows(s.id, p_now) with ordinality x(title, url, since, late, n);
    v_facts := case v_kind when 'morning' then '[]'::jsonb when 'evening' then app._digest_facts(s.id, v_local::date::timestamp at time zone 'America/Toronto') else app._digest_facts(s.id, (v_local::date - 6)::timestamp at time zone 'America/Toronto') end;
    continue when v_n = 0 and v_facts = '[]';
    insert into pb.reminder (kind, key) values ('staff_digest', v_local::date || ':' || v_kind || ':' || s.id) on conflict do nothing;
    continue when not found;
    if app._staff_allows(s.role, 'digest', 'email') and coalesce(q.email_on, true) then
      v_out := v_out || jsonb_build_object('code', 'staff_digest_' || v_kind, 'to', s.email, 'vars', jsonb_build_object('name', s.name, 'count', v_n, 'rows', v_rows, 'facts', v_facts, 'home', v_home), 'dedupe', 'digest:' || v_local::date || ':' || v_kind || ':' || s.id);
    end if;
    v_url := case when v_n = 1 and (s.role <> 'growth' or app._growth_url(v_rows -> 0 ->> 'url')) then v_rows -> 0 ->> 'url' else v_home end;
    v_title := case v_kind when 'morning' then 'Your morning: ' when 'evening' then 'Your evening summary: ' else 'Your week: ' end || case v_n when 0 then 'nothing waits' when 1 then '1 thing waits' else v_n || ' things wait' end;
    perform app._staff_phone_event('digest', v_title, v_url, false, 'digest:' || v_kind || ':' || v_local::date, array[s.id]);
    perform app._push_staff('digest', 'alerts', v_title, null, v_url, array[s.id]);
  end loop;
  return v_out;
end $$;
-- the whole old block goes, whatever an earlier migration changed inside it
do $$
declare d text := pg_get_functiondef('app.reminders_due()'::regprocedure); a int; b int; v_end text := E'\n    end if;\n  end if;\n';
begin
  a := position('  -- the daily team summary, once per person and day' in d);
  if a = 0 then raise exception 'reminders_due has no daily team summary'; end if;
  b := position(v_end in substr(d, a));
  if b = 0 or substr(d, a, b) not like '%staff_daily_digest%' or substr(d, a, b) like '%return %' then raise exception 'reminders_due is not as expected'; end if;
  execute substr(d, 1, a - 1) || E'  v_out := v_out || app._staff_digests(now());\n' || substr(d, a + b - 1 + length(v_end));
end $$;
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$; v_day text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD'); v_counts jsonb;$o$, $n$;$n$);

-- ---------------------------------------------------------------- 5. the agents
-- What a person of the team asked for is their decision: it does not wait for the limits an agent has for its own work, and it goes to a
-- lead of the person who asked, or of anybody when an Admin asks. The safety rules stay: STOP, "only a person", lost money, the facts.
select pg_temp.patch_fn('app._lead_answer(uuid,jsonb)'::regprocedure, $o$v_asked timestamptz;$o$, $n$v_asked timestamptz; v_by uuid;$n$);
select pg_temp.patch_fn('app._lead_answer(uuid,jsonb)'::regprocedure, $o$  if l.owner_id is not null and not app._agent_is(l.owner_id) then$o$, $n$  select e.created_at, e.asked_by into v_asked, v_by from app.agent_item e where e.id::text = current_setting('app.agent_item', true) and e.status = 'running' and e.source = 'staff';
  if l.owner_id is not null and not app._agent_is(l.owner_id) and l.owner_id is distinct from v_by and not coalesce(app.learn_is_admin(v_by), false) then$n$);
select pg_temp.patch_fn('app._lead_answer(uuid,jsonb)'::regprocedure, $o$  select e.created_at into v_asked from app.agent_item e where e.id::text = current_setting('app.agent_item', true) and e.status = 'running' and e.source = 'staff';
$o$, '');
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$where role = r.role and claimed_at > now() - interval '1 hour';
    if v_n >= r.max_per_hour then return jsonb_build_object('ok', true, 'item', null, 'why', 'hourly cap reached'); end if;$o$, $n$where role = r.role and source <> 'staff' and claimed_at > now() - interval '1 hour';$n$);
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$      and (source = 'inbox' or priority <= v_max and a -> 'waiting' is distinct from 'true'::jsonb) order by$o$, $n$      and (source = 'staff' or v_n < r.max_per_hour and (source = 'inbox' or priority <= v_max and a -> 'waiting' is distinct from 'true'::jsonb)) order by$n$);
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$    if e.id is null then return jsonb_build_object('ok', true, 'item', null); end if;
    update app.agent_item set status = 'running'$o$, $n$    if e.id is null then return jsonb_build_object('ok', true, 'item', null) || case when v_n >= r.max_per_hour then '{"why":"hourly cap reached"}'::jsonb else '{}'::jsonb end; end if;
    update app.agent_item set status = 'running'$n$);
select pg_temp.patch_fn('app._agent_sweep(timestamptz)'::regprocedure, $o$count(*) filter (where created_at >= date_trunc$o$, $n$count(*) filter (where source <> 'staff' and created_at >= date_trunc$n$);

-- Where the person is: the zone they chose for a call, the one of their account, the country of their visit when it has one clock, else Toronto
create function app._lead_tz(p_lead uuid) returns text
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._call_tz(coalesce(
    (select k.tz from pb.licence_call k where k.lead_id = l.id order by k.created_at desc limit 1),
    (select n.tz from pb.cardholder h join pb.notify_setting n on n.cardholder_id = h.id where h.email = l.email or h.telegram_user_id = l.telegram_user_id order by n.updated_at desc limit 1),
    (select z.tz from pb.visitor v join (values ('GB', 'Europe/London'), ('IE', 'Europe/Dublin'), ('FR', 'Europe/Paris'), ('DE', 'Europe/Berlin'), ('IT', 'Europe/Rome'), ('NL', 'Europe/Amsterdam'), ('BE', 'Europe/Brussels'), ('CH', 'Europe/Zurich'), ('AT', 'Europe/Vienna'),
        ('SE', 'Europe/Stockholm'), ('NO', 'Europe/Oslo'), ('DK', 'Europe/Copenhagen'), ('FI', 'Europe/Helsinki'), ('PL', 'Europe/Warsaw'), ('CZ', 'Europe/Prague'), ('SK', 'Europe/Bratislava'), ('HU', 'Europe/Budapest'), ('RO', 'Europe/Bucharest'), ('BG', 'Europe/Sofia'), ('GR', 'Europe/Athens'),
        ('HR', 'Europe/Zagreb'), ('RS', 'Europe/Belgrade'), ('LT', 'Europe/Vilnius'), ('LV', 'Europe/Riga'), ('EE', 'Europe/Tallinn'), ('UA', 'Europe/Kyiv'), ('TR', 'Europe/Istanbul'), ('ES', 'Europe/Madrid'), ('PT', 'Europe/Lisbon'), ('IL', 'Asia/Jerusalem'), ('AE', 'Asia/Dubai'), ('SA', 'Asia/Riyadh'),
        ('QA', 'Asia/Qatar'), ('KW', 'Asia/Kuwait'), ('IN', 'Asia/Kolkata'), ('PK', 'Asia/Karachi'), ('BD', 'Asia/Dhaka'), ('LK', 'Asia/Colombo'), ('TH', 'Asia/Bangkok'), ('VN', 'Asia/Ho_Chi_Minh'), ('SG', 'Asia/Singapore'), ('MY', 'Asia/Kuala_Lumpur'), ('PH', 'Asia/Manila'), ('HK', 'Asia/Hong_Kong'),
        ('TW', 'Asia/Taipei'), ('CN', 'Asia/Shanghai'), ('KR', 'Asia/Seoul'), ('JP', 'Asia/Tokyo'), ('NZ', 'Pacific/Auckland'), ('EG', 'Africa/Cairo'), ('NG', 'Africa/Lagos'), ('GH', 'Africa/Accra'), ('KE', 'Africa/Nairobi'), ('ZA', 'Africa/Johannesburg'), ('MA', 'Africa/Casablanca'),
        ('CO', 'America/Bogota'), ('PE', 'America/Lima'), ('VE', 'America/Caracas'), ('AR', 'America/Argentina/Buenos_Aires'), ('UY', 'America/Montevideo'), ('JM', 'America/Jamaica'), ('PA', 'America/Panama'), ('CR', 'America/Costa_Rica')) z(code, tz) on z.code = upper(v.country) where v.id = l.visitor)))
    from pb.lead l where l.id = p_lead $$;
-- The agent's own follow-up leaves between 9:00 and 18:00 there
create function app._agent_by_day(p_lead uuid, p_now timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select extract(hour from p_now at time zone coalesce(app._lead_tz(p_lead), 'America/Toronto')) between 9 and 17 $$;

select pg_temp.patch_fn('app._agent_follow_work(text,timestamptz)'::regprocedure, $o$extract(hour from p_now at time zone 'America/Toronto') between 9 and 19$o$, $n$app._agent_by_day(d.lead_id, p_now)$n$);
select pg_temp.patch_fn('app._agent_follow_watch(timestamptz)'::regprocedure, $o$  -- one that no agent took by the evening comes back in the morning: a run after midnight, with the new day's budget, would write at night
  if extract(hour from p_now at time zone 'America/Toronto') not between 9 and 19 then
    delete from app.agent_item i where i.role = 'support' and i.source = 'routine' and i.status = 'queued' and i.source_ref like '%@follow-%' and not exists (select 1 from app.agent_call c where c.item_id = i.id);
    -- one that was begun and not finished keeps its record under another name, so that the morning makes a new one
    update app.agent_item i set status = 'cancelled', finished_at = now(), outcome = 'Nothing was sent by the evening. It comes back in the morning.', source_ref = i.source_ref || '@evening-' || to_char(p_now, 'YYYYMMDD')
     where i.role = 'support' and i.source = 'routine' and i.status = 'queued' and i.source_ref like '%@follow-%';
  end if;
$o$, $n$  -- one that no agent took by the evening comes back in the morning: a run at night, with the new day's budget, would write then. The
  -- evening is the one of the person it goes to.
  delete from app.agent_item i where i.role = 'support' and i.source = 'routine' and i.status = 'queued' and i.source_ref like '%@follow-%' and i.source_ref not like '%@evening-%' and not app._agent_by_day(app._agent_follow_lead(i.source_ref), p_now) and not exists (select 1 from app.agent_call c where c.item_id = i.id);
  -- one that was begun keeps its record under another name, so that the morning makes a new one; so does one that came to its message only
  -- after their day was over and sent nothing
  update app.agent_item i set status = case when i.status = 'queued' then 'cancelled' else i.status end, finished_at = coalesce(i.finished_at, now()), outcome = case when i.status = 'queued' then 'Nothing was sent by the evening. It comes back in the morning.' else i.outcome end, source_ref = i.source_ref || '@evening-' || to_char(p_now, 'YYYYMMDD')
   where i.role = 'support' and i.source = 'routine' and i.source_ref like '%@follow-%' and i.source_ref not like '%@evening-%' and (i.status = 'queued' and not app._agent_by_day(app._agent_follow_lead(i.source_ref), p_now)
      or i.status in ('done', 'handed_back', 'failed') and i.finished_at > now() - interval '1 day' and not exists (select 1 from app.agent_call c where c.item_id = i.id and c.tool = 'lead_answer' and c.state = 'done')
         and exists (select 1 from app.agent_call c where c.item_id = i.id and c.tool = 'lead_answer' and c.state = 'refused' and c.answer::text like '%It is evening or night where they live%'));
$n$);
create function app._agent_follow_lead(p_ref text) returns uuid
language sql immutable set search_path = pg_catalog, pg_temp as $$ select nullif(substring(p_ref from '^lead:([0-9a-f-]{36})@'), '')::uuid $$;
select pg_temp.patch_fn('app._agent_may(text,text,jsonb)'::regprocedure, $o$    perform app._agent_words(p ->> 'body');
  elsif p_name in ('social_inbox_reply'$o$, $n$    if e.source = 'routine' and not app._agent_by_day((select l.id from pb.lead l where l.id::text = v_id), now()) then
      raise exception 'It is evening or night where they live. Send nothing and finish as done: the follow-up comes back in the morning.' using errcode = 'P0001'; end if;
    perform app._agent_words(p ->> 'body');
  elsif p_name in ('social_inbox_reply'$n$);

-- ---------------------------------------------------------------- 6. the inbox of 0150, now that a person can change roles
-- a conversation is taken only while the person who took it can open it
create or replace function app._inbox_taken(p_conv text) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select exists (select 1 from pb.inbox_state s where s.conv = p_conv and app._staff_works(s.taken_by)) $$;
select pg_temp.patch_fn('app._desk_threads(uuid,boolean,text[])'::regprocedure, $o$coalesce(s.taken_by, d.owner_id)$o$, $n$coalesce(case when app._staff_works(s.taken_by) then s.taken_by end, d.owner_id)$n$);
select pg_temp.patch_fn('app._desk_person(uuid,jsonb)'::regprocedure, $o$  v := app._desk_who(p_staff, p);$o$, $n$  if not app._staff_works(s.taken_by) then s.taken_by := null; end if;
  if v_ch = 'lead' and not app._staff_works(r.owner_id) then r.owner_id := null; end if;
  v := app._desk_who(p_staff, p);$n$);
select pg_temp.patch_fn('app._inbox_mark(uuid,jsonb)'::regprocedure, $o$where f.id = s.taken_by and f.id <> p_staff and f.status = 'active';$o$, $n$where f.id = s.taken_by and f.id <> p_staff and app._staff_works(f.id);$n$);

-- a message of Social says its platform, so the rows do not look alike
select pg_temp.patch_fn('app._inbox_people(uuid,jsonb)'::regprocedure, $o$'status', t.status, 'why',$o$, $n$'status', t.status, 'place', case when t.channel = 'social' then (select c.name from pb.social_inbox i join pb.social_channel c on c.id = i.channel_id where i.id = t.ref::uuid) end, 'why',$n$);

-- An erased person leaves the summaries too: the emails to the team that hold a line about them, and what is still held for an Admin
-- A whole address, @name or number only: ann@ is not joann@, @alex1 is not @alex12, and @proton is no mail domain
create function app._erase_named(p_words text[]) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := (select string_agg(regexp_replace(w, '([^[:alnum:]_@])', '\\\1', 'g'), '|') from unnest(p_words) w where length(w) > 2);
begin
  if v is null then return; end if;
  v := '(?<![[:alnum:]._%+-])(?<![[:alnum:]]'')(' || v || ')(?![[:alnum:]_])(?![.-][[:alnum:]_])';
  delete from pb.notification_outbox where code ~ '^(staff|admin)_' and replace(replace(html, '&amp;', '&'), '&#39;', '''') ~* v;
  delete from pb.staff_mail m where exists (select 1 from jsonb_path_query(m.vars, 'strict $.** ? (@.type() == "string")') x where x #>> '{}' ~* v);
end $$;
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$    delete from pb.alert where url like any (v_talk) or$o$, $n$    v_talk := v_talk || array(select '%open=telegram:' || g || x from unnest(v_tgs) g, unnest(array['', '"%', '&%']) x);
    delete from pb.notification_outbox where html like any (v_talk);
    perform app._erase_named(array[c.email::text, '@' || c.telegram_username] || array(select k.id::text from pb.card_case k where k.cardholder_id = c.id) || array(select d.id::text from pb.dispute d where d.cardholder_id = c.id));
    delete from pb.alert where url like any (v_talk) or$n$);

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('_roles', '_roles_of', '_last_owner_guard', '_staff_hears', '_push_staff', '_staff_phone_event', '_alert_to', '_day_plus', '_lead_team', '_lead_pool', '_lead_waves', '_lead_taken',
      '_staff_works', '_lead_acted', '_erase_named', '_inbox_taken', '_digest_rows', '_digest_facts', '_staff_digests', '_lead_tz', '_agent_by_day', '_agent_follow_lead') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;

update app.schema_marker set version = 151, applied_at = now();
