-- 0032 card growth and safety (CARD_SPEC 3.5, 3.8, 4.6, 3.1 physical cards): self-referral checks by device, funding
-- wallet and payout card; dispute evidence files; the opt-in referral leaderboard; the team broadcast with a second Admin,
-- rate limits and an audience preview; the physical card order with its fulfilment steps; and one staff alert that
-- reaches the team by to-do, push, bot and email. New code: no CarmaCars row covers it.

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

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_evidence_max_mb', '10', 'Largest dispute evidence file (MB)', 'card disputes', 'number', true),
  ('card_evidence_max_files', '5', 'Evidence files per dispute', 'card disputes', 'number', true),
  ('card_leaderboard_size', '20', 'People shown on the monthly referral leaderboard', 'card referral', 'number', true),
  ('card_broadcast_per_day', '3', 'Broadcasts the team may start in one day', 'card broadcast', 'number', false),
  ('card_broadcast_per_min', '300', 'Broadcast messages sent per minute', 'card broadcast', 'number', false),
  ('card_screening_second_layer', 'true', 'Screen every deposit with our own chain check too, even when the issuer screens it', 'card funding', 'switch', true),
  ('card_physical_first_usd', '0', 'Price of the first physical card (USD)', 'card tiers', 'number', true),
  ('card_physical_countries', '"US,CA,GB,AU,NZ,IE,DE,FR,ES,IT,NL,PT,AE,SG,HK,JP,MX,BR"', 'Countries a physical card ships to (two-letter codes, comma separated)', 'card tiers', 'text', true)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ one staff alert
-- A to-do, a push, a bot message to linked team members and an email, each once per dedupe key. p_who: admins (Admin
-- and super admin), staff (everyone active) or social (social approvers and admins).
alter table pb.staff add column social_approver boolean not null default false, add column compliance boolean not null default false;
create table pb.staff_mail (
  id bigint generated always as identity primary key, staff_id uuid not null references pb.staff on delete cascade,
  code text not null check (code = 'staff_alert'), vars jsonb not null default '{}', dedupe text not null unique,
  created_at timestamptz not null default now(), sent_at timestamptz
);
create index staff_mail_due on pb.staff_mail (id) where sent_at is null;
create index staff_mail_staff on pb.staff_mail (staff_id);
create function app._staff_alert(p_title text, p_detail text, p_url text, p_dedupe text, p_who text default 'admins') returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff; v_new uuid;
begin
  insert into pb.todo (title, url, source, dedupe) values (left(p_title, 200), p_url, 'alert', p_dedupe) on conflict do nothing returning id into v_new;
  if v_new is null then return; end if;
  perform app._push(null, 'alerts', left(p_title, 80), left(coalesce(p_detail, ''), 200), coalesce(p_url, '/staff'));
  for s in select * from pb.staff st where st.status = 'active' and (p_who = 'staff' or st.role in ('admin', 'super_admin') or (p_who = 'social' and st.social_approver)) loop
    if s.telegram_user_id is not null and s.totp_confirmed_at is not null then
      insert into pb.tg_chat (chat_id) values (s.telegram_user_id) on conflict (chat_id) do nothing;
      perform app._tg_queue(s.telegram_user_id, '🔔 ' || left(p_title, 200) || coalesce(E'\n' || left(p_detail, 400), ''), null, true);
    end if;
    if not exists (select 1 from pb.staff_notify n where n.staff_id = s.id and not n.email_on) then
      insert into pb.staff_mail (staff_id, code, vars, dedupe) values (s.id, 'staff_alert', jsonb_build_object('title', left(p_title, 120), 'detail', left(coalesce(p_detail, ''), 400), 'link', coalesce(p_url, '/staff')), p_dedupe || ':' || s.id)
      on conflict (dedupe) do nothing;
    end if;
  end loop;
  perform app._bump('todos');
end $$;
create function app.staff_mail_due(p_limit int default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select m.id from pb.staff_mail m where m.sent_at is null order by m.id limit least(greatest(p_limit, 1), 50) for update skip locked),
       upd as (update pb.staff_mail m set sent_at = now() from due where m.id = due.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('code', u.code, 'to', s.email, 'vars', u.vars, 'dedupe', u.dedupe) order by u.id), '[]')
    from upd u join pb.staff s on s.id = u.staff_id where s.status = 'active'
$$;

