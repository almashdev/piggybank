
-- ------------------------------------------------------------------------------------------------ PiggyBank's accounts and rules
insert into app.ledger_account (code, name, type, cra_line, note) values
  ('1100', 'Crypto held (valued at receipt)', 'asset', null, 'Concierge payments received in crypto, at the value of the invoice'),
  ('4010', 'Concierge sales', 'revenue', '101', 'Concierge orders, before tax'),
  ('5100', 'Referral commissions', 'expense', null, 'Commission earned by referral partners')
on conflict (code) do nothing;
update app.ledger_account set name = 'Referral commissions payable', note = 'What the business owes each referral partner' where code = '2000';

-- party for the payable report is the referral partner
-- ledger_parts is not used (no payment table in the kit sense); orders post through the three events below
create or replace function app.ledger_extra_due(p_limit integer) returns table (k text, o integer, i text) language sql stable security definer set search_path = app, pb, pg_temp as $$
  select * from (
    select 'inv:' || v.id, 10, v.id::text from pb.invoice v where round(v.total * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'inv:' || v.id)
    union all select 'comm:' || c.id, 20, c.id::text from pb.referral_commission c where round(c.amount * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'comm:' || c.id)
    union all select 'commpaid:' || c.id, 30, c.id::text from pb.referral_commission c where c.status = 'paid' and round(c.amount * 100) > 0 and not exists (select 1 from app.journal j where j.source_key = 'commpaid:' || c.id)
  ) d order by 2, 1 limit p_limit $$;

create or replace function app.ledger_extra_post(p_key text, p_o integer, p_i text) returns void language plpgsql security definer set search_path = app, pb, pg_temp as $$
declare v pb.invoice; c pb.referral_commission; v_day date; v_total bigint; v_tax bigint; v_amt bigint;
begin
  if p_o = 10 then
    select * into v from pb.invoice where id = p_i::uuid;
    v_day := (v.issued_at at time zone 'America/Toronto')::date;
    v_total := app.ledger_base(round(v.total * 100)::bigint, app.ledger_currency(), v_day); v_tax := least(app.ledger_base(round(v.tax_amount * 100)::bigint, app.ledger_currency(), v_day), v_total);
    perform app.ledger_post(p_key, 'invoice', v_day, v.number, 'Concierge invoice ' || v.number,
      jsonb_build_array(jsonb_build_object('a', '1100', 'cents', v_total), jsonb_build_object('a', '2100', 'cents', -v_tax), jsonb_build_object('a', '4010', 'cents', -(v_total - v_tax))));
  elsif p_o = 20 then
    select * into c from pb.referral_commission where id = p_i::bigint;
    v_day := (c.created_at at time zone 'America/Toronto')::date; v_amt := app.ledger_base(round(c.amount * 100)::bigint, app.ledger_currency(), v_day);
    perform app.ledger_post(p_key, 'commission', v_day, 'commission ' || c.id, 'Referral commission earned',
      jsonb_build_array(jsonb_build_object('a', '5100', 'cents', v_amt), jsonb_build_object('a', '2000', 'party', c.partner_id, 'cents', -v_amt)));
  elsif p_o = 30 then
    select * into c from pb.referral_commission where id = p_i::bigint;
    v_day := (coalesce(c.paid_at, now()) at time zone 'America/Toronto')::date; v_amt := app.ledger_base(round(c.amount * 100)::bigint, app.ledger_currency(), v_day);
    perform app.ledger_post(p_key, 'commission_paid', v_day, 'commission ' || c.id, 'Referral commission paid',
      jsonb_build_array(jsonb_build_object('a', '2000', 'party', c.partner_id, 'cents', v_amt), jsonb_build_object('a', '1100', 'cents', -v_amt)));
  else raise exception 'No posting rule for %.', p_key using errcode = 'P0001';
  end if;
end $$;

