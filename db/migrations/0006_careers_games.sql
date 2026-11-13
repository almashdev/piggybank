-- 0006 careers (postings, applications, the feed a central careers page reads) and the lead-capture prize game.
-- ported in shape from carmacars 2520 (careers and hiring) and 0950 (discount games: one play per person, a weighted
-- draw decided in the database, a code sent by email). Prizes are rows an Admin writes; none ship in code, and the
-- game stays off until at least one prize exists. Pay figures are never stored in this repository.

create table pb.job_posting (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  title text not null check (length(title) between 3 and 120), team text, location text not null default 'Remote',
  kind text not null default 'Full time', summary text not null check (length(summary) between 20 and 300), body text not null check (length(body) <= 8000),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  published_at timestamptz, updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create table pb.job_application (
  id uuid primary key default gen_random_uuid(), posting_id uuid not null references pb.job_posting on delete cascade,
  name text not null check (length(name) between 1 and 120), email citext not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telegram text check (length(telegram) <= 64), link text check (length(link) <= 300), note text check (length(note) <= 3000),
  status text not null default 'new' check (status in ('new', 'reviewing', 'interview', 'offer', 'hired', 'declined')),
  created_at timestamptz not null default now(), unique (posting_id, email)
);
create index job_application_status on pb.job_application (status, created_at desc);
create table pb.sync_state (key text primary key, value text not null, at timestamptz not null default now());
insert into app.audit_tables values ('job_posting');

create function app.careers_feed() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'title', title, 'team', team, 'location', location, 'kind', kind,
    'summary', summary, 'body', body, 'published_at', published_at, 'updated_at', updated_at) order by published_at desc), '[]')
    from pb.job_posting where status = 'open';
$$;
create function app.job_apply(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare j pb.job_posting; v_id uuid; v_email citext := lower(trim(p ->> 'email'))::citext;
begin
  select * into j from pb.job_posting where slug = p ->> 'slug' and status = 'open';
  if not found then raise exception 'This role is closed.' using errcode = '22023'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if length(trim(coalesce(p ->> 'name', ''))) < 1 then raise exception 'Enter your name.' using errcode = '22023'; end if;
  if not app._rate('apply:' || coalesce(p ->> 'ip_key', v_email::text), 5, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  insert into pb.job_application (posting_id, name, email, telegram, link, note)
  values (j.id, left(trim(p ->> 'name'), 120), v_email, nullif(left(trim(p ->> 'telegram'), 64), ''), nullif(left(trim(p ->> 'link'), 300), ''), nullif(left(trim(p ->> 'note'), 3000), ''))
  on conflict (posting_id, email) do nothing returning id into v_id;
  if v_id is null then return jsonb_build_object('created', false, 'title', j.title, 'email', v_email); end if;
  perform app._alert('job_application', 'normal', 'New application: ' || j.title, null, '/admin/careers', null, true);
  perform app._todo('Review the application for ' || j.title, '/admin/careers', 'careers', 'apply:' || v_id);
  return jsonb_build_object('created', true, 'title', j.title, 'email', v_email, 'name', left(trim(p ->> 'name'), 120));
end $$;
-- The central careers page: the tick posts the feed when its hash changed (only when a sync address is configured).
create function app.sync_get(p_key text) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select value from pb.sync_state where key = p_key;
$$;
create function app.sync_set(p_key text, p_value text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.sync_state (key, value) values (left(p_key, 60), left(p_value, 200)) on conflict (key) do update set value = excluded.value, at = now();
$$;
create function app._careers_admin(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'postings', (select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at desc), '[]') from pb.job_posting j),
    'applications', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', j.title, 'name', a.name, 'email', a.email, 'telegram', a.telegram,
        'link', a.link, 'note', a.note, 'status', a.status, 'created_at', a.created_at) order by a.created_at desc), '[]')
      from pb.job_application a join pb.job_posting j on j.id = a.posting_id),
    'synced_at', (select at from pb.sync_state where key = 'careers_hash'));
