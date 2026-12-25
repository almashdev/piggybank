-- Notices, the status page, transparency and the terms (REQ-083).
-- 1. New notices, each once: licence invoices (issued, due, overdue, paid), an applicant's result, the tier receipt and
--    renewal, the monthly statement, referral payouts and a friend who joined, changes of terms.
-- 2. Status: every part has its own check, a daily roll-up that also counts the minutes nobody checked, incident posts
--    to the Telegram channel (only when one is set) and to people who confirmed they want them by email.
-- 3. Transparency: a monthly attestation, an incident log and the support times reached.
-- 4. Terms: every change of the point value, expiry, fees and tiers is recorded by itself. A change that is worse for
--    cardholders waits terms_notice_days (60) and is announced; a better one starts at once.
-- 5. Staff alerts by role: event, role, channel, on or off, quiet hours. The sender reads it each time.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('terms_notice_days', '60', 'Days of notice before a change of points, fees or tiers that is worse for cardholders', 'card', 'number', false),
  ('monthly_statement_on', 'true', 'Send each cardholder a statement on the 1st when the account had activity', 'card', 'switch', false)
on conflict (key) do nothing;
update pb.setting set value = '"2026-12"' where key = 'terms_version' and value = '"2026-11"';

-- ---------------------------------------------------------------- 1. the notices
create table pb.comms_mail (
  id bigint generated always as identity primary key,
  code text not null check (code ~ '^[a-z][a-z0-9_]{2,59}$'), to_address text not null check (length(to_address) between 5 and 254),
  vars jsonb not null default '{}', dedupe text not null unique check (length(dedupe) between 3 and 300),
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index comms_mail_due on pb.comms_mail (id) where sent_at is null;

create function app._mail(p_code text, p_to text, p_vars jsonb, p_dedupe text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p_to, '') = '' then return false; end if;
  insert into pb.comms_mail (code, to_address, vars, dedupe) values (p_code, lower(p_to), coalesce(p_vars, '{}'), p_dedupe) on conflict (dedupe) do nothing;
  return found;
end $$;
create function app.comms_mail_due(p_limit integer default 50) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select id from pb.comms_mail where sent_at is null order by id limit least(greatest(p_limit, 1), 100) for update skip locked),
       upd as (update pb.comms_mail m set sent_at = now() from due where m.id = due.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'to', to_address, 'vars', vars, 'dedupe', dedupe) order by id), '[]') from upd $$;

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('tier_receipt', false, 'rewards', '{tier} is yours until {until}', '{amount} was paid from your balance. Balance {balance}.', '/account/tier', '🧾 {tier} tier: {amount} paid from your balance. Yours until {until}. Balance {balance}.', true, true, true),
  ('tier_renewal', false, 'rewards', 'Your {tier} tier ends in {days} days', 'It ends on {date} and does not renew by itself. Renew for {price}, or keep it by spending.', '/account/tier', '⏳ Your {tier} tier ends on {date}. It does not renew by itself. Renew for {price} on the tier page, or keep it by spending.', true, false, true),
  ('monthly_statement', false, 'account', 'Your {month} statement is ready', 'Closing balance {closing}. The PDF and CSV are under Payments.', '/account/transactions', null, false, false, false),
  ('referral_paid', false, 'rewards', '{amount} from your referrals', 'Paid to your balance. Balance {balance}.', '/account/referral', '🎁 {amount} from your referrals is on your card. Balance {balance}.', true, false, true),
  ('friend_joined', false, 'rewards', 'A friend joined with your link', 'You have {friends} friends now. You earn {share} of what they spend.', '/account/referral', '👋 A friend joined with your link. You have {friends} now and earn {share} of what they spend.', true, false, true),
  ('rewards_terms_change', false, 'rewards', 'A change of terms on {date}', '{what} Now: {old}. From {date}: {new}.', '/account/rewards', '📜 A change of terms on {date}. {what} Now: {old}. From {date}: {new}. Points you already have stay yours.', true, true, true)
on conflict (code) do nothing;

-- licence invoices -------------------------------------------------
create function app._licence_mail(p_invoice uuid, p_code text) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i pb.licence_invoice; b pb.business; e text; n int := 0;
begin
  select * into i from pb.licence_invoice where id = p_invoice;
  select * into b from pb.business where id = i.business_id;
  for e in select distinct x from (select c.email::text as x from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id where m.business_id = b.id and c.status = 'active' and c.email is not null
                                   union select b.billing_email::text where b.billing_email is not null) y loop
    if app._mail(p_code, e, jsonb_build_object('number', i.number, 'business', b.name, 'period', trim(to_char(i.period, 'FMMonth YYYY')), 'amount', i.pay_amount || ' ' || i.token,
      'network', i.network, 'due', to_char(i.due_at at time zone 'America/Toronto', 'FMMonth FMDD, YYYY')), p_code || ':' || i.id || ':' || e) then n := n + 1; end if;
  end loop;
  return n;
end $$;
select pg_temp.patch_fn('app.job_licence_invoices()'::regprocedure, $a$'network', a.network));$a$, $a$'network', a.network,
          'due', to_char((now() + make_interval(days => app._setting_num('licence_due_days', 14)::int)) at time zone 'America/Toronto', 'FMMonth FMDD, YYYY')));$a$);
select pg_temp.patch_fn('app._licence_seen(uuid,text,numeric,integer)'::regprocedure, $a$    v_paid := true;$a$, $a$    v_paid := true;
    perform app._licence_mail(l.id, 'licence_paid');$a$);

-- an applicant hears the result -------------------------------------
select pg_temp.patch_fn('app._job_application_set(uuid,jsonb)'::regprocedure, $a$  if found then perform app._todo_close('apply:' || (p ->> 'id')); end if;
  return jsonb_build_object('ok', found);$a$, $a$  if found then
    perform app._todo_close('apply:' || (p ->> 'id'));
    if p ->> 'status' in ('interview', 'offer', 'declined') then
      perform app._mail('applicant_result', a.email::text, jsonb_build_object('name', split_part(btrim(a.name), ' ', 1), 'title', j.title, 'result', a.status), 'apply:' || a.id || ':' || a.status)
        from pb.job_application a join pb.job_posting j on j.id = a.posting_id where a.id = (p ->> 'id')::uuid;
    end if;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false);$a$);

-- the tier receipt --------------------------------------------------
select pg_temp.patch_fn('app._tier_buy_from_balance(uuid,text,text)'::regprocedure, $a$  select number into u from pb.vault_unit where cardholder_id = p_holder;$a$, $a$  perform app._cev(p_holder, 'tier_receipt', jsonb_build_object('tier', t.name, 'amount', app._usd(t.paid_price_cents), 'date', to_char(now() at time zone 'America/Toronto', 'FMMonth FMDD, YYYY'),
    'until', (select to_char(tier_paid_until at time zone 'America/Toronto', 'FMMonth FMDD, YYYY') from pb.cardholder where id = p_holder), 'balance', app._usd(app._bal(p_holder))), 'tierpaid:' || p_holder || ':' || to_char(now(), 'YYYYMMDDHH24MISS'));
  select number into u from pb.vault_unit where cardholder_id = p_holder;$a$);

