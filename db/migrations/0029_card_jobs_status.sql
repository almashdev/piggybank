-- 0029 card jobs, the public status and transparency pages, reconciliation, and the staff and Admin side of the card
-- platform (CARD_SPEC 3.10 to 3.13, 4.6, 5.1 invariants). New code: no CarmaCars row covers it.
-- Two-person rule: a manual balance change above the threshold, releasing a held deposit, and a change to tier rules
-- wait for a second Admin (pb.card_approval). Money out (a case's balance return) is only prepared here; a person sends
-- it and records it.

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_wind_down_days', '60', 'Notice given before the card program would ever close (days)', 'card transparency', 'number', true),
  ('card_wind_down_months', '12', 'Months balances stay withdrawable after a close', 'card transparency', 'number', true),
  ('card_custody_text', '"Card balances are held in the card issuer''s program account for PiggyBank cardholders. PiggyBank never lends out cardholder balances."', 'Where card balances are held', 'card transparency', 'longtext', true),
  ('card_wallets_text', '""', 'Our deposit wallet addresses (hot and cold), one per line, for anyone to check on chain', 'card transparency', 'longtext', true),
  ('card_security_contact', '"security@piggybank.cards"', 'Security contact shown on the transparency page', 'card transparency', 'text', true),
  ('card_last_pentest', '""', 'Date of the last outside security test (empty until there is one)', 'card transparency', 'text', true)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ status
create table pb.status_component (
  key text primary key check (key ~ '^[a-z0-9_]{2,30}$'), name text not null check (length(name) between 2 and 40), sort int not null default 100,
  status text not null default 'operational' check (status in ('operational', 'degraded', 'partial_outage', 'major_outage')), note text check (length(note) <= 200), updated_at timestamptz not null default now()
);
insert into pb.status_component (key, name, sort) values
  ('authorizations', 'Card payments', 1), ('topups_btc', 'Top-ups: Bitcoin', 2), ('topups_eth', 'Top-ups: Ethereum', 3), ('topups_tron', 'Top-ups: TRON', 4), ('topups_solana', 'Top-ups: Solana', 5),
  ('topups_ton', 'Top-ups: TON', 6), ('bot', 'Telegram bot', 7), ('web', 'Website and account', 8), ('concierge', 'Concierge', 9), ('issuer', 'Card issuer', 10), ('email', 'Email', 11);
create table pb.status_check (
  id bigint generated always as identity primary key, component text not null references pb.status_component on delete cascade, at timestamptz not null default now(),
  ok boolean not null, ms int check (ms >= 0)
);
create index status_check_component on pb.status_check (component, at desc);
create table pb.incident (
  id uuid primary key default gen_random_uuid(), component text not null references pb.status_component, title text not null check (length(title) between 3 and 120),
  impact text not null default 'minor' check (impact in ('minor', 'major')), status text not null default 'investigating' check (status in ('investigating', 'identified', 'monitoring', 'resolved')),
  auto boolean not null default false, started_at timestamptz not null default now(), resolved_at timestamptz, created_by uuid references pb.staff on delete set null
);
create index incident_component on pb.incident (component, started_at desc);
create index incident_staff on pb.incident (created_by);
create unique index incident_one_auto_open on pb.incident (component) where auto and status <> 'resolved';
create table pb.incident_update (
  id bigint generated always as identity primary key, incident_id uuid not null references pb.incident on delete cascade, status text not null,
  body text not null check (length(body) between 3 and 1000), at timestamptz not null default now(), staff_id uuid references pb.staff on delete set null
);
create index incident_update_incident on pb.incident_update (incident_id, at);
create index incident_update_staff on pb.incident_update (staff_id);
insert into app.audit_tables values ('incident');

create function app._incident(p_component text, p_title text, p_impact text, p_body text, p_staff uuid, p_auto boolean) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  insert into pb.incident (component, title, impact, auto, created_by) values (p_component, left(p_title, 120), p_impact, p_auto, p_staff) on conflict do nothing returning id into v;
  if v is null then return null; end if;
  insert into pb.incident_update (incident_id, status, body, staff_id) values (v, 'investigating', left(p_body, 1000), p_staff);
  update pb.status_component set status = case when p_impact = 'major' then 'major_outage' else 'degraded' end, updated_at = now() where key = p_component;
  insert into pb.todo (title, url, source, dedupe) values ('Incident: ' || left(p_title, 150), '/admin/status', 'status', 'inc:' || v) on conflict do nothing;
  perform app._bump('status');
  return v;
end $$;
create function app._incident_update(p_id uuid, p_status text, p_body text, p_staff uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i pb.incident;
begin
  if p_status not in ('investigating', 'identified', 'monitoring', 'resolved') then raise exception 'Choose investigating, identified, monitoring or resolved.' using errcode = '22023'; end if;
  update pb.incident set status = p_status, resolved_at = case when p_status = 'resolved' then now() end where id = p_id and status <> 'resolved' returning * into i;
  if i.id is null then raise exception 'That incident is not open.' using errcode = '22023'; end if;
  insert into pb.incident_update (incident_id, status, body, staff_id) values (i.id, p_status, left(p_body, 1000), p_staff);
  if p_status = 'resolved' and not exists (select 1 from pb.incident where component = i.component and status <> 'resolved') then
    update pb.status_component set status = 'operational', updated_at = now() where key = i.component;
  end if;
  perform app._bump('status');
end $$;
-- The minute tick's synthetic checks: p {component: {ok, ms}}. Card payments also watch the approval rate: an hour far
-- below its own last 7 days (three standard deviations, with enough payments to judge) opens an incident by itself.
create function app.status_probe(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k text; v jsonb; r record; v_open int := 0;
begin
  for k, v in select key, value from jsonb_each(coalesce(p, '{}')) loop
    if not exists (select 1 from pb.status_component where key = k) then continue; end if;
    insert into pb.status_check (component, ok, ms) values (k, coalesce((v ->> 'ok')::boolean, false), nullif(v ->> 'ms', '')::int);
    -- three failed checks in a row open an incident; three good ones close the automatic one
    if (select bool_and(not ok) from (select ok from pb.status_check where component = k order by id desc limit 3) x) and (select count(*) from pb.status_check where component = k) >= 3 then
      if app._incident(k, (select name from pb.status_component where key = k) || ' is not answering', 'major', 'Automatic checks are failing. We are looking at it.', null, true) is not null then v_open := v_open + 1; end if;
    elsif (select bool_and(ok) from (select ok from pb.status_check where component = k order by id desc limit 3) x) then
      for r in select id from pb.incident where component = k and auto and status <> 'resolved' loop perform app._incident_update(r.id, 'resolved', 'Automatic checks pass again.', null); end loop;
    end if;
  end loop;
  select x.n, x.rate, s.mean, s.sd into r from
    (select count(*) n, avg(case when status <> 'declined' then 1.0 else 0 end) rate from pb.card_tx where auth_at > now() - interval '1 hour' and kind in ('purchase', 'atm')) x,
    (select avg(rate) mean, stddev_samp(rate) sd from (select date_trunc('hour', auth_at) h, avg(case when status <> 'declined' then 1.0 else 0 end) rate from pb.card_tx
       where auth_at > now() - interval '7 days' and auth_at < now() - interval '1 hour' and kind in ('purchase', 'atm') group by 1 having count(*) >= 10) q) s;
  if r.n >= 20 and r.sd is not null and r.rate < r.mean - 3 * r.sd then
    if app._incident('authorizations', 'Fewer card payments are going through', 'minor', 'Approvals in the last hour are well below normal. We are looking at it.', null, true) is not null then v_open := v_open + 1; end if;
  end if;
  delete from pb.status_check where at < now() - interval '91 days';
  return jsonb_build_object('opened', v_open);
end $$;
create function app.status_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('at', now(), 'overall', coalesce((select max(case status when 'major_outage' then 3 when 'partial_outage' then 2 when 'degraded' then 1 else 0 end) from pb.status_component), 0),
    'components', (select jsonb_agg(jsonb_build_object('key', c.key, 'name', c.name, 'status', c.status, 'note', c.note,
        'uptime_90d', (select round(100.0 * count(*) filter (where ok) / nullif(count(*), 0), 2) from pb.status_check s where s.component = c.key and s.at > now() - interval '90 days'),
        'days', (select coalesce(jsonb_agg(jsonb_build_object('d', d, 'ok', okp) order by d), '[]') from (select date_trunc('day', at)::date d, round(100.0 * count(*) filter (where ok) / count(*), 1) okp
            from pb.status_check s where s.component = c.key and s.at > now() - interval '90 days' group by 1) q)) order by c.sort) from pb.status_component c),
    'incidents', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'component', (select name from pb.status_component where key = i.component), 'title', i.title, 'impact', i.impact, 'status', i.status,
        'started_at', i.started_at, 'resolved_at', i.resolved_at, 'updates', (select jsonb_agg(jsonb_build_object('status', u.status, 'body', u.body, 'at', u.at) order by u.at desc) from pb.incident_update u where u.incident_id = i.id))
        order by i.started_at desc), '[]') from pb.incident i where i.started_at > now() - interval '90 days'))
