-- 0014 white label and B2B licensing (R4): each partner business is a licensee with its own brand, its own sending
-- domain, API keys that read only its own offers and orders, and a monthly licence invoice paid through the crypto flow.
-- ported in shape from carmacars 0562 (channel partners), 2304 (API keys, hashed, shown once), 0547 (partner invoices:
-- numbered, issued by a job, paid by link) and 0420 (abuse and risk signals as a staff list). New here: the sender
-- guard (an email of licensee A can only ever carry A's own verified domain; the database refuses anything else), the
-- payment matcher (a transfer on a shared receiving address belongs to the one open quote or licence invoice with that
-- exact amount, and a transfer that matches nothing is recorded once and opens a to-do), and licence amounts made
-- unique in a remainder range concierge quotes never use. No fee, key or domain ships in this file.

-- from the kit's patch-fn.sql.tmpl: stops the migration when the text to change is not found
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

-- ------------------------------------------------------------------------------------------------ licensee brand and billing
alter table pb.business
  add column brand_name text check (length(brand_name) between 2 and 60),
  add column logo_url text check (logo_url ~ '^https://[a-z0-9.-]+(:[0-9]+)?/[^\s"''<>]{1,250}$'),
  add column brand_color text check (brand_color ~ '^#[0-9a-f]{6}$'),
  add column sending_domain citext unique check (sending_domain ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$' and sending_domain not in ('piggybank.cards') and sending_domain !~ '\.piggybank\.cards$'),
  add column sending_verified boolean not null default false,
  add column from_local text not null default 'hello' check (from_local ~ '^[a-z0-9]([a-z0-9._-]{0,38}[a-z0-9])?$'),
  add column white_label boolean not null default false,
  add column licence_fee numeric(20, 2) check (licence_fee >= 0 and licence_fee <= 1000000),
  add column licence_token text check (licence_token ~ '^[A-Z0-9]{2,10}$'),
  add column licence_network text check (licence_network ~ '^[a-z0-9-]{2,20}$'),
  add column billing_email citext check (billing_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$'),
  add constraint business_verified_needs_domain check (not sending_verified or sending_domain is not null),
  add constraint business_licence_route check ((licence_token is null) = (licence_network is null));
-- a new or changed sending domain is unverified until the super admin confirms it in the email provider
create function app._business_domain_reset() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.sending_domain is distinct from old.sending_domain then new.sending_verified := false; end if;
  return new;
end $$;
create trigger business_domain_reset before update of sending_domain on pb.business for each row execute function app._business_domain_reset();

-- ------------------------------------------------------------------------------------------------ API keys
create table pb.api_key (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references pb.business on delete cascade,
  prefix text not null unique check (prefix ~ '^pbk_[a-z0-9]{8}$'), key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  label text not null check (length(label) between 2 and 60), created_at timestamptz not null default now(), created_by uuid references pb.staff,
  last_used_at timestamptz, revoked_at timestamptz
);
create index api_key_business on pb.api_key (business_id);
create index api_key_created_by on pb.api_key (created_by);

-- ------------------------------------------------------------------------------------------------ licence invoices
create sequence pb.licence_invoice_seq;
create table pb.licence_invoice (
  id uuid primary key default gen_random_uuid(), number text not null unique check (number ~ '^LI-[0-9]{6,}$'),
  business_id uuid not null references pb.business, period date not null check (extract(day from period) = 1),
  amount numeric(20, 2) not null check (amount > 0), token text not null, network text not null, address text not null, pay_amount numeric(20, 6) not null,
  status text not null default 'open' check (status in ('open', 'paid', 'void')), issued_at timestamptz not null default now(), due_at timestamptz not null,
  paid_at timestamptz, txid text, unique (business_id, period),
  -- licence amounts end in 0.009001 to 0.009999; concierge quotes end in 0.000001 to 0.009000, so the two never meet
  check (pay_amount - amount between 0.009001 and 0.009999)
);
create unique index licence_invoice_pay on pb.licence_invoice (token, network, pay_amount) where status = 'open';

-- the payment ledger now carries licence payments and transfers that matched nothing
alter table pb.payment alter column request_id drop not null, add column licence_invoice_id uuid references pb.licence_invoice;
create index payment_licence on pb.payment (licence_invoice_id);
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'pb.payment'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%seen%' loop
    execute format('alter table pb.payment drop constraint %I', c.conname);
  end loop;
end $$;
alter table pb.payment add constraint payment_status_check check (status in ('seen', 'confirmed', 'mismatch', 'unmatched')),
  add constraint payment_one_target check (num_nonnulls(request_id, licence_invoice_id) <= 1 and ((status = 'unmatched') = (request_id is null and licence_invoice_id is null)));

-- ------------------------------------------------------------------------------------------------ white-label email
alter table pb.notification_outbox add column business_id uuid references pb.business on delete set null, add column from_address citext, add column from_name text;
create index notification_outbox_business on pb.notification_outbox (business_id);
-- The one sender a licensee may use: its own verified domain, only while white label is on. Null means PiggyBank's own.
create function app._licensee_from(p_business uuid) returns citext language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (from_local || '@' || sending_domain)::citext from pb.business where id = p_business and white_label and sending_verified and sending_domain is not null and status = 'active';
$$;
create function app._outbox_sender_guard() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.from_address is not null and new.from_address is distinct from app._licensee_from(new.business_id) then
    raise exception 'An email may be sent only from its own licensee''s verified domain.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger notification_outbox_sender before insert or update of from_address, business_id on pb.notification_outbox for each row execute function app._outbox_sender_guard();
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $a$category, status, dedupe, unsubscribe_url, send_after)$a$,
  $a$category, status, dedupe, unsubscribe_url, business_id, from_address, from_name, send_after)$a$);
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $a$nullif(p ->> 'unsubscribe_url', ''),$a$,
  $a$nullif(p ->> 'unsubscribe_url', ''), nullif(p ->> 'business_id', '')::uuid, app._licensee_from(nullif(p ->> 'business_id', '')::uuid),
    case when app._licensee_from(nullif(p ->> 'business_id', '')::uuid) is not null then (select coalesce(brand_name, name) from pb.business where id = (p ->> 'business_id')::uuid) end,$a$);