-- a friend joined: the count and the share, never who ----------------
create function app._friend_joined() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.referred_by is null or (tg_op = 'UPDATE' and old.referred_by is not distinct from new.referred_by) then return null; end if;
  perform app._cev(r.id, 'friend_joined', jsonb_build_object('friends', (select count(*) from pb.cardholder f where f.referred_by = r.id), 'share', trim_scale((app._tier(r.tier)).referral_bps / 100.0) || '%',
    'active', app._usd((app._setting_num('card_referral_active_usd', 100) * 100)::bigint) || ' each'), 'friend:' || new.id) from pb.cardholder r where r.id = new.referred_by;
  return null;
end $$;
create trigger friend_joined after insert or update of referred_by on pb.cardholder for each row execute function app._friend_joined();

-- a digest is a list, one update a line
select pg_temp.patch_fn('app.notify_digest_due()'::regprocedure, $a$(array_agg(n.title order by n.created_at desc))[1:5] titles$a$, $a$(array_agg(n.title order by n.created_at desc))[1:10] titles$a$);
select pg_temp.patch_fn('app.notify_digest_due()'::regprocedure, $a$array_to_string(r.titles, '; ')$a$, $a$array_to_string(r.titles, E'\n') || case when r.n > 10 then E'\nand ' || (r.n - 10) || ' more' else '' end$a$);

-- ---------------------------------------------------------------- 2. the status page
alter table pb.status_component add column checked_at timestamptz;
insert into pb.status_component (key, name, sort)
  select x.key, x.name, (select max(sort) from pb.status_component where key like 'topups%') from (values ('topups_bnb', 'Top-ups: BNB Smart Chain'), ('topups_litecoin', 'Top-ups: Litecoin'), ('topups_dogecoin', 'Top-ups: Dogecoin')) x(key, name)
on conflict (key) do nothing;
-- one row per part and day: the page reads this, the single checks are kept for a week
create table pb.status_day (
  component text not null references pb.status_component (key) on delete cascade, day date not null, ok_n integer not null default 0, n integer not null default 0,
  primary key (component, day), check (ok_n >= 0 and ok_n <= n)
);
insert into pb.status_day (component, day, ok_n, n) select component, (at at time zone 'UTC')::date, count(*) filter (where ok), count(*) from pb.status_check group by 1, 2;
update pb.status_component c set checked_at = (select max(at) from pb.status_check s where s.component = c.key);

-- the public Telegram channel: known only when the server found it with the bot's own rights
create table pb.status_channel (one boolean primary key default true check (one), chat_id bigint not null, handle text check (handle ~ '^[A-Za-z0-9_]{4,64}$'), updated_at timestamptz not null default now());
create function app.status_channel_set(p_chat bigint, p_handle text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_chat is null then delete from pb.status_channel; return false; end if;
  insert into pb.tg_chat (chat_id, status) values (p_chat, 'closed') on conflict (chat_id) do nothing;   -- closed: it never shows in the team's inbox
  insert into pb.status_channel (chat_id, handle) values (p_chat, p_handle) on conflict (one) do update set chat_id = excluded.chat_id, handle = excluded.handle, updated_at = now();
  return true;
end $$;
-- status updates by email: only after the person confirms the address (double opt-in)
create table pb.status_sub (email citext primary key check (length(email::text) between 5 and 254), created_at timestamptz not null default now(), confirmed_at timestamptz);
create function app.status_sub_ask(p_email text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v citext := lower(btrim(p_email)); s pb.status_sub;
begin
  if v::text !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  delete from pb.status_sub where confirmed_at is null and created_at < now() - interval '2 days';
  if not app._rate('status_sub:' || v, 3, interval '1 day') then return false; end if;
  insert into pb.status_sub (email) values (v) on conflict (email) do update set created_at = case when pb.status_sub.confirmed_at is null then now() else pb.status_sub.created_at end returning * into s;
  return s.confirmed_at is null;   -- true: send the confirm email. The visitor sees the same answer either way.
end $$;
create function app.status_sub_confirm(p_email text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.status_sub set confirmed_at = coalesce(confirmed_at, now()) where email = lower(btrim(p_email)) and (confirmed_at is not null or created_at > now() - interval '2 days');
  return found;
end $$;
create function app.status_sub_stop(p_email text) returns boolean language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with d as (delete from pb.status_sub where email = lower(btrim(p_email)) returning 1) select exists (select 1 from d) $$;

/* every incident update goes to the channel (when one is set) through the same queue as every bot message, and to the confirmed addresses */
create function app._status_post(p_incident uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i pb.incident; u pb.incident_update; v_part text; v_word text; v_msg bigint; v_chat bigint; s record;
begin
  select * into i from pb.incident where id = p_incident;
  select * into u from pb.incident_update where incident_id = p_incident order by id desc limit 1;
  select name into v_part from pb.status_component where key = i.component;
  v_word := upper(left(u.status, 1)) || substr(u.status, 2);
  select chat_id into v_chat from pb.status_channel;
  if v_chat is not null then
    v_msg := app._tg_queue(v_chat, case u.status when 'resolved' then '✅ ' else '⚠️ ' end || i.title || E'\n' || v_part || ': ' || v_word || E'\n\n' || u.body, u.staff_id, u.staff_id is null);
    update pb.tg_message set buttons = '[[{"text": "Open the status page", "url": "/status"}]]' where id = v_msg;
  end if;
  for s in select email from pb.status_sub where confirmed_at is not null loop
    perform app._mail('status_incident', s.email::text, jsonb_build_object('title', i.title, 'state', v_word, 'component', v_part, 'body', u.body, 'at', to_char(u.at at time zone 'America/Toronto', 'FMMonth FMDD, YYYY, HH24:MI') || ' (Toronto)'), 'inc:' || u.id || ':' || s.email);
  end loop;
end $$;
select pg_temp.patch_fn('app._incident(text,text,text,text,uuid,boolean)'::regprocedure, $a$  perform app._bump('status');$a$, $a$  perform app._status_post(v);
  perform app._bump('status');$a$);
select pg_temp.patch_fn('app._incident_update(uuid,text,text,uuid)'::regprocedure, $a$  perform app._bump('status');$a$, $a$  perform app._status_post(p_id);
  perform app._bump('status');$a$);

/* the checks: counted per day. A minute with no check of the website counts as down: when the server is off nothing else can say so. */
select pg_temp.patch_fn('app.status_probe(jsonb)'::regprocedure, $a$    insert into pb.status_check (component, ok, ms) values (k, coalesce((v ->> 'ok')::boolean, false), nullif(v ->> 'ms', '')::int);$a$, $a$    if k = 'web' then
      insert into pb.status_day (component, day, ok_n, n)
        select 'web', (m at time zone 'UTC')::date, 0, count(*) from pb.status_component c, generate_series(greatest(c.checked_at, now() - interval '89 days') + interval '1 minute', now() - interval '1 minute', interval '1 minute') m
         where c.key = 'web' and c.checked_at < now() - interval '5 minutes' group by 2
        on conflict (component, day) do update set n = pb.status_day.n + excluded.n;
    end if;
    insert into pb.status_check (component, ok, ms) values (k, coalesce((v ->> 'ok')::boolean, false), nullif(v ->> 'ms', '')::int);
    insert into pb.status_day (component, day, ok_n, n) values (k, (now() at time zone 'UTC')::date, coalesce((v ->> 'ok')::boolean, false)::int, 1)
      on conflict (component, day) do update set ok_n = pb.status_day.ok_n + excluded.ok_n, n = pb.status_day.n + 1;
    update pb.status_component set checked_at = now() where key = k;$a$);
select pg_temp.patch_fn('app.status_probe(jsonb)'::regprocedure, $a$delete from pb.status_check where at < now() - interval '91 days';$a$, $a$delete from pb.status_check where at < now() - interval '7 days';
  delete from pb.status_day where day < (now() - interval '91 days')::date;$a$);
-- what the server's checks need to know and only the database can tell
create function app.status_facts() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'issuer_mode', app._setting_text('issuer_mode', 'off'), 'concierge_on', app._setting_on('concierge_on'),
    'networks', (select coalesce(jsonb_object_agg(network, symbols), '{}') from (select network, jsonb_agg(distinct symbol) symbols from pb.funding_asset where enabled group by 1) a),
    -- a transfer with enough confirmations that is still not credited, held or refused after 30 minutes
    'stuck', (select coalesce(jsonb_object_agg(network, n), '{}') from (select a.network, count(*) n from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id
                where d.status = 'confirming' and d.confirmations >= a.confirmations and d.created_at < now() - interval '30 minutes' group by 1) x),
    'email', (select jsonb_build_object('late', (select count(*) from pb.notification_outbox where status = 'queued' and created_at < now() - interval '15 minutes'),
        'sent', count(*) filter (where status = 'sent'), 'failed', count(*) filter (where status = 'failed')) from pb.notification_outbox where created_at > now() - interval '1 hour'),
    'bot_late', (select count(*) from pb.tg_message where send_status = 'queued' and at < now() - interval '10 minutes'),
    'payments_ok', (select ok from pb.job_run where job = 'payments' order by id desc limit 1))
$$;
create or replace function app.status_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('at', (select max(checked_at) from pb.status_component), 'overall', coalesce((select max(case status when 'major_outage' then 3 when 'partial_outage' then 2 when 'degraded' then 1 else 0 end) from pb.status_component), 0),
    'channel', (select handle from pb.status_channel),
    -- "unknown" is a part that has no check in the last 20 minutes: the page says so and never calls it working
    'components', (select jsonb_agg(jsonb_build_object('key', c.key, 'name', c.name, 'status', case when c.status = 'operational' and (c.checked_at is null or c.checked_at < now() - interval '20 minutes') then 'unknown' else c.status end, 'note', c.note, 'checked_at', c.checked_at,
        'uptime_90d', (select round(100.0 * sum(ok_n) / nullif(sum(n), 0), 2) from pb.status_day s where s.component = c.key and s.day > (now() - interval '90 days')::date),
        'days', (select coalesce(jsonb_agg(jsonb_build_object('d', s.day, 'ok', round(100.0 * s.ok_n / nullif(s.n, 0), 1)) order by s.day), '[]') from pb.status_day s where s.component = c.key and s.n > 0 and s.day > (now() - interval '90 days')::date)) order by c.sort, c.key) from pb.status_component c),
    'incidents', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'component', (select name from pb.status_component where key = i.component), 'title', i.title, 'impact', i.impact, 'status', i.status,
        'started_at', i.started_at, 'resolved_at', i.resolved_at, 'updates', (select jsonb_agg(jsonb_build_object('status', u.status, 'body', u.body, 'at', u.at) order by u.at desc, u.id desc) from pb.incident_update u where u.incident_id = i.id))
        order by i.started_at desc), '[]') from pb.incident i where i.started_at > now() - interval '90 days'))
