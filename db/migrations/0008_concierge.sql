-- 0008 concierge: licensee businesses and their admins, offers, requests, one quote per request, the crypto payment
-- ledger and the embeddable widget's allowed origins.
-- ported in shape from carmacars 0016 (request to book), 0129 (one offer per request), 0164 (offer expiry), 0177 (pay
-- page), 0260 (dev fake payments), 0502 (partner portal). The crypto flow is new: a quote names a token, a network, a
-- receiving address an Admin typed in, and an amount made unique by a tiny remainder, so an incoming transfer can be
-- matched to one request. No key or seed phrase is ever stored. payments_mode "fake" uses a built-in test chain.

create table pb.business (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'), name text not null check (length(name) between 2 and 80),
  allowed_origins text[] not null default '{}', status text not null default 'active' check (status in ('active', 'paused')), created_at timestamptz not null default now(),
  check (allowed_origins <@ allowed_origins and array_to_string(allowed_origins, ' ') ~ '^(https://[a-z0-9.-]+(:[0-9]+)?( |$))*$')
);
create table pb.business_member (
  business_id uuid not null references pb.business on delete cascade, cardholder_id uuid not null references pb.cardholder on delete cascade,
  added_at timestamptz not null default now(), primary key (business_id, cardholder_id)
);
create index business_member_holder on pb.business_member (cardholder_id);
create table pb.offer (
  id uuid primary key default gen_random_uuid(), business_id uuid not null references pb.business on delete cascade,
  title text not null check (length(title) between 3 and 100), summary text not null check (length(summary) between 10 and 400),
  active boolean not null default true, created_at timestamptz not null default now()
);
create index offer_business on pb.offer (business_id);
create table pb.pay_address (
  token text not null check (token ~ '^[A-Z0-9]{2,10}$'), network text not null check (network ~ '^[a-z0-9-]{2,20}$'),
  address text not null check (length(address) between 20 and 120 and address !~ '\s'), updated_at timestamptz not null default now(), primary key (token, network)
);
create table pb.concierge_request (
  id uuid primary key default gen_random_uuid(), cardholder_id uuid not null references pb.cardholder on delete cascade,
  offer_id uuid not null references pb.offer, business_id uuid not null references pb.business, note text check (length(note) <= 2000),
  status text not null default 'requested' check (status in ('requested', 'quoted', 'paid', 'declined', 'expired', 'cancelled')),
  created_at timestamptz not null default now(), amount numeric(20, 6), token text, network text, address text, pay_amount numeric(20, 6),
  quoted_at timestamptz, expires_at timestamptz, paid_at timestamptz,
  check (status not in ('quoted', 'paid') or (pay_amount > 0 and token is not null and network is not null and address is not null))
);
create index concierge_request_holder on pb.concierge_request (cardholder_id, created_at desc);
create index concierge_request_business on pb.concierge_request (business_id, created_at desc);
create index concierge_request_offer on pb.concierge_request (offer_id);
-- one open quote per exact amount on a route: the amount is the match key
create unique index concierge_request_pay on pb.concierge_request (token, network, pay_amount) where status = 'quoted';
create table pb.payment (
  id bigint generated always as identity primary key, request_id uuid not null references pb.concierge_request, at timestamptz not null default now(),
  network text not null, token text not null, txid text not null unique check (length(txid) between 8 and 120), amount numeric(20, 6) not null,
  confirmations int not null default 0, fiat_value numeric(14, 2), status text not null default 'seen' check (status in ('seen', 'confirmed', 'mismatch'))
);
create index payment_request on pb.payment (request_id);
create table pb.fake_chain_tx (
  txid text primary key, address text not null, token text not null, network text not null, amount numeric(20, 6) not null, confirmations int not null default 0, at timestamptz not null default now()
);
insert into app.audit_tables values ('business'), ('business_member'), ('pay_address'), ('offer');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('concierge_on', 'false', 'Concierge offers open to cardholders', 'concierge', 'switch', true),
  ('payments_mode', '"fake"', 'Crypto payments: fake (test chain) or live', 'concierge', 'text', false),
  ('pay_confirmations', '3', 'Confirmations before an order is paid', 'concierge', 'number', false),
  ('quote_minutes', '60', 'Minutes a quote stays open', 'concierge', 'number', false);