$$;
create function app._job_posting_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_status text := coalesce(p ->> 'status', 'draft');
begin
  if (coalesce(p ->> 'summary', '') || ' ' || coalesce(p ->> 'body', '')) ~* '(\$|usd|cad|eur|salary|per (hour|month|year))\s*[0-9]|[0-9][0-9,.]*\s*(usd|cad|eur|k\b|/ ?(hr|hour|mo|month|yr|year))' then
    raise exception 'Leave pay figures out of the posting. Share them with applicants directly.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into pb.job_posting (slug, title, team, location, kind, summary, body, status, published_at)
    values (lower(trim(p ->> 'slug')), trim(p ->> 'title'), nullif(trim(p ->> 'team'), ''), coalesce(nullif(trim(p ->> 'location'), ''), 'Remote'),
            coalesce(nullif(trim(p ->> 'kind'), ''), 'Full time'), trim(p ->> 'summary'), coalesce(p ->> 'body', ''), v_status, case when v_status = 'open' then now() end)
    returning id into v_id;
  else
    update pb.job_posting set title = trim(p ->> 'title'), team = nullif(trim(p ->> 'team'), ''), location = coalesce(nullif(trim(p ->> 'location'), ''), 'Remote'),
           kind = coalesce(nullif(trim(p ->> 'kind'), ''), 'Full time'), summary = trim(p ->> 'summary'), body = coalesce(p ->> 'body', ''), status = v_status,
           published_at = case when v_status = 'open' then coalesce(published_at, now()) else published_at end, updated_at = now() where id = v_id;
    if not found then raise exception 'No such posting.' using errcode = 'P0002'; end if;
  end if;
  perform app._indexnow_add('/careers');
  return jsonb_build_object('id', v_id);
end $$;
create function app._job_application_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.job_application set status = p ->> 'status' where id = (p ->> 'id')::uuid;
  if found then perform app._todo_close('apply:' || (p ->> 'id')); end if;
  return jsonb_build_object('ok', found);
end $$;

-- ------------------------------------------------------------------------------------------------ prize game
create table pb.game_prize (
  id uuid primary key default gen_random_uuid(), label text not null check (length(label) between 2 and 80),
  detail text check (length(detail) <= 300), weight int not null default 1 check (weight between 1 and 1000),
  active boolean not null default true, created_at timestamptz not null default now()
);
create table pb.game_play (
  id uuid primary key default gen_random_uuid(), at timestamptz not null default now(), lead_id uuid not null references pb.lead on delete cascade,
  prize_id uuid not null references pb.game_prize, code text not null unique, redeemed_at timestamptz, redeemed_by uuid references pb.staff
);
create index game_play_lead on pb.game_play (lead_id, at desc);
create index game_play_prize on pb.game_play (prize_id);
create index game_play_redeemed_by on pb.game_play (redeemed_by);
insert into app.audit_tables values ('game_prize');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('games_on', 'false', 'Prize game on the site', 'games', 'switch', true),
  ('game_title', '"Spin for a welcome prize"', 'Game title', 'games', 'text', true),
  ('game_days_between', '30', 'Days before the same person can play again', 'games', 'number', false);

create function app.game_state() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('on', app._setting_on('games_on') and exists (select 1 from pb.game_prize where active),
    'title', app._setting_text('game_title', 'Spin for a prize'),
    'prizes', (select coalesce(jsonb_agg(label order by label), '[]') from pb.game_prize where active));
$$;
-- One play: the email becomes a lead, the database draws the prize by weight, the code is unique. One play per
-- person per the set days; the same email asking again gets the same prize back, never a second draw.
create function app.game_play(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_lead jsonb; v_lead_id uuid; g pb.game_play; z pb.game_prize; v_roll numeric; v_code text;
begin
  if not (app.game_state() ->> 'on')::boolean then raise exception 'The game is closed right now.' using errcode = '22023'; end if;
  v_lead := app.lead_capture(p || jsonb_build_object('source', 'game', 'form', 'game'));
  v_lead_id := (v_lead ->> 'lead_id')::uuid;
  select * into g from pb.game_play where lead_id = v_lead_id and at > now() - make_interval(days => app._setting_num('game_days_between', 30)::int) order by at desc limit 1;
  if found then
    select * into z from pb.game_prize where id = g.prize_id;
    return jsonb_build_object('again', true, 'prize', z.label, 'detail', z.detail, 'code', g.code, 'email', v_lead ->> 'email');
  end if;
  v_roll := random() * (select sum(weight) from pb.game_prize where active);
  select x.* into z from (select q.*, sum(weight) over (order by created_at, id) as upto from pb.game_prize q where active) x where x.upto >= v_roll order by x.upto limit 1;
  v_code := 'PB-' || upper(encode(public.gen_random_bytes(5), 'hex'));
  insert into pb.game_play (lead_id, prize_id, code) values (v_lead_id, z.id, v_code);
  if p ->> 'vid' ~ '^[A-Za-z0-9_-]{8,64}$' then perform app._signal(p ->> 'vid', 'game_play', coalesce(p ->> 'path', '/play')); end if;
  perform app._log('game_play', 'A visitor won: ' || z.label, '/staff/leads/' || v_lead_id);
  return jsonb_build_object('again', false, 'prize', z.label, 'detail', z.detail, 'code', v_code, 'email', v_lead ->> 'email');
end $$;
create function app._games_admin(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'prizes', (select coalesce(jsonb_agg(to_jsonb(z) order by z.created_at), '[]') from pb.game_prize z),
    'plays', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (select g.id, g.at, g.code, g.redeemed_at, g.lead_id, z.label as prize
        from pb.game_play g join pb.game_prize z on z.id = g.prize_id order by g.at desc limit 200) x));