-- at send time the sender is checked again: a domain unverified since the mail was queued goes out from PiggyBank's own
select pg_temp.patch_fn('app.email_due(integer)'::regprocedure, $a$o.category, o.attempts$a$,
  $a$o.category, o.attempts, case when o.from_address = app._licensee_from(o.business_id) then o.from_address end as from_address, o.from_name$a$);
-- the brand an email to a licensee's customer is drawn in (null: PiggyBank's own theme)
create function app.email_brand(p_business uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('name', coalesce(b.brand_name, b.name), 'logo_url', b.logo_url, 'color', b.brand_color)
    from pb.business b where b.id = p_business and app._licensee_from(b.id) is not null;
$$;
-- the emails that belong to a licensee's order now say which licensee
select pg_temp.patch_fn('app.biz_quote(uuid, uuid, numeric, text, text)'::regprocedure, $a$return jsonb_build_object('email'$a$, $a$return jsonb_build_object('business_id', r.business_id, 'email'$a$);
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure, $a$return jsonb_build_object('ok', true,$a$, $a$return jsonb_build_object('business_id', r.business_id, 'ok', true,$a$);
-- a transfer already recorded for a licence invoice or as unmatched is never taken by a request
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure, $a$where txid = p_txid and request_id <> r.id$a$, $a$where txid = p_txid and request_id is distinct from r.id$a$);
select pg_temp.patch_fn('app.review_asks_due()'::regprocedure, $a$for r in select q.id, c.email, o.title from$a$, $a$for r in select q.id, q.business_id, c.email, o.title from$a$);
select pg_temp.patch_fn('app.review_asks_due()'::regprocedure, $a$'dedupe', 'remind:review:' || r.id)$a$, $a$'dedupe', 'remind:review:' || r.id, 'business_id', r.business_id)$a$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $a$for r in select q.id, c.email, o.title, greatest(1,$a$, $a$for r in select q.id, q.business_id, c.email, o.title, greatest(1,$a$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $a$'dedupe', 'remind:quote:' || r.id)$a$, $a$'dedupe', 'remind:quote:' || r.id, 'business_id', r.business_id)$a$);

insert into app.audit_tables values ('api_key'), ('licence_invoice');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('licence_day', '1', 'Day of the month licence invoices are issued (1 to 28)', 'licensing', 'number', false),
  ('licence_due_days', '14', 'Days a licensee has to pay a licence invoice', 'licensing', 'number', false),
  ('api_hourly_max', '600', 'Licensee API calls allowed per key per hour', 'licensing', 'number', false),
  ('risk_flag_score', '3', 'Score at which a cardholder shows on the risk list', 'licensing', 'number', false);

-- ------------------------------------------------------------------------------------------------ admin: licensees
create function app._licensees(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'status', b.status, 'brand_name', b.brand_name, 'logo_url', b.logo_url,
        'brand_color', b.brand_color, 'sending_domain', b.sending_domain, 'sending_verified', b.sending_verified, 'from_local', b.from_local, 'white_label', b.white_label,
        'licence_fee', b.licence_fee, 'licence_token', b.licence_token, 'licence_network', b.licence_network, 'billing_email', b.billing_email,
        'keys', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'prefix', k.prefix, 'label', k.label, 'created_at', k.created_at, 'last_used_at', k.last_used_at, 'revoked_at', k.revoked_at) order by k.created_at desc), '[]')
                   from pb.api_key k where k.business_id = b.id)) order by b.name) from pb.business b), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'business', (select name from pb.business where id = i.business_id), 'period', i.period, 'amount', i.amount,
        'pay_amount', i.pay_amount, 'token', i.token, 'network', i.network, 'status', i.status, 'issued_at', i.issued_at, 'due_at', i.due_at, 'paid_at', i.paid_at, 'txid', i.txid) order by i.issued_at desc)
       from (select * from pb.licence_invoice order by issued_at desc limit 200) i), '[]'),
    'routes', coalesce((select jsonb_agg(token || '/' || network order by token, network) from pb.pay_address), '[]'));