$$;

-- ------------------------------------------------------------------------------------------------ transparency
create table pb.terms_change (
  id bigint generated always as identity primary key, at timestamptz not null default now(), effective_at timestamptz not null default now(),
  what text not null check (length(what) between 3 and 300)
);
create function app._terms_tier() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.version > 1 then insert into pb.terms_change (effective_at, what) values (new.effective_from, new.name || ' rules changed: ' || trim_scale(new.points_per_usd) || ' points per dollar, ' ||
     coalesce(to_char(new.monthly_cap_pts, 'FM999,999,990') || ' points a month at most', 'no monthly cap') || ', referral ' || trim_scale(new.referral_bps / 100.0) || '%.'); end if;
  return null;
end $$;
create trigger card_tier_terms after insert on pb.card_tier for each row execute function app._terms_tier();
create function app._terms_mcc() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.terms_change (what) values ('Merchant category ' || new.mcc || ' (' || new.reason || ') ' || case when new.active then 'earns no points.' else 'earns points again.' end);
  return null;
end $$;
create trigger reward_mcc_terms after insert or update of active on pb.reward_mcc_exclusion for each row execute function app._terms_mcc();

create table pb.reconciliation (
  id bigint generated always as identity primary key, at timestamptz not null default now(), model text not null check (model in ('prefunded', 'jit')),
  balances_cents bigint not null, holds_cents bigint not null, points_cents bigint not null, pending_topups int not null, issuer_program_cents bigint,
  mismatches int not null default 0, detail jsonb not null default '[]'
);
-- Nightly: the ledger against the issuer. p {model, program_cents, holders: [{ref, available, pending}]}. Every
-- mismatch opens a to-do and, when there is any, an incident on the issuer component.
create function app.card_reconcile(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_bad jsonb := '[]'; h jsonb; c pb.cardholder; v_id bigint; v_sum bigint;
begin
  -- the ledger checks itself first: each account's kept balance equals its entries
  select count(*) into v_sum from pb.money_account a where a.balance_cents <> coalesce((select sum(cents) from pb.money_entry e where e.account_id = a.id), 0);
  if v_sum > 0 then v_bad := v_bad || jsonb_build_array(jsonb_build_object('ledger', 'kept balances differ from entries', 'accounts', v_sum)); end if;
  if p ->> 'model' = 'prefunded' then
    for h in select * from jsonb_array_elements(coalesce(p -> 'holders', '[]')) loop
      select * into c from pb.cardholder where issuer_ref = h ->> 'ref';
      if c.id is null then v_bad := v_bad || jsonb_build_array(jsonb_build_object('ref', h ->> 'ref', 'why', 'unknown at PiggyBank')); continue; end if;
      if app._bal(c.id) + app._held(c.id) <> coalesce((h ->> 'available')::bigint, 0) + coalesce((h ->> 'pending')::bigint, 0) then
        v_bad := v_bad || jsonb_build_array(jsonb_build_object('holder', c.id, 'ledger', app._bal(c.id) + app._held(c.id), 'issuer', coalesce((h ->> 'available')::bigint, 0) + coalesce((h ->> 'pending')::bigint, 0)));
      end if;
    end loop;
  end if;
  insert into pb.reconciliation (model, balances_cents, holds_cents, points_cents, pending_topups, issuer_program_cents, mismatches, detail)
  values (coalesce(p ->> 'model', 'jit'), (select coalesce(sum(balance_cents), 0) from pb.money_account where kind = 'holder'), (select coalesce(sum(balance_cents), 0) from pb.money_account where kind = 'hold'),
          (select app._pts_value(coalesce(sum(app._pts_available(id) + app._pts_pending(id)), 0)::bigint) from pb.cardholder), (select count(*) from pb.fund_deposit where status in ('detected', 'confirming', 'held', 'needs_ok')),
          nullif(p ->> 'program_cents', '')::bigint, jsonb_array_length(v_bad), v_bad) returning id into v_id;
  if jsonb_array_length(v_bad) > 0 then
    perform app._incident('issuer', 'Balances are being checked', 'minor', 'Our nightly check found balances that differ from the card issuer. Card payments work; we are matching the records.', null, true);
    insert into pb.todo (title, url, source, dedupe) values ('Reconciliation: ' || jsonb_array_length(v_bad) || ' balances differ from the issuer', '/admin/cards', 'finance', 'recon:' || v_id) on conflict do nothing;
  end if;
  return jsonb_build_object('id', v_id, 'mismatches', jsonb_array_length(v_bad));
end $$;

create function app.transparency_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with m as (select date_trunc('month', now() - interval '1 month') a, date_trunc('month', now()) b)
  select jsonb_build_object('at', now(), 'fee_bps', app._setting_num('card_fund_fee_bps', 400), 'fx', app._setting_text('card_fx_copy', 'No FX fees.'),
    'tiers', (select jsonb_agg(jsonb_build_object('name', t.name, 'design', t.design, 'price_cents', t.paid_price_cents, 'one_time', t.paid_one_time, 'rate', t.points_per_usd) order by t.rank)
       from (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc) t),
    'physical_usd', app._setting_num('card_physical_usd', 15), 'point_cents', app._setting_num('card_point_value_cents', 0.5),
    'custody', app._setting_text('card_custody_text', ''), 'wallets', app._setting_text('card_wallets_text', ''), 'security_contact', app._setting_text('card_security_contact', ''), 'last_pentest', app._setting_text('card_last_pentest', ''),
    'wind_down_days', app._setting_num('card_wind_down_days', 60), 'wind_down_months', app._setting_num('card_wind_down_months', 12),
    'month', (select to_char(a, 'YYYY-MM') from m),
    'actions', (select jsonb_build_object('cases', count(*), 'by_reason', coalesce((select jsonb_object_agg(reason, n) from (select reason, count(*) n from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b group by 1) q), '{}'),
        'median_hours', (select round((percentile_cont(0.5) within group (order by extract(epoch from decided_at - created_at) / 3600))::numeric, 1) from pb.card_case, m where decided_at is not null and created_at >= m.a and created_at < m.b and type in ('freeze', 'funds_review')),
        'returned_pct', (select round(100.0 * count(*) filter (where outcome in ('restored', 'returned')) / nullif(count(*) filter (where outcome is not null), 0), 1) from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b))
       from pb.card_case, m where type in ('freeze', 'funds_review') and created_at >= m.a and created_at < m.b),
    'disputes', (select jsonb_build_object('opened', count(*), 'won', count(*) filter (where status = 'won'), 'lost', count(*) filter (where status = 'lost')) from pb.dispute, m where created_at >= m.a and created_at < m.b),
    'sla', (select coalesce(jsonb_agg(jsonb_build_object('tier', t.name, 'target_hours', t.support_hours, 'on_time_pct', (select round(100.0 * count(*) filter (where k.first_reply_at <= k.first_reply_due) / nullif(count(*) filter (where k.first_reply_at is not null), 0), 1)
          from pb.card_case k join pb.cardholder h on h.id = k.cardholder_id, m where h.tier = t.key and k.created_at >= m.a and k.created_at < m.b)) order by t.rank), '[]')
       from (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc) t),
    'attestation', (select jsonb_build_object('at', r.at, 'balances_cents', r.balances_cents + r.holds_cents, 'points_cents', r.points_cents, 'pending_topups', r.pending_topups, 'program_cents', r.issuer_program_cents) from pb.reconciliation r order by r.id desc limit 1),
    'terms', (select coalesce(jsonb_agg(jsonb_build_object('at', effective_at, 'what', what) order by effective_at desc), '[]') from (select * from pb.terms_change order by effective_at desc limit 30) q))
$$;

-- ------------------------------------------------------------------------------------------------ the card tick
create function app.card_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_avail int := 0; v_exp int := 0; v_pause int := 0; v_sla int := 0; v_tiers jsonb := '{}'; v_ref jsonb; v_months int := app._setting_num('card_points_expiry_months', 12)::int;
begin
  perform app._fund_expire();
  -- points past the refund window become usable; one notice per person per run
  for r in with x as (update pb.points_lot set state = 'available' where state = 'confirmed' and available_at <= now() returning cardholder_id, pts - clawed n) select cardholder_id, sum(n) n from x group by 1 loop
    v_avail := v_avail + 1;
    perform app._cev(r.cardholder_id, 'points_available', jsonb_build_object('points', to_char(r.n, 'FM999,999,990'), 'value', app._usd(app._pts_value(r.n))), 'pav:' || r.cardholder_id || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
  end loop;
  -- points expire after the set months with no card spend, after warnings 30 and 7 days before
  for r in select c.id, coalesce(c.last_spend_at, c.created_at) last, app._pts_available(c.id) pts from pb.cardholder c where c.status = 'active' and app._pts_available(c.id) > 0
            and coalesce(c.last_spend_at, c.created_at) < now() - make_interval(months => v_months) + interval '30 days' loop
    if r.last < now() - make_interval(months => v_months) then
      insert into pb.points_move (cardholder_id, delta, kind, note) values (r.id, -r.pts, 'expire', 'No card spend in ' || v_months || ' months'); v_exp := v_exp + 1;
    elsif r.last < now() - make_interval(months => v_months) + interval '7 days' then
      if not exists (select 1 from pb.reminder where kind = 'pts_exp7' and key = r.id || ':' || to_char(r.last, 'YYYYMMDD')) then
        insert into pb.reminder (kind, key) values ('pts_exp7', r.id || ':' || to_char(r.last, 'YYYYMMDD'));
        perform app._cev(r.id, 'points_expiry', jsonb_build_object('days', 7, 'points', to_char(r.pts, 'FM999,999,990')), 'pexp7:' || r.id || ':' || to_char(r.last, 'YYYYMMDD'));
      end if;
    elsif not exists (select 1 from pb.reminder where kind = 'pts_exp30' and key = r.id || ':' || to_char(r.last, 'YYYYMMDD')) then
      insert into pb.reminder (kind, key) values ('pts_exp30', r.id || ':' || to_char(r.last, 'YYYYMMDD'));
      perform app._cev(r.id, 'points_expiry', jsonb_build_object('days', 30, 'points', to_char(r.pts, 'FM999,999,990')), 'pexp30:' || r.id || ':' || to_char(r.last, 'YYYYMMDD'));
    end if;
  end loop;
  for r in select id from pb.cardholder where pause_until is not null and pause_until <= now() loop perform app._pause_end(r.id); v_pause := v_pause + 1; end loop;
  -- cases: the first reply and the decision are promised; late ones go to the team at once
  for r in select k.* from pb.card_case k where k.status in ('open', 'waiting_on_you') and k.sla_alerted_at is null and ((k.first_reply_at is null and k.first_reply_due < now() + interval '1 hour') or k.decision_due < now() + interval '1 day') loop
    insert into pb.todo (title, url, source, dedupe) values ('Case ' || app._case_no(r.number) || case when r.first_reply_at is null then ': first reply due ' else ': decision due ' end ||
      to_char(case when r.first_reply_at is null then r.first_reply_due else r.decision_due end at time zone 'America/Toronto', 'Mon DD HH24:MI'), '/staff/cases?id=' || r.id, 'cases', 'casesla:' || r.id) on conflict do nothing;
    perform app._push(null, 'cases', 'Case ' || app._case_no(r.number) || ' is due', 'Reply or decide before the promised time.', '/staff/cases');
    update pb.card_case set sla_alerted_at = now() where id = r.id; v_sla := v_sla + 1;
  end loop;
  v_ref := app._referral_pay();
  -- once a day, after 03:00 Toronto time: the tier review
  if extract(hour from now() at time zone 'America/Toronto') >= 3 and not exists (select 1 from pb.reminder where kind = 'tier_review' and key = to_char(now() at time zone 'America/Toronto', 'YYYY-MM-DD')) then
    insert into pb.reminder (kind, key) values ('tier_review', to_char(now() at time zone 'America/Toronto', 'YYYY-MM-DD'));
    v_tiers := app._tier_review();
  end if;
  delete from pb.bot_nonce where expires_at < now() - interval '1 day';
  delete from pb.web_confirm where expires_at < now() - interval '1 day';
  update pb.card_shipment set address_enc = null where purge_at < now() and address_enc is not null;
  return jsonb_build_object('points_available', v_avail, 'points_expired', v_exp, 'pauses_ended', v_pause, 'cases_due', v_sla, 'referrals', v_ref, 'tiers', v_tiers);
end $$;

-- ------------------------------------------------------------------------------------------------ staff and Admin
create table pb.card_approval (
  id uuid primary key default gen_random_uuid(), kind text not null check (kind in ('adjust', 'deposit_release', 'tier_rules')), payload jsonb not null,
  summary text not null check (length(summary) between 3 and 300), requested_by uuid not null references pb.staff, created_at timestamptz not null default now(),
  decided_by uuid references pb.staff, decided_at timestamptz, approved boolean
);
create index card_approval_requested on pb.card_approval (requested_by);
create index card_approval_decided on pb.card_approval (decided_by);
create index card_approval_open on pb.card_approval (created_at desc) where decided_at is null;
insert into app.audit_tables values ('card_approval');

create function app._adm_card_overview(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('holders', (select count(*) from pb.cardholder where status = 'active'), 'signups_today', (select count(*) from pb.cardholder where created_at >= app._day_start()),
    'cards', (select coalesce(jsonb_object_agg(status, n), '{}') from (select status, count(*) n from pb.card group by 1) q),
    'balances_cents', (select coalesce(sum(balance_cents), 0) from pb.money_account where kind = 'holder'), 'holds_cents', (select coalesce(sum(balance_cents), 0) from pb.money_account where kind = 'hold'),
    'fees_cents', (select coalesce(sum(balance_cents), 0) from pb.money_account where kind = 'fees'),
    'topups_today_cents', (select coalesce(sum(net_cents), 0) from pb.fund_deposit where status = 'credited' and credited_at >= app._day_start()),
    'volume_today_cents', (select coalesce(sum(coalesce(settled_cents, amount_cents)), 0) from pb.card_tx where kind = 'purchase' and status in ('pending', 'settled') and auth_at >= app._day_start()),
    'approval_pct', (select round(100.0 * count(*) filter (where status <> 'declined') / nullif(count(*), 0), 1) from pb.card_tx where kind in ('purchase', 'atm') and auth_at >= app._day_start()),
    'declines', (select coalesce(jsonb_agg(jsonb_build_object('code', decline_code, 'n', n) order by n desc), '[]') from (select decline_code, count(*) n from pb.card_tx where status = 'declined' and auth_at > now() - interval '7 days' group by 1 order by 2 desc limit 6) q),
    'declines_by_mcc', (select coalesce(jsonb_agg(jsonb_build_object('mcc', mcc, 'category', app._mcc_cat(mcc), 'pct', pct, 'n', n) order by pct desc), '[]') from (select mcc, count(*) n, round(100.0 * count(*) filter (where status = 'declined') / count(*), 1) pct
       from pb.card_tx where kind = 'purchase' and auth_at > now() - interval '30 days' and mcc is not null group by 1 having count(*) >= 5 order by 3 desc limit 8) q),
    'cases_open', (select count(*) from pb.card_case where status in ('open', 'waiting_on_you')), 'cases_late', (select count(*) from pb.card_case where status in ('open', 'waiting_on_you') and ((first_reply_at is null and first_reply_due < now()) or decision_due < now())),
    'referrals_due', (select count(*) from pb.referral_earning where status in ('pending', 'held') and due_at < now() + interval '2 days'),
    'issuer_failed', (select count(*) from pb.issuer_cmd where status = 'failed'), 'events_failed', (select count(*) from pb.issuer_event where processed_at is null and attempts >= 5),
    'events_waiting', (select count(*) from pb.issuer_event where processed_at is null), 'approvals_open', (select count(*) from pb.card_approval where decided_at is null),
    'deposits_held', (select count(*) from pb.fund_deposit where status in ('held', 'needs_ok', 'refund_requested')), 'vault_left', (select count(*) from pb.vault_unit where status = 'available'),
    'issuer_mode', app._setting_text('issuer_mode', 'off'), 'last_recon', (select to_jsonb(r) from pb.reconciliation r order by id desc limit 1),
    'holders_list', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(c.email, '@' || c.telegram_username, 'Telegram ' || right(c.telegram_user_id::text, 4)), 'tier', c.tier, 'balance_cents', app._bal(c.id),
        'restricted', c.restricted_case is not null, 'created_at', c.created_at) order by c.created_at desc), '[]')
       from (select * from pb.cardholder where status = 'active' and (nullif(p ->> 'q', '') is null or email::text ilike '%' || (p ->> 'q') || '%' or telegram_username ilike '%' || (p ->> 'q') || '%' or referral_code = lower(p ->> 'q') or id::text like lower(p ->> 'q') || '%') order by created_at desc limit 50) c))
