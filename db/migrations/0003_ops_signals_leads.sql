-- 0003 to-dos, alerts, activity, bug reports, job runs, owner steps; visitors, signals, leads and claims.
-- ported from the kit's alerts.sql.tmpl and signals.sql.tmpl, and from carmacars 0013 (events core), 0060 (visitors
-- part), 0235 (one lead list, claims), 0321 (owner steps), 0440 (unassigned alert), 0462 (intent score), reshaped for
-- a Telegram-first card brand: a lead is an email or a Telegram chat, never an identity document.

-- ------------------------------------------------------------------------------------------------ ops
create table pb.activity (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  kind text not null, summary text not null check (length(summary) <= 300), url text, actor uuid references pb.staff
);
create index activity_at on pb.activity (at desc);
create index activity_actor on pb.activity (actor, at desc);
create function app._log(p_kind text, p_summary text, p_url text default null) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.activity (kind, summary, url, actor) values (p_kind, left(p_summary, 300), p_url, nullif(current_setting('app.actor', true), '')::uuid);
  select app._bump('activity');
$$;

create table pb.todo (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 1 and 200),
  url text, source text not null default 'manual', dedupe text,
  due date, done_at timestamptz, done_by uuid references pb.staff, snoozed_until timestamptz,
  created_at timestamptz not null default now()
);
create unique index todo_open_dedupe on pb.todo (dedupe) where done_at is null and dedupe is not null;
create index todo_open on pb.todo (created_at desc) where done_at is null;
create index todo_done_by on pb.todo (done_by);
create function app._todo(p_title text, p_url text, p_source text, p_dedupe text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.todo (title, url, source, dedupe) values (left(p_title, 200), p_url, p_source, p_dedupe) on conflict do nothing;
  select app._bump('todos');
$$;
create function app._todo_close(p_dedupe text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update pb.todo set done_at = now(), done_by = nullif(current_setting('app.actor', true), '')::uuid where dedupe = p_dedupe and done_at is null;
  select app._bump('todos');
$$;

create table pb.alert (
  id uuid primary key default gen_random_uuid(), code text not null,
  tier text not null check (tier in ('urgent', 'normal', 'digest')),
  title text not null, body text, url text not null default '/admin',
  admin_only boolean not null default false, dedupe text,
  created_at timestamptz not null default now()
);
create index alert_at on pb.alert (created_at desc);
create unique index alert_dedupe on pb.alert (dedupe) where dedupe is not null;
create table pb.alert_seen (alert_id uuid not null references pb.alert on delete cascade, staff_id uuid not null references pb.staff on delete cascade,
  seen_at timestamptz not null default now(), primary key (alert_id, staff_id));
create index alert_seen_staff on pb.alert_seen (staff_id);
create function app._alert(p_code text, p_tier text, p_title text, p_body text, p_url text, p_dedupe text default null, p_admin boolean default false)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.alert (code, tier, title, body, url, dedupe, admin_only) values (p_code, p_tier, left(p_title, 200), left(p_body, 1000), p_url, p_dedupe, p_admin)
  on conflict do nothing;
  if not found then return false; end if;
  perform app._bump('alerts');
  return true;
end $$;

create table pb.bug_report (
  id uuid primary key default gen_random_uuid(), at timestamptz not null default now(),
  staff_id uuid references pb.staff, path text, what text not null check (length(what) between 3 and 2000),
  status text not null default 'open' check (status in ('open', 'fixed', 'closed'))
);
create index bug_report_staff on pb.bug_report (staff_id);

create table pb.job_run (
  id bigint generated always as identity primary key, job text not null, at timestamptz not null default now(),
  ms int not null default 0, ok boolean not null, error text
);
create index job_run_job on pb.job_run (job, at desc);
-- The minute tick records each job. The first failure after a success raises an alert and returns alert = true so
-- the server sends the staff email; the first success after a failure clears it.
create function app.job_record(p_job text, p_ok boolean, p_ms int, p_error text default null) returns jsonb language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_prev boolean;
begin
  select ok into v_prev from pb.job_run where job = p_job order by id desc limit 1;
  insert into pb.job_run (job, ok, ms, error) values (left(p_job, 60), p_ok, p_ms, left(p_error, 500));
  delete from pb.job_run where job = p_job and at < now() - interval '14 days';
  if not p_ok and coalesce(v_prev, true) then
    perform app._alert('job_failed', 'urgent', 'A background job failed: ' || p_job, left(p_error, 300), '/admin/health', null, true);
    return jsonb_build_object('alert', 'failed');
  elsif p_ok and v_prev = false then
    return jsonb_build_object('alert', 'recovered');
  end if;
  return jsonb_build_object('alert', null);
end $$;
create function app.staff_emails(p_admin_only boolean default true) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(email::text), '{}') from pb.staff where status = 'active' and (not p_admin_only or role in ('admin', 'super_admin'));
$$;

create table pb.owner_step (
  n int primary key, title text not null, needed_for text not null, how text not null, done_at timestamptz
);
insert into app.audit_tables values ('owner_step');
insert into pb.owner_step (n, title, needed_for, how) values
  (1, 'Code home', 'R1', 'Create the separate GitHub organisation for this brand and approve the Claude GitHub app on it.'),
  (2, 'Server', 'R1', 'Order one small VPS in this brand''s own provider account and share the address and first login once.'),
  (3, 'Cloudflare', 'R1', 'Create a separate Cloudflare account, add the domain, point the registrar at the two Cloudflare nameservers, create the API token.'),
  (4, 'Email sending', 'R1', 'Create a separate AWS account and submit the SES production access form.'),
  (5, 'Backup keys', 'R1', 'Save the two backup keys shown once into the password manager.'),
  (6, 'Telegram bot token', 'R1', 'Get the token from BotFather and store it on the server with: pb secret set TELEGRAM_BOT_TOKEN.'),
  (7, 'First sign-in', 'R1', 'Open /sign-in, set a password, scan the authenticator code, save the recovery codes.'),
  (8, 'Search Console', 'R1', 'Sign in to Google once and click Allow on Admin, SEO, Connect Search Console.'),
  (9, 'Fallback email', 'R1', 'Sign up at the fallback email provider with the brand email.'),
  (10, 'Site facts', 'R1', 'Enter the issuer-approved fees, limits, accepted coins and networks in Admin, SEO facts. Pages stay hidden until then.'),
  (11, 'Card issuer access', 'R2', 'Ask the issuer for API credentials or the portal kit and store the keys with pb secret set.'),
  (12, 'Receiving addresses', 'R3', 'Type the receiving wallet addresses per chain into Admin, Settings, Payments yourself.');

-- ------------------------------------------------------------------------------------------------ visitors and signals
create table pb.visitor (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{8,64}$'),
  first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  first_path text, last_path text, referrer text, utm jsonb not null default '{}', device text,
  views int not null default 0, is_test boolean not null default false
);
create index visitor_last_seen on pb.visitor (last_seen_at desc);
create table pb.visitor_signal (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  visitor text not null references pb.visitor on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{1,40}$'),
  path text not null check (path ~ '^/[^ ]*$' and length(path) <= 500),
  detail jsonb not null default '{}'
);
create index visitor_signal_visitor on pb.visitor_signal (visitor, at desc);
create index visitor_signal_at on pb.visitor_signal (at desc);
create table pb.signal_weight (kind text primary key, points int not null check (points between 0 and 100), label text not null);
insert into app.audit_tables values ('signal_weight');
insert into pb.signal_weight (kind, points, label) values
  ('page_view', 2, 'Viewed a page'), ('fees_view', 8, 'Read the fees page'), ('faq_open', 4, 'Opened a question'),
  ('telegram_click', 25, 'Clicked Open the bot'), ('bot_start', 30, 'Started the bot'), ('bot_message', 15, 'Wrote in the bot'),
  ('form_started', 10, 'Started the email form'), ('lead_form', 25, 'Left an email'), ('game_play', 10, 'Played the prize game'),
  ('return_visit', 10, 'Came back on another day');

-- ------------------------------------------------------------------------------------------------ leads
create table pb.lead (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  name text check (length(name) <= 120), email citext check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  telegram_user_id bigint unique, telegram_username text, message text check (length(message) <= 2000),
  source text not null default 'form' check (source in ('form', 'telegram', 'game', 'staff')),
  form text, path text, visitor text references pb.visitor on delete set null,
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'won', 'lost', 'spam')),
  owner_id uuid references pb.staff on delete set null, claimed_at timestamptz,
  score int not null default 0, level text not null default 'cold' check (level in ('cold', 'warm', 'hot')),
  consent_marketing boolean not null default false, unassigned_alerted_at timestamptz, is_test boolean not null default false,
  check (email is not null or telegram_user_id is not null)
);
create unique index lead_email_open on pb.lead (email) where email is not null and status in ('new', 'contacted', 'qualified');
create index lead_status on pb.lead (status, created_at desc);
create index lead_owner on pb.lead (owner_id);
create index lead_visitor on pb.lead (visitor);
create table pb.lead_note (
  id bigint generated always as identity primary key, lead_id uuid not null references pb.lead on delete cascade,
  at timestamptz not null default now(), staff_id uuid references pb.staff, body text not null check (length(body) between 1 and 2000)
);
create index lead_note_lead on pb.lead_note (lead_id, at desc);
create index lead_note_staff on pb.lead_note (staff_id);
create table pb.consent (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  subject text not null, channel text not null check (channel in ('email', 'telegram', 'cookies')),
  status text not null check (status in ('granted', 'withdrawn')), basis text not null default 'express', source text
);
create index consent_subject on pb.consent (subject, at desc);
-- The Telegram deep link: the token in t.me/<bot>?start=<token> ties a bot start to the visit that clicked.
create table pb.tg_start (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{16,64}$'), visitor text references pb.visitor on delete set null,
  path text, created_at timestamptz not null default now(), used_at timestamptz
);
create index tg_start_visitor on pb.tg_start (visitor);