$$;
create function app._licensee_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_route text[] := case when coalesce(p ->> 'licence_route', '') like '%/%' then string_to_array(p ->> 'licence_route', '/') end;
begin
  if not app._copy_ok(p ->> 'brand_name') then raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023'; end if;
  update pb.business set
    brand_name = nullif(trim(p ->> 'brand_name'), ''), logo_url = nullif(trim(p ->> 'logo_url'), ''), brand_color = nullif(lower(trim(p ->> 'brand_color')), ''),
    sending_domain = nullif(lower(trim(p ->> 'sending_domain')), '')::citext, from_local = coalesce(nullif(lower(trim(p ->> 'from_local')), ''), 'hello'),
    white_label = coalesce((p ->> 'white_label')::boolean, false), licence_fee = nullif(p ->> 'licence_fee', '')::numeric,
    licence_token = upper(v_route[1]), licence_network = lower(v_route[2]), billing_email = nullif(lower(trim(p ->> 'billing_email')), '')::citext
   where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such business.' using errcode = 'P0002'; end if;
  perform app._bump('concierge');
  return jsonb_build_object('ok', true);
end $$;
-- Only the super admin confirms a sending domain, after the email provider shows it verified (DKIM at the licensee's DNS).
create function app._licensee_domain_verify(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.business set sending_verified = coalesce((p ->> 'verified')::boolean, false) where id = (p ->> 'id')::uuid and sending_domain is not null;
  if not found then raise exception 'Set a sending domain first.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
-- The server makes the key and shows it once; only its hash is kept. Five live keys per licensee at most.
create function app._api_key_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if (select count(*) from pb.api_key where business_id = (p ->> 'business_id')::uuid and revoked_at is null) >= 5 then
    raise exception 'This licensee already has five live keys. Revoke one first.' using errcode = '22023';
  end if;
  insert into pb.api_key (business_id, prefix, key_hash, label, created_by) values ((p ->> 'business_id')::uuid, p ->> 'prefix', p ->> 'key_hash', trim(p ->> 'label'), p_staff) returning id into v;
  return jsonb_build_object('id', v);
end $$;
create function app._api_key_revoke(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.api_key set revoked_at = now() where id = (p ->> 'id')::uuid and revoked_at is null;
  if not found then raise exception 'That key is already revoked.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._licence_invoice_void(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.licence_invoice set status = 'void' where id = (p ->> 'id')::uuid and status = 'open';
  if not found then raise exception 'Only an open invoice can be voided.' using errcode = '22023'; end if;
  perform app._todo_close('licoverdue:' || (p ->> 'id'));
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------------------------------------------ the licensee API
-- A call with a key: the hash finds one live key of an active licensee; the answer holds that licensee's rows only.
-- A wrong key and a key over its hourly ceiling get null (the route answers 401 or 429 without saying which).
create function app.api_read(p_key_hash text, p_what text, p_ip_key text, p_since timestamptz default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.api_key; b pb.business;
begin
  if not app._rate('apiip:' || coalesce(p_ip_key, '-'), 1200, interval '1 hour') then return jsonb_build_object('error', 'rate'); end if;
  select x.* into k from pb.api_key x join pb.business y on y.id = x.business_id where x.key_hash = p_key_hash and x.revoked_at is null and y.status = 'active';
  if not found then return null; end if;
  if not app._rate('apikey:' || k.id, app._setting_num('api_hourly_max', 600)::int, interval '1 hour') then return jsonb_build_object('error', 'rate'); end if;
  update pb.api_key set last_used_at = now() where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  select * into b from pb.business where id = k.business_id;
  if p_what = 'offers' then
    return jsonb_build_object('business', b.slug, 'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'summary', o.summary, 'active', o.active, 'created_at', o.created_at) order by o.created_at desc)
      from pb.offer o where o.business_id = b.id and (p_since is null or o.created_at >= p_since)), '[]'));
  elsif p_what = 'orders' then
    return jsonb_build_object('business', b.slug, 'orders', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'offer_id', r.offer_id, 'status', r.status, 'created_at', r.created_at,
        'price', r.price, 'discount', r.discount, 'tax_amount', r.tax_amount, 'total', r.amount, 'token', r.token, 'network', r.network, 'paid_at', r.paid_at,
        'invoice', (select number from pb.invoice i where i.request_id = r.id), 'buyer', (select regexp_replace(email::text, '^(.).*(@.*)$', '\1***\2') from pb.cardholder where id = r.cardholder_id)) order by r.created_at desc)
      from (select * from pb.concierge_request where business_id = b.id and (p_since is null or created_at >= p_since) order by created_at desc limit 500) r), '[]'));
  elsif p_what = 'licence' then
    return jsonb_build_object('business', b.slug, 'invoices', coalesce((select jsonb_agg(jsonb_build_object('number', i.number, 'period', i.period, 'amount', i.amount, 'pay_amount', i.pay_amount, 'token', i.token,
        'network', i.network, 'status', i.status, 'due_at', i.due_at, 'paid_at', i.paid_at) order by i.period desc) from pb.licence_invoice i where i.business_id = b.id), '[]'));
  end if;
  return jsonb_build_object('error', 'unknown');