create function app.concierge_state() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('on', app._setting_on('concierge_on'), 'mode', case when app._setting_text('payments_mode', 'fake') = 'live' then 'live' else 'fake' end);
$$;
-- Offers anyone may see (the public list and the widget): active offers of active businesses, only while switched on.
create function app.concierge_offers(p_business text default null) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'business', (select jsonb_build_object('slug', b.slug, 'name', b.name, 'allowed_origins', b.allowed_origins) from pb.business b where b.slug = p_business and b.status = 'active'),
    'offers', case when app._setting_on('concierge_on') then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'summary', o.summary, 'business', b.name, 'business_slug', b.slug) order by o.created_at desc)
      from pb.offer o join pb.business b on b.id = o.business_id where o.active and b.status = 'active' and (p_business is null or b.slug = p_business)), '[]') else '[]'::jsonb end);
$$;
create function app.cg_request(p_sid uuid, p_offer uuid, p_note text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); o pb.offer; v uuid;
begin
  if not app._setting_on('concierge_on') then raise exception 'Concierge is closed right now.' using errcode = '22023'; end if;
  select x.* into o from pb.offer x join pb.business b on b.id = x.business_id where x.id = p_offer and x.active and b.status = 'active';
  if not found then raise exception 'That offer is not available.' using errcode = '22023'; end if;
  if not app._rate('cgreq:' || c.id, 10, interval '1 day') then raise exception 'Too many requests today.' using errcode = '22023'; end if;
  if exists (select 1 from pb.concierge_request where cardholder_id = c.id and offer_id = o.id and status in ('requested', 'quoted')) then
    raise exception 'You already have an open request for this offer.' using errcode = '22023';
  end if;
  insert into pb.concierge_request (cardholder_id, offer_id, business_id, note) values (c.id, o.id, o.business_id, nullif(left(trim(p_note), 2000), '')) returning id into v;
  perform app._bump('concierge');
  return v;
end $$;
create function app._cg_json(r pb.concierge_request, p_mine boolean) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', r.id, 'status', r.status, 'created_at', r.created_at, 'note', r.note, 'offer', (select title from pb.offer where id = r.offer_id),
    'business', (select name from pb.business where id = r.business_id), 'amount', r.amount, 'token', r.token, 'network', r.network, 'pay_amount', r.pay_amount,
    'address', case when r.status = 'quoted' then r.address end, 'expires_at', r.expires_at, 'paid_at', r.paid_at,
    'confirmations', (select max(p.confirmations) from pb.payment p where p.request_id = r.id),
    'who', case when p_mine then null else (select regexp_replace(email::text, '^(.).*(@.*)$', '\1***\2') from pb.cardholder where id = r.cardholder_id) end);
$$;
create function app.cg_my(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return coalesce((select jsonb_agg(app._cg_json(r, true) order by r.created_at desc) from pb.concierge_request r where r.cardholder_id = c.id), '[]');
end $$;
create function app.cg_cancel(p_sid uuid, p_request uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  update pb.concierge_request set status = 'cancelled' where id = p_request and cardholder_id = c.id and status in ('requested', 'quoted');
  return found;
end $$;
-- Business admins: an account that is a member of a business. Every read and write is fenced to their own businesses.
create function app._biz_of(p_sid uuid) returns uuid[] language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return coalesce((select array_agg(m.business_id) from pb.business_member m join pb.business b on b.id = m.business_id where m.cardholder_id = c.id and b.status = 'active'), '{}');
end $$;
create function app.biz_home(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid);
begin
  return jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'name', name) order by name) from pb.business where id = any (v)), '[]'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'business_id', business_id, 'title', title, 'summary', summary, 'active', active) order by created_at desc) from pb.offer where business_id = any (v)), '[]'),
    'requests', coalesce((select jsonb_agg(app._cg_json(r, false) order by r.created_at desc) from pb.concierge_request r where r.business_id = any (v)), '[]'),
    'routes', coalesce((select jsonb_agg(token || '/' || network order by token, network) from pb.pay_address), '[]'));
end $$;
create function app.biz_offer_save(p_sid uuid, p jsonb) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v_id is null then
    if not ((p ->> 'business_id')::uuid = any (v)) then raise exception 'That is not your business.' using errcode = '42501'; end if;
    insert into pb.offer (business_id, title, summary) values ((p ->> 'business_id')::uuid, trim(p ->> 'title'), trim(p ->> 'summary')) returning id into v_id;
  else
    update pb.offer set title = coalesce(nullif(trim(p ->> 'title'), ''), title), summary = coalesce(nullif(trim(p ->> 'summary'), ''), summary), active = coalesce((p ->> 'active')::boolean, active)
     where id = v_id and business_id = any (v);
    if not found then raise exception 'That is not your offer.' using errcode = '42501'; end if;
  end if;
  return v_id;