$$;

-- ---------------------------------------------------------------- 3. transparency
alter table pb.terms_change add column key text references pb.setting (key) on delete set null, add column new_value jsonb, add column old_text text check (length(old_text) <= 300), add column new_text text check (length(new_text) <= 300),
  add column announce boolean not null default false, add column announced_at timestamptz, add column applied_at timestamptz, add column cancelled_at timestamptz;
create index terms_change_key on pb.terms_change (key);
create index terms_change_open on pb.terms_change (effective_at) where cancelled_at is null and applied_at is null;
create function app._terms_log() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', q.effective_at, 'told_at', q.at, 'what', q.what, 'old', q.old_text, 'new', q.new_text, 'coming', q.effective_at > now()) order by q.effective_at desc, q.id desc), '[]')
    from (select * from pb.terms_change where cancelled_at is null order by effective_at desc, id desc limit 60) q $$;

create table pb.attestation (
  month date primary key check (extract(day from month) = 1),
  balances_cents bigint not null check (balances_cents >= 0), points_cents bigint not null check (points_cents >= 0), held_cents bigint not null check (held_cents >= 0),
  attested_by text not null check (length(attested_by) between 3 and 120), note text check (length(note) <= 600),
  file_key text check (file_key ~ '^[a-z0-9/._-]{5,200}$'), file_name text check (length(file_name) <= 120), file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'), file_bytes integer check (file_bytes > 0),
  published_at timestamptz not null default now(), staff_id uuid references pb.staff (id) on delete set null,
  check ((file_key is null) = (file_sha256 is null))
);
create index attestation_staff on pb.attestation (staff_id);

create function app._adm_transparency(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('attestations', (select coalesce(jsonb_agg(to_jsonb(a) - 'file_key' - 'staff_id' || jsonb_build_object('has_file', a.file_key is not null) order by a.month desc), '[]') from pb.attestation a),
    'last', (select jsonb_build_object('at', r.at, 'balances_cents', r.balances_cents + r.holds_cents, 'points_cents', r.points_cents, 'held_cents', r.issuer_program_cents) from pb.reconciliation r order by r.id desc limit 1),
    'issuer_mode', app._setting_text('issuer_mode', 'off'), 'notice_days', app._setting_num('terms_notice_days', 60),
    'coming', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'what', t.what, 'old', t.old_text, 'new', t.new_text, 'effective_at', t.effective_at, 'announced', t.announced_at is not null, 'cancel', t.key is not null) order by t.effective_at), '[]')
        from pb.terms_change t where t.effective_at > now() and t.cancelled_at is null),
    'channel', (select handle from pb.status_channel), 'subscribers', (select count(*) from pb.status_sub where confirmed_at is not null))
