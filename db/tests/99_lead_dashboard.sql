-- The leads dashboard (REQ-112): every lead, request and win of the range counted once, with its money; a role that does not work leads or money is refused.
select test.suite('lead dashboard');
select test.mk_staff('ld_sup', 'support');
select test.mk_staff('ld_a', 'admin');
select test.mk_staff('ld_adm', 'admin');
create temp table ld_before as select app.door(test.id('sid:ld_a'), 'staff_read', 'lead_dashboard', '{"range":"today"}') as sales, app.door(test.id('sid:ld_adm'), 'staff_read', 'lead_dashboard', '{"range":"today"}') as adm;
insert into pb.lead (source, form, name, email) values ('form', 'website', 'Dana Dash', 'ld-dana@example.test'), ('form', 'website', 'Hal Held', 'ld-hal@example.test');
insert into pb.cardholder (id, email) values (test.id('ld:holder'), 'ld-dana@example.test');
insert into pb.card (cardholder_id, kind, status) values (test.id('ld:holder'), 'virtual', 'active');
insert into pb.business (id, slug, name) values (test.id('ld:biz'), 'ld-dash-co', 'Dash Co');
insert into pb.offer (id, business_id, title, summary) values (test.id('ld:offer'), test.id('ld:biz'), 'Dash offer', 'An offer used by the dashboard test.');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, token, network, address, pay_amount, quoted_at, expires_at, paid_at)
  values (test.id('ld:req'), test.id('ld:holder'), test.id('ld:offer'), test.id('ld:biz'), 'paid', 25, 'USDT', 'ledger', 'TEST-LEDGER-ADDRESS-00097', 25.001, now(), now() + interval '1 hour', now());
insert into pb.invoice (number, request_id, cardholder_id, business_id, seller, buyer_email, description, price, discount, tax_label, tax_rate, tax_amount, total, paid, token, network)
  values ('PB-909701', test.id('ld:req'), test.id('ld:holder'), test.id('ld:biz'), 'Dash Co', 'ld-dana@example.test', 'Dash offer', 25, 0, 'HST', 0, 0, 25, 25.001, 'USDT', 'ledger');
create temp table ld_after as select app.door(test.id('sid:ld_a'), 'staff_read', 'lead_dashboard', '{"range":"today"}') as sales, app.door(test.id('sid:ld_adm'), 'staff_read', 'lead_dashboard', '{"range":"today"}') as adm;
create function pg_temp.up(p_who text, p_key text) returns bigint language sql as $$
  select case p_who when 'sales' then (a.sales #>> array['totals', p_key])::bigint - (b.sales #>> array['totals', p_key])::bigint else (a.adm #>> array['totals', p_key])::bigint - (b.adm #>> array['totals', p_key])::bigint end from ld_after a, ld_before b $$;
select test.eq('an Admin counts both leads', pg_temp.up('adm', 'captured'), 2::bigint);
select test.eq('the account counts once', pg_temp.up('adm', 'requested'), 1::bigint);
select test.eq('and as one card', pg_temp.up('adm', 'booked'), 1::bigint);
select test.eq('with its money', pg_temp.up('adm', 'revenue_cents'), 2500::bigint);
select test.ok('the source is named in words', exists (select 1 from ld_after, jsonb_array_elements(adm -> 'sources') x where x ->> 'label' = 'Website'));
select test.eq('30 days has a bar a day', jsonb_array_length(app.door(test.id('sid:ld_adm'), 'staff_read', 'lead_dashboard', '{"range":"30"}') -> 'series'), 30);
select test.ok('all time adds up to at least today', (app.door(test.id('sid:ld_adm'), 'staff_read', 'lead_dashboard', '{"range":"all"}') #>> '{totals,captured}')::bigint >= (select (adm #>> '{totals,captured}')::bigint from ld_after));
select test.throws('Support cannot open it: it shows money', $$select app.door(test.id('sid:ld_sup'), 'staff_read', 'lead_dashboard', '{"range":"today"}')$$, 'This is for');
select test.eq('the server role cannot read it around the door', has_function_privilege('service_role', 'app._lead_dashboard_read(jsonb)', 'execute'), false);
