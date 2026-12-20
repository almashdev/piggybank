-- 0056 Data checks (kit sql/data-checks.sql.tmpl, kit 0.42.0, REQ-029) and the notification matrix (REQ-035).
-- Changed for PiggyBank: staff are pb.staff; the tables live in app with no grant to any role (db/tests/01_rls.sql); the
-- kit functions are not server-callable (staff reach them through the door, a cardholder through app.holder_op), so
-- app._grant_server skips dc_ and data_ names. A non-KYC brand holds no name, phone or street address it can read (the
-- shipping address is sealed), so the checks are the ones it can see: the terms, a sealed address for a card to ship,
-- the PIN, an email for receipts, and a partner business's tax region and widget sites. Reminders go as one notice
-- (data_check) through app._cev: portal update, push, the bot and email. docs/changes/0056_data_checks.md.

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

create table app.data_check (
  key      text primary key check (key ~ '^[a-z][a-z0-9_]{2,40}$'),
  subject  text not null check (subject ~ '^[a-z][a-z_]{1,30}$'),
  severity text not null check (severity in ('blocking', 'warning')),
  label    text not null check (char_length(label) between 3 and 120),
  sort     integer not null default 0,
  active   boolean not null default true
);
create table app.data_check_answer (
  key         text not null references app.data_check (key) on delete cascade,
  subject_id  uuid not null,
  answer      text not null check (answer in ('later', 'correct')),
  reason      text check (char_length(reason) <= 300),
  fingerprint text not null,
  until       timestamptz,
  by_staff    uuid references pb.staff (id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (key, subject_id)
);
create index data_check_answer_by on app.data_check_answer (by_staff);
create table app.data_check_reminder (
  subject     text not null,
  subject_id  uuid not null,
  sent_at     timestamptz not null default now(),
  by_staff    uuid references pb.staff (id) on delete set null,
  primary key (subject, subject_id)
);
create index data_check_reminder_by on app.data_check_reminder (by_staff);
alter table app.data_check enable row level security;
alter table app.data_check_answer enable row level security;
alter table app.data_check_reminder enable row level security;
revoke all on app.data_check, app.data_check_answer, app.data_check_reminder from public, anon, authenticated, service_role;

-- Helpers for the business's checks.
-- The issue a check returns: the message, the fix, and a fingerprint of the value (an answer holds until it changes).
create function app.dc_issue(p_message text, p_fix text, p_value text) returns jsonb language sql immutable set search_path = app, pg_temp as $$
  select jsonb_build_object('message', p_message, 'fix', p_fix, 'fingerprint', md5(coalesce(p_value, '')))
$$;
-- The province or territory of a Canadian postal code (its first letter), or null when it is not one.
create function app.dc_postal_province(p_postal text) returns text language sql immutable set search_path = app, pg_temp as $$
  select case when upper(regexp_replace(coalesce(p_postal, ''), '\s', '', 'g')) ~ '^[ABCEGHJ-NPRSTVXY][0-9][A-Z][0-9][A-Z][0-9]$' then
    case left(upper(btrim(p_postal)), 1)
      when 'A' then 'NL' when 'B' then 'NS' when 'C' then 'PE' when 'E' then 'NB' when 'G' then 'QC' when 'H' then 'QC' when 'J' then 'QC'
      when 'K' then 'ON' when 'L' then 'ON' when 'M' then 'ON' when 'N' then 'ON' when 'P' then 'ON' when 'R' then 'MB' when 'S' then 'SK'
      when 'T' then 'AB' when 'V' then 'BC' when 'X' then 'NT' when 'Y' then 'YT' end end
$$;
-- A North American phone number with its area code (10 digits, or 11 with the leading 1; E.164 +1 is fine).
create function app.dc_phone_ok(p_phone text) returns boolean language sql immutable set search_path = app, pg_temp as $$
  select coalesce(regexp_replace(regexp_replace(p_phone, '[^0-9]', '', 'g'), '^1(?=[0-9]{10}$)', '') ~ '^[2-9][0-9]{2}[2-9][0-9]{6}$', false)
$$;
-- Two names belong to the same person when they share a word of two letters or more (case, accents and marks ignored
-- by keeping letters only). Lenient on purpose: "Sam K. Lee" and "LEE SAM" match; "Sam Lee" and "Ana Diaz" do not.
create function app.dc_same_name(p_a text, p_b text) returns boolean language sql immutable set search_path = app, pg_temp as $$
  select exists (
    select 1 from regexp_split_to_table(lower(regexp_replace(coalesce(p_a, ''), '[^[:alpha:] ]', ' ', 'g')), '\s+') a
     where char_length(a) >= 2
       and a in (select b from regexp_split_to_table(lower(regexp_replace(coalesce(p_b, ''), '[^[:alpha:] ]', ' ', 'g')), '\s+') b))
$$;

-- Every open issue on one record. An answered warning stays closed until its time runs out or the value changes.
create function app.data_issues_of(p_subject text, p_id uuid) returns jsonb language plpgsql stable security definer set search_path = app, pg_temp as $$
declare k app.data_check; v jsonb; out jsonb := '[]'::jsonb; a app.data_check_answer;
begin
  if p_id is null then return out; end if;
  for k in select * from app.data_check where subject = p_subject and active order by sort, key loop
    continue when to_regprocedure(format('app.%I(uuid)', 'dc_' || k.key)) is null;   -- a row with no function: app.data_check_unwired()
    execute format('select app.%I($1)', 'dc_' || k.key) into v using p_id;
    continue when v is null;
    a := null;
    select * into a from app.data_check_answer where key = k.key and subject_id = p_id;
    continue when a.key is not null and k.severity = 'warning' and a.fingerprint = v ->> 'fingerprint' and (a.answer = 'correct' or a.until > now());
    out := out || jsonb_build_object('key', k.key, 'severity', k.severity, 'label', k.label, 'message', v ->> 'message', 'fix', v ->> 'fix', 'fingerprint', v ->> 'fingerprint');
  end loop;
  return out;
end $$;

-- Registry rows with no app.dc_<key>(uuid) function: skipped by the pop-up, so a business's DB test asserts none.
create function app.data_check_unwired() returns setof text language sql stable security definer set search_path = app, pg_temp as $$
  select k.key from app.data_check k where to_regprocedure(format('app.%I(uuid)', 'dc_' || k.key)) is null order by k.key
$$;

-- Answer a warning: later (for p_later_hours) or correct (with the reason, until the value changes). p_staff is null when
-- the person answers in their own portal (only "later" is theirs).
create function app.data_check_answer_do(p_key text, p_subject uuid, p_answer text, p_reason text, p_staff uuid, p_later_hours integer default 24)
returns void language plpgsql security definer set search_path = app, pg_temp as $$
declare k app.data_check; v jsonb;
begin
  select * into k from app.data_check where key = p_key and active;
  if k.key is null then raise exception 'That check was not found.' using errcode = 'P0001'; end if;
  if k.severity = 'blocking' then raise exception 'This one cannot be put off: it has to be fixed.' using errcode = 'P0001'; end if;
  if p_answer is null or p_answer not in ('later', 'correct') then raise exception 'Choose Remind me later or It is correct.' using errcode = 'P0001'; end if;
  if p_answer = 'correct' and p_staff is null then raise exception 'Only staff can confirm a detail is correct.' using errcode = 'P0001'; end if;
  if p_answer = 'correct' and char_length(btrim(coalesce(p_reason, ''))) < 5 then raise exception 'Say why it is correct, in a few words.' using errcode = 'P0001'; end if;
  if to_regprocedure(format('app.%I(uuid)', 'dc_' || k.key)) is null then return; end if;
  execute format('select app.%I($1)', 'dc_' || k.key) into v using p_subject;
  if v is null then return; end if;
  insert into app.data_check_answer (key, subject_id, answer, reason, fingerprint, until, by_staff)
  values (k.key, p_subject, p_answer, nullif(left(btrim(coalesce(p_reason, '')), 300), ''), v ->> 'fingerprint',
          case when p_answer = 'later' then now() + make_interval(hours => greatest(coalesce(p_later_hours, 24), 1)) end, p_staff)
  on conflict (key, subject_id) do update set answer = excluded.answer, reason = excluded.reason, fingerprint = excluded.fingerprint,
    until = excluded.until, by_staff = excluded.by_staff, created_at = now();
end $$;

-- Before staff email a person what to fix: refuses a second reminder inside 20 hours, reopens every "later" answer on
-- the record (the reminder is the moment to look again) and returns the open issues (the business sends its email).
create function app.data_check_reminder_ok(p_subject text, p_id uuid, p_staff uuid) returns jsonb language plpgsql security definer set search_path = app, pg_temp as $$
declare v jsonb; last timestamptz;
begin
  select sent_at into last from app.data_check_reminder where subject = p_subject and subject_id = p_id;
  if last > now() - interval '20 hours' then raise exception 'A reminder went out in the last day. Try again tomorrow.' using errcode = 'P0001'; end if;
  delete from app.data_check_answer a using app.data_check k where a.key = k.key and k.subject = p_subject and a.subject_id = p_id and a.answer = 'later';
  v := app.data_issues_of(p_subject, p_id);
  if jsonb_array_length(v) = 0 then raise exception 'Nothing is open on this record.' using errcode = 'P0001'; end if;
  insert into app.data_check_reminder (subject, subject_id, sent_at, by_staff) values (p_subject, p_id, now(), p_staff)
  on conflict (subject, subject_id) do update set sent_at = excluded.sent_at, by_staff = excluded.by_staff;
  return v;
end $$;

do $$ declare f text; begin
  foreach f in array array['app.dc_issue(text, text, text)', 'app.dc_postal_province(text)', 'app.dc_phone_ok(text)', 'app.dc_same_name(text, text)',
                           'app.data_issues_of(text, uuid)', 'app.data_check_unwired()', 'app.data_check_answer_do(text, uuid, text, text, uuid, integer)', 'app.data_check_reminder_ok(text, uuid, uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('revoke all on function %s from service_role', f);
  end loop;
end $$;

-- ------------------------------------------------------------------------------------------------ PiggyBank's checks
-- The kit's functions stay off the server role: a later app._grant_server() skips dc_ and data_ names.
select pg_temp.patch_fn('app._grant_server()'::regprocedure, $o$'^(ledger_(?!sweep)|d_|journal_)'$o$, $n$'^(ledger_(?!sweep)|d_|journal_|dc_|data_)'$n$);

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('data_check_later_hours', '24', 'Hours a "Remind me later" answer on a data check holds', 'general', 'number', false);

insert into app.data_check (key, subject, severity, label, sort) values
  ('cardholder_terms',    'cardholder', 'blocking', 'Current cardholder terms accepted', 10),
  ('cardholder_shipping', 'cardholder', 'blocking', 'Shipping address for an ordered physical card', 20),
  ('cardholder_pin',      'cardholder', 'warning',  'PIN set for a cardholder with a card', 30),
  ('cardholder_email',    'cardholder', 'warning',  'Email for receipts and account recovery', 40),
  ('business_tax_region', 'business',   'warning',  'Tax region of a partner business', 10),
  ('business_origins',    'business',   'warning',  'Websites allowed to show the partner widget', 20);

create function app.dc_cardholder_terms(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('The current cardholder terms (version ' || app._setting_text('terms_version', '1') || ') are not accepted yet.',
    'Open your account and accept the terms. Until then the account is read only.', coalesce(c.terms_accepted, ''))
    from pb.cardholder c where c.id = p and c.status = 'active' and c.terms_accepted is distinct from app._setting_text('terms_version', '1')
$$;
create function app.dc_cardholder_shipping(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('A physical card (' || app._card_label(k) || ') is ordered, but no shipping address has been sent.',
    'Open Cards, then Physical card, and send the address. It is sealed as soon as you send it.', s.id::text)
    from pb.card_shipment s join pb.card k on k.id = s.card_id join pb.cardholder c on c.id = k.cardholder_id
   where k.cardholder_id = p and c.status = 'active' and s.status = 'ordered' and s.address_enc is null
   order by s.created_at limit 1
$$;
create function app.dc_cardholder_pin(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('No PIN is set, so larger payments, top-up refunds and card details cannot be confirmed.',
    'Set your 6-digit PIN in Security.', 'no pin')
    from pb.cardholder c where c.id = p and c.status = 'active' and c.pin_hash is null
     and exists (select 1 from pb.card k where k.cardholder_id = c.id and k.status in ('active', 'frozen', 'pending_ship', 'shipped'))
$$;
create function app.dc_cardholder_email(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('No email is on the account, so receipts and statements cannot reach you and Telegram is the only way to sign in.',
    'Add an email in Settings.', 'no email')
    from pb.cardholder c where c.id = p and c.status = 'active' and c.email is null
$$;
create function app.dc_business_tax_region(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('No tax region is set for ' || b.name || ', so its concierge invoices show no tax line.',
    'Tell PiggyBank the country, and the province or state, the business charges tax in.', 'no tax region')
    from pb.business b where b.id = p and b.status = 'active' and b.tax_region is null
$$;
create function app.dc_business_origins(p uuid) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select app.dc_issue('No website is allowed to show the ' || b.name || ' concierge widget yet, so it cannot load anywhere.',
    'Send PiggyBank the https address of each site that shows the widget.', 'no origins')
    from pb.business b where b.id = p and b.status = 'active' and cardinality(b.allowed_origins) = 0
$$;

-- The notice a reminder sends: a portal update, push, the bot and email (always: staff asked for it).
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('data_check', false, 'account', 'Please check your details', '{what}: {count} to check. Open your account to see what to fix.', '/account',
   'Please check your details. {what}: {count} to check. Open your PiggyBank account to see what to fix.', true, true, true);

-- ------------------------------------------------------------------------------------------------ the staff door
-- Every open issue, cardholders and partner businesses with at least one, newest first. The cheap conditions pick the
-- rows to check, so the list stays one pass over a few rows.
create function app._data_checks(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  with ch as (
    select c.id, c.email, c.telegram_username, c.created_at, app.data_issues_of('cardholder', c.id) issues
      from pb.cardholder c
     where c.status = 'active' and (c.email is null or c.terms_accepted is distinct from app._setting_text('terms_version', '1') or c.pin_hash is null)
     order by c.created_at desc limit 300),
  bz as (
    select b.id, b.name, b.slug, b.created_at, app.data_issues_of('business', b.id) issues
      from pb.business b where b.status = 'active' and (b.tax_region is null or cardinality(b.allowed_origins) = 0))
  select jsonb_build_object(
    'cardholders', coalesce((select jsonb_agg(jsonb_build_object('id', ch.id, 'name', coalesce(ch.email::text, '@' || ch.telegram_username, 'Telegram cardholder'), 'issues', ch.issues,
        'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'cardholder' and r.subject_id = ch.id)) order by ch.created_at desc)
      from ch where jsonb_array_length(ch.issues) > 0), '[]'),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', bz.id, 'name', bz.name, 'slug', bz.slug, 'issues', bz.issues,
        'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'business' and r.subject_id = bz.id)) order by bz.created_at desc)
      from bz where jsonb_array_length(bz.issues) > 0), '[]'))
$$;
-- A staff answer on a warning: later (for the hours in settings) or correct (with the reason).
create function app._data_check_answer(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.data_check_answer_do(p ->> 'key', (p ->> 'subject_id')::uuid, p ->> 'answer', p ->> 'reason', p_staff, app._setting_num('data_check_later_hours', 24)::int);
  perform app._audit_write('data_check_answer', 'data_check', p ->> 'key', jsonb_build_object('subject_id', p ->> 'subject_id', 'answer', p ->> 'answer'));
  return jsonb_build_object('ok', true);
end $$;
-- Tell the person what to fix: once a day per record. A business's reminder goes to each of its business admins.
create function app._data_check_remind(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = app, pg_temp as $$
declare v_subject text := p ->> 'subject'; v_id uuid := (p ->> 'id')::uuid; v jsonb; v_what text; v_vars jsonb; v_n int := 0; m uuid;
  v_stamp text := to_char(now() at time zone 'UTC', 'YYYYMMDDHH24MI');
begin
  if v_subject is null or v_subject not in ('cardholder', 'business') then raise exception 'Choose a cardholder or a business.' using errcode = 'P0001'; end if;
  if v_subject = 'business' and not exists (select 1 from pb.business_member bm join pb.cardholder c on c.id = bm.cardholder_id where bm.business_id = v_id and c.status = 'active') then
    raise exception 'This business has no business admin to remind. Add one first.' using errcode = 'P0001';
  end if;
  v := app.data_check_reminder_ok(v_subject, v_id, p_staff);
  v_what := case when v_subject = 'cardholder' then 'Your account' else (select b.name from pb.business b where b.id = v_id) end;
  v_vars := jsonb_build_object('what', v_what, 'count', jsonb_array_length(v) || case when jsonb_array_length(v) = 1 then ' detail' else ' details' end,
    'items', (select string_agg((i ->> 'message') || ' ' || (i ->> 'fix'), E'\n') from jsonb_array_elements(v) i));
  if v_subject = 'cardholder' then
    if app._cev(v_id, 'data_check', v_vars, 'dc:cardholder:' || v_id || ':' || v_stamp) then v_n := 1; end if;
  else
    for m in select bm.cardholder_id from pb.business_member bm where bm.business_id = v_id loop
      if app._cev(m, 'data_check', v_vars, 'dc:business:' || v_id || ':' || m || ':' || v_stamp) then v_n := v_n + 1; end if;
    end loop;
  end if;
  perform app._audit_write('data_check_remind', v_subject, v_id::text, jsonb_build_object('issues', jsonb_array_length(v), 'sent', v_n));
  return jsonb_build_object('ok', true, 'sent', v_n);
end $$;
insert into app.door_entry (call, name, fn) values
  ('staff_read', 'data_checks', '_data_checks'), ('staff_do', 'data_check_answer', '_data_check_answer'), ('staff_do', 'data_check_remind', '_data_check_remind');

-- The cardholder's page for staff carries its open issues.
select pg_temp.patch_fn('app._cardholder_get(uuid, jsonb)'::regprocedure, $o$'terms_accepted', c.terms_accepted),$o$,
  $n$'terms_accepted', c.terms_accepted), 'data_checks', app.data_issues_of('cardholder', c.id),$n$);

-- ------------------------------------------------------------------------------------------------ the person's own view
-- The cardholder's own issues and those of each business they run (the pop-up in the account and the business page).
create function app._op_data_checks(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = app, pg_temp as $$
  select jsonb_build_object('mine', app.data_issues_of('cardholder', c.id),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'issues', app.data_issues_of('business', b.id)) order by b.name)
      from pb.business_member bm join pb.business b on b.id = bm.business_id where bm.cardholder_id = c.id and b.status = 'active'), '[]'))
$$;
insert into app.holder_op (op, fn, kind, web, bot, money) values ('data_checks', '_op_data_checks', 'read', true, false, false);
select pg_temp.patch_fn('app.biz_home(uuid)'::regprocedure, $o$jsonb_build_object('id', id, 'slug', slug, 'name', name)$o$,
  $n$jsonb_build_object('id', id, 'slug', slug, 'name', name, 'data_checks', app.data_issues_of('business', id))$n$);

do $$ declare f text; begin
  foreach f in array array['app.dc_cardholder_terms(uuid)', 'app.dc_cardholder_shipping(uuid)', 'app.dc_cardholder_pin(uuid)', 'app.dc_cardholder_email(uuid)',
                           'app.dc_business_tax_region(uuid)', 'app.dc_business_origins(uuid)', 'app._data_checks(uuid, jsonb)', 'app._data_check_answer(uuid, jsonb)',
                           'app._data_check_remind(uuid, jsonb)', 'app._op_data_checks(pb.cardholder, jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end $$;
select app._lock_tables();

update app.schema_marker set version = 56, applied_at = now();