$$;
-- one cardholder as the team sees them: no card number exists here to show
create function app._adm_card_holder(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder;
begin
  select * into c from pb.cardholder where id = nullif(p ->> 'id', '')::uuid;
  if c.id is null then raise exception 'That cardholder was not found.' using errcode = 'P0002'; end if;
  return jsonb_build_object('id', c.id, 'email', c.email, 'telegram', c.telegram_username, 'tier', c.tier, 'tier_source', c.tier_source, 'paid_until', c.tier_paid_until, 'grace_until', c.tier_grace_until,
    'balance_cents', app._bal(c.id), 'pending_cents', app._held(c.id), 'points_available', app._pts_available(c.id), 'points_pending', app._pts_pending(c.id), 'points_hold', c.points_hold_reason,
    'restricted_case', c.restricted_case, 'pause_until', c.pause_until, 'created_at', c.created_at, 'spend_90d_cents', app._spend_90d(c.id), 'referral_code', c.referral_code,
    'cards', (select coalesce(jsonb_agg(app._card_json(k) order by k.created_at desc), '[]') from pb.card k where k.cardholder_id = c.id),
    'txs', (select coalesce(jsonb_agg(app._tx_json(t) order by t.auth_at desc), '[]') from (select * from pb.card_tx where cardholder_id = c.id order by auth_at desc limit 30) t),
    'cases', app._op_cases(c, '{}'), 'disputes', app._op_disputes(c, '{}'),
    'deposits', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'asset', d.asset_id, 'amount', trim_scale(d.amount), 'status', d.status, 'screening', d.screening, 'net_cents', d.net_cents, 'at', d.created_at) order by d.created_at desc), '[]')
       from (select * from pb.fund_deposit where cardholder_id = c.id order by created_at desc limit 20) d),
    'ledger', (select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'kind', x.kind, 'memo', x.memo, 'cents', e.cents) order by x.at desc), '[]') from pb.money_entry e join pb.money_txn x on x.id = e.txn_id
       where e.account_id = (select id from pb.money_account where kind = 'holder' and cardholder_id = c.id) and x.at > now() - interval '90 days'));