-- ------------------------------------------------------------------------------------------------ self-referral checks
-- Signals are stored as hashes only: a device (the app's own device cookie, hashed by the server), a funding wallet (the
-- address a deposit came from) and a payout card (the issuer's card fingerprint). A referral earning whose referrer and
-- referred person share any of them is held for a person to review, never paid automatically.
create table pb.holder_signal (
  cardholder_id uuid not null references pb.cardholder on delete cascade, kind text not null check (kind in ('device', 'wallet', 'payout_card')),
  value_hash text not null check (value_hash ~ '^[0-9a-f]{64}$'), first_at timestamptz not null default now(), last_at timestamptz not null default now(),
  primary key (cardholder_id, kind, value_hash)
);
create index holder_signal_value on pb.holder_signal (kind, value_hash);
create function app._signal(p_holder uuid, p_kind text, p_value text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := lower(btrim(coalesce(p_value, '')));
begin
  if p_holder is null or length(v) < 6 then return; end if;
  if v !~ '^[0-9a-f]{64}$' then v := encode(public.digest(p_kind || ':' || v, 'sha256'), 'hex'); end if;
  insert into pb.holder_signal (cardholder_id, kind, value_hash) values (p_holder, p_kind, v)
  on conflict (cardholder_id, kind, value_hash) do update set last_at = now();
end $$;
-- the server: a device seen at sign-in (already a hash), or a payout card fingerprint the issuer returned
create function app.holder_signal_put(p_holder uuid, p_kind text, p_hash text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_kind not in ('device', 'payout_card') or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'A signal is a kind and a sha256 hash.' using errcode = '22023'; end if;
  perform app._signal(p_holder, p_kind, p_hash);
  return true;
end $$;
create function app.ch_device_seen(p_sid uuid, p_hash text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch(p_sid);
begin
  if c.id is null or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then return false; end if;
  perform app._signal(c.id, 'device', p_hash);
  return true;
end $$;
-- which signals two people share: 'device, wallet' or null
create function app._self_ref_match(p_a uuid, p_b uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select string_agg(distinct replace(a.kind, '_', ' '), ', ' order by replace(a.kind, '_', ' ')) from pb.holder_signal a join pb.holder_signal b on b.kind = a.kind and b.value_hash = a.value_hash
   where a.cardholder_id = p_a and b.cardholder_id = p_b
$$;
create function app._ref_hold(e pb.referral_earning, p_match text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._staff_alert('Referral held: the referrer and the friend share a ' || p_match, 'Earning ' || app._usd(e.cents) || '. Release it or void it in Cards, Referral payouts.',
    '/admin/cards?view=referrals', 'selfref:' || e.referrer_id || ':' || e.referred_id, 'admins');
  perform app._cev(e.referrer_id, 'referral_update', jsonb_build_object('amount', app._usd(e.cents), 'status', 'on review', 'detail', 'A person checks this payout before it is paid. Nothing is lost while it waits.'), 'refhold:' || e.id);
end $$;
create function app._ref_check() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text := app._self_ref_match(new.referrer_id, new.referred_id);
begin
  if v is not null and new.status = 'pending' then new.status := 'held'; new.note := left('Self-referral check: same ' || v, 200); end if;
  return new;
end $$;
create trigger referral_earning_check before insert on pb.referral_earning for each row execute function app._ref_check();
create function app._ref_check_after() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.status = 'held' and new.note like 'Self-referral check:%' then perform app._ref_hold(new, substr(new.note, 27)); end if;
  return null;
end $$;
create trigger referral_earning_check_after after insert on pb.referral_earning for each row execute function app._ref_check_after();
-- signals can arrive after the earning: check again just before paying
select pg_temp.patch_fn('app._referral_pay()'::regprocedure,
  $a$    select * into t from pb.card_tx where id = e.tx_id;$a$,
  $a$    if app._self_ref_match(e.referrer_id, e.referred_id) is not null then
      update pb.referral_earning set status = 'held', note = left('Self-referral check: same ' || app._self_ref_match(e.referrer_id, e.referred_id), 200) where id = e.id returning * into e;
      perform app._ref_hold(e, substr(e.note, 27));
      continue;
    end if;
    select * into t from pb.card_tx where id = e.tx_id;$a$);
-- releasing a held earning after review: the referrer hears the outcome (paid on the next run, or void)
select pg_temp.patch_fn('app._adm_card_referral_set(uuid, jsonb)'::regprocedure,
  $a$  if not found then raise exception 'That earning is paid or does not exist.' using errcode = '22023'; end if;$a$,
  $a$  if not found then raise exception 'That earning is paid or does not exist.' using errcode = '22023'; end if;
  if p ->> 'status' = 'pending' then
    -- a released self-referral hold is paid even though the signals match: the reviewer decided
    update pb.referral_earning set note = left('Released after review by ' || (select split_part(name, ' ', 1) from pb.staff where id = p_staff), 200) where id = (p ->> 'id')::bigint and note like 'Self-referral check:%';
    perform app._cev(e.referrer_id, 'referral_update', jsonb_build_object('amount', app._usd(e.cents), 'status', 'approved', 'detail', 'It is paid into your card balance on time.'), 'refrel:' || e.id) from pb.referral_earning e where e.id = (p ->> 'id')::bigint;
  elsif p ->> 'status' = 'void' then
    perform app._cev(e.referrer_id, 'referral_update', jsonb_build_object('amount', app._usd(e.cents), 'status', 'not paid', 'detail', 'Referrals between your own accounts do not earn. Message support if you think this is wrong.'), 'refvoid:' || e.id) from pb.referral_earning e where e.id = (p ->> 'id')::bigint;
  end if;$a$);
-- a released hold must not be held again by the check before paying
select pg_temp.patch_fn('app._referral_pay()'::regprocedure,
  $a$    if app._self_ref_match(e.referrer_id, e.referred_id) is not null then$a$,
  $a$    if app._self_ref_match(e.referrer_id, e.referred_id) is not null and coalesce(e.note, '') not like 'Released after review%' then$a$);
-- deposits name the wallet they came from (when the provider says)
select pg_temp.patch_fn('app.fund_deposit_seen(jsonb)'::regprocedure,
  $a$  returning * into d;
  if d.status in ('credited'$a$,
  $a$  returning * into d;
  if nullif(p ->> 'from', '') is not null then perform app._signal(d.cardholder_id, 'wallet', p ->> 'from'); end if;
  if d.status in ('credited'$a$);
-- the issuer's card fingerprint, when it gives one, is a payout-card signal
select pg_temp.patch_fn('app.issuer_cmd_done(bigint, boolean, jsonb, text)'::regprocedure,
  $a$    if k.id is not null then perform app._cev(k.cardholder_id, 'card_issued'$a$,
  $a$    if k.id is not null and coalesce(p_result ->> 'fingerprint', '') ~ '^[A-Za-z0-9_-]{8,128}$' then perform app._signal(k.cardholder_id, 'payout_card', p_result ->> 'fingerprint'); end if;
    if k.id is not null then perform app._cev(k.cardholder_id, 'card_issued'$a$);

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('referral_update', false, 'rewards', 'Referral payout {amount}: {status}', '{detail}', '/account/referral', '🐷 Referral payout {amount}: {status}. {detail}', true, true, true),
  ('physical_order', false, 'card', 'Physical card ordered', '{detail}', '/account/cards', '📦 Your physical card is ordered. {detail}', true, true, true);

-- ------------------------------------------------------------------------------------------------ dispute evidence
-- Files live in the private store under a key the server builds; the type is read from the bytes and the size capped
-- by the server before this row is written. This row is the permission: only the owner and the team can open it.
create table pb.dispute_evidence (
  id uuid primary key default gen_random_uuid(), dispute_id uuid not null references pb.dispute on delete cascade, cardholder_id uuid not null references pb.cardholder on delete cascade,
  storage_key text not null unique check (storage_key ~ '^disputes/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$'),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'application/pdf')), bytes int not null check (bytes > 0 and bytes <= 26214400),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'), label text not null default 'Evidence' check (length(label) between 1 and 80), created_at timestamptz not null default now()
);
create index dispute_evidence_dispute on pb.dispute_evidence (dispute_id, created_at);
create index dispute_evidence_holder on pb.dispute_evidence (cardholder_id);
insert into app.audit_tables values ('dispute_evidence');
create function app._op_dispute_evidence_add(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.dispute; t pb.card_tx; v_bytes int := nullif(p ->> 'bytes', '')::int; e pb.dispute_evidence;
begin
  select * into d from pb.dispute where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id for update;
  if d.id is null then raise exception 'That dispute was not found.' using errcode = 'P0002'; end if;
  if d.status not in ('submitted', 'sent', 'merchant_response') then raise exception 'This dispute is closed, so no more files can be added.' using errcode = '22023'; end if;
  if v_bytes is null or v_bytes > app._setting_num('card_evidence_max_mb', 10) * 1048576 then raise exception 'The file is larger than % MB.', app._setting_num('card_evidence_max_mb', 10) using errcode = '22023'; end if;
  if (select count(*) from pb.dispute_evidence where dispute_id = d.id) >= app._setting_num('card_evidence_max_files', 5) then
    raise exception 'A dispute takes up to % files. Put more pages in one PDF.', app._setting_num('card_evidence_max_files', 5) using errcode = '22023';
  end if;
  insert into pb.dispute_evidence (dispute_id, cardholder_id, storage_key, content_type, bytes, sha256, label)
  values (d.id, c.id, p ->> 'key', p ->> 'type', v_bytes, p ->> 'sha256', left(coalesce(nullif(btrim(p ->> 'label'), ''), 'Evidence'), 80)) returning * into e;
  insert into pb.dispute_event (dispute_id, status, note) values (d.id, d.status, 'You added a file: ' || e.label || '.');
  update pb.dispute set updated_at = now() where id = d.id;
  select * into t from pb.card_tx where id = d.tx_id;
  perform app._cev(c.id, 'dispute_update', jsonb_build_object('merchant', t.merchant_name, 'amount', app._usd(d.amount_cents), 'status', 'file received', 'detail', 'We added ' || e.label || ' to your dispute.'), 'dispev:' || e.id);
  perform app._staff_alert('Dispute ' || d.number || ': new evidence', e.label || ' (' || e.content_type || ')', '/staff/disputes?id=' || d.id, 'dispev:' || d.id || ':' || to_char(now(), 'YYYYMMDDHH24'), 'staff');
  perform app._bump('disputes');
  return jsonb_build_object('ok', true, 'id', e.id, 'say', 'File added to the dispute.');
end $$;
create function app._op_dispute_evidence(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'label', e.label, 'type', e.content_type, 'bytes', e.bytes, 'at', e.created_at) order by e.created_at), '[]')
    from pb.dispute_evidence e where e.dispute_id = nullif(p ->> 'id', '')::uuid and e.cardholder_id = c.id
$$;
-- the file route: the owner's own file (by session), or any file for the team (through the door)
create function app.ch_evidence_file(p_sid uuid, p_id uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return (select jsonb_build_object('key', storage_key, 'type', content_type, 'label', label) from pb.dispute_evidence where id = p_id and cardholder_id = c.id);
end $$;
create function app._adm_card_evidence_file(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := (select jsonb_build_object('key', storage_key, 'type', content_type, 'label', label, 'dispute', dispute_id) from pb.dispute_evidence where id = nullif(p ->> 'id', '')::uuid);
begin
  if v is not null then perform app._audit_write('evidence_opened', 'dispute_evidence', p ->> 'id', '{}'); end if;
  return v;
end $$;
-- the dispute notice opened a page that does not exist: disputes live on Help and cases
update pb.notice_kind set link = '/account/cases' where code = 'dispute_update' and link = '/account/disputes';
-- staff see the files on each dispute
select pg_temp.patch_fn('app._adm_card_disputes(uuid, jsonb)'::regprocedure,
  $a$'deadline_at', d.deadline_at, 'created_at', d.created_at,$a$,
  $a$'deadline_at', d.deadline_at, 'created_at', d.created_at,
      'files', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label, 'type', x.content_type, 'bytes', x.bytes, 'at', x.created_at) order by x.created_at), '[]') from pb.dispute_evidence x where x.dispute_id = d.id),$a$);
-- and the cardholder's dispute list carries the count
select pg_temp.patch_fn('app._op_disputes(pb.cardholder, jsonb)'::regprocedure,
  $a$'merchant', t.merchant_name, 'tx', t.id,$a$,
  $a$'merchant', t.merchant_name, 'tx', t.id, 'files', (select count(*) from pb.dispute_evidence x where x.dispute_id = d.id),$a$);

-- ------------------------------------------------------------------------------------------------ the referral leaderboard
-- Opt-in only, with a display name the person chooses (never their Telegram name or email). Monthly, by friends who
-- became active this month; earnings are shown as a range, never the amount.
alter table pb.cardholder add column leaderboard_on boolean not null default false, add column leaderboard_name text check (leaderboard_name ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$');
create unique index cardholder_leaderboard_name on pb.cardholder (lower(leaderboard_name)) where leaderboard_name is not null;
create function app._range(p_cents bigint) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when p_cents < 5000 then 'under $50' when p_cents < 25000 then '$50 to $250' when p_cents < 100000 then '$250 to $1,000' else 'over $1,000' end
$$;
create function app._leaderboard(p_month timestamptz) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with x as (
    select r.id, r.leaderboard_name name, count(f.id) active,
           (select coalesce(sum(e.cents), 0) from pb.referral_earning e where e.referrer_id = r.id and e.status <> 'void' and e.created_at >= p_month and e.created_at < p_month + interval '1 month') cents
      from pb.cardholder r join pb.cardholder f on f.referred_by = r.id and f.referral_active_at >= p_month and f.referral_active_at < p_month + interval '1 month'
     where r.leaderboard_on and r.leaderboard_name is not null and r.status = 'active' group by r.id),
  ranked as (select *, rank() over (order by active desc, name) rk from x)
  select coalesce(jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'active', active, 'earned', app._range(cents::bigint), 'avatar', abs(hashtext(id::text)) % 8, 'id', id) order by rk), '[]')
    from (select * from ranked order by rk limit app._setting_num('card_leaderboard_size', 20)::int) z
$$;
create function app._op_leaderboard(c pb.cardholder, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := app._leaderboard(app._month_start()); me jsonb;
begin
  select x into me from jsonb_array_elements(v) x where x ->> 'id' = c.id::text;
  return jsonb_build_object('month', to_char(app._month_start() at time zone 'America/Toronto', 'FMMonth YYYY'), 'on', c.leaderboard_on, 'name', c.leaderboard_name,
    'me', me - 'id', 'rows', (select coalesce(jsonb_agg(x - 'id' || jsonb_build_object('me', x ->> 'id' = c.id::text)), '[]') from jsonb_array_elements(v) x),
    'prizes', 'Number 1 gets a free Vault upgrade while numbered cards last; numbers 2 to 5 get 50,000 points.');
end $$;
create function app._op_leaderboard_set(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on boolean := coalesce((p ->> 'on')::boolean, false); v_name text := nullif(regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g'), '');
begin
  if v_on and v_name is null and c.leaderboard_name is null then raise exception 'Choose a display name first.' using errcode = '22023'; end if;
  if v_name is not null then
    if v_name !~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,18}[A-Za-z0-9]$' then raise exception 'Use 3 to 20 letters, numbers, spaces, dots or dashes.' using errcode = '22023'; end if;
    if lower(v_name) ~ '(piggy|admin|support|official|staff|team|moderator|help)' then raise exception 'That name could look like PiggyBank staff. Choose another.' using errcode = '22023'; end if;
    if exists (select 1 from pb.cardholder where lower(leaderboard_name) = lower(v_name) and id <> c.id) then raise exception 'That name is taken. Choose another.' using errcode = '22023'; end if;
  end if;
  update pb.cardholder set leaderboard_on = v_on, leaderboard_name = coalesce(v_name, leaderboard_name) where id = c.id;
  return jsonb_build_object('ok', true, 'say', case when v_on then 'You are on the leaderboard as ' || coalesce(v_name, c.leaderboard_name) || '.' else 'You are hidden from the leaderboard.' end);
end $$;
create function app._adm_card_leaderboard(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('month', to_char(coalesce(nullif(p ->> 'month', '')::date::timestamptz, app._month_start()), 'YYYY-MM'),
    'rows', (select coalesce(jsonb_agg(x || jsonb_build_object('holder', x ->> 'id') - 'id'), '[]') from jsonb_array_elements(app._leaderboard(coalesce(nullif(p ->> 'month', '')::date::timestamptz, app._month_start()))) x))
$$;

-- ------------------------------------------------------------------------------------------------ the team broadcast
-- A draft with its audience preview, then a second Admin approves, then it goes out slowly (per-minute cap) to people
-- who switched on news in the bot, each person once. Rate limited per person and per day; one sending at a time.
create table pb.broadcast (
  id uuid primary key default gen_random_uuid(), body text not null check (length(body) between 10 and 1500),
  audience text not null check (audience in ('all', 'piglet', 'truffle', 'vault', 'active_30d')), status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'sending', 'sent', 'refused', 'cancelled')),
  recipients int not null default 0, sent int not null default 0, created_by uuid not null references pb.staff, decided_by uuid references pb.staff, via text not null default 'web' check (via in ('web', 'bot')),
  created_at timestamptz not null default now(), decided_at timestamptz, started_at timestamptz, finished_at timestamptz
);
create index broadcast_created_by on pb.broadcast (created_by);
create index broadcast_decided_by on pb.broadcast (decided_by);
create index broadcast_open on pb.broadcast (created_at) where status in ('approved', 'sending');
create table pb.broadcast_send (broadcast_id uuid not null references pb.broadcast on delete cascade, cardholder_id uuid not null references pb.cardholder on delete cascade, at timestamptz not null default now(), primary key (broadcast_id, cardholder_id));
create index broadcast_send_holder on pb.broadcast_send (cardholder_id);
insert into app.audit_tables values ('broadcast');
-- news is opt-in: only an explicit "on" counts (every other topic is on until switched off)
alter table pb.notify_pref drop constraint notify_pref_topic_check;
alter table pb.notify_pref add constraint notify_pref_topic_check check (topic in ('card', 'concierge', 'support', 'account', 'transactions', 'funding', 'rewards', 'cases', 'news'));
alter table pb.notice_kind drop constraint notice_kind_topic_check;
alter table pb.notice_kind add constraint notice_kind_topic_check check (topic in ('card', 'concierge', 'support', 'account', 'transactions', 'funding', 'rewards', 'cases', 'news'));
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('news', false, 'news', 'News from PiggyBank', '{text}', '/account', '📣 News from PiggyBank: {text}', false, false, true);
select pg_temp.patch_fn('app.ch_notify_set(uuid, jsonb)'::regprocedure, $a$'^(card|concierge|support|account|transactions|funding|rewards|cases)\.(email|push|telegram)$'$a$,
  $a$'^(card|concierge|support|account|transactions|funding|rewards|cases|news)\.(email|push|telegram)$'$a$);
select pg_temp.patch_fn('app.ch_notify_get(uuid)'::regprocedure, $a$and topic = t.topic and channel = 'email'), true)$a$, $a$and topic = t.topic and channel = 'email'), t.topic <> 'news')$a$);
select pg_temp.patch_fn('app.ch_notify_get(uuid)'::regprocedure, $a$and topic = t.topic and channel = 'push'), true)$a$, $a$and topic = t.topic and channel = 'push'), t.topic <> 'news')$a$);
select pg_temp.patch_fn('app.ch_notify_get(uuid)'::regprocedure, $a$and topic = t.topic and channel = 'telegram'), true)$a$, $a$and topic = t.topic and channel = 'telegram'), t.topic <> 'news')$a$);
create function app._bc_audience(p_audience text) returns setof pb.cardholder language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.* from pb.cardholder c
   where c.status = 'active' and c.telegram_user_id is not null and not c.is_test
     and exists (select 1 from pb.notify_pref n where n.cardholder_id = c.id and n.topic = 'news' and n.channel = 'telegram' and n.enabled)
     and (p_audience = 'all' or c.tier = p_audience or (p_audience = 'active_30d' and c.last_spend_at > now() - interval '30 days'))