-- ------------------------------------------------------------------------------------------------ the minute job
-- Posts every event that has no entry yet, once; a failure becomes one to-do per event; the monthly statement is returned once.
create function app.ledger_sweep(p_limit integer default 500) returns jsonb language plpgsql security definer set search_path = app, pb, pg_temp as $$
declare r record; v_n integer := 0; v_err integer := 0; v_key text; v_notices jsonb := '[]'; v_lim integer := least(greatest(coalesce(p_limit, 500), 1), 2000);
  v_month date := date_trunc('month', (now() at time zone 'America/Toronto') - interval '1 month')::date; v_s jsonb; v_to date;
begin
  if not app.setting_bool('ledger_on') then return jsonb_build_object('posted', 0, 'failed', 0, 'notices', v_notices); end if;
  for r in select k, o, i from app.ledger_extra_due(v_lim) loop
    begin
      v_key := r.k;
      perform app.ledger_extra_post(r.k, r.o, r.i);
      if exists (select 1 from app.journal where source_key = v_key) then v_n := v_n + 1; end if;
    exception when others then
      v_err := v_err + 1;
      perform app._todo('The books could not post ' || v_key || ': check it on the Accounting page. ' || left(sqlerrm, 120), '/admin/accounting', 'ledger', 'ledger:' || v_key);
      update pb.todo set source = 'ledger_failed' where dedupe = 'ledger:' || v_key and done_at is null;
    end;
  end loop;
  if app.setting_bool('ledger_statement_on') and exists (select 1 from app.journal where posted_on < v_month + interval '1 month')
     and not exists (select 1 from app.ledger_period where month = v_month and statement_at is not null) then
    insert into app.ledger_period (month, statement_at) values (v_month, now()) on conflict (month) do update set statement_at = now();
    v_to := (v_month + interval '1 month' - interval '1 day')::date;
    v_s := app.ledger_report(jsonb_build_object('view', 'pl', 'from', v_month, 'to', v_to));
    v_notices := v_notices || jsonb_build_array(jsonb_build_object('code', 'staff_ledger_statement', 'to', to_jsonb(app.staff_emails(true)),
      'vars', jsonb_build_object('month', to_char(v_month, 'FMMonth YYYY'), 'revenue', trim(to_char((v_s ->> 'revenue_cents')::numeric / 100, 'FM999999990.00')),
        'expenses', trim(to_char((v_s ->> 'expense_cents')::numeric / 100, 'FM999999990.00')), 'net', trim(to_char((v_s ->> 'net_cents')::numeric / 100, 'FM999999990.00')),
        'currency', app.ledger_currency())));
  end if;
  return jsonb_build_object('posted', v_n, 'failed', v_err, 'notices', v_notices);
end $$;

-- ------------------------------------------------------------------------------------------------ Admin reaches the books through the door
create function app._acct_read(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$ select app.d_accounting(p) $$;
create function app._acct_entry(p_staff uuid, p jsonb) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$ select app.d_ledger_entry(p) $$;
create function app._acct_period(p_staff uuid, p jsonb) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$ select app.d_ledger_period(p) $$;
insert into app.door_entry (call, name, fn) values ('admin_read', 'accounting', '_acct_read'), ('admin_do', 'ledger_entry', '_acct_entry'), ('admin_do', 'ledger_period', '_acct_period');

-- nothing for anon, authenticated or PUBLIC: row security on, no policy (the foundation's _lock_tables), no grants
revoke all on app.ledger_account, app.ledger_period, app.journal, app.journal_line from public, anon, authenticated, service_role;

-- the package's two helper functions get the foundation's search_path rule
alter function app.journal_frozen() set search_path = pg_catalog, public, pg_temp;
alter function app.ledger_alloc(bigint, jsonb, integer) set search_path = pg_catalog, public, pg_temp;

select app._lock_tables();
select app._grant_server();
update app.schema_marker set version = 21, applied_at = now();
