-- 0025 security audit (November 2026, docs/security/audit-2026-11.md): one email reader, a referral tied to an account
-- only once its owner has proven the address, test payments only for test accounts, and the card copy checked by the
-- table itself. New code (no CarmaCars row covers it); the email reader is the one the Zillions and CleanGuys audits use.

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

-- ------------------------------------------------------------------------------------------------ email (checklist 20)
-- One reader for every address: NFKC (fullwidth letters and the Kelvin sign become plain ASCII), trimmed, lower case,
-- printable ASCII only (no Cyrillic look-alikes), 254 characters at most. Anything else is null.
create function app._email_norm(p text) returns text language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare v text;
begin
  if p is null then return null; end if;
  v := lower(btrim(normalize(p, NFKC)));
  if v = '' or length(v) > 254 or v !~ '^[\x21-\x7e]+$' or v !~ '^[^@]+@[^@]+\.[^@]{2,}$' then return null; end if;
  return v;
end $$;
-- Every table that holds an address someone signs in with (or plays, applies and is written to with) stores it that way.
create function app._email_guard() returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
declare v_col text := tg_argv[0]; v_raw text := to_jsonb(new) ->> v_col; v text;
begin
  if v_raw is null then return new; end if;
  v := app._email_norm(v_raw);
  if v is null then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  new := jsonb_populate_record(new, jsonb_build_object(v_col, v));
  return new;
end $$;
create trigger email_guard before insert or update of email on pb.cardholder for each row execute function app._email_guard('email');
create trigger email_guard before insert or update of email on pb.staff for each row execute function app._email_guard('email');
create trigger email_guard before insert or update of new_email on pb.cardholder_email_change for each row execute function app._email_guard('new_email');
create trigger email_guard before insert or update of email on pb.lead for each row execute function app._email_guard('email');
create trigger email_guard before insert or update of email on pb.job_application for each row execute function app._email_guard('email');

-- the lookups read the address the same way, so a look-alike finds (or makes) nothing new
select pg_temp.patch_fn('app.ch_login_start(text, text, text)'::regprocedure,
  $a$v_email citext := lower(trim(p_email))::citext;$a$, $a$v_email citext := coalesce(app._email_norm(p_email), '')::citext;$a$);
select pg_temp.patch_fn('app.ch_pw_start(text, text)'::regprocedure,
  $a$where email = lower(trim(p_email))::citext$a$, $a$where email = app._email_norm(p_email)::citext$a$);
select pg_temp.patch_fn('app.ch_email_change_start(uuid, text, text)'::regprocedure,
  $a$v_new citext := lower(trim(p_new))::citext;$a$, $a$v_new citext := coalesce(app._email_norm(p_new), '')::citext;$a$);
select pg_temp.patch_fn('app.signin_start(citext, text)'::regprocedure,
  $a$where email = p_email;$a$, $a$where email = app._email_norm(p_email::text)::citext;$a$);
select pg_temp.patch_fn('app.lead_capture(jsonb)'::regprocedure,
  $a$v_email citext := nullif(lower(trim(p ->> 'email')), '')::citext;$a$, $a$v_email citext := app._email_norm(p ->> 'email')::citext;$a$);
select pg_temp.patch_fn('app.job_apply(jsonb)'::regprocedure,
  $a$v_email citext := lower(trim(p ->> 'email'))::citext;$a$, $a$v_email citext := app._email_norm(p ->> 'email')::citext;$a$);
select pg_temp.patch_fn('app._business_member_add(uuid, jsonb)'::regprocedure,
  $a$v_email citext := lower(trim(p ->> 'email'))::citext;$a$, $a$v_email citext := app._email_norm(p ->> 'email')::citext;$a$);

-- ------------------------------------------------------------------------------------------------ referrals
-- A new account is tied to a partner only after its owner opened the sign-in link (the address is proven): the
-- account was made in the last 30 minutes and signed in within the last 30. Asking for a link for somebody else's
-- address no longer ties that person to the partner whose link the asker came through.
select pg_temp.patch_fn('app.ref_attach(text, text, text)'::regprocedure,
  $a$and referral_partner_id is null and last_sign_in_at is null and created_at > now() - interval '30 minutes';$a$,
  $a$and referral_partner_id is null and last_sign_in_at > now() - interval '30 minutes' and created_at > now() - interval '30 minutes';$a$);

-- ------------------------------------------------------------------------------------------------ test payments
-- payments_mode starts as "fake". A test payment marks an order paid, issues its invoice and records a partner's
-- commission, so it is open only to test accounts (example.test addresses): a real cardholder or licensee can never
-- pay with the test chain, whatever the setting says.
select pg_temp.patch_fn('app.fake_pay(uuid, uuid, numeric)'::regprocedure,
  $a$  select * into r from pb.concierge_request$a$,
  $a$  if not c.is_test then raise exception 'Test payments are for test accounts only.' using errcode = '42501'; end if;
  select * into r from pb.concierge_request$a$);
select pg_temp.patch_fn('app.biz_licence_fake_pay(uuid, uuid)'::regprocedure,
  $a$  select * into l from pb.licence_invoice$a$,
  $a$  if not (app._ch_need(p_sid)).is_test then raise exception 'Test payments are for test accounts only.' using errcode = '42501'; end if;
  select * into l from pb.licence_invoice$a$);

-- ------------------------------------------------------------------------------------------------ card data
-- Any run of 13 to 19 digits (spaces or dashes between them allowed, so the 4-6-5 layout too) or a field named like a
-- card number, a security code or a PIN is refused. The table checks it too, so no writer can skip it.
create or replace function app._card_safe(p jsonb) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p::text !~ '[0-9]([ -]?[0-9]){12,18}' and p::text !~* '"(pan|number|card_number|cardnumber|cvv|cvc|cvv2|cvc2|pin|security_code|track[12]?|expiry|exp_month|exp_year)"\s*:';
$$;
delete from pb.card_snapshot where not app._card_safe(data);
alter table pb.card_snapshot add constraint card_snapshot_masked check (app._card_safe(data));

select app._lock_tables();
select app._grant_server();
update app.schema_marker set version = 25, applied_at = now();
