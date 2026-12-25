-- To do rules (0102, REQ-112).
select test.suite('to do rules');
begin;
create function pg_temp.fault() returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into pb.heal_incident (fingerprint, source, key, title) values ('tr:fault', 'queue', 'tr', 'tr fault') returning id into v;
  perform app._heal_escalate(v, 'No safe fix is known for it.', now());
  return v;
end $$;
create temp table tr_1 as select pg_temp.fault() as id;
create temp table tr_b as select bug_report_id as id from pb.heal_incident where id = (select id from tr_1);
update pb.heal_incident set status = 'healed', healed_at = now() where fingerprint = 'tr:fault';
update pb.bug_report set status = 'fixed' where id = (select id from tr_b);
create temp table tr_2 as select pg_temp.fault() as id;
select test.eq('a fault that comes back keeps one report', (select bug_report_id from pb.heal_incident where id = (select id from tr_2)), (select id from tr_b));
select test.eq('and opens it again', (select status || ' ' || (what like 'The fault came back on %')::text from pb.bug_report where id = (select id from tr_b)), 'open true');
update pb.heal_incident set status = 'healed', healed_at = now() where fingerprint = 'tr:fault';
update pb.bug_report set status = 'closed' where id = (select id from tr_b);
create temp table tr_3 as select pg_temp.fault() as id;
select test.eq('one that was closed stays closed', (select status from pb.bug_report where id = (select id from tr_b)), 'closed');
insert into pb.todo (title, source, dedupe) values ('tr last month', 'agent_handback', 'agent:super_admin:agent_spend:pause:2026-01-01'), ('tr this month', 'agent_handback', 'agent:support:agent_spend:pause:' || to_char(now() at time zone 'UTC', 'YYYY-MM-01'));
update pb.heal_setting set enabled = true where id;
select app.job_heal(now());
select test.eq('a budget To do closes when its month is over', (select string_agg(title, ',') from pb.todo where title like 'tr % month' and done_at is null), 'tr this month');
insert into pb.card_approval (kind, payload, summary, requested_by) select 'setting', '{}', 'tr approval', id from pb.staff where role in ('admin', 'super_admin') order by id limit 1;
select app._adm_card_approval_decide((select id from pb.staff where id <> (select requested_by from pb.card_approval where summary = 'tr approval') and role in ('admin', 'super_admin') limit 1), jsonb_build_object('id', (select id from pb.card_approval where summary = 'tr approval'), 'approve', false));
select test.eq('the Admin who asked hears the answer', (select vars ->> 'title' from pb.staff_mail where dedupe = 'apprans:' || (select id from pb.card_approval where summary = 'tr approval')), 'Your request was declined');
commit;