$$;
create function app._game_prize_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if nullif(p ->> 'id', '') is null then
    insert into pb.game_prize (label, detail, weight) values (trim(p ->> 'label'), nullif(trim(p ->> 'detail'), ''), coalesce((p ->> 'weight')::int, 1));
  else
    update pb.game_prize set label = coalesce(nullif(trim(p ->> 'label'), ''), label), detail = nullif(trim(p ->> 'detail'), ''),
           weight = coalesce((p ->> 'weight')::int, weight), active = coalesce((p ->> 'active')::boolean, active) where id = (p ->> 'id')::uuid;
  end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._game_redeem(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.game_play set redeemed_at = now(), redeemed_by = p_staff where code = upper(trim(p ->> 'code')) and redeemed_at is null;
  if not found then raise exception 'That code is not valid or was already used.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
-- Counts for the portal home.
create function app._dashboard(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'live', (select count(*) from pb.visitor where last_seen_at > now() - interval '5 minutes'),
    'visitors_today', (select count(*) from pb.visitor where last_seen_at >= date_trunc('day', now())),
    'bot_clicks_today', (select count(*) from pb.visitor_signal where kind = 'telegram_click' and at >= date_trunc('day', now())),
    'leads_new', (select count(*) from pb.lead where status = 'new'), 'leads_hot', (select count(*) from pb.lead where level = 'hot' and status in ('new', 'contacted', 'qualified')),
    'leads_unowned', (select count(*) from pb.lead where status = 'new' and owner_id is null),
    'unanswered', (select count(*) from pb.todo where source = 'inbox' and done_at is null),
    'todos', (select count(*) from pb.todo where done_at is null and (snoozed_until is null or snoozed_until < now())),
    'alerts_unseen', (select count(*) from pb.alert a where not exists (select 1 from pb.alert_seen s where s.alert_id = a.id and s.staff_id = p_staff)
        and (not a.admin_only or current_setting('app.staff_role', true) in ('admin', 'super_admin'))),
    'owner_steps_open', (select count(*) from pb.owner_step where done_at is null and needed_for = 'R1'));
$$;

-- Live screens ask for the versions of the topics they show and reload when one moved.
create function app._live(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('v', coalesce((select sum(version) from app.live_topic where topic in (select jsonb_array_elements_text(coalesce(p -> 'topics', '[]')))), 0));
$$;
-- Tick job: is anything stuck? An email waiting over 30 minutes, a bot reply waiting over 10, or a broken audit chain.
create function app.health_probe() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('ok', not (x.mail or x.bot or not x.chain), 'notes', array_remove(array[
      case when x.mail then 'Email has been waiting over 30 minutes.' end, case when x.bot then 'A Telegram reply has been waiting over 10 minutes.' end,
      case when not x.chain then 'The audit log chain does not verify.' end], null))
    from (select exists (select 1 from pb.notification_outbox where status = 'queued' and send_after < now() - interval '30 minutes' and attempts < 6) as mail,
                 exists (select 1 from pb.tg_message where send_status = 'queued' and at < now() - interval '10 minutes') as bot,
                 app.audit_chain_ok() as chain) x;
$$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'live', '_live'),
  ('admin_read', 'careers', '_careers_admin'), ('admin_do', 'job_posting_save', '_job_posting_save'), ('admin_do', 'job_application_set', '_job_application_set'),
  ('admin_read', 'games', '_games_admin'), ('admin_do', 'game_prize_save', '_game_prize_save'), ('staff_do', 'game_redeem', '_game_redeem'),
  ('staff_read', 'dashboard', '_dashboard');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 6, applied_at = now();
