-- 0011 the money side of concierge: tax rules, promo codes, customer invoices, referral partners and reviews.
-- ported in shape from carmacars 0112 and 0175 (tax rules, tax included in the price or added), 0161 (promo codes with
-- an expiry and a use count), 0067 and 1108 (customer invoices, numbered, issued when paid), 0164 and 0543 (referral
-- partners: a link, attribution, commission ledger, a key link to a read-only partner page), 0146 and 2002 (reviews
-- from real customers only, moderated, never written by the business). What differs here: amounts are in the token of
-- the quote, a review can only exist for a paid order of the person writing it (a trigger refuses anything else, so a
-- review can never be seeded), and no rate of any kind ships in this file: tax rules, promo codes and partner rates
-- are rows an Admin enters.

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

-- ------------------------------------------------------------------------------------------------ tables
create table pb.tax_rule (
  region text primary key check (region ~ '^[A-Z]{2}(-[A-Z0-9]{1,3})?$'), label text not null check (length(label) between 2 and 40),
  rate_pct numeric(6, 3) not null check (rate_pct >= 0 and rate_pct <= 50), included boolean not null default false,
  active boolean not null default true, updated_at timestamptz not null default now()
);
alter table pb.business add column tax_region text check (tax_region ~ '^[A-Z]{2}(-[A-Z0-9]{1,3})?$');
create table pb.promo_code (
  code text primary key check (code ~ '^[A-Z0-9]{4,20}$'), business_id uuid references pb.business on delete cascade,
  pct numeric(5, 2) not null check (pct > 0 and pct <= 90), max_uses int check (max_uses > 0), used int not null default 0,
  starts_at timestamptz not null default now(), expires_at timestamptz, active boolean not null default true, created_at timestamptz not null default now()
);
create index promo_code_business on pb.promo_code (business_id);
alter table pb.concierge_request add column promo_code text references pb.promo_code, add column price numeric(20, 6), add column discount numeric(20, 6) not null default 0,
  add column tax_label text, add column tax_rate numeric(6, 3), add column tax_amount numeric(20, 6) not null default 0, add column tax_included boolean not null default false;