$$;
create function app._adm_attestation_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_month date; f jsonb := p -> 'file'; v_old text;
begin
  if coalesce(p ->> 'month', '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Choose the month.' using errcode = '22023'; end if;
  v_month := (p ->> 'month' || '-01')::date;
  if v_month >= date_trunc('month', now() at time zone 'America/Toronto')::date then raise exception 'Record a month after it has ended.' using errcode = '22023'; end if;
  if coalesce((p ->> 'balances_usd')::numeric, -1) < 0 or coalesce((p ->> 'points_usd')::numeric, -1) < 0 or coalesce((p ->> 'held_usd')::numeric, -1) < 0 then raise exception 'Enter the three amounts.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'attested_by'), '')) < 3 then raise exception 'Say who checked the numbers.' using errcode = '22023'; end if;
  select file_key into v_old from pb.attestation where month = v_month;
  insert into pb.attestation (month, balances_cents, points_cents, held_cents, attested_by, note, file_key, file_name, file_sha256, file_bytes, staff_id)
    values (v_month, round((p ->> 'balances_usd')::numeric * 100), round((p ->> 'points_usd')::numeric * 100), round((p ->> 'held_usd')::numeric * 100), btrim(p ->> 'attested_by'), nullif(btrim(p ->> 'note'), ''),
            f ->> 'key', f ->> 'name', f ->> 'sha256', (f ->> 'bytes')::int, p_staff)
  on conflict (month) do update set balances_cents = excluded.balances_cents, points_cents = excluded.points_cents, held_cents = excluded.held_cents, attested_by = excluded.attested_by, note = excluded.note,
    file_key = coalesce(excluded.file_key, pb.attestation.file_key), file_name = coalesce(excluded.file_name, pb.attestation.file_name), file_sha256 = coalesce(excluded.file_sha256, pb.attestation.file_sha256),
    file_bytes = coalesce(excluded.file_bytes, pb.attestation.file_bytes), published_at = now(), staff_id = excluded.staff_id;
  perform app._log('attestation', 'The attestation for ' || to_char(v_month, 'FMMonth YYYY') || ' was published', '/admin/transparency');
  perform app._bump('transparency');
  return jsonb_build_object('ok', true, 'old_file', case when f is not null and v_old is distinct from f ->> 'key' then v_old end);
end $$;
create function app.attestation_file(p_month text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('key', file_key, 'name', file_name, 'sha256', file_sha256) from pb.attestation where to_char(month, 'YYYY-MM') = p_month and file_key is not null $$;

create or replace function app.transparency_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with m as (select date_trunc('month', now() - interval '1 month') a, date_trunc('month', now()) b),
       tiers as (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc)
  select jsonb_build_object('at', now(), 'live', app._setting_text('issuer_mode', 'off') = 'live', 'fee_bps', app._setting_num('card_fund_fee_bps', 400), 'fx', app._setting_text('card_fx_copy', 'No FX fees.'),
    'tiers', (select jsonb_agg(jsonb_build_object('name', t.name, 'design', t.design, 'price_cents', t.paid_price_cents, 'one_time', t.paid_one_time, 'rate', t.points_per_usd) order by t.rank) from tiers t),
    'physical_usd', app._setting_num('card_physical_usd', 15), 'point_cents', app._setting_num('card_point_value_cents', 0.5),
    'custody', app._setting_text('card_custody_text', ''), 'wallets', app._setting_text('card_wallets_text', ''), 'security_contact', app._setting_text('card_security_contact', ''), 'last_pentest', app._setting_text('card_last_pentest', ''),
    'wind_down_days', app._setting_num('card_wind_down_days', 60), 'wind_down_months', app._setting_num('card_wind_down_months', 12), 'notice_days', app._setting_num('terms_notice_days', 60),
    'month', (select to_char(a, 'YYYY-MM') from m),
    -- the last six full months, each with what we did and how long it took
    'months', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(s.a, 'YYYY-MM'),
          'restricted', (select count(*) from pb.card_case k where k.type in ('freeze', 'funds_review') and k.created_at >= s.a and k.created_at < s.a + interval '1 month'),
          'reply_hours', (select round((percentile_cont(0.5) within group (order by extract(epoch from k.first_reply_at - k.created_at) / 3600))::numeric, 1) from pb.card_case k where k.first_reply_at is not null and k.created_at >= s.a and k.created_at < s.a + interval '1 month'),
          'decision_hours', (select round((percentile_cont(0.5) within group (order by extract(epoch from k.decided_at - k.created_at) / 3600))::numeric, 1) from pb.card_case k where k.decided_at is not null and k.created_at >= s.a and k.created_at < s.a + interval '1 month'),
          'cases', (select count(*) from pb.card_case k where k.created_at >= s.a and k.created_at < s.a + interval '1 month'),
          'disputes', (select count(*) from pb.dispute d where d.created_at >= s.a and d.created_at < s.a + interval '1 month')) order by s.a desc), '[]')
        from (select generate_series(date_trunc('month', now()) - interval '6 months', date_trunc('month', now()) - interval '1 month', interval '1 month') a) s),
    'actions', (select jsonb_build_object('cases', count(*), 'by_reason', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b group by 1) q), '{}'),
        'median_hours', (select round((percentile_cont(0.5) within group (order by extract(epoch from decided_at - created_at) / 3600))::numeric, 1) from pb.card_case, m where decided_at is not null and created_at >= m.a and created_at < m.b and type in ('freeze', 'funds_review')),
        'returned_pct', (select round(100.0 * count(*) filter (where outcome in ('restored', 'returned')) / nullif(count(*) filter (where outcome is not null), 0), 1) from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b))
       from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b),
    'disputes', (select jsonb_build_object('opened', count(*), 'won', count(*) filter (where status = 'won'), 'lost', count(*) filter (where status = 'lost')) from pb.dispute, m where created_at >= m.a and created_at < m.b),
    'sla', (select coalesce(jsonb_agg(jsonb_build_object('tier', t.name, 'target_hours', t.support_hours, 'on_time_pct', (select round(100.0 * count(*) filter (where k.first_reply_at <= k.first_reply_due) / nullif(count(*) filter (where k.first_reply_at is not null), 0), 1)
          from pb.card_case k join pb.cardholder h on h.id = k.cardholder_id, m where h.tier = t.key and k.created_at >= m.a and k.created_at < m.b)) order by t.rank), '[]') from tiers t),
    'attestations', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(a.month, 'YYYY-MM'), 'balances_cents', a.balances_cents, 'points_cents', a.points_cents, 'held_cents', a.held_cents, 'by', a.attested_by, 'note', a.note,
          'file', a.file_key is not null, 'sha256', a.file_sha256, 'published_at', a.published_at) order by a.month desc), '[]') from pb.attestation a),
    'incidents', (select coalesce(jsonb_agg(jsonb_build_object('title', i.title, 'component', (select name from pb.status_component where key = i.component), 'impact', i.impact, 'started_at', i.started_at, 'resolved_at', i.resolved_at,
          'minutes', round(extract(epoch from coalesce(i.resolved_at, now()) - i.started_at) / 60)) order by i.started_at desc), '[]') from (select * from pb.incident where started_at > now() - interval '12 months' order by started_at desc limit 100) i),
    'terms', app._terms_log())
$$;