end $$;
create function app._adm_card_cases(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'number', app._case_no(k.number), 'holder', k.cardholder_id, 'type', k.type, 'reason', k.reason, 'priority', k.priority, 'status', k.status,
      'first_reply_due', k.first_reply_due, 'first_reply_at', k.first_reply_at, 'decision_due', k.decision_due, 'restricted', k.restricted, 'needs', k.needs, 'outcome', k.outcome, 'return_status', k.return_status,
      'return_cents', k.return_cents, 'late', (k.first_reply_at is null and k.first_reply_due < now()) or (k.decided_at is null and k.decision_due < now()), 'created_at', k.created_at,
      'assignee', (select name from pb.staff where id = k.assignee),
      'messages', (select coalesce(jsonb_agg(jsonb_build_object('author', m.author, 'body', m.body, 'at', m.at, 'staff', (select name from pb.staff where id = m.staff_id)) order by m.at), '[]') from pb.card_case_message m where m.case_id = k.id))
    order by k.status in ('decided', 'closed'), k.first_reply_due), '[]')
  from pb.card_case k where (nullif(p ->> 'id', '') is null or k.id = (p ->> 'id')::uuid) and (nullif(p ->> 'status', '') is null or k.status = p ->> 'status' or (p ->> 'status' = 'active' and k.status in ('open', 'waiting_on_you')))
    and (nullif(p ->> 'holder', '') is null or k.cardholder_id = (p ->> 'holder')::uuid)