$$;
create function app._bc_text(p_body text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select '📣 ' || btrim(p_body) || E'\n\nYou get news because you switched it on. Stop it in /alerts. PiggyBank never asks for your PIN, CVV or Telegram code.'
$$;
create function app._bc_check(p_body text, p_audience text) returns void language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if length(btrim(coalesce(p_body, ''))) not between 10 and 1500 then raise exception 'Write 10 to 1,500 characters.' using errcode = '22023'; end if;
  if coalesce(p_audience, '') not in ('all', 'piglet', 'truffle', 'vault', 'active_30d') then raise exception 'Choose the audience: all, piglet, truffle, vault or active_30d.' using errcode = '22023'; end if;
  if p_body ~* '(https?://|t\.me/)' and p_body !~* '(https?://piggybank\.cards|t\.me/piggybankcardsbot)' then raise exception 'Links go only to piggybank.cards or the official bot.' using errcode = '22023'; end if;
  if p_body ~* '(guaranteed|risk-free|passive income|to the moon|\mapy\M|send (crypto|usdt|btc) to)' then raise exception 'That wording is not allowed in PiggyBank messages (returns, guarantees or "send crypto").' using errcode = '22023'; end if;
end $$;
-- the preview: exactly what goes out, to how many people, and what happens next
create function app._adm_card_broadcast_preview(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  perform app._bc_check(p ->> 'body', p ->> 'audience');
  select count(*) into n from app._bc_audience(p ->> 'audience');
  return jsonb_build_object('recipients', n, 'text', app._bc_text(p ->> 'body'), 'chars', length(app._bc_text(p ->> 'body')),
    'minutes', ceil(n / greatest(app._setting_num('card_broadcast_per_min', 300), 1)), 'second_admin', true,
    'samples', (select coalesce(jsonb_agg('Pig #' || lpad((abs(hashtext(x.id::text)) % 10000)::text, 4, '0')), '[]') from (select id from app._bc_audience(p ->> 'audience') limit 3) x));
end $$;
create function app._broadcast_new(p_staff uuid, p_body text, p_audience text, p_via text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare b pb.broadcast; n int; v_appr jsonb;
begin
  perform app._bc_check(p_body, p_audience);
  if not app._rate('bc:' || p_staff, 3, interval '1 hour') then raise exception 'You started three broadcasts this hour. Wait a little.' using errcode = '22023'; end if;
  if (select count(*) from pb.broadcast where created_at > now() - interval '1 day' and status not in ('refused', 'cancelled')) >= app._setting_num('card_broadcast_per_day', 3) then
    raise exception 'The day''s broadcast limit is reached. Try tomorrow.' using errcode = '22023';
  end if;
  select count(*) into n from app._bc_audience(p_audience);
  if n = 0 then raise exception 'Nobody in that audience has switched on news yet.' using errcode = '22023'; end if;
  insert into pb.broadcast (body, audience, recipients, created_by, via) values (btrim(p_body), p_audience, n, p_staff, p_via) returning * into b;
  v_appr := app._approval(p_staff, 'broadcast', jsonb_build_object('id', b.id), 'Broadcast to ' || n || ' people (' || p_audience || '): ' || left(btrim(p_body), 120));
  perform app._staff_alert('Broadcast waiting for a second Admin', left(btrim(p_body), 200), '/admin/cards?view=approvals', 'bcwait:' || b.id, 'admins');
  return jsonb_build_object('ok', true, 'id', b.id, 'recipients', n, 'waiting', true, 'approval', v_appr ->> 'approval');
end $$;
create function app._adm_card_broadcast_new(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin return app._broadcast_new(p_staff, p ->> 'body', p ->> 'audience', 'web'); end $$;
create function app._adm_card_broadcasts(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'body', b.body, 'audience', b.audience, 'status', b.status, 'recipients', b.recipients, 'sent', b.sent, 'via', b.via, 'at', b.created_at,
      'by', (select name from pb.staff where id = b.created_by), 'decider', (select name from pb.staff where id = b.decided_by), 'finished_at', b.finished_at, 'mine', b.created_by = p_staff) order by b.created_at desc), '[]')
    from (select * from pb.broadcast order by created_at desc limit 50) b
$$;
create function app._adm_card_broadcast_cancel(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.broadcast set status = 'cancelled', finished_at = now() where id = nullif(p ->> 'id', '')::uuid and status in ('waiting', 'approved', 'sending');
  if not found then raise exception 'That broadcast is not waiting or sending.' using errcode = '22023'; end if;
  update pb.card_approval set decided_by = p_staff, decided_at = now(), approved = false where kind = 'broadcast' and payload ->> 'id' = p ->> 'id' and decided_at is null;
  return jsonb_build_object('ok', true);
end $$;
alter table pb.card_approval drop constraint card_approval_kind_check;
alter table pb.card_approval add constraint card_approval_kind_check check (kind in ('adjust', 'deposit_release', 'tier_rules', 'broadcast'));
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure,
  $a$  if not coalesce((p ->> 'approve')::boolean, false) then return jsonb_build_object('ok', true, 'approved', false); end if;$a$,
  $a$  if not coalesce((p ->> 'approve')::boolean, false) then
    if a.kind = 'broadcast' then update pb.broadcast set status = 'refused', decided_by = p_staff, decided_at = now(), finished_at = now() where id = (a.payload ->> 'id')::uuid and status = 'waiting'; end if;
    return jsonb_build_object('ok', true, 'approved', false);
  end if;$a$);
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure,
  $a$  elsif a.kind = 'deposit_release' then$a$,
  $a$  elsif a.kind = 'broadcast' then
    update pb.broadcast set status = 'approved', decided_by = p_staff, decided_at = now() where id = (a.payload ->> 'id')::uuid and status = 'waiting';
    if not found then raise exception 'That broadcast is no longer waiting.' using errcode = '22023'; end if;
  elsif a.kind = 'deposit_release' then$a$);
-- the tick: the next people of the broadcast being sent, within the per-minute cap
create function app._broadcast_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare b pb.broadcast; c pb.cardholder; n int := 0; v_cap int := app._setting_num('card_broadcast_per_min', 300)::int; v_text text;
begin
  select * into b from pb.broadcast where status in ('approved', 'sending') order by created_at limit 1 for update skip locked;
  if b.id is null then return jsonb_build_object('sent', 0); end if;
  if b.status = 'approved' then update pb.broadcast set status = 'sending', started_at = now() where id = b.id; end if;
  v_text := app._bc_text(b.body);
  for c in select a.* from app._bc_audience(b.audience) a where not exists (select 1 from pb.broadcast_send s where s.broadcast_id = b.id and s.cardholder_id = a.id) order by a.created_at limit v_cap loop
    insert into pb.broadcast_send (broadcast_id, cardholder_id) values (b.id, c.id);
    insert into pb.tg_chat (chat_id) values (c.telegram_user_id) on conflict (chat_id) do nothing;
    perform app._tg_queue(c.telegram_user_id, v_text, null, true);
    insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent, dedupe) values (c.id, 'news', 'News from PiggyBank', left(btrim(b.body), 300), '/account', false, 'bc:' || b.id || ':' || c.id) on conflict (dedupe) do nothing;
    n := n + 1;
  end loop;
  update pb.broadcast set sent = sent + n where id = b.id;
  if n < v_cap then
    update pb.broadcast set status = 'sent', finished_at = now() where id = b.id returning * into b;
    perform app._staff_alert('Broadcast sent to ' || b.sent || ' people', left(b.body, 200), '/admin/cards?view=broadcasts', 'bcsent:' || b.id, 'admins');
  end if;
  return jsonb_build_object('sent', n, 'broadcast', b.id);