create index concierge_request_promo on pb.concierge_request (promo_code);
create sequence pb.invoice_seq;
create table pb.invoice (
  id uuid primary key default gen_random_uuid(), number text not null unique check (number ~ '^PB-[0-9]{6,}$'),
  request_id uuid not null unique references pb.concierge_request, cardholder_id uuid not null references pb.cardholder on delete cascade, business_id uuid not null references pb.business,
  issued_at timestamptz not null default now(), seller text not null, legal_entity text, buyer_email citext not null, description text not null,
  price numeric(20, 6) not null, discount numeric(20, 6) not null default 0, promo_code text, tax_label text, tax_rate numeric(6, 3), tax_amount numeric(20, 6) not null default 0,
  tax_included boolean not null default false, total numeric(20, 6) not null, paid numeric(20, 6) not null, token text not null, network text not null, txid text
);
create index invoice_holder on pb.invoice (cardholder_id, issued_at desc);
create index invoice_business on pb.invoice (business_id, issued_at desc);
create table pb.referral_partner (
  id uuid primary key default gen_random_uuid(), code text not null unique check (code ~ '^[a-z0-9]{4,20}$'), name text not null check (length(name) between 2 and 80),
  email citext check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'), rate_pct numeric(5, 2) not null check (rate_pct >= 0 and rate_pct <= 50),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'), status text not null default 'active' check (status in ('active', 'paused')), created_at timestamptz not null default now()
);
alter table pb.lead add column referral_partner_id uuid references pb.referral_partner on delete set null;
create index lead_referral on pb.lead (referral_partner_id);
alter table pb.cardholder add column referral_partner_id uuid references pb.referral_partner on delete set null;
create index cardholder_referral on pb.cardholder (referral_partner_id);
create table pb.referral_click (partner_id uuid not null references pb.referral_partner on delete cascade, day date not null, clicks int not null default 0, primary key (partner_id, day));
create table pb.referral_visitor (visitor text primary key, partner_id uuid not null references pb.referral_partner on delete cascade, at timestamptz not null default now());
create index referral_visitor_partner on pb.referral_visitor (partner_id);
create table pb.referral_commission (
  id bigint generated always as identity primary key, partner_id uuid not null references pb.referral_partner, request_id uuid not null unique references pb.concierge_request,
  base numeric(20, 6) not null, rate_pct numeric(5, 2) not null, amount numeric(20, 6) not null, token text not null,
  status text not null default 'owed' check (status in ('owed', 'paid')), created_at timestamptz not null default now(), paid_at timestamptz, paid_by uuid references pb.staff
);
create index referral_commission_partner on pb.referral_commission (partner_id, created_at desc);
create index referral_commission_paid_by on pb.referral_commission (paid_by);
create table pb.review (
  id uuid primary key default gen_random_uuid(), request_id uuid not null unique references pb.concierge_request, cardholder_id uuid not null references pb.cardholder on delete cascade,
  business_id uuid not null references pb.business, rating int not null check (rating between 1 and 5), body text not null check (length(body) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')), created_at timestamptz not null default now(), published_at timestamptz,
  moderated_by uuid references pb.staff, reply text check (length(reply) <= 1000), replied_at timestamptz
);
create index review_holder on pb.review (cardholder_id);
create index review_business on pb.review (business_id, status);
create index review_moderated_by on pb.review (moderated_by);
insert into app.audit_tables values ('tax_rule'), ('promo_code'), ('referral_partner'), ('referral_commission'), ('review');
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('referrals_on', 'true', 'Referral partner links count and earn', 'referrals', 'switch', false),
  ('referral_cookie_days', '30', 'Days a referral link is remembered in the visitor''s browser', 'referrals', 'number', false),
  ('reviews_on', 'true', 'Cardholders with a paid order may leave a review', 'reviews', 'switch', true),
  ('review_ask_days', '3', 'Ask for a review this many days after an order is paid', 'reviews', 'number', false);

-- Reviews are real only. A review row can exist only for a paid order of the person who writes it, and its words and
-- stars can never be changed afterwards: a person on the team may publish, hide or answer it, nothing else.
create function app._review_guard() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from pb.concierge_request q where q.id = new.request_id and q.status = 'paid' and q.cardholder_id = new.cardholder_id and q.business_id = new.business_id) then
      raise exception 'A review needs a paid order of the person who writes it.' using errcode = '42501';
    end if;
    if new.status <> 'pending' or new.reply is not null then raise exception 'A new review starts unpublished and unanswered.' using errcode = '42501'; end if;
  elsif new.rating <> old.rating or new.body <> old.body or new.request_id <> old.request_id or new.cardholder_id <> old.cardholder_id or new.created_at <> old.created_at then
    raise exception 'The words and stars of a review cannot be changed.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger review_guard before insert or update on pb.review for each row execute function app._review_guard();