$$;
-- a reply from the team: the bot brings it to the person with the agent's first name
create function app._adm_card_case_reply(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card_case; v_name text := (select split_part(name, ' ', 1) from pb.staff where id = p_staff);
begin
  select * into k from pb.card_case where id = nullif(p ->> 'id', '')::uuid for update;
  if k.id is null then raise exception 'That case was not found.' using errcode = 'P0002'; end if;
  if length(coalesce(btrim(p ->> 'body'), '')) = 0 then raise exception 'Write a reply first.' using errcode = '22023'; end if;
  insert into pb.card_case_message (case_id, author, staff_id, body) values (k.id, 'agent', p_staff, left(btrim(p ->> 'body'), 4000));
  update pb.card_case set first_reply_at = coalesce(first_reply_at, now()), assignee = coalesce(assignee, p_staff), updated_at = now(),
         status = case when coalesce((p ->> 'waiting')::boolean, false) then 'waiting_on_you' when status = 'waiting_on_you' then 'open' else status end, needs = coalesce(nullif(btrim(p ->> 'needs'), ''), needs)
   where id = k.id;
  perform app._cev(k.cardholder_id, 'case_update', jsonb_build_object('case', app._case_no(k.number), 'status', 'new reply', 'detail', v_name || ' (PiggyBank Support): ' || left(btrim(p ->> 'body'), 400)),
    'casemsg:' || k.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), '[[{"t": "Reply", "url": "/account/cases"}]]'::jsonb);
  perform app._bump('cases');
  return jsonb_build_object('ok', true);