end $$;

-- ------------------------------------------------------------------------------------------------ licence invoices: issue, pay, see
-- The monthly job: one invoice per licensee with a fee, from the licence_day on, each once a month. The amount to pay
-- gets a remainder in the licence range so the transfer matches only this invoice. The emails it returns go to the
-- licensee's admins and billing address, in PiggyBank's own brand (PiggyBank bills the licensee).
create function app.job_licence_invoices() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_period date := date_trunc('month', now() at time zone 'UTC')::date; b record; a pb.pay_address; v_id uuid; v_pay numeric(20, 6); i int; v_out jsonb := '[]'; v_num text; e text; r record;
begin
  for r in select id from pb.licence_invoice where status = 'open' and due_at < now() loop
    perform app._todo('A licence invoice is overdue', '/admin/licensees', 'licensing', 'licoverdue:' || r.id);
  end loop;
  if extract(day from now() at time zone 'UTC') < least(greatest(app._setting_num('licence_day', 1), 1), 28) then return v_out; end if;
  for b in select * from pb.business x where x.status = 'active' and x.licence_fee > 0 and x.licence_token is not null
              and not exists (select 1 from pb.licence_invoice i where i.business_id = x.id and i.period = v_period) loop
    select * into a from pb.pay_address where token = b.licence_token and network = b.licence_network;
    if not found then perform app._todo('Set a receiving address for licence fees', '/admin/concierge', 'licensing', 'licroute:' || b.licence_token || '/' || b.licence_network); continue; end if;
    i := 0;
    loop
      i := i + 1;
      v_pay := round(b.licence_fee, 2) + (9001 + floor(random() * 999)::int) / 1000000.0;
      begin
        v_num := 'LI-' || to_char(nextval('pb.licence_invoice_seq'), 'FM000000');
        insert into pb.licence_invoice (number, business_id, period, amount, token, network, address, pay_amount, due_at)
        values (v_num, b.id, v_period, round(b.licence_fee, 2), a.token, a.network, a.address, v_pay, now() + make_interval(days => app._setting_num('licence_due_days', 14)::int)) returning id into v_id;
        exit;
      exception when unique_violation then if i > 20 then raise; end if;
      end;
    end loop;
    perform app._log('licence_invoice', 'A licence invoice was issued', '/admin/licensees');
    for e in select distinct x from (select c.email::text as x from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id where m.business_id = b.id and c.status = 'active'
                                     union select b.billing_email::text where b.billing_email is not null) y loop
      v_out := v_out || jsonb_build_object('code', 'licence_invoice', 'to', e, 'dedupe', 'licence:' || v_id || ':' || e,
        'vars', jsonb_build_object('number', v_num, 'business', b.name, 'period', trim(to_char(v_period, 'Month YYYY')), 'amount', v_pay || ' ' || a.token, 'network', a.network));
    end loop;
  end loop;
  perform app._bump('licensing');
  return v_out;