-- Intent score: points per kind (each kind counts at most 3 times) over 7 days. Hot at 60, warm at 30.
create function app._lead_rescore(p_lead uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead; v_score int; v_level text;
begin
  select * into l from pb.lead where id = p_lead for update;
  if not found or l.visitor is null then return; end if;
  select coalesce(sum(w.points * least(c.n, 3)), 0) into v_score
    from (select kind, count(*) as n from pb.visitor_signal where visitor = l.visitor and at > now() - interval '7 days' group by kind) c
    join pb.signal_weight w on w.kind = c.kind;
  v_level := case when v_score >= 60 then 'hot' when v_score >= 30 then 'warm' else 'cold' end;
  if v_score = l.score and v_level = l.level then return; end if;
  update pb.lead set score = v_score, level = v_level, updated_at = now() where id = p_lead;
  if v_level = 'hot' and l.level <> 'hot' and l.status in ('new', 'contacted', 'qualified') then
    perform app._alert('lead_hot', 'urgent', 'A lead is hot', coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead'), '/staff/leads/' || l.id, 'hot:' || l.id);
  end if;
  perform app._bump('leads');
end $$;

create function app._signal(p_visitor text, p_kind text, p_path text, p_detail jsonb default '{}') returns void language plpgsql
security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_lead uuid;
begin
  insert into pb.visitor_signal (visitor, kind, path, detail) values (p_visitor, p_kind, left(coalesce(nullif(p_path, ''), '/'), 500), coalesce(p_detail, '{}'));
  for v_lead in select id from pb.lead where visitor = p_visitor and status in ('new', 'contacted', 'qualified') loop
    perform app._lead_rescore(v_lead);
  end loop;
end $$;

-- The beacon (visitor-callable through /api/track): one page view or event. 240 a minute per address key.
create function app.track(p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_vid text := p ->> 'vid'; v_kind text := coalesce(p ->> 'kind', 'page_view'); v_path text := coalesce(p ->> 'path', '/');
  v_prev timestamptz;
begin
  if v_vid is null or v_vid !~ '^[A-Za-z0-9_-]{8,64}$' or v_kind !~ '^[a-z][a-z0-9_]{1,40}$' or v_path !~ '^/[^ ]*$' or length(v_path) > 500 then return false; end if;
  if not exists (select 1 from pb.signal_weight where kind = v_kind) and v_kind not in ('page_leave', 'cookie_choice') then return false; end if;
  if not app._rate('track:' || coalesce(p ->> 'ip_key', v_vid), 240, interval '1 minute') then return false; end if;
  select last_seen_at into v_prev from pb.visitor where id = v_vid;
  insert into pb.visitor as v (id, first_path, last_path, referrer, utm, device, views)
  values (v_vid, v_path, v_path, left(p ->> 'referrer', 300), coalesce(p -> 'utm', '{}'), left(p ->> 'device', 12), 1)
  on conflict (id) do update set last_seen_at = now(), last_path = excluded.last_path,
     views = v.views + case when v_kind = 'page_view' then 1 else 0 end;
  perform app._signal(v_vid, v_kind, v_path, coalesce(p -> 'detail', '{}'));
  if v_prev is not null and v_prev::date < now()::date then perform app._signal(v_vid, 'return_visit', v_path); end if;
  perform app._bump('visitors');
  return true;
end $$;

-- A new deep-link token for the "Open the bot" button. 30 an hour per visitor.
create function app.tg_start_new(p_vid text, p_path text, p_token text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_vid is null or p_vid !~ '^[A-Za-z0-9_-]{8,64}$' or p_token !~ '^[A-Za-z0-9_-]{16,64}$' then return false; end if;
  if not app._rate('tgstart:' || p_vid, 30, interval '1 hour') then return false; end if;
  insert into pb.visitor (id, first_path, last_path) values (p_vid, p_path, p_path) on conflict (id) do update set last_seen_at = now();
  insert into pb.tg_start (token, visitor, path) values (p_token, p_vid, left(p_path, 500));
  perform app._signal(p_vid, 'telegram_click', coalesce(p_path, '/'));
  return true;
end $$;

-- Every form posts here (visitor-callable through /api/lead). 5 an hour per address key. One open lead per email.
create function app.lead_capture(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_email citext := nullif(lower(trim(p ->> 'email')), '')::citext; v_vid text := p ->> 'vid';
  v_id uuid; v_new boolean := false; v_source text := coalesce(p ->> 'source', 'form');
begin
  if v_email is null or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if v_source not in ('form', 'game') then v_source := 'form'; end if;
  if not app._rate('lead:' || coalesce(p ->> 'ip_key', v_email::text), 5, interval '1 hour') then
    raise exception 'Too many tries. Wait an hour, or open the Telegram bot.' using errcode = '22023';
  end if;
  if v_vid is not null and v_vid ~ '^[A-Za-z0-9_-]{8,64}$' then
    insert into pb.visitor (id, first_path, last_path) values (v_vid, p ->> 'path', p ->> 'path') on conflict (id) do update set last_seen_at = now();
  else v_vid := null; end if;
  select id into v_id from pb.lead where email = v_email and status in ('new', 'contacted', 'qualified');
  if v_id is null then
    insert into pb.lead (name, email, message, source, form, path, visitor, consent_marketing, is_test)
    values (nullif(left(trim(p ->> 'name'), 120), ''), v_email, nullif(left(trim(p ->> 'message'), 2000), ''), v_source,
            left(p ->> 'form', 40), left(p ->> 'path', 500), v_vid, coalesce((p ->> 'consent_marketing')::boolean, false), v_email like '%@example.test')
    returning id into v_id;
    v_new := true;
    perform app._log('lead_new', 'New lead from the ' || coalesce(p ->> 'form', 'site') || ' form', '/staff/leads/' || v_id);
  else
    update pb.lead set updated_at = now(), visitor = coalesce(visitor, v_vid),
           message = coalesce(nullif(left(trim(p ->> 'message'), 2000), ''), message),
           consent_marketing = consent_marketing or coalesce((p ->> 'consent_marketing')::boolean, false) where id = v_id;
  end if;
  if coalesce((p ->> 'consent_marketing')::boolean, false) then
    insert into pb.consent (subject, channel, status, source) values (v_email::text, 'email', 'granted', left(p ->> 'form', 40));
  end if;
  if v_vid is not null then perform app._signal(v_vid, 'lead_form', coalesce(p ->> 'path', '/')); end if;
  perform app._lead_rescore(v_id);
  perform app._bump('leads');
  return jsonb_build_object('lead_id', v_id, 'created', v_new, 'email', v_email);
end $$;

-- Tick job: a new lead nobody claimed after the set minutes raises one alert and one to-do.
create function app.job_leads_unassigned() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l record; n int := 0;
begin
  for l in select id, coalesce(name, email::text, '@' || telegram_username, 'Telegram lead') as who from pb.lead
            where status = 'new' and owner_id is null and unassigned_alerted_at is null and not is_test
              and created_at < now() - make_interval(mins => app._setting_num('lead_unassigned_minutes', 10)::int) for update loop
    perform app._alert('lead_unassigned', 'normal', 'A lead is waiting for an owner', l.who, '/staff/leads/' || l.id, 'unassigned:' || l.id);
    perform app._todo('Claim the lead: ' || l.who, '/staff/leads/' || l.id, 'lead', 'lead:' || l.id);
    update pb.lead set unassigned_alerted_at = now() where id = l.id;
    n := n + 1;
  end loop;
  return n;
end $$;
-- Tick job: signals older than 180 days and rate limit windows older than 2 days are removed.
create function app.job_purge() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  delete from app.rate_limit_hits where window_start < now() - interval '2 days';
  delete from pb.tg_start where created_at < now() - interval '30 days';
  delete from pb.visitor_signal where at < now() - interval '180 days';
  get diagnostics n = row_count;
  delete from pb.visitor v where v.last_seen_at < now() - interval '180 days' and not exists (select 1 from pb.lead l where l.visitor = v.id);
  return n;
end $$;

-- ------------------------------------------------------------------------------------------------ door handlers
create function app._lead_json(l pb.lead) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', l.id, 'created_at', l.created_at, 'updated_at', l.updated_at, 'name', l.name, 'email', l.email,
    'telegram_username', l.telegram_username, 'has_telegram', l.telegram_user_id is not null, 'message', l.message, 'source', l.source,
    'form', l.form, 'path', l.path, 'visitor', l.visitor, 'status', l.status, 'owner_id', l.owner_id,
    'owner', (select s.name from pb.staff s where s.id = l.owner_id), 'score', l.score, 'level', l.level, 'is_test', l.is_test);
$$;
create function app._leads_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(app._lead_json(l) order by l.created_at desc), '[]') from (
    select * from pb.lead l where (coalesce(p ->> 'status', 'open') = 'all' or (p ->> 'status' = 'mine' and l.owner_id = p_staff)
        or (coalesce(p ->> 'status', 'open') = 'open' and l.status in ('new', 'contacted', 'qualified')) or l.status = p ->> 'status')
     order by l.created_at desc limit 300) l;
$$;
create function app._lead_get(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead;
begin
  select * into l from pb.lead where id = (p ->> 'id')::uuid;
  if not found then return null; end if;
  return jsonb_build_object('lead', app._lead_json(l),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.at, 'body', n.body, 'by', (select s.name from pb.staff s where s.id = n.staff_id)) order by n.at desc) from pb.lead_note n where n.lead_id = l.id), '[]'),
    'signals', coalesce((select jsonb_agg(x order by x.at desc) from (select g.at, g.kind, g.path, coalesce(w.label, g.kind) as label from pb.visitor_signal g left join pb.signal_weight w on w.kind = g.kind where g.visitor = l.visitor order by g.at desc limit 100) x), '[]'));