-- ------------------------------------------------------------------------------------------------ tax and promo codes
-- Wording an Admin types that reaches customers passes the same check as the fact writer: no legality, identity-check
-- or guarantee claims.
create function app._copy_ok(p_text text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select lower(coalesce(p_text, '')) !~ '(legal in|no id required|no id needed|no kyc|guarantee|anonymous from|fully anonymous|untraceable|tax free|tax-free|risk free|risk-free)';
$$;
create function app._tax_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_region text := upper(trim(p ->> 'region'));
begin
  if coalesce((p ->> 'remove')::boolean, false) then delete from pb.tax_rule where region = v_region; return jsonb_build_object('ok', true); end if;
  insert into pb.tax_rule (region, label, rate_pct, included, active) values (v_region, trim(p ->> 'label'), (p ->> 'rate_pct')::numeric, coalesce((p ->> 'included')::boolean, false), coalesce((p ->> 'active')::boolean, true))
  on conflict (region) do update set label = excluded.label, rate_pct = excluded.rate_pct, included = excluded.included, active = excluded.active, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;
create function app._business_tax_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.business set tax_region = nullif(upper(trim(p ->> 'tax_region')), '') where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such business.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._promo_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_code text := upper(trim(p ->> 'code'));
begin
  if p ? 'active' and not p ? 'pct' then
    update pb.promo_code set active = (p ->> 'active')::boolean where code = v_code;
    if not found then raise exception 'No such code.' using errcode = 'P0002'; end if;
    return jsonb_build_object('ok', true);
  end if;
  insert into pb.promo_code (code, business_id, pct, max_uses, expires_at)
  values (v_code, nullif(p ->> 'business_id', '')::uuid, (p ->> 'pct')::numeric, nullif(p ->> 'max_uses', '')::int, nullif(p ->> 'expires_at', '')::timestamptz);
  return jsonb_build_object('ok', true);
end $$;
create function app._promo_live(p_code text, p_business uuid) returns pb.promo_code language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select * from pb.promo_code where code = upper(trim(p_code)) and active and starts_at <= now() and (expires_at is null or expires_at > now())
     and (max_uses is null or used < max_uses) and (business_id is null or business_id = p_business);
$$;
-- A cardholder adds a code to a request that has no price yet. The discount is taken when the business quotes.
create function app.cg_promo_apply(p_sid uuid, p_request uuid, p_code text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); r pb.concierge_request; k pb.promo_code;
begin
  if not app._rate('promo:' || c.id, 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  select * into r from pb.concierge_request where id = p_request and cardholder_id = c.id;
  if not found or r.status <> 'requested' then raise exception 'A code can be added only before the business sends its price.' using errcode = '22023'; end if;
  k := app._promo_live(p_code, r.business_id);
  if k.code is null then raise exception 'That code is not valid for this offer.' using errcode = '22023'; end if;
  update pb.concierge_request set promo_code = k.code where id = r.id;
  perform app._bump('concierge');
  return jsonb_build_object('code', k.code, 'pct', k.pct);
end $$;

-- The quote, now with the discount and the tax: price, minus the promo discount, plus tax when the rule of the
-- business's region adds it (a rule marked "included" only shows the tax inside the price). The amount to pay is that
-- total plus the remainder of a few millionths that makes it unique on its route.
create or replace function app.biz_quote(p_sid uuid, p_request uuid, p_amount numeric, p_token text, p_network text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); r pb.concierge_request; a pb.pay_address; k pb.promo_code; t pb.tax_rule; v_pay numeric(20, 6); i int := 0;
  v_price numeric(20, 6); v_disc numeric(20, 6) := 0; v_tax numeric(20, 6) := 0; v_total numeric(20, 6);
begin
  select * into r from pb.concierge_request where id = p_request and business_id = any (v) for update;
  if not found then raise exception 'That request is not yours.' using errcode = '42501'; end if;
  if r.status <> 'requested' then raise exception 'This request already has an answer.' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000 then raise exception 'Enter an amount above zero.' using errcode = '22023'; end if;
  select * into a from pb.pay_address where token = upper(p_token) and network = lower(p_network);
  if not found then raise exception 'No receiving address is set for that token and network.' using errcode = '22023'; end if;
  v_price := round(p_amount, 2);
  if r.promo_code is not null then
    k := app._promo_live(r.promo_code, r.business_id);
    if k.code is not null then
      v_disc := round(v_price * k.pct / 100, 2);
      update pb.promo_code set used = used + 1 where code = k.code;
    end if;
  end if;
  select x.* into t from pb.tax_rule x join pb.business b on b.tax_region = x.region where b.id = r.business_id and x.active;
  if t.region is not null then
    v_tax := case when t.included then round((v_price - v_disc) - (v_price - v_disc) / (1 + t.rate_pct / 100), 2) else round((v_price - v_disc) * t.rate_pct / 100, 2) end;
  end if;
  v_total := v_price - v_disc + case when t.region is not null and not t.included then v_tax else 0 end;
  loop
    i := i + 1;
    v_pay := v_total + (floor(random() * 9000)::int + 1) / 1000000.0;
    begin
      update pb.concierge_request set status = 'quoted', amount = v_total, price = v_price, discount = v_disc, promo_code = k.code,
             tax_label = t.label, tax_rate = t.rate_pct, tax_amount = v_tax, tax_included = coalesce(t.included, false),
             token = a.token, network = a.network, address = a.address, pay_amount = v_pay,
             quoted_at = now(), expires_at = now() + make_interval(mins => app._setting_num('quote_minutes', 60)::int) where id = r.id;
      exit;
    exception when unique_violation then if i > 20 then raise exception 'Could not make a unique amount. Try again.' using errcode = '22023'; end if;
    end;
  end loop;
  perform app._bump('concierge');
  return jsonb_build_object('email', (select email from pb.cardholder where id = r.cardholder_id), 'cardholder_id', r.cardholder_id, 'pay_amount', v_pay, 'token', a.token, 'network', a.network,
    'offer', (select title from pb.offer where id = r.offer_id), 'price', v_price, 'discount', v_disc, 'tax', v_tax, 'total', v_total);
end $$;
select pg_temp.patch_fn('app._cg_json(pb.concierge_request, boolean)'::regprocedure,
  $a$'amount', r.amount,$a$,
  $a$'amount', r.amount, 'price', r.price, 'discount', r.discount, 'promo_code', r.promo_code, 'tax_label', r.tax_label, 'tax_rate', r.tax_rate, 'tax_amount', r.tax_amount, 'tax_included', r.tax_included,
    'invoice_id', (select i.id from pb.invoice i where i.request_id = r.id), 'reviewed', exists (select 1 from pb.review v where v.request_id = r.id),$a$);

-- ------------------------------------------------------------------------------------------------ invoices
-- One invoice per paid order, numbered in order, issued the moment the order turns paid. It is a record: never edited.
create function app._invoice_issue(p_request uuid) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v uuid;
begin
  select * into r from pb.concierge_request where id = p_request and status = 'paid';
  if not found or exists (select 1 from pb.invoice where request_id = p_request) then return null; end if;
  insert into pb.invoice (number, request_id, cardholder_id, business_id, seller, legal_entity, buyer_email, description, price, discount, promo_code, tax_label, tax_rate, tax_amount, tax_included,
                          total, paid, token, network, txid)
  values ('PB-' || to_char(nextval('pb.invoice_seq'), 'FM000000'), r.id, r.cardholder_id, r.business_id, (select name from pb.business where id = r.business_id),
          nullif(app._setting_text('legal_entity'), ''), (select email from pb.cardholder where id = r.cardholder_id), (select title from pb.offer where id = r.offer_id),
          coalesce(r.price, r.amount), r.discount, r.promo_code, r.tax_label, r.tax_rate, r.tax_amount, r.tax_included, r.amount, r.pay_amount, r.token, r.network,
          (select p.txid from pb.payment p where p.request_id = r.id and p.status = 'confirmed' order by p.id limit 1))
  returning id into v;
  return v;
end $$;
create function app._invoice_json(i pb.invoice, p_mask boolean) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', i.id, 'number', i.number, 'issued_at', i.issued_at, 'seller', i.seller, 'legal_entity', i.legal_entity,
    'buyer', case when p_mask then regexp_replace(i.buyer_email::text, '^(.).*(@.*)$', '\1***\2') else i.buyer_email::text end, 'description', i.description,
    'price', i.price, 'discount', i.discount, 'promo_code', i.promo_code, 'tax_label', i.tax_label, 'tax_rate', i.tax_rate, 'tax_amount', i.tax_amount, 'tax_included', i.tax_included,
    'total', i.total, 'paid', i.paid, 'token', i.token, 'network', i.network, 'txid', i.txid);
$$;
create function app.ch_invoice(p_sid uuid, p_id uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return (select app._invoice_json(i, false) from pb.invoice i where i.id = p_id and i.cardholder_id = c.id);
end $$;
create function app.biz_invoices(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid);
begin
  return coalesce((select jsonb_agg(app._invoice_json(i, true) order by i.issued_at desc) from pb.invoice i where i.business_id = any (v)), '[]');
end $$;

-- ------------------------------------------------------------------------------------------------ referral partners
create function app._referral_partner_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v_id is null then
    insert into pb.referral_partner (code, name, email, rate_pct, key_hash) values (lower(trim(p ->> 'code')), trim(p ->> 'name'), nullif(lower(trim(p ->> 'email')), '')::citext, (p ->> 'rate_pct')::numeric, p ->> 'key_hash') returning id into v_id;
  else
    update pb.referral_partner set rate_pct = coalesce((p ->> 'rate_pct')::numeric, rate_pct), status = coalesce(nullif(p ->> 'status', ''), status), key_hash = coalesce(nullif(p ->> 'key_hash', ''), key_hash) where id = v_id;
    if not found then raise exception 'No such partner.' using errcode = 'P0002'; end if;
  end if;
  return jsonb_build_object('id', v_id);
end $$;
-- A click on /r/<code>. Counted per day; 30 an hour per address key are counted, more are still redirected.
create function app.ref_click(p_code text, p_ip_key text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if not app._setting_on('referrals_on') then return jsonb_build_object('ok', false); end if;
  select id into v from pb.referral_partner where code = lower(p_code) and status = 'active';
  if v is null then return jsonb_build_object('ok', false); end if;
  if app._rate('refclick:' || coalesce(p_ip_key, '-'), 30, interval '1 hour') then
    insert into pb.referral_click as k (partner_id, day, clicks) values (v, current_date, 1) on conflict (partner_id, day) do update set clicks = k.clicks + 1;
  end if;
  return jsonb_build_object('ok', true, 'days', greatest(1, least(app._setting_num('referral_cookie_days', 30)::int, 365)));
end $$;
-- What a referred visitor went on to do: a visitor id (the Telegram path), a new lead, a new account. First partner wins.
create function app.ref_attach(p_code text, p_kind text, p_ref text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid;
begin
  if not app._setting_on('referrals_on') or coalesce(p_ref, '') = '' then return false; end if;
  select id into v from pb.referral_partner where code = lower(p_code) and status = 'active';
  if v is null then return false; end if;
  if p_kind = 'visitor' then
    if not exists (select 1 from pb.visitor where id = p_ref) then return false; end if;
    insert into pb.referral_visitor (visitor, partner_id) values (p_ref, v) on conflict do nothing;
  elsif p_kind = 'lead' then
    update pb.lead set referral_partner_id = v where id = p_ref::uuid and referral_partner_id is null and created_at > now() - interval '10 minutes';
  elsif p_kind = 'account' then
    update pb.cardholder set referral_partner_id = v where email = lower(p_ref)::citext and referral_partner_id is null and last_sign_in_at is null and created_at > now() - interval '30 minutes';
  else return false; end if;
  return found;
end $$;
-- A paid order of a referred cardholder earns the partner their rate on the price after the discount, before tax.
create function app._referral_order(p_request uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; p pb.referral_partner; v_base numeric(20, 6);
begin
  select * into r from pb.concierge_request where id = p_request and status = 'paid';
  if not found then return; end if;
  select x.* into p from pb.referral_partner x join pb.cardholder c on c.referral_partner_id = x.id where c.id = r.cardholder_id and x.status = 'active';
  if not found or p.rate_pct <= 0 then return; end if;
  v_base := coalesce(r.price, r.amount) - r.discount - case when r.tax_included then r.tax_amount else 0 end;
  insert into pb.referral_commission (partner_id, request_id, base, rate_pct, amount, token) values (p.id, r.id, v_base, p.rate_pct, round(v_base * p.rate_pct / 100, 6), r.token)
  on conflict (request_id) do nothing;
end $$;
create function app._referral_stats(p_partner uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'clicks', (select coalesce(sum(clicks), 0) from pb.referral_click where partner_id = p_partner),
    'clicks_30', (select coalesce(sum(clicks), 0) from pb.referral_click where partner_id = p_partner and day > current_date - 30),
    'leads', (select count(*) from pb.lead l where l.referral_partner_id = p_partner or l.visitor in (select visitor from pb.referral_visitor where partner_id = p_partner)),
    'accounts', (select count(*) from pb.cardholder where referral_partner_id = p_partner),
    'orders', (select count(*) from pb.referral_commission where partner_id = p_partner),
    'owed', coalesce((select jsonb_object_agg(token, s) from (select token, sum(amount) as s from pb.referral_commission where partner_id = p_partner and status = 'owed' group by token) x), '{}'),
    'paid', coalesce((select jsonb_object_agg(token, s) from (select token, sum(amount) as s from pb.referral_commission where partner_id = p_partner and status = 'paid' group by token) x), '{}'),
    'commissions', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'at', created_at, 'base', base, 'rate_pct', rate_pct, 'amount', amount, 'token', token, 'status', status, 'paid_at', paid_at) order by id desc)
       from (select * from pb.referral_commission where partner_id = p_partner order by id desc limit 100) x), '[]'));
$$;
-- The partner's own page: the code and the key from their link. No customer detail is ever in it.
create function app.ref_portal(p_code text, p_key_hash text, p_ip_key text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare p pb.referral_partner;
begin
  if not app._rate('refportal:' || coalesce(p_ip_key, '-'), 30, interval '1 hour') then return null; end if;
  select * into p from pb.referral_partner where code = lower(p_code) and key_hash = p_key_hash;
  if not found then return null; end if;
  return jsonb_build_object('name', p.name, 'code', p.code, 'rate_pct', p.rate_pct, 'status', p.status) || app._referral_stats(p.id);
end $$;
create function app._referrals(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'email', p.email, 'rate_pct', p.rate_pct, 'status', p.status, 'created_at', p.created_at) || app._referral_stats(p.id) order by p.created_at desc), '[]')
    from pb.referral_partner p;