end $$;
-- /a_broadcast <audience> <text> in the bot: the preview with a single-use Confirm; confirming asks a second Admin
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure,
  $a$p_cmd in ('a_freeze', 'a_incident', 'a_stats')$a$, $a$p_cmd in ('a_freeze', 'a_incident', 'a_stats', 'a_broadcast')$a$);
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure,
  $a$  else
    return jsonb_build_object('say', 'Team commands:$a$,
  $a$  when 'a_broadcast' then
    if array_length(a, 1) < 3 or a[1] not in ('all', 'piglet', 'truffle', 'vault', 'active_30d') then
      return jsonb_build_object('say', 'Use: /a_broadcast <all|piglet|truffle|vault|active_30d> <message>. A second Admin approves it before it goes out.');
    end if;
    v := app._adm_card_broadcast_preview(s.id, jsonb_build_object('audience', a[1], 'body', btrim(substr(btrim(p_args), length(a[1]) + 1))));
    return jsonb_build_object('say', 'Preview for ' || (v ->> 'recipients') || ' people (' || a[1] || '), about ' || (v ->> 'minutes') || ' min to send:' || E'\n\n' || (v ->> 'text') || E'\n\nConfirm sends it to a second Admin for approval.',
      'confirm', app._nonce(p_tg, null, 'admin_broadcast', jsonb_build_object('audience', a[1], 'body', btrim(substr(btrim(p_args), length(a[1]) + 1))), 120), 'cancel', app._nonce(p_tg, null, 'cancel', '{}', 120));
  else
    return jsonb_build_object('say', 'Team commands:$a$);
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure, $a$/a_incident, /a_case. Unfreezing$a$, $a$/a_incident, /a_case, /a_broadcast. Unfreezing$a$);
select pg_temp.patch_fn('app.bot_callback(bigint, text)'::regprocedure,
  $a$  if n.op = 'admin_freeze' then$a$,
  $a$  if n.op = 'admin_broadcast' then
    return app._broadcast_new((app._bot_staff(p_tg, true)).id, n.payload ->> 'body', n.payload ->> 'audience', 'bot') || jsonb_build_object('say', '⏳ Sent to a second Admin for approval. It goes out once approved.');
  end if;
  if n.op = 'admin_freeze' then$a$);

-- ------------------------------------------------------------------------------------------------ physical cards
-- The order form: the tier's card (Piglet pink, Truffle black, Vault black metal with its number), numberless, sent to
-- an address the server seals before it reaches here. The first physical card costs card_physical_first_usd, a
-- replacement card_physical_usd, paid from the balance. The team moves each order along; the address is opened only
-- by an Admin for fulfilment (logged) and deleted 90 days after delivery.
alter table pb.card_shipment add column country text check (country ~ '^[A-Z]{2}$'), add column fee_cents bigint not null default 0 check (fee_cents >= 0),
  add column updated_at timestamptz not null default now(), add column shipped_at timestamptz;
alter table pb.card_shipment drop constraint card_shipment_status_check;
alter table pb.card_shipment add constraint card_shipment_status_check check (status in ('ordered', 'engraving', 'shipped', 'delivered', 'cancelled'));
create index card_shipment_open on pb.card_shipment (created_at) where status in ('ordered', 'engraving', 'shipped');
insert into app.audit_tables values ('card_shipment');
create function app._physical_fee(c pb.cardholder) returns bigint language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (case when exists (select 1 from pb.card where cardholder_id = c.id and kind = 'physical') then app._setting_num('card_physical_usd', 15) else app._setting_num('card_physical_first_usd', 0) end * 100)::bigint
$$;
create function app._op_physical(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('tier', c.tier, 'design', case c.tier when 'vault' then 'Black metal, laser engraved, numbered' when 'truffle' then 'Black, numberless' else 'Pink, numberless' end,
    'fee_cents', app._physical_fee(c), 'balance_cents', app._bal(c.id), 'countries', string_to_array(replace(app._setting_text('card_physical_countries', 'US,CA'), ' ', ''), ','),
    'vault_number', (select number from pb.vault_unit where cardholder_id = c.id),
    'vault_free', case when c.tier = 'vault' and not exists (select 1 from pb.vault_unit where cardholder_id = c.id) then (select coalesce(jsonb_agg(number order by number), '[]') from (select number from pb.vault_unit where status = 'available' order by number limit 100) u) else '[]'::jsonb end,
    'open', (select jsonb_build_object('status', s.status, 'country', s.country, 'tracking', s.tracking, 'at', s.created_at, 'card', k.nickname) from pb.card_shipment s join pb.card k on k.id = s.card_id
              where k.cardholder_id = c.id and s.status in ('ordered', 'engraving', 'shipped') order by s.created_at desc limit 1))
$$;
create function app._op_physical_order(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_fee bigint := app._physical_fee(c); v_cty text := upper(btrim(coalesce(p ->> 'country', ''))); v_num int := nullif(p ->> 'number', '')::int; e text; k pb.card;
begin
  if exists (select 1 from pb.card_shipment s join pb.card x on x.id = s.card_id where x.cardholder_id = c.id and s.status in ('ordered', 'engraving', 'shipped')) then
    raise exception 'A physical card is already on its way. Wait for it before ordering another.' using errcode = '22023';
  end if;
  if v_cty = '' or not (v_cty = any (string_to_array(replace(app._setting_text('card_physical_countries', 'US,CA'), ' ', ''), ','))) then raise exception 'We cannot ship a card to that country yet.' using errcode = '22023'; end if;
  if coalesce(p ->> 'address', '') !~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then raise exception 'Enter the shipping address.' using errcode = '22023'; end if;
  if c.tier <> 'vault' then v_num := null; end if;
  if coalesce((p ->> 'preview')::boolean, false) then
    return jsonb_build_object('ok', true, 'preview', true, 'fee_cents', v_fee, 'say', 'Order your ' || initcap(c.tier) || ' card' || case when v_num is not null then ' No. ' || lpad(v_num::text, 3, '0') else '' end || ' for ' || case when v_fee = 0 then 'free' else app._usd(v_fee) || ' from your balance' end || '?');
  end if;
  e := app._pin_gate(c, p, 'physical', v_fee);
  if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  if v_fee > 0 and app._bal_lock(c.id) < v_fee then raise exception 'Your balance is %. Top up % first.', app._usd(app._bal(c.id)), app._usd(v_fee - app._bal(c.id)) using errcode = '22023'; end if;
  if c.tier = 'vault' and not exists (select 1 from pb.vault_unit where cardholder_id = c.id) then
    if v_num is null then select number into v_num from pb.vault_unit where status = 'available' order by number limit 1; end if;
    update pb.vault_unit set cardholder_id = c.id, status = 'reserved', reserved_at = now(), updated_at = now() where number = v_num and status = 'available';
    if not found then raise exception 'Number % is taken. Pick another.', lpad(coalesce(v_num, 0)::text, 3, '0') using errcode = '22023'; end if;
  end if;
  k := app._new_card(c, 'physical', 'Physical', null);
  if c.tier = 'vault' then update pb.card set vault_number = (select number from pb.vault_unit where cardholder_id = c.id) where id = k.id returning * into k; end if;
  insert into pb.card_shipment (card_id, address_enc, country, fee_cents) values (k.id, p ->> 'address', v_cty, v_fee);
  if v_fee > 0 then perform app._post('phys:' || k.id, 'physical_card', c.id, 'card', k.id::text, 'Physical card',
    jsonb_build_array(jsonb_build_object('k', 'holder', 'h', c.id, 'c', -v_fee), jsonb_build_object('k', 'fees', 'c', v_fee))); end if;
  perform app._cev(c.id, 'physical_order', jsonb_build_object('detail', 'We make it and send it. You hear from us at each step.'), 'phys:' || k.id);
  perform app._staff_alert('Physical card to send: ' || initcap(c.tier) || coalesce(' No. ' || lpad(k.vault_number::text, 3, '0'), ''), 'To ' || v_cty || '.', '/admin/cards?view=shipments', 'phys:' || k.id, 'admins');
  return jsonb_build_object('ok', true, 'card', k.id, 'say', '✅ Ordered. We email and message you when it ships.');
end $$;
create function app._adm_card_shipments(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'card', k.id, 'holder', k.cardholder_id, 'tier', k.design, 'vault_number', k.vault_number, 'card_status', k.status, 'status', s.status,
      'country', s.country, 'tracking', s.tracking, 'fee_cents', s.fee_cents, 'has_address', s.address_enc is not null, 'at', s.created_at, 'shipped_at', s.shipped_at, 'delivered_at', s.delivered_at)
    order by s.status in ('delivered', 'cancelled'), s.created_at), '[]')
    from (select * from pb.card_shipment order by created_at desc limit 200) s join pb.card k on k.id = s.card_id
$$;
-- the sealed address for fulfilment: Admin only, and every opening is in the audit log
create function app._adm_card_shipment_address(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.card_shipment;
begin
  select * into s from pb.card_shipment where id = nullif(p ->> 'id', '')::uuid;
  if s.id is null or s.address_enc is null then return null; end if;
  perform app._audit_write('shipment_address_opened', 'card_shipment', s.id::text, '{}');
  return jsonb_build_object('sealed', s.address_enc, 'card', s.card_id, 'holder', (select cardholder_id from pb.card where id = s.card_id));
end $$;
create function app._adm_card_shipment_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.card_shipment; k pb.card; v_to text := p ->> 'status'; v_detail text;
begin
  select * into s from pb.card_shipment where id = nullif(p ->> 'id', '')::uuid for update;
  if s.id is null then raise exception 'That order was not found.' using errcode = 'P0002'; end if;
  select * into k from pb.card where id = s.card_id for update;
  if not (s.status, v_to) in (('ordered', 'engraving'), ('ordered', 'shipped'), ('engraving', 'shipped'), ('shipped', 'delivered'), ('ordered', 'cancelled'), ('engraving', 'cancelled')) then
    raise exception 'An order moves ordered, engraving (Vault), shipped, delivered.' using errcode = '22023';
  end if;
  if v_to = 'engraving' and k.design <> 'vault' then raise exception 'Only a Vault card is engraved.' using errcode = '22023'; end if;
  if v_to = 'shipped' and length(coalesce(btrim(p ->> 'tracking'), '')) < 4 then raise exception 'Enter the tracking number.' using errcode = '22023'; end if;
  update pb.card_shipment set status = v_to, tracking = coalesce(left(nullif(btrim(p ->> 'tracking'), ''), 80), tracking), updated_at = now(),
         shipped_at = case when v_to = 'shipped' then now() else shipped_at end, delivered_at = case when v_to = 'delivered' then now() else delivered_at end,
         purge_at = case when v_to in ('delivered', 'cancelled') then now() + make_interval(days => app._setting_num('card_address_purge_days', 90)::int) else purge_at end
   where id = s.id returning * into s;
  if k.vault_number is not null and v_to in ('engraving', 'shipped') then update pb.vault_unit set status = v_to, updated_at = now() where number = k.vault_number; end if;
  if v_to = 'shipped' then update pb.card set status = 'shipped' where id = k.id and status in ('pending_issue', 'pending_ship'); end if;
  if v_to = 'cancelled' then
    update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = 'closed' where id = k.id and status <> 'terminated';
    if k.issuer_card_id is not null then perform app._icmd('term:' || k.id, 'terminate', k.cardholder_id, k.id, jsonb_build_object('reason', 'closed')); end if;
    if s.fee_cents > 0 then perform app._post('physref:' || k.id, 'physical_card_refund', k.cardholder_id, 'card', k.id::text, 'Physical card refund',
      jsonb_build_array(jsonb_build_object('k', 'fees', 'c', -s.fee_cents), jsonb_build_object('k', 'holder', 'h', k.cardholder_id, 'c', s.fee_cents)), p_staff); end if;
    if k.vault_number is not null then update pb.vault_unit set status = 'reserved', updated_at = now() where number = k.vault_number; end if;
  end if;
  v_detail := case v_to when 'engraving' then 'Your number is being engraved.' when 'shipped' then 'Tracking: ' || s.tracking || '. Activate it in Cards when it arrives.'
    when 'delivered' then 'It arrived. Activate it in Cards. We delete your address in 90 days.' else 'The order was cancelled' || case when s.fee_cents > 0 then ' and ' || app._usd(s.fee_cents) || ' is back on your balance' else '' end || '.' end;
  perform app._cev(k.cardholder_id, 'card_shipping', jsonb_build_object('card', app._card_label(k), 'status', v_to, 'detail', v_detail), 'ship:' || s.id || ':' || v_to);
  return jsonb_build_object('ok', true);
end $$;
-- the issuer needs the address when it makes the card: the server opens it for that one command
create function app.shipment_sealed(p_card uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select address_enc from pb.card_shipment where card_id = p_card and status in ('ordered', 'engraving')
$$;

-- the funding path asks the issuer for an address with the issuer's own id for the person
create function app.holder_issuer_ref(p_holder uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select issuer_ref from pb.cardholder where id = p_holder and status = 'active'
$$;

-- ------------------------------------------------------------------------------------------------ registry and doors
insert into app.holder_op (op, fn, kind, web, bot, money) values
  ('dispute_evidence', '_op_dispute_evidence', 'read', true, false, false), ('dispute_evidence_add', '_op_dispute_evidence_add', 'write', true, false, false),
  ('leaderboard', '_op_leaderboard', 'read', true, true, false), ('leaderboard_set', '_op_leaderboard_set', 'write', true, true, false),
  ('physical', '_op_physical', 'read', true, true, false), ('physical_order', '_op_physical_order', 'write', true, false, true);
insert into app.door_entry (call, name, fn) values
  ('staff_read', 'card_evidence_file', '_adm_card_evidence_file'), ('staff_read', 'card_leaderboard', '_adm_card_leaderboard'),
  ('admin_read', 'card_broadcast_preview', '_adm_card_broadcast_preview'), ('admin_do', 'card_broadcast_new', '_adm_card_broadcast_new'),
  ('admin_read', 'card_broadcasts', '_adm_card_broadcasts'), ('admin_do', 'card_broadcast_cancel', '_adm_card_broadcast_cancel'),
  ('staff_read', 'card_shipments', '_adm_card_shipments'), ('admin_read', 'card_shipment_address', '_adm_card_shipment_address'), ('admin_do', 'card_shipment_set', '_adm_card_shipment_set');

-- the Admin overview counts physical cards waiting to be sent
select pg_temp.patch_fn('app._adm_card_overview(uuid, jsonb)'::regprocedure, $a$'vault_left', (select count(*) from pb.vault_unit where status = 'available'),$a$,
  $a$'vault_left', (select count(*) from pb.vault_unit where status = 'available'), 'shipments_open', (select count(*) from pb.card_shipment where status in ('ordered', 'engraving')),$a$);
-- the minute tick also sends the broadcast in progress
select pg_temp.patch_fn('app.card_tick()'::regprocedure, $a$  v_ref := app._referral_pay();$a$, $a$  v_ref := app._referral_pay() || jsonb_build_object('broadcast', app._broadcast_tick());$a$);

revoke all on function app._range(bigint), app._bc_text(text) from public;
select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 32, applied_at = now();
