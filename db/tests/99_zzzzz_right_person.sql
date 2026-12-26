-- The right person, the right count (0128, REQ-091).
select test.suite('right person, right count');
begin;
create temp table rp as select gen_random_uuid() as own, gen_random_uuid() as adm, gen_random_uuid() as ad2, gen_random_uuid() as sup, gen_random_uuid() as gro;
insert into pb.staff (id, email, name, role, password_hash, status)
  select x.id, x.e, x.n, x.r, 'x', 'active' from rp, lateral (values (own, 'rp-own@example.test', 'Rp Owner', 'admin'), (adm, 'rp-adm@example.test', 'Rp Admin', 'admin'), (ad2, 'rp-ad2@example.test', 'Rp Second', 'admin'),
    (sup, 'rp-sup@example.test', 'Rp Support', 'support'), (gro, 'rp-gro@example.test', 'Rp Growth', 'growth')) x (id, e, n, r);
create temp table rp_owner as select id from pb.staff where role = 'super_admin' and status = 'active' limit 1;
update pb.todo set done_at = now() where done_at is null;
insert into pb.card_approval (kind, payload, summary, requested_by) select 'setting', '{}', 'rp approval', adm from rp;
insert into pb.todo (title, url, source, dedupe) select 'rp appr', '/admin/cards?view=approvals', 'finance', 'appr:' || id from pb.card_approval where summary = 'rp approval';
insert into pb.todo (title, url, source, dedupe) values ('rp bug', '/staff/bug-reports?id=x', 'bug', 'bug:rp'), ('rp delete', '/staff/cardholders/x', 'privacy', 'delete:rp'), ('rp review', '/staff/reviews', 'reviews', 'review:rp'),
  ('rp address', '/admin/concierge', 'licensing', 'licroute:RP/net');
create function pg_temp.seen(p_staff uuid) returns text language plpgsql as $$
begin
  perform set_config('app.staff_role', (select role from pb.staff where id = p_staff), true);
  return (select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(app._todos(p_staff, '{}')) x);
end $$;
select test.eq('support sees only what support can do', pg_temp.seen((select sup from rp)), 'rp review');
select test.eq('the Admin who asked does not see their own request', pg_temp.seen((select adm from rp)), 'rp bug,rp delete,rp review');
select test.eq('a second Admin does', pg_temp.seen((select ad2 from rp)), 'rp appr,rp bug,rp delete,rp review');
select test.eq('only the owner is asked for a receiving address', pg_temp.seen((select id from rp_owner)), 'rp address,rp appr,rp bug,rp delete,rp review');
create function pg_temp.counts(p_staff uuid) returns text language plpgsql as $$
begin
  perform set_config('app.staff_role', (select role from pb.staff where id = p_staff), true);
  return (app._menu_counts(p_staff, '{}') ->> 'todos') || ' ' || (app._dashboard(p_staff, '{}') ->> 'todos') || ' ' || jsonb_array_length(app._todos(p_staff, '{}'));
end $$;
select test.eq('menu, Today and list say one number: support', pg_temp.counts((select sup from rp)), '1 1 1');
select test.eq('and an Admin', pg_temp.counts((select adm from rp)), '3 3 3');
-- the morning email
update pb.setting set value = '0' where key = 'digest_hour_utc';
delete from pb.reminder where kind = 'staff_digest';
create temp table rp_mail as select x ->> 'to' as "to", x -> 'vars' as v from jsonb_array_elements(app.reminders_due()) x where x ->> 'code' = 'staff_daily_digest';
select test.eq('support reads its own number', (select v ->> 'todos' from rp_mail where "to" = 'rp-sup@example.test'), '1');
select test.ok('and no title of an Admin', (select v ->> 'items' like 'rp review%' and v ->> 'items' not like '%rp bug%' from rp_mail where "to" = 'rp-sup@example.test'));
select test.ok('and no line about concierge prices', (select not v ? 'requests' from rp_mail where "to" = 'rp-sup@example.test'));
select test.eq('an Admin reads theirs', (select v ->> 'todos' from rp_mail where "to" = 'rp-adm@example.test'), '3');
select test.ok('the growth role gets none', not exists (select 1 from rp_mail where "to" = 'rp-gro@example.test'));
-- a card that is paid and not sent
create temp table rp_h as select gen_random_uuid() as id;
insert into pb.cardholder (id, email, status) select id, 'rp-holder@example.test', 'active' from rp_h;
select test.eq('nothing holds the account', cardinality(app._close_blocks((select id from rp_h))), 0);
insert into pb.card (cardholder_id, kind, status) select id, 'physical', 'pending_issue' from rp_h;
insert into pb.card_shipment (card_id, address_enc, country, fee_cents) select k.id, 'v1.a.b.c', 'CA', 900 from pb.card k, rp_h where k.cardholder_id = rp_h.id;
select test.ok('a card that is not sent holds the closing', (app._close_blocks((select id from rp_h)))[1] like 'a physical card that is not sent yet%');
select test.ok('and the deletion says so to the person', (app._delete_blockers((select id from rp_h)))::text like '%A physical card is not sent yet%');
update pb.card_shipment set status = 'shipped' where card_id in (select k.id from pb.card k, rp_h where k.cardholder_id = rp_h.id);
select test.eq('a card on its way does not', cardinality(app._close_blocks((select id from rp_h))), 0);
-- the growth role
select test.ok('the growth role reads the townhalls', exists (select 1 from app.role_door where role = 'growth' and call = 'staff_read' and name = 'townhalls'));
select test.ok('and cannot plan one', not exists (select 1 from app.role_door where role = 'growth' and name = 'townhall_save'));
-- the address
select app._pay_address_set((select id from rp_owner), '{"token":"rp","network":"NET","address":"TEST-RP-ADDRESS-0001"}');
select test.ok('the To do closes when the address is there', (select done_at is not null from pb.todo where dedupe = 'licroute:RP/net'));
-- a button that is always refused is not shown
select app._todo('rp community', '/staff/growth?view=community', 'growth', 'growthpost:rp');
select test.ok('support is not asked to approve a community post', pg_temp.seen((select sup from rp)) not like '%rp community%');
select test.ok('an Admin is', pg_temp.seen((select ad2 from rp)) like '%rp community%');
select test.ok('next month is not planned yet', app._adm_social_plan((select id from rp_owner), '{}') ? 'next_made');
select test.ok('a reminder may go out', app._may_remind('cardholder', (select id from rp_h)));
insert into app.data_check_reminder (subject, subject_id, sent_at, by_staff) select 'cardholder', id, now() - interval '3 hours', (select sup from rp) from rp_h;
select test.ok('and not twice in a day', not app._may_remind('cardholder', (select id from rp_h)));
select test.ok('the page knows it', not (app._cardholder_get((select sup from rp), jsonb_build_object('id', (select id from rp_h))) ->> 'remind')::boolean);
update app.data_check_reminder set sent_at = now() - interval '21 hours' where subject_id = (select id from rp_h);
select test.ok('the next day it may again', app._may_remind('cardholder', (select id from rp_h)));
select test.ok('a business without an admin has nobody to remind', not app._may_remind('business', gen_random_uuid()));
select test.throws('quiet hours of no length are refused', $q$select app._staff_notify_set((select sup from rp), '{"quiet_from":"22","quiet_to":"22"}')$q$, '%two different hours%');
select test.throws('a campaign that is not there says what to do', $q$select app._campaign_set((select id from rp_owner), jsonb_build_object('id', gen_random_uuid(), 'to', 'sending'))$q$, '%Load the page again%');
rollback;