$$;
create function app._referral_commission_paid(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.referral_commission set status = 'paid', paid_at = now(), paid_by = p_staff where id = (p ->> 'id')::bigint and status = 'owed';
  if not found then raise exception 'That commission is not owed.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;

-- paid: the invoice is issued and the partner's commission recorded in the same step
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure,
  $a$    update pb.concierge_request set status = 'paid', paid_at = now() where id = r.id;$a$,
  $a$    update pb.concierge_request set status = 'paid', paid_at = now() where id = r.id;
    perform app._invoice_issue(r.id);
    perform app._referral_order(r.id);$a$);
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure,
  $a$'email', case when v_paid then (select email from pb.cardholder where id = r.cardholder_id) end,$a$,
  $a$'email', case when v_paid then (select email from pb.cardholder where id = r.cardholder_id) end, 'invoice', (select number from pb.invoice where request_id = r.id),$a$);

-- ------------------------------------------------------------------------------------------------ reviews
create function app.ch_review_save(p_sid uuid, p_request uuid, p_rating int, p_body text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); r pb.concierge_request; v uuid; v_body text := trim(coalesce(p_body, ''));
begin
  if not app._setting_on('reviews_on') then raise exception 'Reviews are closed right now.' using errcode = '22023'; end if;
  select * into r from pb.concierge_request where id = p_request and cardholder_id = c.id and status = 'paid';
  if not found then raise exception 'You can review an order once it is paid.' using errcode = '22023'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'Choose 1 to 5 stars.' using errcode = '22023'; end if;
  if length(v_body) < 10 or length(v_body) > 2000 then raise exception 'Write 10 to 2000 characters.' using errcode = '22023'; end if;
  if exists (select 1 from pb.review where request_id = r.id) then raise exception 'You already reviewed this order.' using errcode = '22023'; end if;
  insert into pb.review (request_id, cardholder_id, business_id, rating, body) values (r.id, c.id, r.business_id, p_rating, v_body) returning id into v;
  perform app._todo('Read a new review', '/staff/reviews', 'reviews', 'review:' || v);
  perform app._bump('reviews', 'concierge');
  return v;