end $$;
-- the safety action: freeze every card of a person now, with a case they can see
create function app._adm_card_freeze_holder(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if not exists (select 1 from pb.cardholder where id = nullif(p ->> 'holder', '')::uuid and status = 'active') then raise exception 'That cardholder was not found.' using errcode = 'P0002'; end if;
  if coalesce(p ->> 'reason', '') not in ('unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other') then raise exception 'Choose a reason category.' using errcode = '22023'; end if;
  v := app._case_open((p ->> 'holder')::uuid, case when p ->> 'type' = 'funds_review' then 'funds_review' else 'freeze' end, p ->> 'reason',
    coalesce(nullif(p ->> 'restricted', ''), 'Your cards are frozen while we look at your account. Your balance is safe.'), coalesce(nullif(p ->> 'needs', ''), 'Nothing yet. We will tell you here.'), p_staff, true);
  return jsonb_build_object('ok', true, 'case', v);
end $$;
create function app._adm_card_case_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card_case; c pb.card; v_out text := p ->> 'outcome'; v_ret bigint;
begin
  select * into k from pb.card_case where id = nullif(p ->> 'id', '')::uuid for update;
  if k.id is null or k.status in ('decided', 'closed') then raise exception 'That case is not open.' using errcode = '22023'; end if;
  if v_out not in ('restored', 'returned', 'legal_hold', 'resolved') then raise exception 'Choose restored, returned, legal hold or resolved.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'decision'), '')) < 10 then raise exception 'Write the decision in a sentence the person can read.' using errcode = '22023'; end if;
  v_ret := case when v_out = 'returned' then app._bal(k.cardholder_id) end;
  update pb.card_case set status = 'decided', decided_at = now(), decision = left(btrim(p ->> 'decision'), 1000), outcome = v_out, legal_hold = v_out = 'legal_hold',
         return_cents = v_ret, return_status = case when v_out = 'returned' and v_ret > 0 then 'pending' else 'none' end, updated_at = now() where id = k.id returning * into k;
  insert into pb.card_case_message (case_id, author, staff_id, body) values (k.id, 'system', p_staff, 'Decision: ' || k.decision);
  if v_out in ('restored', 'resolved') then
    update pb.cardholder set restricted_case = null where id = k.cardholder_id and restricted_case = k.id;
    for c in select * from pb.card where cardholder_id = k.cardholder_id and status = 'frozen' and frozen_by = 'admin' for update loop perform app._set_frozen(c, false, 'admin'); end loop;
  end if;
  if v_out = 'returned' and v_ret > 0 then
    insert into pb.todo (title, url, source, dedupe) values ('Send ' || app._usd(v_ret) || ' back for case ' || app._case_no(k.number) || ', then record it', '/staff/cases?id=' || k.id, 'finance', 'caseret:' || k.id) on conflict do nothing;
  end if;
  perform app._cev(k.cardholder_id, 'case_update', jsonb_build_object('case', app._case_no(k.number), 'status', 'decided', 'detail', k.decision ||
    case v_out when 'restored' then ' Your cards work again.' when 'returned' then ' Your balance of ' || app._usd(v_ret) || ' will be sent back to you.' when 'legal_hold' then ' A legal order stops us returning the balance for now; we tell you here when that changes.' else '' end),
    'case:' || k.id || ':decided');
  perform app._bump('cases');
  return jsonb_build_object('ok', true);
end $$;
-- after a person sent a case's balance back by hand: the ledger records it
create function app._adm_card_case_returned(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card_case;
begin
  select * into k from pb.card_case where id = nullif(p ->> 'id', '')::uuid and return_status = 'pending' for update;
  if k.id is null then raise exception 'No balance return is waiting on that case.' using errcode = '22023'; end if;
  if length(coalesce(p ->> 'ref', '')) < 6 then raise exception 'Add the transfer reference (for example the transaction hash).' using errcode = '22023'; end if;
  perform app._post('return:' || k.id, 'balance_returned', k.cardholder_id, 'card_case', k.id::text, left('Balance returned: ' || (p ->> 'ref'), 200),
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', k.cardholder_id, 'c', -k.return_cents), jsonb_build_object('k', 'returns', 'c', k.return_cents)), p_staff);
  update pb.card_case set return_status = 'paid', status = 'closed', updated_at = now() where id = k.id;
  perform app._cev(k.cardholder_id, 'case_update', jsonb_build_object('case', app._case_no(k.number), 'status', 'balance sent', 'detail', app._usd(k.return_cents) || ' was sent back. Reference: ' || left(p ->> 'ref', 80)), 'case:' || k.id || ':returned');
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_points_hold(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := nullif(btrim(p ->> 'reason'), '');
begin
  update pb.cardholder set points_hold_reason = left(v, 300) where id = nullif(p ->> 'holder', '')::uuid;
  if not found then raise exception 'That cardholder was not found.' using errcode = 'P0002'; end if;
  if v is not null then perform app._cev((p ->> 'holder')::uuid, 'points_hold', jsonb_build_object('reason', v), 'phold:' || (p ->> 'holder') || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS')); end if;
  return jsonb_build_object('ok', true);
end $$;
-- the two-person rule
create function app._approval(p_staff uuid, p_kind text, p_payload jsonb, p_summary text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  insert into pb.card_approval (kind, payload, summary, requested_by) values (p_kind, p_payload, left(p_summary, 300), p_staff) returning id into v;
  insert into pb.todo (title, url, source, dedupe) values ('Second Admin needed: ' || left(p_summary, 150), '/admin/cards?view=approvals', 'finance', 'appr:' || v) on conflict do nothing;
  return jsonb_build_object('ok', true, 'approval', v, 'waiting', true);
end $$;
create function app._adjust_apply(p_staff uuid, p jsonb) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint := round((p ->> 'usd')::numeric * 100)::bigint; h uuid := (p ->> 'holder')::uuid;
begin
  if v < 0 and app._bal_lock(h) < -v then raise exception 'The balance is lower than that correction.' using errcode = '22023'; end if;
  perform app._post('adjust:' || coalesce(p ->> 'approval', gen_random_uuid()::text), 'admin_adjust', h, 'staff', p_staff::text, left('Correction: ' || (p ->> 'memo'), 200),
    jsonb_build_array(jsonb_build_object('k', 'adjust', 'c', -v), jsonb_build_object('k', 'holder', 'h', h, 'c', v)), p_staff);
  perform app._icmd('adj:' || clock_timestamp()::text || h, case when v > 0 then 'credit' else 'debit' end, h, null, jsonb_build_object('cents', abs(v), 'memo', 'Correction'));
end $$;
create function app._adm_card_adjust(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v numeric := nullif(p ->> 'usd', '')::numeric;
begin
  if v is null or v = 0 then raise exception 'Enter the correction in dollars (negative takes money off).' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'memo'), '')) < 5 then raise exception 'Say why in a few words.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.cardholder where id = nullif(p ->> 'holder', '')::uuid) then raise exception 'That cardholder was not found.' using errcode = 'P0002'; end if;
  if abs(v) > app._setting_num('card_two_person_usd', 250) then return app._approval(p_staff, 'adjust', p, 'Balance correction of ' || app._usd(round(v * 100)::bigint) || ': ' || (p ->> 'memo')); end if;
  perform app._adjust_apply(p_staff, p);
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_deposit_release(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit;
begin
  select * into d from pb.fund_deposit where id = nullif(p ->> 'id', '')::uuid and status = 'held';
  if d.id is null then raise exception 'No held deposit with that id.' using errcode = '22023'; end if;
  return app._approval(p_staff, 'deposit_release', jsonb_build_object('id', d.id, 'rate', coalesce(nullif(p ->> 'rate', '')::numeric, d.live_rate)), 'Release held deposit ' || trim_scale(d.amount) || ' ' || d.asset_id);
end $$;
-- p: {key, effective_from, points_per_usd, monthly_cap_pts, referral_bps, limit_tx_usd, limit_day_usd, limit_month_usd, qualify_usd, price_usd, virtual_max, support_hours, perks}
create function app._adm_card_tier_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p ->> 'key');
begin
  if t.key is null then raise exception 'Choose piglet, truffle or vault.' using errcode = '22023'; end if;
  if coalesce(nullif(p ->> 'effective_from', '')::date, current_date) < current_date then raise exception 'A change takes effect today or later, never in the past.' using errcode = '22023'; end if;
  return app._approval(p_staff, 'tier_rules', p, t.name || ' tier rules change from ' || coalesce(p ->> 'effective_from', 'today'));
end $$;
create function app._tier_rules_apply(p_staff uuid, p jsonb) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p ->> 'key');
begin
  insert into pb.card_tier (key, version, effective_from, name, rank, design, points_per_usd, monthly_cap_pts, review_above_pts, referral_bps, limit_tx_cents, limit_day_cents, limit_month_cents,
                            qualify_spend_90d_cents, paid_price_cents, paid_term_days, paid_one_time, virtual_max, disposable, support_hours, perks, created_by)
  values (t.key, (select max(version) + 1 from pb.card_tier where key = t.key), coalesce(nullif(p ->> 'effective_from', '')::date::timestamptz, now()), t.name, t.rank, t.design,
          coalesce(nullif(p ->> 'points_per_usd', '')::numeric, t.points_per_usd), case when p ? 'monthly_cap_pts' then nullif(p ->> 'monthly_cap_pts', '')::int else t.monthly_cap_pts end, t.review_above_pts,
          coalesce(nullif(p ->> 'referral_bps', '')::int, t.referral_bps), coalesce(app._json_cents(p, 'limit_tx_usd'), t.limit_tx_cents), coalesce(app._json_cents(p, 'limit_day_usd'), t.limit_day_cents),
          coalesce(app._json_cents(p, 'limit_month_usd'), t.limit_month_cents), coalesce(app._json_cents(p, 'qualify_usd'), t.qualify_spend_90d_cents), coalesce(app._json_cents(p, 'price_usd'), t.paid_price_cents),
          t.paid_term_days, t.paid_one_time, coalesce(nullif(p ->> 'virtual_max', '')::int, t.virtual_max), t.disposable, coalesce(nullif(p ->> 'support_hours', '')::int, t.support_hours), coalesce(p ->> 'perks', t.perks), p_staff);
end $$;
create function app._adm_card_approval_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a pb.card_approval; d pb.fund_deposit;
begin
  select * into a from pb.card_approval where id = nullif(p ->> 'id', '')::uuid and decided_at is null for update;
  if a.id is null then raise exception 'That approval is not waiting.' using errcode = '22023'; end if;
  if a.requested_by = p_staff then raise exception 'A second Admin has to decide this, not the one who asked.' using errcode = '42501'; end if;
  update pb.card_approval set decided_by = p_staff, decided_at = now(), approved = coalesce((p ->> 'approve')::boolean, false) where id = a.id;
  update pb.todo set done_at = now(), done_by = p_staff where dedupe = 'appr:' || a.id and done_at is null;
  if not coalesce((p ->> 'approve')::boolean, false) then return jsonb_build_object('ok', true, 'approved', false); end if;
  if a.kind = 'adjust' then perform app._adjust_apply(a.requested_by, a.payload || jsonb_build_object('approval', a.id));
  elsif a.kind = 'tier_rules' then perform app._tier_rules_apply(a.requested_by, a.payload);
  elsif a.kind = 'deposit_release' then
    select * into d from pb.fund_deposit where id = (a.payload ->> 'id')::uuid and status = 'held' for update;
    if d.id is null then raise exception 'That deposit is no longer held.' using errcode = '22023'; end if;
    update pb.fund_deposit set screening = 'clear' where id = d.id;
    perform app._fund_credit(d.id, (a.payload ->> 'rate')::numeric);
  end if;
  return jsonb_build_object('ok', true, 'approved', true);
end $$;
create function app._adm_card_approvals(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'summary', a.summary, 'at', a.created_at, 'by', (select name from pb.staff where id = a.requested_by), 'mine', a.requested_by = p_staff,
      'decided_at', a.decided_at, 'approved', a.approved, 'decider', (select name from pb.staff where id = a.decided_by)) order by a.decided_at is not null, a.created_at desc), '[]')
  from (select * from pb.card_approval order by created_at desc limit 100) a
$$;
create function app._adm_card_tiers(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tiers', (select jsonb_agg(to_jsonb(t) - 'created_by' order by t.rank, t.version desc) from pb.card_tier t),
    'exclusions', (select jsonb_agg(to_jsonb(x) order by x.mcc) from pb.reward_mcc_exclusion x), 'declines', (select jsonb_agg(to_jsonb(d) order by d.code) from pb.decline_reason d),
    'vault', (select jsonb_agg(jsonb_build_object('number', v.number, 'status', v.status, 'holder', v.cardholder_id, 'reserved_at', v.reserved_at) order by v.number) from pb.vault_unit v))
$$;
create function app._adm_card_mcc_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if nullif(p ->> 'mcc', '') is null or (p ->> 'mcc')::int not between 0 and 9999 then raise exception 'Enter a 4-digit merchant category code.' using errcode = '22023'; end if;
  insert into pb.reward_mcc_exclusion (mcc, reason, active) values ((p ->> 'mcc')::int, coalesce(nullif(btrim(p ->> 'reason'), ''), 'Excluded'), coalesce((p ->> 'active')::boolean, true))
  on conflict (mcc) do update set reason = excluded.reason, active = excluded.active;
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_decline_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.decline_reason set reason = coalesce(nullif(btrim(p ->> 'reason'), ''), reason), fix = coalesce(nullif(btrim(p ->> 'fix'), ''), fix) where code = p ->> 'code';
  if not found then raise exception 'No such decline code.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_vault_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'status', '') not in ('reserved', 'engraving', 'shipped', 'activated') then raise exception 'Choose reserved, engraving, shipped or activated.' using errcode = '22023'; end if;
  update pb.vault_unit set status = p ->> 'status', updated_at = now() where number = (p ->> 'number')::int and cardholder_id is not null;
  if not found then raise exception 'That number is not reserved by anyone.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_disputes(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'number', d.number, 'holder', d.cardholder_id, 'reason', d.reason, 'details', d.details, 'status', d.status, 'amount_cents', d.amount_cents, 'merchant', t.merchant_name,
      'deadline_at', d.deadline_at, 'created_at', d.created_at, 'events', (select jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'at', e.at) order by e.at) from pb.dispute_event e where e.dispute_id = d.id))
    order by d.status in ('won', 'lost', 'withdrawn'), d.created_at desc), '[]')
  from pb.dispute d join pb.card_tx t on t.id = d.tx_id where nullif(p ->> 'holder', '') is null or d.cardholder_id = (p ->> 'holder')::uuid