end $$;
-- A transfer that matched a licence invoice. Paid at the confirmations setting, like a concierge order.
create function app._licence_seen(p_invoice uuid, p_txid text, p_amount numeric, p_confirmations int) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.licence_invoice; v_status text; v_paid boolean := false;
begin
  select * into l from pb.licence_invoice where id = p_invoice for update;
  if not found or l.status = 'void' then return jsonb_build_object('ok', false, 'kind', 'licence'); end if;
  v_status := case when round(p_amount, 6) <> l.pay_amount then 'mismatch' when p_confirmations >= app._setting_num('pay_confirmations', 3)::int then 'confirmed' else 'seen' end;
  insert into pb.payment (licence_invoice_id, network, token, txid, amount, confirmations, status) values (l.id, l.network, l.token, p_txid, round(p_amount, 6), greatest(p_confirmations, 0), v_status)
  on conflict (txid) do update set confirmations = greatest(pb.payment.confirmations, excluded.confirmations), status = excluded.status;
  if v_status = 'mismatch' then
    perform app._todo('A licence payment has the wrong amount', '/admin/licensees', 'licensing', 'paymismatch:' || p_txid);
  elsif v_status = 'confirmed' and l.status = 'open' then
    update pb.licence_invoice set status = 'paid', paid_at = now(), txid = p_txid where id = l.id;
    perform app._todo_close('licoverdue:' || l.id);
    perform app._log('licence_paid', 'A licence invoice was paid', '/admin/licensees');
    v_paid := true;
  end if;
  perform app._bump('licensing');
  return jsonb_build_object('ok', true, 'kind', 'licence', 'status', v_status, 'paid_now', v_paid, 'number', l.number,
    'emails', case when v_paid then (select coalesce(jsonb_agg(distinct x), '[]') from (select c.email::text as x from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id
                 where m.business_id = l.business_id and c.status = 'active' union select billing_email::text from pb.business where id = l.business_id and billing_email is not null) y) end);
end $$;
-- The receiving addresses to look at: every route with an open quote or an open licence invoice (quotes past their time
-- expire first).
create function app.pay_routes() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app.pay_watch();
  return coalesce((select jsonb_agg(jsonb_build_object('token', token, 'network', network, 'address', address) order by token, network, address) from (
    select token, network, address from pb.concierge_request where status = 'quoted' union select token, network, address from pb.licence_invoice where status = 'open') x), '[]');
end $$;
-- One transfer seen at a receiving address. A transfer already in the ledger keeps its target; a new one belongs to the
-- open quote, or else the open licence invoice, with exactly its amount on that route; anything else is recorded once
-- as unmatched and opens a to-do for a person (an under- or over-payment, or a payment after its quote closed).
create function app.pay_match(p_token text, p_network text, p_txid text, p_amount numeric, p_confirmations int, p_fiat numeric default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p pb.payment; v uuid; v_amt numeric(20, 6) := round(p_amount, 6);
begin
  if coalesce(length(p_txid), 0) not between 8 and 120 then return jsonb_build_object('ok', false); end if;
  select * into p from pb.payment where txid = p_txid;
  if found then
    if p.request_id is not null then return app.pay_seen(p.request_id, p_txid, p_amount, p_confirmations, p_fiat) || jsonb_build_object('kind', 'request', 'request_id', p.request_id); end if;
    if p.licence_invoice_id is not null then return app._licence_seen(p.licence_invoice_id, p_txid, p_amount, p_confirmations); end if;
    update pb.payment set confirmations = greatest(confirmations, p_confirmations) where id = p.id;
    return jsonb_build_object('ok', true, 'kind', 'unmatched');
  end if;
  select id into v from pb.concierge_request where token = upper(p_token) and network = lower(p_network) and status = 'quoted' and pay_amount = v_amt;
  if found then return app.pay_seen(v, p_txid, p_amount, p_confirmations, p_fiat) || jsonb_build_object('kind', 'request', 'request_id', v); end if;
  select id into v from pb.licence_invoice where token = upper(p_token) and network = lower(p_network) and status = 'open' and pay_amount = v_amt;
  if found then return app._licence_seen(v, p_txid, p_amount, p_confirmations); end if;
  insert into pb.payment (network, token, txid, amount, confirmations, fiat_value, status) values (lower(p_network), upper(p_token), p_txid, v_amt, greatest(p_confirmations, 0), p_fiat, 'unmatched');
  perform app._todo('A payment arrived that matches no open quote or invoice', '/admin/concierge', 'payments', 'payunmatched:' || p_txid);
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'kind', 'unmatched');
end $$;