end $$;
-- What the public sees: published reviews of real accounts only. A test account's review never counts or shows.
create function app.reviews_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with ok as (select v.*, o.title, b.name as business from pb.review v join pb.cardholder c on c.id = v.cardholder_id join pb.concierge_request q on q.id = v.request_id
                join pb.offer o on o.id = q.offer_id join pb.business b on b.id = v.business_id
               where v.status = 'published' and not c.is_test and app._setting_on('reviews_on'))
  select jsonb_build_object('count', (select count(*) from ok), 'average', (select round(avg(rating), 2) from ok),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'rating', rating, 'body', body, 'at', created_at, 'offer', title, 'business', business, 'reply', reply) order by published_at desc)
       from (select * from ok order by published_at desc limit 100) x), '[]'));
$$;
create function app._reviews(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'rating', v.rating, 'body', v.body, 'status', v.status, 'created_at', v.created_at, 'reply', v.reply,
      'business', (select name from pb.business where id = v.business_id), 'cardholder_id', v.cardholder_id, 'is_test', (select is_test from pb.cardholder where id = v.cardholder_id)) order by v.created_at desc), '[]')
    from (select * from pb.review order by created_at desc limit 300) v;
$$;
create function app._review_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_status text := nullif(p ->> 'status', ''); v_reply text := nullif(trim(p ->> 'reply'), '');
begin
  if v_status is not null and v_status not in ('published', 'hidden') then raise exception 'Publish or hide.' using errcode = '22023'; end if;
  if v_reply is not null and not app._copy_ok(v_reply) then raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023'; end if;
  update pb.review set status = coalesce(v_status, status), published_at = case when v_status = 'published' then coalesce(published_at, now()) else published_at end, moderated_by = p_staff,
         reply = coalesce(v_reply, reply), replied_at = case when v_reply is not null then now() else replied_at end where id = (p ->> 'id')::uuid;
  if not found then raise exception 'No such review.' using errcode = 'P0002'; end if;
  perform app._todo_close('review:' || (p ->> 'id'));
  perform app._bump('reviews');
  return jsonb_build_object('ok', true);