$$;
-- for issuers without a disputes API the team moves a dispute along by hand; a win credits through the issuer event
create function app._adm_card_dispute_note(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.dispute; t pb.card_tx;
begin
  select * into d from pb.dispute where id = nullif(p ->> 'id', '')::uuid for update;
  if d.id is null then raise exception 'That dispute was not found.' using errcode = 'P0002'; end if;
  if coalesce(p ->> 'status', d.status) not in ('submitted', 'sent', 'merchant_response', 'lost', 'withdrawn') then raise exception 'A win is recorded when the card network pays it back.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'note'), '')) < 3 then raise exception 'Write a short note the person will see.' using errcode = '22023'; end if;
  update pb.dispute set status = coalesce(nullif(p ->> 'status', ''), status), updated_at = now() where id = d.id returning * into d;
  insert into pb.dispute_event (dispute_id, status, note) values (d.id, d.status, left(btrim(p ->> 'note'), 400));
  select * into t from pb.card_tx where id = d.tx_id;
  perform app._cev(d.cardholder_id, 'dispute_update', jsonb_build_object('merchant', t.merchant_name, 'amount', app._usd(d.amount_cents), 'status', replace(d.status, '_', ' '), 'detail', left(btrim(p ->> 'note'), 300)),
    'disp:' || d.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_incident_open(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if not exists (select 1 from pb.status_component where key = p ->> 'component') then raise exception 'Choose a component.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'title'), '')) < 3 or length(coalesce(btrim(p ->> 'body'), '')) < 3 then raise exception 'Give the incident a title and a first update.' using errcode = '22023'; end if;
  v := app._incident(p ->> 'component', btrim(p ->> 'title'), coalesce(nullif(p ->> 'impact', ''), 'minor'), btrim(p ->> 'body'), p_staff, false);
  return jsonb_build_object('ok', true, 'id', v);
end $$;
create function app._adm_card_incident_update(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._incident_update(nullif(p ->> 'id', '')::uuid, p ->> 'status', coalesce(nullif(btrim(p ->> 'body'), ''), 'Update.'), p_staff);
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_status(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.status_public() || jsonb_build_object('open', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'component', component, 'title', title, 'status', status, 'impact', impact, 'auto', auto, 'started_at', started_at) order by started_at desc), '[]') from pb.incident where status <> 'resolved'))
$$;
create function app._adm_card_referrals(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'referrer', e.referrer_id, 'referred', e.referred_id, 'cents', e.cents, 'status', e.status, 'pay_after', e.pay_after, 'due_at', e.due_at, 'paid_at', e.paid_at,
      'late', e.status in ('pending', 'held') and e.due_at < now(), 'note', e.note) order by e.status in ('paid', 'void'), e.due_at), '[]')
  from (select * from pb.referral_earning order by created_at desc limit 300) e