-- ------------------------------------------------------------------------------------------------ the licensee's own page
create function app.biz_licence(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid);
begin
  return jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'brand_name', brand_name, 'white_label', white_label, 'sending_domain', sending_domain,
        'sending_verified', sending_verified, 'licence_fee', licence_fee, 'licence_token', licence_token, 'licence_network', licence_network) order by name) from pb.business where id = any (v)), '[]'),
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'period', i.period, 'amount', i.amount, 'pay_amount', i.pay_amount, 'token', i.token, 'network', i.network,
        'address', case when i.status = 'open' then i.address end, 'status', i.status, 'due_at', i.due_at, 'paid_at', i.paid_at,
        'confirmations', (select max(p.confirmations) from pb.payment p where p.licence_invoice_id = i.id)) order by i.period desc) from pb.licence_invoice i where i.business_id = any (v)), '[]'),
    'keys', coalesce((select jsonb_agg(jsonb_build_object('prefix', k.prefix, 'label', k.label, 'created_at', k.created_at, 'last_used_at', k.last_used_at, 'revoked_at', k.revoked_at) order by k.created_at desc)
       from pb.api_key k where k.business_id = any (v)), '[]'),
    'test_payments', app._setting_text('payments_mode', 'fake') = 'fake');
end $$;
create function app.biz_licence_fake_pay(p_sid uuid, p_invoice uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); l pb.licence_invoice;
begin
  if app._setting_text('payments_mode', 'fake') <> 'fake' then raise exception 'Test payments are off.' using errcode = '42501'; end if;
  select * into l from pb.licence_invoice where id = p_invoice and business_id = any (v) and status = 'open';
  if not found then raise exception 'Nothing to pay on that invoice.' using errcode = '22023'; end if;
  insert into pb.fake_chain_tx (txid, address, token, network, amount) values ('faketx_' || encode(public.gen_random_bytes(12), 'hex'), l.address, l.token, l.network, l.pay_amount);
  return true;
end $$;

-- ------------------------------------------------------------------------------------------------ risk flags (no KYC)
-- Signals from what people did here, never from identity documents: payments with the wrong amount or that matched
-- nothing after their quote closed, quotes left to expire, cancelled requests, hidden reviews. 90 days.
create function app._risk(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with s as (
    select c.id, c.email, c.status, c.is_test,
      (select count(*) from pb.payment y join pb.concierge_request q on q.id = y.request_id where q.cardholder_id = c.id and y.status = 'mismatch' and y.at > now() - interval '90 days') as mismatched,
      (select count(*) from pb.concierge_request q where q.cardholder_id = c.id and q.status = 'expired' and q.created_at > now() - interval '90 days') as expired,
      (select count(*) from pb.concierge_request q where q.cardholder_id = c.id and q.status = 'cancelled' and q.created_at > now() - interval '90 days') as cancelled,
      (select count(*) from pb.review v where v.cardholder_id = c.id and v.status = 'hidden') as hidden_reviews
    from pb.cardholder c where exists (select 1 from pb.concierge_request q where q.cardholder_id = c.id and q.created_at > now() - interval '90 days'))
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'status', status, 'is_test', is_test, 'mismatched', mismatched, 'expired', expired, 'cancelled', cancelled,
      'hidden_reviews', hidden_reviews, 'score', mismatched * 3 + expired + cancelled + hidden_reviews * 2) order by mismatched * 3 + expired + cancelled + hidden_reviews * 2 desc), '[]')
    from s where mismatched * 3 + expired + cancelled + hidden_reviews * 2 >= app._setting_num('risk_flag_score', 3);
$$;

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'licensees', '_licensees'), ('admin_do', 'licensee_save', '_licensee_save'), ('super_do', 'licensee_domain_verify', '_licensee_domain_verify'),
  ('admin_do', 'api_key_add', '_api_key_add'), ('admin_do', 'api_key_revoke', '_api_key_revoke'), ('admin_do', 'licence_invoice_void', '_licence_invoice_void'),
  ('staff_read', 'risk', '_risk');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 14, applied_at = now();