end $$;
-- Ask for a review some days after an order is paid, once, by email (the reminders job sends these too).
create function app.review_asks_due() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_out jsonb := '[]';
begin
  if not app._setting_on('reviews_on') or not app._setting_on('reminders_on') then return v_out; end if;
  for r in select q.id, c.email, o.title from pb.concierge_request q join pb.cardholder c on c.id = q.cardholder_id join pb.offer o on o.id = q.offer_id
            where q.status = 'paid' and c.status = 'active' and q.paid_at < now() - make_interval(days => app._setting_num('review_ask_days', 3)::int) and q.paid_at > now() - interval '60 days'
              and not exists (select 1 from pb.review v where v.request_id = q.id) loop
    insert into pb.reminder (kind, key) values ('review_ask', r.id::text) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'review_request', 'to', r.email, 'vars', jsonb_build_object('offer', r.title), 'dedupe', 'remind:review:' || r.id); end if;
  end loop;
  return v_out;
end $$;

-- ------------------------------------------------------------------------------------------------ admin reads
create function app._money_admin(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'tax_rules', coalesce((select jsonb_agg(to_jsonb(t) order by t.region) from pb.tax_rule t), '[]'),
    'businesses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'tax_region', tax_region) order by name) from pb.business), '[]'),
    'promos', coalesce((select jsonb_agg(jsonb_build_object('code', k.code, 'pct', k.pct, 'used', k.used, 'max_uses', k.max_uses, 'expires_at', k.expires_at, 'active', k.active,
        'business', (select name from pb.business where id = k.business_id)) order by k.created_at desc) from pb.promo_code k), '[]'),
    'invoices', coalesce((select jsonb_agg(app._invoice_json(i, false) order by i.issued_at desc) from (select * from pb.invoice order by issued_at desc limit 300) i), '[]'));
$$;

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'money', '_money_admin'), ('admin_do', 'tax_save', '_tax_save'), ('admin_do', 'business_tax_set', '_business_tax_set'), ('admin_do', 'promo_save', '_promo_save'),
  ('admin_read', 'referrals', '_referrals'), ('admin_do', 'referral_partner_save', '_referral_partner_save'), ('admin_do', 'referral_commission_paid', '_referral_commission_paid'),
  ('staff_read', 'reviews', '_reviews'), ('staff_do', 'review_set', '_review_set');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 11, applied_at = now();