end $$;
-- One quote per request. The amount to pay is the price plus a remainder of a few millionths that no other open quote
-- on the same route has, so the transfer that arrives can only belong to this request.
create function app.biz_quote(p_sid uuid, p_request uuid, p_amount numeric, p_token text, p_network text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); r pb.concierge_request; a pb.pay_address; v_pay numeric(20, 6); i int := 0;
begin
  select * into r from pb.concierge_request where id = p_request and business_id = any (v) for update;
  if not found then raise exception 'That request is not yours.' using errcode = '42501'; end if;
  if r.status <> 'requested' then raise exception 'This request already has an answer.' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  select * into a from pb.pay_address where token = upper(p_token) and network = lower(p_network);
  if not found then raise exception 'No receiving address is set for that token and network.' using errcode = '22023'; end if;
  loop
    i := i + 1;
    v_pay := round(p_amount, 2) + (floor(random() * 9000)::int + 1) / 1000000.0;
    begin
      update pb.concierge_request set status = 'quoted', amount = round(p_amount, 2), token = a.token, network = a.network, address = a.address, pay_amount = v_pay,
             quoted_at = now(), expires_at = now() + make_interval(mins => app._setting_num('quote_minutes', 60)::int) where id = r.id;
      exit;
    exception when unique_violation then if i > 20 then raise exception 'Could not make a unique amount. Try again.' using errcode = '22023'; end if;
    end;
  end loop;
  perform app._bump('concierge');
  return jsonb_build_object('email', (select email from pb.cardholder where id = r.cardholder_id), 'pay_amount', v_pay, 'token', a.token, 'network', a.network,
    'offer', (select title from pb.offer where id = r.offer_id));
end $$;
create function app.biz_decline(p_sid uuid, p_request uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid);
begin
  update pb.concierge_request set status = 'declined' where id = p_request and business_id = any (v) and status = 'requested';
  return found;
end $$;
-- The watcher (tick): open quotes to look for on chain; quotes past their time expire first.
create function app.pay_watch() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.concierge_request set status = 'expired' where status = 'quoted' and expires_at < now()
     and not exists (select 1 from pb.payment p where p.request_id = pb.concierge_request.id);
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'address', address, 'token', token, 'network', network, 'pay_amount', pay_amount)) from pb.concierge_request where status = 'quoted'), '[]');
end $$;
-- A transfer the explorer found for a quote's address. Idempotent by transaction id. The exact amount at the set
-- confirmations marks the order paid; any other amount is recorded as a mismatch and opens a to-do for a person.
create function app.pay_seen(p_request uuid, p_txid text, p_amount numeric, p_confirmations int, p_fiat numeric default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v_need int := app._setting_num('pay_confirmations', 3)::int; v_status text; v_paid boolean := false;
begin
  select * into r from pb.concierge_request where id = p_request for update;
  if not found or r.status not in ('quoted', 'paid') then return jsonb_build_object('ok', false); end if;
  if exists (select 1 from pb.payment where txid = p_txid and request_id <> r.id) then return jsonb_build_object('ok', false); end if;
  v_status := case when round(p_amount, 6) <> r.pay_amount then 'mismatch' when p_confirmations >= v_need then 'confirmed' else 'seen' end;
  insert into pb.payment (request_id, network, token, txid, amount, confirmations, fiat_value, status) values (r.id, r.network, r.token, p_txid, round(p_amount, 6), greatest(p_confirmations, 0), p_fiat, v_status)
  on conflict (txid) do update set confirmations = greatest(pb.payment.confirmations, excluded.confirmations), status = excluded.status;
  if v_status = 'mismatch' then
    perform app._todo('A concierge payment has the wrong amount', '/admin/concierge', 'payments', 'paymismatch:' || p_txid);
  elsif v_status = 'confirmed' and r.status = 'quoted' then
    update pb.concierge_request set status = 'paid', paid_at = now() where id = r.id;
    perform app._log('concierge_paid', 'A concierge order was paid', '/admin/concierge');
    v_paid := true;
  end if;
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'status', v_status, 'paid_now', v_paid, 'email', case when v_paid then (select email from pb.cardholder where id = r.cardholder_id) end,
    'offer', (select title from pb.offer where id = r.offer_id));