$$;
create function app._adm_card_referral_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'status', '') not in ('pending', 'held', 'void') then raise exception 'Choose pending, held or void.' using errcode = '22023'; end if;
  update pb.referral_earning set status = p ->> 'status', note = left(coalesce(nullif(btrim(p ->> 'note'), ''), note), 200) where id = (p ->> 'id')::bigint and status <> 'paid';
  if not found then raise exception 'That earning is paid or does not exist.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_card_redemptions(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'holder', r.cardholder_id, 'kind', r.kind, 'points', r.points, 'value_cents', r.value_cents, 'status', r.status, 'item', r.item, 'at', r.created_at) order by r.status <> 'requested', r.created_at desc), '[]')
  from (select * from pb.redemption order by created_at desc limit 200) r
$$;
create function app._adm_card_merch_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.redemption;
begin
  update pb.redemption set status = case when coalesce((p ->> 'cancel')::boolean, false) then 'cancelled' else 'fulfilled' end where id = nullif(p ->> 'id', '')::uuid and kind = 'merch' and status = 'requested' returning * into r;
  if r.id is null then raise exception 'That request is not waiting.' using errcode = '22023'; end if;
  if r.status = 'cancelled' then insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, by_staff, note) values (r.cardholder_id, r.points, 'redeem_undo', 'redemption', r.id::text, p_staff, 'Merch not sent'); end if;
  perform app._cev(r.cardholder_id, 'points_redeemed', jsonb_build_object('points', to_char(r.points, 'FM999,999,990'), 'value', app._usd(r.value_cents), 'where', case when r.status = 'cancelled' then 'returned to you: ' || r.item || ' could not be sent' else 'sent: ' || r.item end), 'merch:' || r.id || ':' || r.status);
  return jsonb_build_object('ok', true);
end $$;
-- a concierge order paid from the balance that could not be fulfilled goes back to the balance (and points back)
create function app._adm_card_concierge_refund(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request;
begin
  select * into r from pb.concierge_request where id = nullif(p ->> 'id', '')::uuid and status = 'paid' and paid_from in ('balance', 'points', 'mixed') for update;
  if r.id is null then raise exception 'That order was not paid from a card balance.' using errcode = '22023'; end if;
  if r.paid_cents > 0 then perform app._post('cgref:' || r.id, 'concierge_refund', r.cardholder_id, 'concierge_request', r.id::text, 'Concierge refund',
    jsonb_build_array(jsonb_build_object('k', 'concierge', 'c', -r.paid_cents), jsonb_build_object('k', 'holder', 'h', r.cardholder_id, 'c', r.paid_cents)), p_staff); end if;
  if r.paid_points > 0 then insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, by_staff, note) values (r.cardholder_id, r.paid_points, 'redeem_undo', 'concierge_request', r.id::text, p_staff, 'Concierge refund'); end if;
  update pb.concierge_request set status = 'cancelled' where id = r.id;
  perform app._cev(r.cardholder_id, 'card_refund', jsonb_build_object('amount', app._usd(coalesce(r.paid_cents, 0)), 'merchant', 'PiggyBank concierge', 'balance', app._usd(app._bal(r.cardholder_id)), 'points', coalesce(r.paid_points, 0)), 'cgref:' || r.id);
  return jsonb_build_object('ok', true);
end $$;

-- the simulator's lookups: only with the test issuer
create function app._sim_on() returns void language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._setting_text('issuer_mode', 'off') <> 'fake' then raise exception 'The simulator works only with the test issuer.' using errcode = '42501'; end if;
end $$;
create function app._adm_card_sim_ref(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare h uuid := nullif(p ->> 'holder', '')::uuid;
begin
  perform app._sim_on();
  if not exists (select 1 from pb.cardholder where id = h) then return null; end if;
  return jsonb_build_object('card_ref', (select issuer_card_id from pb.card where cardholder_id = h and status in ('active', 'frozen', 'shipped', 'pending_ship') and issuer_card_id is not null order by created_at limit 1),
    'cardholder_ref', (select issuer_ref from pb.cardholder where id = h),
    'auth_id', (select auth_id from pb.card_tx where cardholder_id = h and status = 'pending' and auth_id is not null order by auth_at desc limit 1),
    'tx_ref', (select issuer_tx_id from pb.card_tx where cardholder_id = h and status = 'settled' and kind = 'purchase' and issuer_tx_id is not null order by settled_at desc limit 1));
end $$;
create function app._adm_card_sim_address(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._sim_on();
  return to_jsonb((select address from pb.deposit_address where cardholder_id = nullif(p ->> 'holder', '')::uuid and asset_id = p ->> 'asset'));
end $$;
create function app._adm_card_sim_log(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._sim_on();
  return jsonb_build_object('ok', true);
end $$;

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'card_sim_ref', '_adm_card_sim_ref'), ('admin_read', 'card_sim_address', '_adm_card_sim_address'), ('admin_do', 'card_sim_log', '_adm_card_sim_log'),
  ('admin_read', 'card_overview', '_adm_card_overview'), ('staff_read', 'card_holder', '_adm_card_holder'), ('staff_read', 'card_cases', '_adm_card_cases'),
  ('staff_do', 'card_case_reply', '_adm_card_case_reply'), ('staff_do', 'card_freeze_holder', '_adm_card_freeze_holder'), ('admin_do', 'card_case_decide', '_adm_card_case_decide'),
  ('admin_do', 'card_case_returned', '_adm_card_case_returned'), ('admin_do', 'card_points_hold', '_adm_card_points_hold'), ('admin_do', 'card_adjust', '_adm_card_adjust'),
  ('admin_do', 'card_deposit_release', '_adm_card_deposit_release'), ('admin_do', 'card_tier_save', '_adm_card_tier_save'), ('admin_do', 'card_approval_decide', '_adm_card_approval_decide'),
  ('admin_read', 'card_approvals', '_adm_card_approvals'), ('admin_read', 'card_tiers', '_adm_card_tiers'), ('admin_do', 'card_mcc_set', '_adm_card_mcc_set'),
  ('admin_do', 'card_decline_set', '_adm_card_decline_set'), ('admin_do', 'card_vault_set', '_adm_card_vault_set'), ('staff_read', 'card_disputes', '_adm_card_disputes'),
  ('staff_do', 'card_dispute_note', '_adm_card_dispute_note'), ('staff_do', 'card_incident_open', '_adm_card_incident_open'), ('staff_do', 'card_incident_update', '_adm_card_incident_update'),
  ('staff_read', 'card_status', '_adm_card_status'), ('admin_read', 'card_referrals', '_adm_card_referrals'), ('admin_do', 'card_referral_set', '_adm_card_referral_set'),
  ('admin_read', 'card_redemptions', '_adm_card_redemptions'), ('staff_do', 'card_merch_done', '_adm_card_merch_done'), ('staff_do', 'card_concierge_refund', '_adm_card_concierge_refund');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 29, applied_at = now();