-- ---------------------------------------------------------------- 4. the terms
/* The settings that are terms: the words for a value, and which way is worse for a cardholder (1 = higher is worse, -1 = lower is worse, 0 = only logged). */
create function app._terms_rule(p_key text, p_value jsonb) returns table (worse integer, what text, words text) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select r.worse, r.what, r.words from (select case when jsonb_typeof(p_value) = 'number' then trim_scale((p_value #>> '{}')::numeric)::text else p_value #>> '{}' end v) x, lateral (values
    ('card_point_value_cents', -1, 'The value of a point as card balance changes.', '1 point = ' || x.v || ' cents'),
    ('card_points_expiry_months', -1, 'The time points stay without a card payment changes.', 'points expire after ' || x.v || ' months without a card payment'),
    ('card_points_unlock_days', 1, 'The time before earned points can be used changes.', 'points are ready ' || x.v || ' days after a payment settles'),
    ('card_points_min_redeem', 1, 'The smallest redemption changes.', x.v || ' points at least'),
    ('card_concierge_multiplier', -1, 'The value of a point at the concierge changes.', x.v || ' times the normal value'),
    ('card_merch_multiplier', -1, 'The value of a point in the shop changes.', x.v || ' times the normal value'),
    ('card_referral_active_usd', 1, 'What a friend spends before your share counts changes.', '$' || x.v || ' of card payments'),
    ('card_fund_fee_bps', 1, 'The top-up fee changes.', case when x.v ~ '^[0-9.]+$' then trim_scale(x.v::numeric / 100) || '% of each top-up' else x.v end),
    ('card_physical_usd', 1, 'The price of a physical replacement card changes.', '$' || x.v),
    ('card_physical_first_usd', 1, 'The price of the first physical card changes.', '$' || x.v),
    ('card_downgrade_grace_days', -1, 'The notice before a tier goes down changes.', x.v || ' days'),
    ('card_fx_copy', 0, 'The rule for foreign purchases changes.', left(x.v, 200)),
    ('terms_notice_days', -1, 'The notice before a change of terms changes.', x.v || ' days')
  ) r(k, worse, what, words) where r.k = p_key $$;

/* every other way a term changes is written down too */
create function app._terms_setting() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o record; n record;
begin
  if new.value is not distinct from old.value or coalesce(current_setting('app.terms_apply', true), '') = '1' then return null; end if;
  select * into o from app._terms_rule(old.key, old.value); select * into n from app._terms_rule(new.key, new.value);
  if n.what is null then return null; end if;
  insert into pb.terms_change (key, new_value, what, old_text, new_text, applied_at) values (new.key, new.value, n.what, o.words, n.words, now());
  return null;
end $$;
create trigger setting_terms after update of value on pb.setting for each row execute function app._terms_setting();

/* a change that is worse for cardholders is written down for later and announced; it never starts early */
create function app._terms_hold(p_key text, p_old jsonb, p_new jsonb) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o record; n record; v_at timestamptz := date_trunc('day', now() at time zone 'America/Toronto') at time zone 'America/Toronto' + make_interval(days => greatest(app._setting_num('terms_notice_days', 60), 30)::int + 1);
begin
  if jsonb_typeof(p_new) <> 'number' or p_old is not distinct from p_new then return null; end if;
  select * into o from app._terms_rule(p_key, p_old); select * into n from app._terms_rule(p_key, p_new);
  update pb.terms_change set cancelled_at = now() where key = p_key and applied_at is null and cancelled_at is null;   -- the newest decision replaces one that still waits
  if n.worse is null or n.worse = 0 or sign((p_new #>> '{}')::numeric - (p_old #>> '{}')::numeric) <> n.worse then return null; end if;
  insert into pb.terms_change (key, new_value, effective_at, what, old_text, new_text, announce) values (p_key, p_new, v_at, n.what, o.words, n.words, true);
  perform app._bump('settings');
  return 'This starts on ' || to_char(v_at at time zone 'America/Toronto', 'FMMonth FMDD, YYYY') || '. Every cardholder is told now, and nothing changes until then. You can stop it under Transparency.';
end $$;
select pg_temp.patch_fn('app._setting_set(uuid,jsonb)'::regprocedure, $a$declare s pb.setting; v jsonb;$a$, $a$declare s pb.setting; v jsonb; v_notice text;$a$);
select pg_temp.patch_fn('app._setting_set(uuid,jsonb)'::regprocedure, $a$  update pb.setting set value = v, updated_at = now() where key = s.key;$a$, $a$  v_notice := app._terms_hold(s.key, s.value, v);
  if v_notice is not null then return jsonb_build_object('ok', true, 'notice', v_notice); end if;
  update pb.setting set value = v, updated_at = now() where key = s.key;$a$);
-- a money setting waits for a second Admin first; the notice period starts with that approval
select pg_temp.patch_fn('app._setting_apply(jsonb)'::regprocedure, $a$  update pb.setting set value =$a$, $a$  if app._terms_hold(s.key, s.value, app._setting_check(s, p -> 'value')) is not null then return; end if;
  update pb.setting set value =$a$);
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid,jsonb)'::regprocedure, $a$  return jsonb_build_object('ok', true, 'approved', true);$a$, $a$  return jsonb_build_object('ok', true, 'approved', true) || case when a.kind = 'setting' and exists (select 1 from pb.terms_change where key = a.payload ->> 'key' and applied_at is null and cancelled_at is null)
    then jsonb_build_object('say', 'Approved. It is worse for cardholders, so they are told now and it starts after the notice. You can stop it under Transparency.') else '{}' end;$a$);
-- the one Save of the settings page passes the words on
select pg_temp.patch_fn('app._settings_save(uuid,jsonb)'::regprocedure, $a$v_wait int := 0;$a$, $a$v_wait int := 0; v_later text;$a$);
select pg_temp.patch_fn('app._settings_save(uuid,jsonb)'::regprocedure, $a$then v_wait := v_wait + 1; else$a$, $a$then v_wait := v_wait + 1; elsif o ? 'notice' then v_later := concat_ws(' ', v_later, (select label from pb.setting where key = k) || ':', o ->> 'notice'); else$a$);
select pg_temp.patch_fn('app._settings_save(uuid,jsonb)'::regprocedure, $a$'held', v_wait)$a$, $a$'held', v_wait, 'later', v_later)$a$);
create function app._adm_terms_cancel(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.terms_change set cancelled_at = now() where id = (p ->> 'id')::bigint and key is not null and applied_at is null and cancelled_at is null and effective_at > now();
  if not found then raise exception 'That change is not waiting any more.' using errcode = '22023'; end if;
  perform app._bump('transparency');
  return jsonb_build_object('ok', true);
end $$;

/* tiers: a new version that is worse waits the same notice, whoever approved it and whatever date it asked for */
create function app._tier_notice_period() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.card_tier; v_min timestamptz := now() + make_interval(days => greatest(app._setting_num('terms_notice_days', 60), 30)::int);
begin
  if new.version <= 1 then return new; end if;
  select * into o from pb.card_tier where key = new.key and effective_from <= now() order by version desc limit 1;
  if o.key is not null and new.effective_from < v_min and (new.points_per_usd < o.points_per_usd or coalesce(new.monthly_cap_pts, 2147483647) < coalesce(o.monthly_cap_pts, 2147483647) or new.referral_bps < o.referral_bps
      or coalesce(new.paid_price_cents, 0) > coalesce(o.paid_price_cents, 0) or coalesce(new.qualify_spend_90d_cents, 0) > coalesce(o.qualify_spend_90d_cents, 0) or coalesce(new.paid_term_days, 0) < coalesce(o.paid_term_days, 0)
      or new.support_hours > o.support_hours) then new.effective_from := v_min; end if;
  return new;
end $$;
create trigger card_tier_notice before insert on pb.card_tier for each row execute function app._tier_notice_period();
create or replace function app._terms_tier() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.card_tier; t pb.card_tier; w text[] := '{}'; i int;
begin
  if new.version <= 1 then return null; end if;
  select * into o from pb.card_tier where key = new.key and version < new.version order by version desc limit 1;
  for i in 1..2 loop
    t := case i when 1 then o else new end;
    w[i] := trim_scale(t.points_per_usd) || ' points per dollar, ' || coalesce(to_char(t.monthly_cap_pts, 'FM999,999,990') || ' points a month at most', 'no monthly cap') || ', referral ' || trim_scale(t.referral_bps / 100.0) || '%'
      || coalesce(', ' || app._usd(t.paid_price_cents) || ' to buy', '') || coalesce(', or ' || app._usd(t.qualify_spend_90d_cents) || ' spent in 90 days', '');
  end loop;
  insert into pb.terms_change (effective_at, what, old_text, new_text, announce, applied_at) values (new.effective_from, new.name || ' rules changed.', left(w[1], 300), left(w[2], 300), new.effective_from > now() + interval '1 day', case when new.effective_from <= now() then now() end);
  return null;
end $$;

/* everything the points terms, the cardholder terms and the policy pages state, from the live rules */
create function app.terms_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('version', app._setting_text('terms_version', '1'), 'notice_days', app._setting_num('terms_notice_days', 60),
    'point_cents', app._setting_num('card_point_value_cents', 0.5), 'expiry_months', app._setting_num('card_points_expiry_months', 12), 'unlock_days', app._setting_num('card_points_unlock_days', 7), 'min_redeem', app._setting_num('card_points_min_redeem', 2000),
    'undo_min', app._setting_num('card_redeem_undo_min', 10), 'daily_review', app._setting_num('card_points_daily_review', 10000), 'concierge_x', app._setting_num('card_concierge_multiplier', 1.25), 'merch_x', app._setting_num('card_merch_multiplier', 1),
    'referral_active_usd', app._setting_num('card_referral_active_usd', 100), 'referral_pay_days', app._setting_num('card_referral_pay_days', 7), 'referral_due_days', app._setting_num('card_referral_due_days', 14),
    'fee_bps', app._setting_num('card_fund_fee_bps', 400), 'fx', app._setting_text('card_fx_copy', ''), 'physical_usd', app._setting_num('card_physical_usd', 15), 'physical_first_usd', app._setting_num('card_physical_first_usd', 0),
    'dispute_days', app._setting_num('card_dispute_days', 120), 'case_reply_hours', app._setting_num('card_case_reply_hours', 24), 'case_decision_bdays', app._setting_num('card_case_decision_bdays', 5),
    'quote_min', app._setting_num('card_quote_lock_min', 15), 'rate_move_pct', app._setting_num('card_rate_move_bps', 200) / 100, 'pause_max_days', app._setting_num('card_pause_max_days', 90), 'recovery_hold_hours', app._setting_num('card_recovery_hold_hours', 48),
    'grace_days', app._setting_num('card_downgrade_grace_days', 30), 'wind_down_days', app._setting_num('card_wind_down_days', 60), 'wind_down_months', app._setting_num('card_wind_down_months', 12), 'delete_hold_days', app._setting_num('account_delete_hold_days', 30),
    'address_days', app._setting_num('card_address_purge_days', 90), 'custody', app._setting_text('card_custody_text', ''), 'security_contact', app._setting_text('card_security_contact', ''),
    'tiers', (select jsonb_agg(jsonb_build_object('name', t.name, 'rate', t.points_per_usd, 'cap', t.monthly_cap_pts, 'referral_bps', t.referral_bps, 'price_cents', t.paid_price_cents, 'term_days', t.paid_term_days, 'one_time', t.paid_one_time, 'spend_cents', t.qualify_spend_90d_cents,
        'support_hours', t.support_hours, 'tx_cents', t.limit_tx_cents, 'day_cents', t.limit_day_cents, 'month_cents', t.limit_month_cents) order by t.rank) from (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc) t),
    'no_points', (select coalesce(jsonb_agg(jsonb_build_object('mcc', lpad(mcc::text, 4, '0'), 'reason', reason) order by reason, mcc), '[]') from pb.reward_mcc_exclusion where active),
    'networks', (select coalesce(jsonb_agg(distinct network_label), '[]') from pb.funding_asset where enabled), 'changes', app._terms_log())
$$;

-- ---------------------------------------------------------------- 5. staff alerts by role
create table pb.staff_alert_event (event text primary key check (event ~ '^[a-z_]{3,30}$'), label text not null check (length(label) between 3 and 80), sort integer not null default 100);
create table pb.staff_alert_rule (
  event text not null references pb.staff_alert_event (event) on delete cascade, role text not null check (role in ('super_admin', 'admin', 'support')), channel text not null check (channel in ('email', 'push', 'telegram')),
  enabled boolean not null default true, quiet_from smallint check (quiet_from between 0 and 23), quiet_to smallint check (quiet_to between 0 and 23), updated_at timestamptz not null default now(),
  primary key (event, role, channel), check ((quiet_from is null) = (quiet_to is null))
);
insert into pb.staff_alert_event (event, label, sort) values
  ('support', 'A cardholder writes to support or waits for a reply', 10), ('chat', 'A chat on the website or in Telegram', 20), ('leads', 'Leads without an owner, and hot leads', 30), ('cases', 'Account cases and their times', 40),
  ('disputes', 'Disputes and their files', 50), ('money', 'Payments, licences and the books', 60), ('physical', 'Physical cards to send', 70), ('referrals', 'Referral payouts on hold', 80), ('social', 'Social posts, channels and the social inbox', 90),
  ('broadcasts', 'Broadcasts to approve', 100), ('hiring', 'Job applications', 110), ('privacy', 'Privacy and account deletion', 120), ('status', 'Incidents on the status page', 130), ('site', 'The site: failed jobs, bugs and usage limits', 140), ('other', 'Everything else', 150), ('digest', 'The daily summary (email only)', 160);
insert into pb.staff_alert_rule (event, role, channel) select e.event, r, c from pb.staff_alert_event e, unnest(array['super_admin', 'admin', 'support']) r, unnest(array['email', 'push', 'telegram']) c where e.event <> 'digest' or c = 'email';

/* which event an alert belongs to: from its code, its source, its topic or the start of its dedupe key */
create function app._alert_event(p_key text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when k in ('support', 'support_message', 'support_waiting', 'reviews') then 'support' when k in ('chat', 'inbox', 'chat_message', 'tg_message') then 'chat' when k like 'lead%' then 'leads' when k in ('case', 'cases', 'sla') then 'cases'
    when k in ('dispev', 'disputes', 'dispute') then 'disputes' when k in ('payments', 'finance', 'licensing', 'ledger', 'accounting', 'recon', 'fund') then 'money' when k in ('phys', 'cards', 'shipment') then 'physical' when k in ('selfref', 'refdue', 'refhold') then 'referrals'
    when k like 'soc%' or k = 'xcap' then 'social' when k like 'bc%' then 'broadcasts' when k in ('careers', 'job_application', 'apply') then 'hiring' when k = 'privacy' then 'privacy' when k in ('status', 'inc') then 'status'
    when k in ('bug', 'bug_report', 'gsc_reconnect', 'job_failed', 'health', 'heal', 'crash') or k like 'usage%' then 'site' else 'other' end from (select split_part(coalesce(p_key, ''), ':', 1) k) x $$;
create function app._staff_allows(p_role text, p_event text, p_channel text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select r.enabled and (p_channel = 'email' or not app._quiet_now(r.quiet_from, r.quiet_to, 'America/Toronto')) from pb.staff_alert_rule r where r.event = p_event and r.role = p_role and r.channel = p_channel), true) $$;
/* an email inside quiet hours waits for their end */
create function app._staff_mail_after(p_role text, p_event text) returns timestamptz language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select case when app._quiet_now(r.quiet_from, r.quiet_to, 'America/Toronto') then (date_trunc('hour', now() at time zone 'America/Toronto') + make_interval(hours => (r.quiet_to - extract(hour from now() at time zone 'America/Toronto')::int + 24) % 24)) at time zone 'America/Toronto' end
     from pb.staff_alert_rule r where r.event = p_event and r.role = p_role and r.channel = 'email'), now()) $$;