end $$;
-- The test chain (payments_mode fake only): a cardholder's "simulate payment" writes a transfer; each look by the
-- fake explorer adds one confirmation. In live mode both refuse.
create function app.fake_pay(p_sid uuid, p_request uuid, p_amount numeric default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); r pb.concierge_request;
begin
  if app._setting_text('payments_mode', 'fake') <> 'fake' then raise exception 'Test payments are off.' using errcode = '42501'; end if;
  select * into r from pb.concierge_request where id = p_request and cardholder_id = c.id and status = 'quoted';
  if not found then raise exception 'Nothing to pay on that request.' using errcode = '22023'; end if;
  insert into pb.fake_chain_tx (txid, address, token, network, amount) values ('faketx_' || encode(public.gen_random_bytes(12), 'hex'), r.address, r.token, r.network, coalesce(p_amount, r.pay_amount));
  return true;
end $$;
create function app.fake_chain_find(p_address text, p_token text, p_network text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._setting_text('payments_mode', 'fake') <> 'fake' then return '[]'::jsonb; end if;
  update pb.fake_chain_tx set confirmations = confirmations + 1 where address = p_address and token = p_token and network = p_network;
  return coalesce((select jsonb_agg(jsonb_build_object('txid', txid, 'amount', amount, 'confirmations', confirmations)) from pb.fake_chain_tx where address = p_address and token = p_token and network = p_network), '[]');
end $$;

create function app._concierge_admin(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'slug', b.slug, 'name', b.name, 'status', b.status, 'allowed_origins', b.allowed_origins,
        'members', (select coalesce(jsonb_agg(c.email order by c.email), '[]') from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id where m.business_id = b.id),
        'offers', (select count(*) from pb.offer o where o.business_id = b.id and o.active)) order by b.name) from pb.business b), '[]'),
    'addresses', coalesce((select jsonb_agg(jsonb_build_object('token', token, 'network', network, 'address', address, 'updated_at', updated_at) order by token, network) from pb.pay_address), '[]'),
    'requests', coalesce((select jsonb_agg(app._cg_json(r, false) order by r.created_at desc) from (select * from pb.concierge_request order by created_at desc limit 200) r), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'at', p.at, 'token', p.token, 'network', p.network, 'txid', p.txid, 'amount', p.amount, 'confirmations', p.confirmations, 'status', p.status, 'fiat_value', p.fiat_value) order by p.id desc) from (select * from pb.payment order by id desc limit 200) p), '[]'));
$$;
create function app._business_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_origins text[] := array(select lower(trim(x)) from regexp_split_to_table(coalesce(p ->> 'origins', ''), '[\s,]+') x where trim(x) <> '');
begin
  if exists (select 1 from unnest(v_origins) o where o !~ '^https://[a-z0-9.-]+(:[0-9]+)?$') then raise exception 'Each allowed origin must look like https://example.com' using errcode = '22023'; end if;
  if v_id is null then insert into pb.business (slug, name, allowed_origins) values (lower(trim(p ->> 'slug')), trim(p ->> 'name'), v_origins) returning id into v_id;
  else update pb.business set name = coalesce(nullif(trim(p ->> 'name'), ''), name), allowed_origins = v_origins, status = coalesce(nullif(p ->> 'status', ''), status) where id = v_id; end if;
  return jsonb_build_object('id', v_id);
end $$;
create function app._business_member_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_email citext := lower(trim(p ->> 'email'))::citext; v_c uuid;
begin
  insert into pb.cardholder (email, is_test) values (v_email, v_email like '%@example.test') on conflict (email) do nothing;
  select id into v_c from pb.cardholder where email = v_email;
  if coalesce((p ->> 'remove')::boolean, false) then delete from pb.business_member where business_id = (p ->> 'business_id')::uuid and cardholder_id = v_c;
  else insert into pb.business_member (business_id, cardholder_id) values ((p ->> 'business_id')::uuid, v_c) on conflict do nothing; end if;
  return jsonb_build_object('ok', true);
end $$;
-- Receiving addresses are typed by a super admin, never generated here. The app never holds a key.
create function app._pay_address_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(trim(p ->> 'address'), '') = '' then delete from pb.pay_address where token = upper(p ->> 'token') and network = lower(p ->> 'network');
  else insert into pb.pay_address (token, network, address) values (upper(trim(p ->> 'token')), lower(trim(p ->> 'network')), trim(p ->> 'address'))
       on conflict (token, network) do update set address = excluded.address, updated_at = now(); end if;
  return jsonb_build_object('ok', true);
end $$;

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'concierge', '_concierge_admin'), ('admin_do', 'business_save', '_business_save'), ('admin_do', 'business_member_add', '_business_member_add'),
  ('super_do', 'pay_address_set', '_pay_address_set');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 8, applied_at = now();
