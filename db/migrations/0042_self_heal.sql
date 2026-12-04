-- 0042: site errors, self-healing and the Admin's quiet inbox (Almash REQ-049, REQ-056, REQ-046; CarmaCars REQ-001, release 50).
-- ported from carmacars 4701_r50_site_errors, 4800_r50_self_heal, 5051_r50_admin_email_quiet, 5052_r50_crash_todo_groups and
-- 5063_r50_admin_now_cap, through the kit 0.2.1 templates sql/site-errors.sql.tmpl, sql/self-heal.sql.tmpl and
-- sql/admin-email-quiet.sql.tmpl (packages/kit/src/sql), as the other brands did it (docs/changes/0042_self_heal.md).
-- Changed for PiggyBank: the new tables are in schema pb and the functions in schema app; the server holds no table privilege,
-- so no table is granted to any role and the server reaches them only through functions; the To do is pb.todo (one open row per
-- crash by its dedupe key, with no email), the alert is app._alert (urgent, Admins only), the audit is app._audit_write (hash
-- chain), the staff table is pb.staff and the outbox is pb.notification_outbox with its `code`. Only database fixes are kept:
-- PiggyBank runs on its own server with no heal agent, so the server actions, their queue and the agent role are left out.
-- Admin pages read and change through the door (app._heal_status and the other underscore functions). Money (card top-ups,
-- the ledger, payouts, concierge payments, the issuer) is never fixed automatically: app._heal_is_money, app._heal_run_action.


-- ==================================================================== kit sql/site-errors.sql.tmpl
create table pb.site_error (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  kind       text not null check (kind in ('crash', 'server')),
  path       text not null check (char_length(path) between 1 and 300),
  message    text not null check (char_length(message) between 1 and 500),
  digest     text check (digest is null or char_length(digest) <= 100),
  signature  text not null
);
create index site_error_at on pb.site_error (at desc);

create table pb.crash_group (
  todo_id    uuid primary key references pb.todo (id) on delete cascade,
  signature  text not null,
  message    text not null,
  reports    integer not null default 0 check (reports >= 0),
  pages      text[] not null default '{}',
  first_at   timestamptz not null default now(),
  last_at    timestamptz not null default now()
);
create index crash_group_signature on pb.crash_group (signature);
create index crash_group_last on pb.crash_group (last_at);

do $$
declare t text;
begin
  foreach t in array array['site_error', 'crash_group'] loop
    execute format('alter table pb.%I enable row level security', t);
    execute format('revoke all on pb.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- an error's message with addresses, page paths and numbers taken out (an error code like #441 kept): the same error on
-- every page is one signature
create function app._error_signature(p_message text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select left(btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(p_message, ''),
           'https?://\S+', '<url>', 'g'),
           '(^|[\s(''"`])/[^\s)''"`]*', '\1<path>', 'g'),
           '(?<![#\d])\d+', 'N', 'g'),
           '\s+', ' ', 'g')), 300)
$$;