end $$;
-- Claim: the first to take an unowned lead owns it. An admin may reassign.
create function app._lead_claim(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead; v_to uuid := coalesce((p ->> 'to')::uuid, p_staff);
begin
  select * into l from pb.lead where id = (p ->> 'id')::uuid for update;
  if not found then raise exception 'No such lead.' using errcode = 'P0002'; end if;
  if v_to <> p_staff and current_setting('app.staff_role', true) not in ('admin', 'super_admin') then raise exception 'Only an administrator can assign a lead to someone else.' using errcode = '42501'; end if;
  if l.owner_id is not null and l.owner_id <> p_staff and current_setting('app.staff_role', true) not in ('admin', 'super_admin') then
    raise exception 'This lead already has an owner.' using errcode = '42501';
  end if;
  if not exists (select 1 from pb.staff where id = v_to and status = 'active') then raise exception 'That person is not active.' using errcode = '22023'; end if;
  update pb.lead set owner_id = v_to, claimed_at = now(), updated_at = now() where id = l.id;
  perform app._todo_close('lead:' || l.id);
  perform app._log('lead_claim', 'Lead claimed', '/staff/leads/' || l.id);
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
create function app._lead_release(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.lead set owner_id = null, claimed_at = null, updated_at = now() where id = (p ->> 'id')::uuid
     and (owner_id = p_staff or current_setting('app.staff_role', true) in ('admin', 'super_admin'));
  if not found then raise exception 'You do not own this lead.' using errcode = '42501'; end if;
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
create function app._lead_set_status(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p ->> 'status' not in ('new', 'contacted', 'qualified', 'won', 'lost', 'spam') then raise exception 'Unknown status.' using errcode = '22023'; end if;
  update pb.lead set status = p ->> 'status', updated_at = now() where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such lead.' using errcode = 'P0002'; end if;
  if p ->> 'status' not in ('new') then perform app._todo_close('lead:' || (p ->> 'id')); end if;
  perform app._log('lead_status', 'Lead marked ' || (p ->> 'status'), '/staff/leads/' || (p ->> 'id'));
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
create function app._lead_note(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.lead_note (lead_id, staff_id, body) values ((p ->> 'id')::uuid, p_staff, trim(p ->> 'body'));
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
create function app._visitors(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'live', (select count(*) from pb.visitor where last_seen_at > now() - interval '5 minutes'),
    'today', (select count(*) from pb.visitor where last_seen_at >= date_trunc('day', now())),
    'rows', coalesce((select jsonb_agg(x order by x.last_seen_at desc) from (
      select v.id, v.first_seen_at, v.last_seen_at, v.last_path, v.first_path, v.referrer, v.device, v.views, v.utm,
             v.last_seen_at > now() - interval '5 minutes' as live,
             (select l.id from pb.lead l where l.visitor = v.id order by l.created_at desc limit 1) as lead_id,
             (select count(*) from pb.visitor_signal g where g.visitor = v.id and g.kind = 'telegram_click') as bot_clicks
        from pb.visitor v order by v.last_seen_at desc limit 200) x), '[]'));
$$;
create function app._todos(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'url', url, 'source', source, 'due', due, 'created_at', created_at,
    'done_at', done_at, 'snoozed_until', snoozed_until) order by created_at desc), '[]')
    from (select * from pb.todo where (p ->> 'show' = 'done' and done_at is not null)
       or (coalesce(p ->> 'show', 'open') = 'open' and done_at is null and (snoozed_until is null or snoozed_until < now())) order by created_at desc limit 300) t;
$$;
create function app._todo_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.todo (title, due, source) values (trim(p ->> 'title'), nullif(p ->> 'due', '')::date, 'manual');
  perform app._bump('todos');
  return jsonb_build_object('ok', true);
end $$;
create function app._todo_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.todo set done_at = now(), done_by = p_staff where id = (p ->> 'id')::uuid and done_at is null;
  perform app._bump('todos');
  return jsonb_build_object('ok', found);
end $$;
create function app._todo_snooze(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.todo set snoozed_until = now() + interval '1 day' where id = (p ->> 'id')::uuid and done_at is null;
  perform app._bump('todos');
  return jsonb_build_object('ok', found);
end $$;
create function app._alerts(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select a.id, a.code, a.tier, a.title, a.body, a.url, a.created_at,
           exists (select 1 from pb.alert_seen s where s.alert_id = a.id and s.staff_id = p_staff) as seen
      from pb.alert a where (not a.admin_only or current_setting('app.staff_role', true) in ('admin', 'super_admin'))
     order by a.created_at desc limit 100) x;
$$;
create function app._alerts_seen(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.alert_seen (alert_id, staff_id) select a.id, p_staff from pb.alert a on conflict do nothing;
  perform app._bump('alerts');
  return jsonb_build_object('ok', true);
end $$;
create function app._activity(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
    select a.at, a.kind, a.summary, a.url, (select s.name from pb.staff s where s.id = a.actor) as actor
      from pb.activity a where (p ->> 'staff') is null or a.actor = (p ->> 'staff')::uuid order by a.at desc limit 200) x;
$$;
create function app._bug_report(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  insert into pb.bug_report (staff_id, path, what) values (p_staff, left(p ->> 'path', 300), trim(p ->> 'what')) returning id into v;
  perform app._alert('bug_report', 'normal', 'A bug was reported', left(p ->> 'what', 200), '/admin/health', null, true);
  return jsonb_build_object('id', v);
end $$;
create function app._bugs(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'at', b.at, 'path', b.path, 'what', b.what, 'status', b.status,
    'by', (select s.name from pb.staff s where s.id = b.staff_id)) order by b.at desc), '[]') from pb.bug_report b;
$$;
create function app._bug_set_status(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.bug_report set status = p ->> 'status' where id = (p ->> 'id')::uuid;
  return jsonb_build_object('ok', found);
end $$;
create function app._health(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'jobs', coalesce((select jsonb_agg(x order by x.job) from (select distinct on (job) job, at, ok, ms, error from pb.job_run order by job, id desc) x), '[]'),
    'owner_steps', coalesce((select jsonb_agg(jsonb_build_object('n', n, 'title', title, 'needed_for', needed_for, 'how', how, 'done_at', done_at) order by n) from pb.owner_step), '[]'),
    'schema', app.db_schema(), 'audit_chain_ok', app.audit_chain_ok());
$$;
create function app._owner_step_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.owner_step set done_at = case when coalesce((p ->> 'done')::boolean, true) then now() end where n = (p ->> 'n')::int;
  return jsonb_build_object('ok', found);
end $$;
create function app._signal_weights(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'points', points, 'label', label) order by points desc), '[]') from pb.signal_weight;
$$;
create function app._signal_weight_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.signal_weight set points = (p ->> 'points')::int where kind = p ->> 'kind';
  return jsonb_build_object('ok', found);
end $$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'leads', '_leads_list'), ('staff_read', 'lead', '_lead_get'), ('staff_do', 'lead_claim', '_lead_claim'),
  ('staff_do', 'lead_release', '_lead_release'), ('staff_do', 'lead_set_status', '_lead_set_status'), ('staff_do', 'lead_note', '_lead_note'),
  ('staff_read', 'visitors', '_visitors'), ('staff_read', 'todos', '_todos'), ('staff_do', 'todo_add', '_todo_add'),
  ('staff_do', 'todo_done', '_todo_done'), ('staff_do', 'todo_snooze', '_todo_snooze'),
  ('staff_read', 'alerts', '_alerts'), ('staff_do', 'alerts_seen', '_alerts_seen'), ('staff_read', 'activity', '_activity'),
  ('staff_do', 'bug_report', '_bug_report'), ('admin_read', 'bugs', '_bugs'), ('admin_do', 'bug_set_status', '_bug_set_status'),
  ('admin_read', 'health', '_health'), ('admin_do', 'owner_step_done', '_owner_step_done'),
  ('admin_read', 'signal_weights', '_signal_weights'), ('admin_do', 'signal_weight_set', '_signal_weight_set');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 3, applied_at = now();