alter table pb.staff_mail add column send_after timestamptz not null default now();
select pg_temp.patch_fn('app.staff_mail_due(integer)'::regprocedure, $a$where m.sent_at is null order by$a$, $a$where m.sent_at is null and m.send_after <= now() order by$a$);
create function app._push_staff(p_event text, p_topic text, p_title text, p_body text, p_url text) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s record; n int := 0;
begin
  if not app._setting_on('push_on') then return 0; end if;
  for s in select x.id from pb.push_subscription x join pb.staff st on st.id = x.staff_id where x.gone_at is null and st.status = 'active' and (st.role <> 'growth' or app._growth_url(p_url)) and app._staff_allows(st.role, p_event, 'push')
            and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz))) loop
    if not app._usage_allow('push') then exit; end if;
    insert into pb.push_notice (subscription_id, topic, title, body, url) values (s.id, p_topic, left(p_title, 80), left(p_body, 200), p_url);
    n := n + 1;
  end loop;
  return n;
end $$;
select pg_temp.patch_fn('app._push(uuid,text,text,text,text)'::regprocedure, $a$begin
  if p_holder is not null then$a$, $a$begin
  if p_holder is null then return app._push_staff(app._alert_event(p_topic), p_topic, p_title, p_body, p_url); end if;
  if p_holder is not null then$a$);
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $a$perform app._push(null, 'alerts',$a$, $a$perform app._push_staff(app._alert_event(p_dedupe), 'alerts',$a$);
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $a$if s.telegram_user_id is not null and s.totp_confirmed_at is not null then$a$, $a$if s.telegram_user_id is not null and s.totp_confirmed_at is not null and app._staff_allows(s.role, app._alert_event(p_dedupe), 'telegram') then$a$);
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $a$if not exists (select 1 from pb.staff_notify n where n.staff_id = s.id and not n.email_on) then
      insert into pb.staff_mail (staff_id, code, vars, dedupe) values ($a$, $a$if app._staff_allows(s.role, app._alert_event(p_dedupe), 'email') and not exists (select 1 from pb.staff_notify n where n.staff_id = s.id and not n.email_on) then
      insert into pb.staff_mail (staff_id, send_after, code, vars, dedupe) values ($a$);
select pg_temp.patch_fn('app._staff_alert(text,text,text,text,text)'::regprocedure, $a$ values (s.id, 'staff_alert',$a$, $a$ values (s.id, app._staff_mail_after(s.role, app._alert_event(p_dedupe)), 'staff_alert',$a$);
-- phone alerts of the staff app: the event comes with the call
create function app._staff_phone_event(p_event text, p_title text, p_url text, p_admin boolean, p_tag text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.native_push_outbox (device_id, topic, payload)
    select d.id, 'staff', jsonb_build_object('title', left(regexp_replace(p_title, '\$[0-9][0-9.,]*', 'an amount', 'g'), 80), 'body', 'Open PiggyBank to read it.', 'url', coalesce(p_url, '/staff'), 'tag', left(p_tag, 64))
      from pb.native_push d join pb.staff st on st.id = d.staff_id
     where d.gone_at is null and st.status = 'active' and (not p_admin or st.role in ('admin', 'super_admin')) and (st.role <> 'growth' or app._growth_url(p_url)) and app._staff_allows(st.role, p_event, 'push')
       and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz))) $$;
create or replace function app._staff_phone(p_title text, p_url text, p_admin boolean, p_tag text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._staff_phone_event(app._alert_event(p_tag), p_title, p_url, p_admin, p_tag) $$;
select pg_temp.patch_fn('app._staff_phone_notice()'::regprocedure, $a$perform app._staff_phone(new.title, new.url, new.admin_only$a$, $a$perform app._staff_phone_event(app._alert_event(new.code), new.title, new.url, new.admin_only$a$);
select pg_temp.patch_fn('app._staff_phone_notice()'::regprocedure, $a$perform app._staff_phone(new.title, coalesce(new.url, '/staff/todos'),$a$, $a$perform app._staff_phone_event(app._alert_event(case when new.source = 'alert' then new.dedupe else new.source end), new.title, coalesce(new.url, '/staff/todos'),$a$);

create function app._adm_staff_alerts(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('event', e.event, 'label', e.label, 'role', r.role, 'email', bool_email, 'push', bool_push, 'telegram', bool_tg, 'quiet_from', r.qf, 'quiet_to', r.qt) order by e.sort, r.role), '[]')
    from pb.staff_alert_event e join (select event, role, bool_or(enabled) filter (where channel = 'email') bool_email, bool_or(enabled) filter (where channel = 'push') bool_push, bool_or(enabled) filter (where channel = 'telegram') bool_tg, max(quiet_from) qf, max(quiet_to) qt
      from pb.staff_alert_rule group by 1, 2) r on r.event = e.event $$;
create function app._adm_staff_alert_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare f smallint := nullif(p ->> 'quiet_from', '')::smallint; t smallint := nullif(p ->> 'quiet_to', '')::smallint; ch text;
begin
  if not exists (select 1 from pb.staff_alert_event where event = p ->> 'event') or coalesce(p ->> 'role', '') not in ('super_admin', 'admin', 'support') then raise exception 'Choose an alert and a role.' using errcode = '22023'; end if;
  if (f is null) <> (t is null) or f = t then raise exception 'Choose both quiet hours, or none.' using errcode = '22023'; end if;
  foreach ch in array array['email', 'push', 'telegram'] loop
    if p ? ch then
      insert into pb.staff_alert_rule (event, role, channel, enabled, quiet_from, quiet_to) values (p ->> 'event', p ->> 'role', ch, (p ->> ch)::boolean, f, t)
        on conflict (event, role, channel) do update set enabled = excluded.enabled, quiet_from = f, quiet_to = t, updated_at = now();
    end if;
  end loop;
  -- somebody always hears about support, cases and money: at least one role keeps one channel
  if p ->> 'event' in ('support', 'cases', 'money') and not exists (select 1 from pb.staff_alert_rule where event = p ->> 'event' and enabled) then
    raise exception 'Keep this alert on for at least one role, so somebody always hears about it.' using errcode = '22023';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- the daily summary follows the rule and the person's own switch, and lists what waits longest
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $a$for r in select email from pb.staff where status = 'active' and not app._agent_is(id) loop$a$, $a$for r in select s.email, (select string_agg(left(d.title, 120) || ' (' || case when now() - d.created_at >= interval '2 days' then extract(day from now() - d.created_at)::int || ' days' when now() - d.created_at >= interval '1 day' then '1 day'
                       when now() - d.created_at >= interval '2 hours' then (extract(epoch from now() - d.created_at) / 3600)::int || ' hours' else 'new' end || ')', E'\n' order by d.created_at)
                  from (select * from pb.todo x where x.done_at is null and (x.snoozed_until is null or x.snoozed_until < now()) and (s.role in ('admin', 'super_admin') or coalesce(x.url, '') !~ '^/admin') order by x.created_at limit 8) d) as items
                 from pb.staff s where s.status = 'active' and not app._agent_is(s.id) and app._staff_allows(s.role, 'digest', 'email') and not exists (select 1 from pb.staff_notify n where n.staff_id = s.id and not n.email_on) loop$a$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $a$'vars', v_counts, 'dedupe', 'digest:'$a$, $a$'vars', v_counts || jsonb_build_object('items', coalesce(r.items, '')), 'dedupe', 'digest:'$a$);

-- ---------------------------------------------------------------- the tick of this file
-- referral payouts: one notice a day with the sum of the day before
create function app._referral_notices(p_day date) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; n int := 0;
begin
  for r in select e.referrer_id, (e.paid_at at time zone 'America/Toronto')::date d, sum(e.cents)::bigint cents, count(*) c from pb.referral_earning e
            where e.status = 'paid' and e.paid_at > now() - interval '4 days' and (e.paid_at at time zone 'America/Toronto')::date < p_day group by 1, 2 loop
    if app._cev(r.referrer_id, 'referral_paid', jsonb_build_object('amount', app._usd(r.cents), 'count', r.c, 'balance', app._usd(app._bal(r.referrer_id))), 'refpaid:' || r.referrer_id || ':' || r.d) then n := n + 1; end if;
  end loop;
  return n;
end $$;
create function app.comms_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; t record; v jsonb; n_lic int := 0; n_ref int := 0; n_st int := 0; n_ten int := 0; n_terms int := 0; n int; v_local timestamp := now() at time zone 'America/Toronto'; v_day date := v_local::date; v_month date := (date_trunc('month', v_local) - interval '1 month')::date; v_from timestamptz; v_to timestamptz;
begin
  -- licence invoices: three days before, and once when late
  for r in select id, due_at from pb.licence_invoice where status = 'open' and due_at < now() + interval '3 days' loop
    n_lic := n_lic + app._licence_mail(r.id, case when r.due_at < now() then 'licence_overdue' else 'licence_due' end);
  end loop;
  -- a bought tier that ends: 30 days and 7 days before
  for r in select c.id, c.tier, c.tier_paid_until, ceil(extract(epoch from c.tier_paid_until - now()) / 86400)::int as days from pb.cardholder c
            where c.status = 'active' and c.tier_source = 'paid' and c.tier <> 'piglet' and c.tier_paid_until > now() and c.tier_paid_until < now() + interval '30 days' loop
    select * into t from app._tier(r.tier);
    if t.paid_one_time or t.paid_price_cents is null then continue; end if;
    if app._cev(r.id, 'tier_renewal', jsonb_build_object('tier', t.name, 'days', r.days, 'date', to_char(r.tier_paid_until at time zone 'America/Toronto', 'FMMonth FMDD, YYYY'), 'price', app._usd(t.paid_price_cents), 'needed', app._usd(greatest(coalesce(t.qualify_spend_90d_cents, 0) - app._spend_90d(r.id), 0))),
      'tierend:' || r.id || ':' || to_char(r.tier_paid_until, 'YYYYMMDD') || case when r.days <= 7 then ':7' else ':30' end) then n_ten := n_ten + 1; end if;
  end loop;
  if extract(hour from v_local) >= 9 then
    n_ref := app._referral_notices(v_day);
    -- the statement of the month that ended, for accounts with activity
    if extract(day from v_local) <= 10 and app._setting_on('monthly_statement_on') then
      v_from := v_month::timestamp at time zone 'America/Toronto'; v_to := (v_month + interval '1 month')::timestamp at time zone 'America/Toronto';
      for r in select c.id, a.id acct from pb.cardholder c join pb.money_account a on a.kind = 'holder' and a.cardholder_id = c.id where c.status = 'active'
                 and exists (select 1 from pb.money_entry e join pb.money_txn x on x.id = e.txn_id where e.account_id = a.id and x.at >= v_from and x.at < v_to)
                 and not exists (select 1 from pb.holder_notice h where h.dedupe = 'stmt:' || c.id || ':' || to_char(v_month, 'YYYY-MM')) limit 200 loop
        select jsonb_build_object('month', to_char(v_month, 'FMMonth YYYY'), 'opening', app._usd(coalesce(sum(e.cents) filter (where x.at < v_from), 0)::bigint), 'money_in', app._usd(coalesce(sum(e.cents) filter (where x.at >= v_from and e.cents > 0), 0)::bigint),
            'money_out', app._usd(coalesce(-sum(e.cents) filter (where x.at >= v_from and e.cents < 0), 0)::bigint), 'closing', app._usd(coalesce(sum(e.cents), 0)::bigint),
            'points', to_char((select coalesce(sum(pts - clawed), 0) from pb.points_lot l where l.cardholder_id = r.id and l.state <> 'void' and l.created_at >= v_from and l.created_at < v_to), 'FM999,999,990')) into v
          from pb.money_entry e join pb.money_txn x on x.id = e.txn_id where e.account_id = r.acct and x.at < v_to;
        if app._cev(r.id, 'monthly_statement', v, 'stmt:' || r.id || ':' || to_char(v_month, 'YYYY-MM')) then n_st := n_st + 1; end if;
      end loop;
    end if;
  end if;
  -- terms: a waiting change that is due starts, then everyone hears about the ones still ahead
  for r in select * from pb.terms_change where key is not null and applied_at is null and cancelled_at is null and effective_at <= now() order by id for update loop
    perform set_config('app.terms_apply', '1', true);
    update pb.setting set value = r.new_value, updated_at = now() where key = r.key;
    perform set_config('app.terms_apply', '', true);
    update pb.terms_change set applied_at = now() where id = r.id;
    perform app._log('terms', 'A change of terms started: ' || r.what, '/admin/transparency');
  end loop;
  for r in select * from pb.terms_change where announce and announced_at is null and cancelled_at is null and effective_at > now() order by id loop
    n := 0;
    for t in select c.id from pb.cardholder c where c.status = 'active' and not exists (select 1 from pb.holder_notice h where h.dedupe = 'terms:' || r.id || ':' || c.id) limit 300 loop
      perform app._cev(t.id, 'rewards_terms_change', jsonb_build_object('date', to_char(r.effective_at at time zone 'America/Toronto', 'FMMonth FMDD, YYYY'), 'what', r.what, 'old', coalesce(r.old_text, ''), 'new', coalesce(r.new_text, '')), 'terms:' || r.id || ':' || t.id);
      n := n + 1;
    end loop;
    n_terms := n_terms + n;
    if n < 300 then update pb.terms_change set announced_at = now() where id = r.id; end if;
  end loop;
  delete from pb.comms_mail where sent_at < now() - interval '90 days';
  return jsonb_build_object('licence', n_lic, 'tier_ending', n_ten, 'referrals', n_ref, 'statements', n_st, 'terms', n_terms);
end $$;

-- ---------------------------------------------------------------- the door, the locks
insert into app.door_entry (call, name, fn) values
  ('admin_read', 'transparency', '_adm_transparency'), ('admin_do', 'attestation_save', '_adm_attestation_save'), ('admin_do', 'terms_cancel', '_adm_terms_cancel'),
  ('admin_read', 'staff_alerts', '_adm_staff_alerts'), ('admin_do', 'staff_alert_set', '_adm_staff_alert_set');
insert into app.audit_tables (table_name) values ('attestation'), ('terms_change'), ('staff_alert_rule') on conflict do nothing;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname in ('_mail', 'comms_mail_due', '_licence_mail', '_friend_joined', 'status_channel_set', 'status_sub_ask',
    'status_sub_confirm', 'status_sub_stop', '_status_post', 'status_facts', '_adm_transparency', '_adm_attestation_save', 'attestation_file', '_terms_log', '_terms_rule', '_terms_setting', '_terms_hold', '_adm_terms_cancel', '_tier_notice_period',
    'terms_public', '_alert_event', '_staff_allows', '_staff_mail_after', '_push_staff', '_staff_phone_event', '_adm_staff_alerts', '_adm_staff_alert_set', '_referral_notices', 'comms_tick') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.sig::text !~ '^app\._' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;
select app._lock_tables();
select app.attach_audit();

update app.schema_marker set version = 79, applied_at = now();