-- an error message with e-mail addresses and phone numbers taken out (the kit's server error row does not do it)
create function app._site_error_mask(p_message text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select regexp_replace(regexp_replace(regexp_replace(coalesce(p_message, ''), '[^\s@()''"=,<>]+@[^\s@()''"=,<>]+\.[A-Za-z]{2,}', '[email]', 'g'),
                        '\+?\d[\d\s().-]{7,}\d', '[number]', 'g'),
                        '[A-Za-z0-9_+/=.-]{24,}', '[token]', 'g')
$$;

-- a page path with any segment that looks like an id, token or address turned into /:id (a path can hold a link token)
create function app._site_error_path(p_path text) returns text
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select regexp_replace(p_path, '/([^/]*[@%=][^/]*|[0-9a-fA-F-]{36}|[A-Za-z]{1,4}-[0-9]{3,}|[0-9]{3,}|[A-Za-z0-9_.~+-]{20,})(?=/|$)', '/:id', 'g')
$$;

-- the To do's title from its group
create function app._crash_todo_write(p_todo uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g pb.crash_group;
begin
  select * into g from pb.crash_group where todo_id = p_todo;
  if g.todo_id is null then return; end if;
  update pb.todo set title = left('Website crash' || case when g.reports > 1 then format(' (%s times on %s %s)', g.reports, cardinality(g.pages),
                                    case when cardinality(g.pages) = 1 then 'page' else 'pages' end) else '' end || ': ' || g.message, 200)
   where id = p_todo;
  perform app._bump('todos');
end $$;

-- p: kind (crash or server), path, message, digest. Answers ok, limited or skipped.
create function app.site_error_log(p jsonb) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_kind text := case when p ->> 'kind' in ('crash', 'server') then p ->> 'kind' end;
  v_msg  text := left(coalesce(nullif(btrim(app._site_error_mask(p ->> 'message')), ''), 'Unknown error'), 500);
  v_path text := split_part(split_part(btrim(coalesce(p ->> 'path', '')), '?', 1), '#', 1);
  v_sig  text := app._error_signature(v_msg);
  v_todo uuid;
begin
  if v_kind is null then return 'skipped'; end if;
  -- a public route logs crashes: the path must be a site path of at most 300 characters, never a web address or free text
  if v_path = '' then v_path := '/'; end if;
  if v_path !~ '^/[A-Za-z0-9._~%/@+=,:;!$&*()-]*$' or char_length(v_path) > 300 then return 'skipped'; end if;
  -- at most 10 an hour from one address (ip_key is a salted hash made by the server, never an address)
  if coalesce(p ->> 'ip_key', '') <> '' and not app._rate('site_error:' || left(p ->> 'ip_key', 64), 10, interval '1 hour') then return 'limited'; end if;
  -- a flood (a loop in one browser, a bot) is cut at 300 an hour
  if (select count(*) from pb.site_error where at > now() - interval '1 hour') >= 300 then return 'limited'; end if;
  delete from pb.site_error where at < now() - interval '30 days';
  v_path := app._site_error_path(v_path);
  insert into pb.site_error (kind, path, message, digest, signature) values (v_kind, v_path, v_msg, left(p ->> 'digest', 100), v_sig);
  select g.todo_id into v_todo from pb.crash_group g join pb.todo t on t.id = g.todo_id
   where g.signature = v_sig and t.done_at is null order by g.first_at desc limit 1;
  if v_todo is null then
    -- a quiet To do: it never emails or alerts anyone, so a crash cannot flood the team
    insert into pb.todo (title, url, source, dedupe) values (left('Website crash: ' || v_msg, 200), '/admin/self-healing', 'crash', 'crash:' || md5(v_sig)) returning id into v_todo;
    insert into pb.crash_group (todo_id, signature, message) values (v_todo, v_sig, v_msg);
  end if;
  update pb.crash_group set reports = reports + 1, last_at = now(), message = v_msg,
         pages = case when v_path = any (pages) or cardinality(pages) >= 10 then pages else pages || v_path end
   where todo_id = v_todo;
  perform app._crash_todo_write(v_todo);
  return 'ok';
end $$;

-- an open crash To do whose error has not come back for 24 hours closes by itself; a later report opens a new one
create function app.crash_todos_sweep(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_n integer;
begin
  update pb.todo t set done_at = p_now
    from pb.crash_group g
   where g.todo_id = t.id and t.done_at is null and g.last_at < p_now - interval '24 hours';
  get diagnostics v_n = row_count;
  if v_n > 0 then
    perform app._audit_write('crash_todos_sweep', 'site', null, jsonb_build_object('closed', v_n, 'note', 'No new reports for 24 hours'));
    perform app._bump('todos');
  end if;
  return v_n;
end $$;

-- the Admin's view: the error groups of the last days, newest first (no person, no query string)
create function app._site_errors(p_staff uuid, p jsonb) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x ->> 'last_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('signature', e.signature, 'kind', min(e.kind), 'message', (array_agg(e.message order by e.at desc))[1], 'count', count(*),
             'pages', (array_agg(distinct e.path))[1:10], 'first_at', min(e.at), 'last_at', max(e.at)) x
      from pb.site_error e
     where e.at > now() - make_interval(hours => least(greatest(coalesce(nullif(p ->> 'hours', '')::integer, 72), 1), 720))
     group by e.signature limit 100) q
$$;

do $$
declare f text;
begin
  foreach f in array array['app.site_error_log(jsonb)', 'app.crash_todos_sweep(timestamptz)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;


-- ==================================================================== kit sql/self-heal.sql.tmpl
create table pb.heal_setting (
  id                         boolean primary key default true check (id),
  enabled                    boolean not null default true,
  error_spike_count          integer not null default 12 check (error_spike_count between 2 and 10000),
  error_window_minutes       integer not null default 15 check (error_window_minutes between 5 and 240),
  max_attempts_per_incident  integer not null default 4 check (max_attempts_per_incident between 1 and 20),
  breaker_failures           integer not null default 4 check (breaker_failures between 2 and 50),
  max_new_per_tick           integer not null default 20 check (max_new_per_tick between 1 and 200),
  updated_at                 timestamptz not null default now()
);
insert into pb.heal_setting default values;

-- the whitelist: kind db runs in app._heal_run_action, kind server is queued for the heal agent
create table pb.heal_action (
  key          text primary key check (key ~ '^[a-z][a-z0-9_]{2,40}$'),
  label        text not null,
  kind         text not null check (kind in ('db', 'server')),
  description  text not null,
  sort         integer not null default 100
);
insert into pb.heal_action (key, label, kind, description, sort) values
  ('rerun_job', 'Run the failed job again', 'db', 'The minute tick runs the failed job again at its next minute, once (never a money job).', 10),
  ('requeue_outbox', 'Send failed emails again', 'db', 'Emails that failed in the last day on a passing error (a timeout, a limit, the provider down) go back to the queue for one more try, once each.', 20),
  ('purge_expired', 'Clear expired limits', 'db', 'Rate limit counts past their time are removed.', 30),
  ('resync_sequences', 'Repair id counters', 'db', 'A table''s id counter left behind its highest id (after a restore or a copy every insert failed with a duplicate key) is moved past it. Never lowers a counter.', 40),
  ('recheck', 'Wait and check again', 'db', 'Nothing is changed: the problem is checked again after the wait (a single failure is often a passing hiccup).', 50);

create table pb.heal_playbook (
  id                    uuid primary key default gen_random_uuid(),
  key                   text not null unique check (key ~ '^[a-z0-9][a-z0-9_.-]{2,80}$'),
  title                 text not null check (char_length(title) between 3 and 200),
  source                text not null check (source in ('tick', 'queue', 'site_error')),
  match_key             text check (match_key is null or char_length(match_key) <= 300),
  match_pattern         text check (match_pattern is null or char_length(match_pattern) <= 300),
  match_state           text check (match_state is null or char_length(match_state) <= 100),
  action                text not null references pb.heal_action (key),
  params                jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  priority              integer not null default 100,
  max_attempts          integer not null default 1 check (max_attempts between 1 and 10),
  cooldown_minutes      integer not null default 10 check (cooldown_minutes between 0 and 1440),
  verify_minutes        integer not null default 2 check (verify_minutes between 1 and 240),
  enabled               boolean not null default true,
  successes             integer not null default 0,
  failures              integer not null default 0,
  consecutive_failures  integer not null default 0,
  last_run_at           timestamptz,
  disabled_at           timestamptz,
  disabled_reason       text,
  builtin               boolean not null default false,
  learned_from          text,
  created_by            uuid references pb.staff (id) on delete set null,
  from_incident         uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create table pb.heal_incident (
  id                uuid primary key default gen_random_uuid(),
  number            bigint generated always as identity unique,
  fingerprint       text not null check (char_length(fingerprint) <= 400),
  source            text not null check (source in ('tick', 'queue', 'site_error')),
  key               text not null,
  title             text not null,
  detail            text,
  state             text,
  path              text,
  evidence          jsonb not null default '{}'::jsonb,
  money             boolean not null default false,
  status            text not null default 'open' check (status in ('open', 'healing', 'healed', 'escalated')),
  first_seen        timestamptz not null default now(),
  last_seen         timestamptz not null default now(),
  seen_count        integer not null default 1,
  attempts          integer not null default 0,
  next_try_at       timestamptz not null default now(),
  healed_at         timestamptz,
  healed_by         text check (healed_by is null or healed_by in ('playbook', 'itself', 'staff')),
  escalated_at      timestamptz,
  escalation_reason text,
  todo_id           uuid references pb.todo (id) on delete set null,
  bug_report_id     uuid,
  resolved_by       uuid references pb.staff (id) on delete set null,
  resolution_note   text,
  saved_playbook_id uuid references pb.heal_playbook (id) on delete set null,
  keep_open         boolean not null default false,
  updated_at        timestamptz not null default now(),
  check ((status = 'healed') = (healed_at is not null)),
  check (status <> 'escalated' or escalated_at is not null)
);
create unique index heal_incident_open_uq on pb.heal_incident (fingerprint) where status <> 'healed';
create index heal_incident_status_idx on pb.heal_incident (status, last_seen desc);
create index heal_incident_fp_idx on pb.heal_incident (fingerprint, healed_at desc);

create table pb.heal_attempt (
  id            uuid primary key default gen_random_uuid(),
  incident_id   uuid not null references pb.heal_incident (id) on delete cascade,
  playbook_id   uuid references pb.heal_playbook (id) on delete set null,
  action        text not null references pb.heal_action (key),
  params        jsonb not null default '{}'::jsonb,
  started_at    timestamptz not null default now(),
  result        text not null check (result in ('ok', 'error', 'queued', 'refused')),
  verified      boolean,
  verified_at   timestamptz,
  check_after   timestamptz,
  details       jsonb not null default '{}'::jsonb
);
create index heal_attempt_incident_idx on pb.heal_attempt (incident_id, started_at desc);
create index heal_attempt_pending_idx on pb.heal_attempt (check_after) where verified is null;

-- the minute tick's last result per job, and the jobs a fix asked to run again
create table pb.heal_tick_run (
  job        text primary key check (job ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  ok         boolean not null,
  error      text,
  at         timestamptz not null default now(),
  fails_24h  integer not null default 0
);
create table pb.heal_rerun (
  job          text primary key check (job ~ '^[A-Za-z0-9_.:-]{1,80}$'),
  requested_at timestamptz not null default now()
);

create index heal_playbook_action_idx on pb.heal_playbook (action);
create index heal_playbook_created_by_idx on pb.heal_playbook (created_by);
create index heal_incident_todo_idx on pb.heal_incident (todo_id);
create index heal_incident_resolved_by_idx on pb.heal_incident (resolved_by);
create index heal_incident_saved_playbook_idx on pb.heal_incident (saved_playbook_id);
create index heal_attempt_playbook_idx on pb.heal_attempt (playbook_id);
create index heal_attempt_action_idx on pb.heal_attempt (action);

do $$
declare t text;
begin
  foreach t in array array['heal_setting', 'heal_action', 'heal_playbook', 'heal_incident', 'heal_attempt', 'heal_tick_run', 'heal_rerun'] loop
    execute format('alter table pb.%I enable row level security', t);
    execute format('revoke all on pb.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ================================================================ helpers
-- money is never fixed automatically
create function app._heal_is_money(p_source text, p_key text, p_detail text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_key, '') ~* '(payment|deposit|payout|refund|charge|capture|invoice|statement|commission|reconcil|ledger|debit|bank|finance|money|reward|card|issuer|top.?up|wallet|crypto|funding|concierge|licen[cs]e|transfer|settle|accounting|referral|commission)'
      or (p_source = 'tick' and coalesce(p_detail, '') ~* '(payment|deposit|payout|refund|charge|capture|invoice|statement|commission|reconcil|ledger|top.?up|wallet|funding|issuer)')
$$;

create function app._heal_audit(p_action text, p_subject text, p_detail jsonb, p_staff uuid default null) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._audit_write(p_action, 'self_healing', p_subject, coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('by', coalesce(p_staff::text, 'self-healing')))
$$;

create function app._heal_admin(p_staff uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.staff s where s.id = p_staff and s.status = 'active' and coalesce(s.role in ('super_admin', 'admin'), false))
$$;

-- the first active Admin: the reporter of the bug reports the engine files
create function app._heal_reporter() returns uuid
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.id from pb.staff s where s.status = 'active' and coalesce(s.role in ('super_admin', 'admin'), false) order by s.id limit 1
$$;

-- one urgent alert for the Admins (the bell, the push and the bot pick it up from pb.alert, admin only)
create function app._heal_alert_admins(p_code text, p_title text, p_body text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._alert(p_code, 'urgent', p_title, p_body, '/admin/self-healing', null, true)
$$;

-- the tick reports each job's result; it gets back the jobs a fix asked to run again (claimed, so each runs once)
create function app.heal_tick_report(p jsonb, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r jsonb; v_out jsonb;
begin
  for r in select x from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) x limit 200 loop
    continue when coalesce(r ->> 'name', '') !~ '^[A-Za-z0-9_.:-]{1,80}$';
    insert into pb.heal_tick_run as t (job, ok, error, at, fails_24h)
    values (r ->> 'name', coalesce((r ->> 'ok')::boolean, false), left(r ->> 'error', 300), p_now, case when coalesce((r ->> 'ok')::boolean, false) then 0 else 1 end)
    on conflict (job) do update set ok = excluded.ok, error = excluded.error, at = excluded.at,
       fails_24h = case when excluded.ok then t.fails_24h * (case when t.at > p_now - interval '24 hours' then 1 else 0 end)
                        else (case when t.at > p_now - interval '24 hours' then t.fails_24h else 0 end) + 1 end;
  end loop;
  with c as (delete from pb.heal_rerun returning job) select coalesce(jsonb_agg(job order by job), '[]'::jsonb) into v_out from c;
  return v_out;
end $$;

-- ================================================================ the signals: every problem now, one row each
create function app._heal_signals(p_now timestamptz default now())
returns table (source text, key text, fingerprint text, title text, detail text, state text, path text, evidence jsonb)
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
#variable_conflict use_column
declare
  s pb.heal_setting;
begin
  select * into s from pb.heal_setting;
  -- the minute tick: a job whose latest run failed in the last 2 hours
  return query
    select 'tick'::text, t.job, 'tick:' || t.job, 'Scheduled job failed: ' || t.job, left(coalesce(t.error, 'error'), 500), 'failed'::text, null::text,
           jsonb_build_object('at', t.at, 'failures_24h', t.fails_24h)
      from pb.heal_tick_run t where not t.ok and t.at > p_now - interval '2 hours' and t.job <> 'heal';
  -- the email outbox: failures on a passing error, and mail an hour past due
  return query
    select 'queue'::text, q.k, 'queue:' || q.k, q.t, format('%s emails, the oldest since %s', q.n, to_char(q.oldest at time zone 'America/Toronto', 'Mon DD HH24:MI')),
           q.st, null::text, jsonb_build_object('count', q.n, 'oldest', q.oldest)
      from (
        select 'outbox_failed' k, 'Emails failed to send' t, 'failed' st, count(*) n, min(o.created_at) oldest from pb.notification_outbox o
         where o.status = 'failed' and o.created_at > p_now - interval '24 hours' and coalesce(o.last_error, '') !~* 'self-healing'
           and coalesce(o.last_error, '') ~* '(timeout|timed out|throttl|rate|limit|429|5[0-9][0-9]|unavailable|network|fetch failed|ECONN|socket|account)'
        union all
        select 'outbox_backlog', 'Emails not going out', 'backlog', count(*), min(o.send_after) from pb.notification_outbox o
         where o.status = 'queued' and o.send_after < p_now - interval '60 minutes' and o.created_at > p_now - interval '2 days'
      ) q where q.n >= case when q.st = 'backlog' then 5 else 1 end;
  -- error spikes on one page in the window: only with a server error among them (browser crash reports come from a public beacon and cannot be forged into an urgent alert)
  if true then
    return query execute $q$
      with e as (
        select regexp_replace(split_part(x.path, '?', 1), '/([0-9a-fA-F-]{36}|[A-Za-z]{1,4}-[0-9]{3,}|[0-9]{3,}|[A-Za-z0-9_-]{20,})(?=/|$)', '/:id', 'g') pg,
               x.kind, x.message, x.digest, x.at
          from pb.site_error x where x.at > $1 - make_interval(mins => $2))
      select 'site_error'::text, e.pg, 'site_error:' || e.pg, format('Error spike on %s', e.pg),
             left((array_agg(e.message order by e.at desc))[1], 500),
             case when bool_or(e.kind = 'server') then 'server' else 'crash' end, e.pg,
             jsonb_build_object('count', count(*), 'window_minutes', $2, 'kinds', to_jsonb(array_agg(distinct e.kind)),
               'messages', (select jsonb_agg(m) from (select distinct left(y.message, 200) m from e y where y.pg = e.pg limit 5) mm))
        from e group by e.pg having count(*) >= $3 and bool_or(e.kind = 'server')$q$ using p_now, s.error_window_minutes, s.error_spike_count;
  end if;
end $$;

-- ================================================================ the actions (the whitelist; every one idempotent)
create function app._heal_run_action(p_action text, p_params jsonb, i pb.heal_incident, p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  a pb.heal_action;
  v_n integer := 0; v_m integer := 0; v_k integer := 0;
  v_job text := coalesce(nullif(p_params ->> 'job', ''), i.key);
  r record;
begin
  select * into a from pb.heal_action where key = p_action;
  if a.key is null then raise exception 'Not a whitelisted action: %', p_action using errcode = '42501'; end if;
  if i.money or app._heal_is_money(i.source, i.key, i.detail) then raise exception 'Money is never fixed automatically' using errcode = '42501'; end if;
  case p_action
  when 'rerun_job' then
    if v_job !~ '^[A-Za-z0-9_.:-]{1,80}$' or not exists (select 1 from pb.heal_tick_run where job = v_job) then
      raise exception 'No tick job named %', v_job using errcode = 'P0002';
    end if;
    if app._heal_is_money('tick', v_job, v_job) then raise exception 'Money is never fixed automatically' using errcode = '42501'; end if;
    insert into pb.heal_rerun (job, requested_at) values (v_job, p_now) on conflict (job) do update set requested_at = excluded.requested_at;
    return jsonb_build_object('job', v_job, 'queued', true);
  when 'requeue_outbox' then
    update pb.notification_outbox set status = 'queued', send_after = p_now, attempts = least(attempts, 5),
           last_error = left(coalesce(last_error, '') || ' (sent again by self-healing)', 1000)
     where status = 'failed' and created_at > p_now - interval '24 hours' and coalesce(last_error, '') !~* 'self-healing'
       and coalesce(last_error, '') ~* '(timeout|timed out|throttl|rate|limit|429|5[0-9][0-9]|unavailable|network|fetch failed|ECONN|socket|account)';
    get diagnostics v_n = row_count;
    return jsonb_build_object('emails', v_n);
  when 'purge_expired' then
    delete from app.rate_limit_hits where window_start < p_now - interval '1 day';
    get diagnostics v_n = row_count;
    return jsonb_build_object('rate_limit_hits', v_n);
  when 'resync_sequences' then
    for r in select s.oid::regclass seq, t.oid::regclass tbl, c.attname col
               from pg_class s join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
               join pg_class t on t.oid = d.refobjid join pg_attribute c on c.attrelid = t.oid and c.attnum = d.refobjsubid
               join pg_namespace n on n.oid = t.relnamespace
              where s.relkind = 'S' and n.nspname in ('app', 'pb') loop
      execute format('select coalesce(max(%I), 0) from %s', r.col, r.tbl) into v_n;
      execute format('select last_value from %s', r.seq) into v_m;
      if v_n > v_m then execute format('select setval(%L, %s)', r.seq, v_n); v_k := v_k + 1; end if;
    end loop;
    return jsonb_build_object('counters_moved', v_k);
  when 'recheck' then
    return jsonb_build_object('waited', true);
  else
    raise exception 'No runner for %', p_action using errcode = '42501';
  end case;
end $$;

-- ================================================================ escalation (once per incident)
create function app._heal_escalate(p_incident uuid, p_reason text, p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  i pb.heal_incident;
  v_todo uuid;
  v_bug uuid;
  v_rep uuid := app._heal_reporter();
  v_tried text;
begin
  select * into i from pb.heal_incident where id = p_incident for update;
  if i.id is null or i.escalated_at is not null or i.status = 'healed' then return; end if;
  select string_agg(format('%s: %s%s', to_char(t.started_at at time zone 'America/Toronto', 'Mon DD HH24:MI'), coalesce(p.title, t.action),
                           case when t.verified then ' (cleared)' when t.verified is false then ' (did not clear)' else ' (' || t.result || ')' end), '; ' order by t.started_at)
    into v_tried from pb.heal_attempt t left join pb.heal_playbook p on p.id = t.playbook_id where t.incident_id = i.id;
  insert into pb.todo (title, url, source, dedupe)
  values (left('Self-healing could not fix: ' || i.title, 200), '/admin/self-healing', 'self_healing', 'heal:' || i.id)
  on conflict (dedupe) where done_at is null and dedupe is not null do update set title = excluded.title
  returning id into v_todo;
  perform app._bump('todos');
  -- the bug report with the evidence, as the first Admin
  if v_rep is not null then
    insert into pb.bug_report (staff_id, path, what)
    values (v_rep, left(coalesce(nullif(split_part(split_part(i.path, '?', 1), '#', 1), ''), '/admin/self-healing'), 500),
            left(rpad(format('Self-healing incident #%s (%s): %s. %s Tried: %s.', i.number, i.source, coalesce(i.detail, i.title), p_reason, coalesce(v_tried, 'nothing (no safe fix)')), 3, '.'), 2000))
    returning id into v_bug;
  end if;
  update pb.heal_incident set status = 'escalated', escalated_at = p_now, escalation_reason = left(p_reason, 500), todo_id = v_todo, bug_report_id = v_bug, updated_at = p_now
   where id = i.id;
  perform app._heal_alert_admins('self_heal_escalated', 'Needs you: ' || i.title, p_reason || ' ' || coalesce(i.detail, ''));
  perform app._heal_audit('heal_escalated', 'heal_incident:' || i.id, jsonb_build_object('reason', p_reason, 'todo', v_todo, 'bug_report', v_bug));
end $$;

-- the circuit breaker: a playbook failing breaker_failures times in a row switches itself off, once
create function app._heal_breaker(p_playbook uuid, p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  p pb.heal_playbook;
  s pb.heal_setting;
begin
  select * into s from pb.heal_setting;
  select * into p from pb.heal_playbook where id = p_playbook for update;
  if p.id is null or not p.enabled or p.consecutive_failures < s.breaker_failures then return false; end if;
  update pb.heal_playbook set enabled = false, disabled_at = p_now, updated_at = p_now,
         disabled_reason = format('Failed %s times in a row: switched off by the circuit breaker', p.consecutive_failures)
   where id = p.id;
  insert into pb.todo (title, url, source, dedupe) values (left('A self-healing fix switched itself off: ' || p.title, 200), '/admin/self-healing', 'self_healing', 'heal_breaker:' || p.id) on conflict do nothing;
  perform app._bump('todos');
  perform app._heal_alert_admins('self_heal_breaker', 'Fix switched off: ' || p.title,
    format('It failed %s times in a row. Self-healing no longer runs it until you switch it on.', p.consecutive_failures));
  perform app._heal_audit('heal_breaker', 'heal_playbook:' || p.id, jsonb_build_object('consecutive_failures', p.consecutive_failures));
  return true;
end $$;

-- one attempt finished: the playbook's counts and the incident
create function app._heal_settle(p_attempt uuid, p_ok boolean, p_note text, p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  t pb.heal_attempt;
begin
  update pb.heal_attempt set verified = p_ok, verified_at = p_now, details = details || jsonb_build_object('check', p_note)
   where id = p_attempt and verified is null returning * into t;
  if t.id is null then return; end if;
  if t.playbook_id is not null then
    update pb.heal_playbook set successes = successes + case when p_ok then 1 else 0 end, failures = failures + case when p_ok then 0 else 1 end,
           consecutive_failures = case when p_ok then 0 else consecutive_failures + 1 end, updated_at = p_now
     where id = t.playbook_id;
  end if;
  if p_ok then
    update pb.heal_incident set status = 'healed', healed_at = p_now, healed_by = 'playbook', updated_at = p_now where id = t.incident_id and status <> 'healed';
  else
    update pb.heal_incident set status = case when status = 'healing' then 'open' else status end, next_try_at = p_now, updated_at = p_now where id = t.incident_id;
    if t.playbook_id is not null then perform app._heal_breaker(t.playbook_id, p_now); end if;
  end if;
  perform app._heal_audit(case when p_ok then 'heal_attempt_cleared' else 'heal_attempt_failed' end, 'heal_attempt:' || t.id,
                         jsonb_build_object('incident', t.incident_id, 'playbook', t.playbook_id, 'action', t.action, 'note', p_note));
end $$;

-- ================================================================ the engine (the minute tick's `heal` job)
create function app.job_heal(p_now timestamptz default now()) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  s pb.heal_setting;
  sig record;
  i pb.heal_incident;
  t pb.heal_attempt;
  p pb.heal_playbook;
  v_present text[];
  v_new integer := 0; v_ran integer := 0; v_healed integer := 0; v_esc integer := 0;
  v_res jsonb;
  v_err text;
  v_back integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('piggybank-heal')) then return jsonb_build_object('skipped', 'already running'); end if;
  select * into s from pb.heal_setting;
  if not s.enabled then return jsonb_build_object('enabled', false); end if;

  -- 1. the problems now: open or update their incidents
  create temp table if not exists heal_now (source text, key text, fingerprint text primary key, title text, detail text, state text, path text, evidence jsonb) on commit drop;
  truncate heal_now;
  insert into heal_now select distinct on (x.fingerprint) x.* from app._heal_signals(p_now) x where x.fingerprint is not null;
  select coalesce(array_agg(fingerprint), '{}') into v_present from heal_now;
  for sig in select * from heal_now order by source, fingerprint loop
    select * into i from pb.heal_incident where fingerprint = sig.fingerprint and status <> 'healed';
    if i.id is not null then
      update pb.heal_incident set last_seen = p_now, seen_count = seen_count + 1, detail = sig.detail, evidence = coalesce(sig.evidence, '{}'::jsonb),
             state = sig.state, updated_at = p_now where id = i.id;
      continue;
    end if;
    continue when v_new >= s.max_new_per_tick;
    insert into pb.heal_incident (fingerprint, source, key, title, detail, state, path, evidence, money, first_seen, last_seen, next_try_at)
    values (sig.fingerprint, sig.source, sig.key, sig.title, sig.detail, sig.state, sig.path, coalesce(sig.evidence, '{}'::jsonb),
            app._heal_is_money(sig.source, sig.key, sig.detail), p_now, p_now, p_now)
    returning * into i;
    v_new := v_new + 1;
    perform app._heal_audit('heal_incident_opened', 'heal_incident:' || i.id, jsonb_build_object('fingerprint', i.fingerprint, 'title', i.title, 'money', i.money));
    if i.money then
      perform app._heal_escalate(i.id, 'It is about money: self-healing never changes payments, deposits, payouts, refunds, statements or charges.', p_now);
      v_esc := v_esc + 1;
    else
      select count(*) into v_back from pb.heal_incident where fingerprint = i.fingerprint and status = 'healed' and healed_at > p_now - interval '24 hours';
      if v_back >= 3 then
        perform app._heal_escalate(i.id, format('It came back %s times in 24 hours after being fixed.', v_back), p_now);
        v_esc := v_esc + 1;
      end if;
    end if;
  end loop;

  -- 3. the checks after the attempts: cleared or not
  for t in select a.* from pb.heal_attempt a where a.verified is null and a.check_after is not null and a.check_after <= p_now order by a.started_at loop
    select * into i from pb.heal_incident where id = t.incident_id;
    if i.fingerprint = any (v_present) then
      perform app._heal_settle(t.id, false, 'Still there after the fix', p_now);
    else
      perform app._heal_settle(t.id, true, 'Gone after the fix', p_now);
      v_healed := v_healed + 1;
    end if;
  end loop;

  -- 4. incidents whose problem is gone with nothing pending: healed by itself (an escalated one closes its To do)
  for i in select * from pb.heal_incident h where h.status in ('open', 'escalated') and not h.keep_open and not (h.fingerprint = any (v_present))
              and not exists (select 1 from pb.heal_attempt a where a.incident_id = h.id and a.verified is null) loop
    update pb.heal_incident set status = 'healed', healed_at = p_now, healed_by = case when i.status = 'escalated' then 'itself' else coalesce(healed_by, 'itself') end, updated_at = p_now
     where id = i.id;
    if i.todo_id is not null then update pb.todo set done_at = p_now where id = i.todo_id and done_at is null; perform app._bump('todos'); end if;
    perform app._heal_audit('heal_incident_cleared', 'heal_incident:' || i.id, jsonb_build_object('after_escalation', i.status = 'escalated'));
    v_healed := v_healed + 1;
  end loop;

  -- 5. the open incidents due a try: the matching playbook with the best success rate
  for i in select * from pb.heal_incident h where h.status = 'open' and h.next_try_at <= p_now and h.fingerprint = any (v_present)
              and not exists (select 1 from pb.heal_attempt a where a.incident_id = h.id and a.verified is null)
            order by h.first_seen limit 50 loop
    if i.money then perform app._heal_escalate(i.id, 'It is about money: self-healing never changes it.', p_now); v_esc := v_esc + 1; continue; end if;
    if i.attempts >= s.max_attempts_per_incident then
      perform app._heal_escalate(i.id, format('%s fixes were tried and the problem is still there.', i.attempts), p_now); v_esc := v_esc + 1; continue;
    end if;
    p := null;
    select pb.* into p from pb.heal_playbook pb
     where pb.enabled and pb.source = i.source
       and (pb.match_key is null or i.key ~ pb.match_key)
       and (pb.match_pattern is null or coalesce(i.detail, '') || ' ' || coalesce(i.evidence::text, '') ~* pb.match_pattern)
       and (pb.match_state is null or pb.match_state = i.state)
       and (select count(*) from pb.heal_attempt a where a.incident_id = i.id and a.playbook_id = pb.id) < pb.max_attempts
     order by (pb.successes + 1)::numeric / (pb.successes + pb.failures + 2) desc, pb.priority, pb.created_at
     limit 1;
    if p.id is null then
      perform app._heal_escalate(i.id, case when i.attempts = 0 then 'No safe fix is known for it.' else format('Every known fix was tried (%s) and the problem is still there.', i.attempts) end, p_now);
      v_esc := v_esc + 1; continue;
    end if;
    if p.last_run_at is not null and p.last_run_at > p_now - make_interval(mins => p.cooldown_minutes) then
      update pb.heal_incident set next_try_at = p.last_run_at + make_interval(mins => p.cooldown_minutes) where id = i.id;
      continue;
    end if;
    v_err := null; v_res := null;
    begin
      v_res := app._heal_run_action(p.action, p.params, i, p_now);
    exception when others then
      get stacked diagnostics v_err = message_text;
    end;
    insert into pb.heal_attempt (incident_id, playbook_id, action, params, started_at, result, check_after, details)
    values (i.id, p.id, p.action, p.params, p_now,
            case when v_err is not null then 'error' else 'ok' end,
            case when v_err is not null then null else p_now + make_interval(mins => p.verify_minutes) end,
            coalesce(v_res, '{}'::jsonb) || case when v_err is not null then jsonb_build_object('error', left(v_err, 500)) else '{}'::jsonb end)
    returning * into t;
    update pb.heal_playbook set last_run_at = p_now, updated_at = p_now where id = p.id;
    update pb.heal_incident set attempts = attempts + 1, status = case when v_err is null then 'healing' else 'open' end, updated_at = p_now, next_try_at = p_now where id = i.id;
    perform app._heal_audit('heal_attempt', 'heal_attempt:' || t.id, jsonb_build_object('incident', i.id, 'playbook', p.key, 'action', p.action, 'result', t.result, 'error', v_err));
    if v_err is not null then perform app._heal_settle(t.id, false, 'The fix could not run: ' || left(v_err, 200), p_now); end if;
    v_ran := v_ran + 1;
  end loop;

  return jsonb_build_object('problems', cardinality(v_present), 'opened', v_new, 'ran', v_ran, 'healed', v_healed, 'escalated', v_esc);
end $$;

-- ================================================================ the Admin's side (Admin > Self-healing)
create function app._heal_status(p_staff uuid, p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_limit integer := least(greatest(coalesce(nullif(p ->> 'limit', '')::integer, 40), 1), 200);
begin
  if not app._heal_admin(p_staff) then raise exception 'Only an Admin reads self-healing' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', (select enabled from pb.heal_setting),
    'counts', jsonb_build_object(
      'open', (select count(*) from pb.heal_incident where status in ('open', 'healing')),
      'escalated', (select count(*) from pb.heal_incident where status = 'escalated'),
      'healed_7d', (select count(*) from pb.heal_incident where status = 'healed' and healed_at > now() - interval '7 days'),
      'healed_by_playbook_7d', (select count(*) from pb.heal_incident where status = 'healed' and healed_by = 'playbook' and healed_at > now() - interval '7 days'),
      'attempts_7d', (select count(*) from pb.heal_attempt where started_at > now() - interval '7 days')),
    'incidents', coalesce((select jsonb_agg(q.x order by q.ord, q.last_seen desc) from (
        select case h.status when 'escalated' then 0 when 'healing' then 1 when 'open' then 2 else 3 end ord, h.last_seen,
               jsonb_build_object('id', h.id, 'number', h.number, 'source', h.source, 'key', h.key, 'title', h.title, 'detail', h.detail,
                 'state', h.state, 'path', h.path, 'status', h.status, 'money', h.money, 'first_seen', h.first_seen, 'last_seen', h.last_seen,
                 'seen_count', h.seen_count, 'attempts', h.attempts, 'healed_at', h.healed_at, 'healed_by', h.healed_by, 'escalated_at', h.escalated_at,
                 'escalation_reason', h.escalation_reason, 'resolution_note', h.resolution_note, 'bug_report_id', h.bug_report_id,
                 'tried', coalesce((select jsonb_agg(jsonb_build_object('at', a.started_at, 'action', a.action, 'playbook', pb.title, 'result', a.result,
                                      'verified', a.verified) order by a.started_at)
                                    from pb.heal_attempt a left join pb.heal_playbook pb on pb.id = a.playbook_id where a.incident_id = h.id), '[]'::jsonb)) x
          from pb.heal_incident h
         where h.status <> 'healed' or h.healed_at > now() - interval '7 days'
         order by 1, h.last_seen desc limit v_limit) q(ord, last_seen, x)), '[]'::jsonb),
    'playbooks', coalesce((select jsonb_agg(jsonb_build_object('id', pb.id, 'key', pb.key, 'title', pb.title, 'source', pb.source, 'action', pb.action,
                  'action_label', ha.label, 'action_kind', ha.kind, 'enabled', pb.enabled, 'successes', pb.successes, 'failures', pb.failures,
                  'consecutive_failures', pb.consecutive_failures, 'last_run_at', pb.last_run_at, 'disabled_reason', pb.disabled_reason,
                  'builtin', pb.builtin, 'learned_from', pb.learned_from)
                  order by pb.source, pb.priority, pb.title) from pb.heal_playbook pb join pb.heal_action ha on ha.key = pb.action), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(jsonb_build_object('key', a.key, 'label', a.label, 'kind', a.kind, 'description', a.description) order by a.sort) from pb.heal_action a), '[]'::jsonb),
    'server', jsonb_build_object('reported_at', null, 'web_tag', null, 'previous_tag', null, 'deployed_at', null, 'web_health', null, 'disk_pct', null, 'cert_days', null),
    'note', 'The site fixes what a whitelisted, reversible action can fix (a retry, a repair of a counter, clearing old limits). It cannot rewrite its own code: a code bug is filed as a bug report with the evidence. Money (card top-ups, the ledger, payouts, concierge payments) is never fixed automatically.');
end $$;

create function app._heal_playbook_toggle(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid := case when coalesce(p ->> 'id', '') ~* '^[0-9a-f-]{36}$' then (p ->> 'id')::uuid end;
  v_on boolean := coalesce((p ->> 'enabled')::boolean, true);
  b pb.heal_playbook;
begin
  if not app._heal_admin(p_staff) then raise exception 'Only an Admin changes self-healing' using errcode = '42501'; end if;
  select * into b from pb.heal_playbook where id = v_id;
  if b.id is null then raise exception 'That fix is not in the library' using errcode = 'P0002'; end if;
  update pb.heal_playbook set enabled = v_on, updated_at = now(),
         consecutive_failures = case when v_on then 0 else consecutive_failures end,
         disabled_at = case when v_on then null else now() end,
         disabled_reason = case when v_on then null else 'Switched off by an Admin' end
   where id = b.id;
  perform app._heal_audit('heal_playbook_toggle', 'heal_playbook:' || b.id, jsonb_build_object('enabled', v_on, 'was', b.enabled), p_staff);
  return jsonb_build_object('id', b.id, 'enabled', v_on);
end $$;

-- an Admin resolves an escalated (or open) incident by hand, with a line for the next person
create function app._heal_resolve(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid := case when coalesce(p ->> 'incident', p ->> 'id', '') ~* '^[0-9a-f-]{36}$' then coalesce(p ->> 'incident', p ->> 'id')::uuid end;
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  i pb.heal_incident;
begin
  if not app._heal_admin(p_staff) then raise exception 'Only an Admin resolves self-healing incidents' using errcode = '42501'; end if;
  select * into i from pb.heal_incident where id = v_id for update;
  if i.id is null then raise exception 'That incident is not there' using errcode = 'P0002'; end if;
  if i.status = 'healed' then return jsonb_build_object('id', i.id, 'status', 'healed'); end if;
  if v_note is null then raise exception 'Say what fixed it (a line for the next person)' using errcode = '22023'; end if;
  update pb.heal_attempt set verified = false, verified_at = now(), details = details || jsonb_build_object('check', 'Resolved by an Admin first')
   where incident_id = i.id and verified is null;
  update pb.heal_incident set status = 'healed', healed_at = now(), healed_by = 'staff', resolved_by = p_staff, resolution_note = left(v_note, 1000), updated_at = now() where id = i.id;
  if i.todo_id is not null then update pb.todo set done_at = now() where id = i.todo_id and done_at is null; perform app._bump('todos'); end if;
  perform app._heal_audit('heal_resolve', 'heal_incident:' || i.id, jsonb_build_object('note', v_note), p_staff);
  return jsonb_build_object('id', i.id, 'status', 'healed');
end $$;

-- "Save as fix": what fixed an incident becomes a playbook (a whitelisted action only), and the incident is resolved
create function app._heal_save_fix(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id uuid := case when coalesce(p ->> 'incident', '') ~* '^[0-9a-f-]{36}$' then (p ->> 'incident')::uuid end;
  v_action text := btrim(coalesce(p ->> 'action', ''));
  v_title text := nullif(btrim(coalesce(p ->> 'title', '')), '');
  v_pattern text := nullif(btrim(coalesce(p ->> 'match_pattern', '')), '');
  i pb.heal_incident;
  b pb.heal_playbook;
begin
  if not app._heal_admin(p_staff) then raise exception 'Only an Admin adds fixes to the library' using errcode = '42501'; end if;
  select * into i from pb.heal_incident where id = v_id;
  if i.id is null then raise exception 'That incident is not there' using errcode = 'P0002'; end if;
  if not exists (select 1 from pb.heal_action where key = v_action) then raise exception 'Choose one of the listed actions' using errcode = '22023'; end if;
  if i.money or app._heal_is_money(i.source, i.key, i.detail) then
    raise exception 'A problem about money is never fixed automatically: resolve it instead' using errcode = '42501';
  end if;
  if v_pattern is not null then
    begin perform '' ~ v_pattern; exception when others then raise exception 'The message pattern is not a valid pattern' using errcode = '22023'; end;
  end if;
  insert into pb.heal_playbook (key, title, source, match_key, match_pattern, match_state, action, params, priority, max_attempts, cooldown_minutes, verify_minutes,
                                 learned_from, created_by, from_incident)
  values (left('learned-' || i.source || '-' || regexp_replace(lower(i.key), '[^a-z0-9]+', '-', 'g'), 70) || '-' || substr(md5(gen_random_uuid()::text), 1, 6),
          coalesce(left(v_title, 200), left((select label from pb.heal_action where key = v_action) || ' for ' || i.title, 200)),
          i.source, '^' || regexp_replace(i.key, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '$', v_pattern, i.state, v_action, '{}'::jsonb, 50, 1, 10,
          case when i.source = 'site_error' then (select error_window_minutes from pb.heal_setting) else 2 end,
          format('Incident #%s, saved by an Admin', i.number), p_staff, i.id)
  returning * into b;
  perform app._heal_audit('heal_save_fix', 'heal_playbook:' || b.id, jsonb_build_object('incident', i.id, 'action', v_action), p_staff);
  if i.status <> 'healed' then
    perform app._heal_resolve(p_staff, jsonb_build_object('incident', i.id, 'note', coalesce(nullif(btrim(coalesce(p ->> 'note', '')), ''), 'Fixed with: ' || b.title)));
  end if;
  update pb.heal_incident set saved_playbook_id = b.id where id = i.id;
  return jsonb_build_object('playbook', b.id, 'key', b.key, 'title', b.title);
end $$;

-- ================================================================ the fix library, seeded
insert into pb.heal_playbook (key, title, source, match_key, match_pattern, match_state, action, params, priority, max_attempts, cooldown_minutes, verify_minutes, builtin, learned_from) values
  ('tick.sequences', 'Repair id counters when a job fails with a duplicate key', 'tick', null, 'duplicate key value violates unique constraint', null, 'resync_sequences', '{}', 10, 1, 60, 2, true, 'Reference platform 0970: a sequence left at 1 after a copy made every insert fail'),
  ('tick.rerun', 'Run a failed job again', 'tick', null, null, null, 'rerun_job', '{}', 50, 2, 5, 3, true, 'Reference platform 0075: a run that failed once'),
  ('queue.outbox', 'Send emails that failed on a passing error again', 'queue', '^outbox_failed$', null, null, 'requeue_outbox', '{}', 10, 1, 30, 10, true, 'Reference platform hotfix of November 6: the email backlog'),
  ('site-error.wait', 'Wait out a spike of browser crashes', 'site_error', null, null, 'crash', 'recheck', '{}', 90, 1, 30, 30, true, 'Reference platform 5052: crash To dos grouped by error')
on conflict (key) do nothing;

-- ================================================================ grants
-- The server calls only these (and the door's functions, which start with an underscore). Everything else here is internal.
do $$
declare f text;
begin
  foreach f in array array['app.heal_tick_report(jsonb, timestamptz)', 'app.job_heal(timestamptz)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;


-- ==================================================================== kit sql/admin-email-quiet.sql.tmpl
create table pb.admin_email_rule (
  template   text primary key check (template ~ '^[a-z0-9_.:-]{2,80}$'),
  mode       text not null check (mode in ('now', 'digest', 'off')),
  label      text,
  updated_at timestamptz not null default now()
);
create table pb.admin_email_pref (
  staff_id   uuid not null references pb.staff (id) on delete cascade,
  template   text not null check (template ~ '^[a-z0-9_.:-]{2,80}$'),
  mode       text not null check (mode in ('now', 'digest', 'off')),
  updated_at timestamptz not null default now(),
  primary key (staff_id, template)
);
create table pb.admin_digest_line (
  id         bigint generated always as identity primary key,
  staff_id   uuid not null references pb.staff (id) on delete cascade,
  template   text not null,
  subject    text not null,
  times      integer not null default 1 check (times >= 1),
  day        date not null default (now() at time zone 'America/Toronto')::date,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  unique (staff_id, day, subject)
);
create index admin_digest_line_due on pb.admin_digest_line (staff_id) where sent_at is null;
-- the immediate emails each Admin got, for the cap
create table pb.admin_email_sent (
  staff_id uuid not null references pb.staff (id) on delete cascade,
  at       timestamptz not null default now()
);
create index admin_email_sent_staff on pb.admin_email_sent (staff_id, at desc);

do $$
declare t text;
begin
  foreach t in array array['admin_email_rule', 'admin_email_pref', 'admin_digest_line', 'admin_email_sent'] loop
    execute format('alter table pb.%I enable row level security', t);
    execute format('revoke all on pb.%I from public, anon, authenticated', t);
  end loop;
end $$;

create function app._admin_email_locked(p_template text) returns boolean
language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_template = 'admin_digest' or p_template ~* '(code|otp|security|sign.?in|password|2fa|totp|legal|agreement|terms|contract|receipt|payslip|pay_stub|payout|invoice|calendar|invite)'
$$;

-- the gate: what happens to one staff email (now, digest or off); a definer function the trigger calls, because a
-- trigger function runs as whoever inserts and is never SECURITY DEFINER
create function app._admin_email_route(p_to text, p_template text, p_subject text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_staff uuid;
  v_mode text;
begin
  if p_template is null or app._admin_email_locked(p_template) then return 'now'; end if;
  select s.id into v_staff from pb.staff s where lower(s.email) = lower(p_to) and s.status = 'active' and coalesce(s.role in ('super_admin', 'admin'), false) limit 1;
  if v_staff is null then return 'now'; end if;
  v_mode := coalesce((select mode from pb.admin_email_pref where staff_id = v_staff and template = p_template),
                     (select mode from pb.admin_email_rule where template = p_template), 'digest');
  if v_mode = 'now' then
    delete from pb.admin_email_sent where at < now() - interval '1 day';
    if (select count(*) from pb.admin_email_sent where staff_id = v_staff and at > now() - interval '1 hour') < 3 then
      insert into pb.admin_email_sent (staff_id) values (v_staff);
      return 'now';
    end if;
    v_mode := 'digest';
  end if;
  if v_mode = 'digest' then
    insert into pb.admin_digest_line (staff_id, template, subject)
    values (v_staff, p_template, left(coalesce(nullif(btrim(p_subject), ''), initcap(replace(regexp_replace(p_template, '^staff_', ''), '_', ' '))), 200))
    on conflict (staff_id, day, subject) do update set times = pb.admin_digest_line.times + 1;
  end if;
  return v_mode;
end $$;

create function app._admin_email_gate() returns trigger
language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare v_mode text;
begin
  if new.category <> 'staff' or new.code is null or new.status <> 'queued' then return new; end if;
  -- a business that renders the subject at send time keeps a title in its vars
  v_mode := app._admin_email_route(new.to_address::text, new.code, coalesce(nullif(new.subject, ''), to_jsonb(new) -> 'vars' ->> 'title'));
  if v_mode = 'now' then return new; end if;
  new.status := 'suppressed';
  new.last_error := 'admin ' || v_mode;
  return new;
end $$;
create trigger notification_outbox_admin_gate before insert on pb.notification_outbox for each row execute function app._admin_email_gate();

-- the daily emails due now: from 07:00 Toronto, the lines held before today's 07:00 (later ones wait for tomorrow), one
-- row per Admin; the minute tick renders each in the business's own email layout, queues it as template admin_digest
-- and calls admin_digest_sent, so each Admin gets one a day
create function app._admin_digest_due(p_now timestamptz default now()) returns table (staff_id uuid, email text, name text, lines jsonb)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select s.id, s.email::text, s.name::text,
         jsonb_agg(jsonb_build_object('id', l.id, 'template', l.template, 'subject', l.subject, 'times', l.times, 'day', l.day) order by l.created_at)
    from pb.admin_digest_line l join pb.staff s on s.id = l.staff_id
   where l.sent_at is null and s.status = 'active' and (p_now at time zone 'America/Toronto')::time >= time '07:00'
     and l.created_at < ((p_now at time zone 'America/Toronto')::date + time '07:00') at time zone 'America/Toronto'
   group by s.id, s.email, s.name
$$;

create function app._admin_digest_sent(p_staff uuid, p_ids bigint[]) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_n integer;
begin
  update pb.admin_digest_line set sent_at = now() where staff_id = p_staff and id = any (p_ids) and sent_at is null;
  get diagnostics v_n = row_count;
  delete from pb.admin_digest_line where sent_at < now() - interval '30 days';
  return v_n;
end $$;

-- an Admin's Notifications page: each template seen in the last 30 days (and every rule), the business default and
-- their own choice
create function app._email_rules(p_staff uuid, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select 1 from pb.staff s where s.id = p_staff and s.status = 'active' and coalesce(s.role in ('super_admin', 'admin'), false)) then
    raise exception 'Only an Admin sets Admin email rules' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('template', t.template, 'label', r.label, 'default', coalesce(r.mode, 'digest'),
                     'mine', p.mode, 'locked', app._admin_email_locked(t.template)) order by t.template)
    from (select template from pb.admin_email_rule
          union select code from pb.notification_outbox where category = 'staff' and code is not null and created_at > now() - interval '30 days') t
    left join pb.admin_email_rule r on r.template = t.template
    left join pb.admin_email_pref p on p.template = t.template and p.staff_id = p_staff), '[]'::jsonb);
end $$;

-- p: template, mode (now, digest, off, or null to follow the business default), scope (me, or all: the business default)
create function app._email_rule_set(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_t text := btrim(coalesce(p ->> 'template', ''));
  v_mode text := nullif(p ->> 'mode', '');
  v_all boolean := coalesce(p ->> 'scope', 'me') = 'all';
begin
  if not exists (select 1 from pb.staff s where s.id = p_staff and s.status = 'active' and coalesce(s.role in ('super_admin', 'admin'), false)) then
    raise exception 'Only an Admin sets Admin email rules' using errcode = '42501';
  end if;
  if v_t !~ '^[a-z0-9_.:-]{2,80}$' then raise exception 'Choose an email from the list' using errcode = '22023'; end if;
  if app._admin_email_locked(v_t) then raise exception 'This email always goes at once (security, legal, pay or receipts)' using errcode = '22023'; end if;
  if v_mode is not null and v_mode not in ('now', 'digest', 'off') then raise exception 'Choose now, daily email or off' using errcode = '22023'; end if;
  if v_all then
    if v_mode is null then delete from pb.admin_email_rule where template = v_t;
    else insert into pb.admin_email_rule (template, mode) values (v_t, v_mode) on conflict (template) do update set mode = excluded.mode, updated_at = now(); end if;
  else
    if v_mode is null then delete from pb.admin_email_pref where staff_id = p_staff and template = v_t;
    else insert into pb.admin_email_pref (staff_id, template, mode) values (p_staff, v_t, v_mode) on conflict (staff_id, template) do update set mode = excluded.mode, updated_at = now(); end if;
  end if;
  perform app._audit_write('admin_email_rule_set', 'admin_email_rule', v_t, jsonb_build_object('mode', v_mode, 'scope', case when v_all then 'all' else 'me' end, 'by', p_staff));
  return jsonb_build_object('template', v_t, 'mode', v_mode, 'scope', case when v_all then 'all' else 'me' end);
end $$;


-- ==================================================================== PiggyBank
-- the Admin's pages, through the door (the handlers are the underscore functions above)
insert into app.door_entry (call, name, fn) values
  ('admin_read', 'self_healing', '_heal_status'), ('admin_do', 'heal_resolve', '_heal_resolve'), ('admin_do', 'heal_save_fix', '_heal_save_fix'),
  ('admin_do', 'heal_toggle', '_heal_playbook_toggle'), ('admin_read', 'email_rules', '_email_rules'), ('admin_do', 'email_rule_set', '_email_rule_set'),
  ('admin_read', 'site_errors', '_site_errors');

-- the daily emails due now, as one JSON array (the server's database calls take and return JSON)
create function app.admin_digests() returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(d)), '[]'::jsonb) from app._admin_digest_due() d $$;
-- the lines one daily email carried, marked sent
create function app.admin_digest_done(p_staff uuid, p_ids jsonb) returns integer
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._admin_digest_sent(p_staff, array(select jsonb_array_elements_text(p_ids)::bigint)) $$;

do $$
declare f text;
begin
  foreach f in array array['app.admin_digests()', 'app.admin_digest_done(uuid, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- What still emails an Admin at once (3 an hour at most): a site or job failure, the daily team summary and the monthly books.
-- Everything else is one line in the 07:00 email.
insert into pb.admin_email_rule (template, mode, label) values
  ('staff_site_alert', 'now', 'The site is stuck'),
  ('staff_job_failed', 'now', 'A background job failed'),
  ('staff_daily_digest', 'now', 'The daily team summary'),
  ('staff_ledger_statement', 'now', 'The monthly books are ready'),
  ('staff_site_recovered', 'digest', 'The site is healthy again'),
  ('staff_alert', 'digest', 'Something needs the team')
on conflict (template) do nothing;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 42, applied_at = now();
