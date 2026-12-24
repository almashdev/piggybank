-- 0077: the notices, the status page, the attestation, the terms with 60 days of notice, and staff alerts by role.
select test.suite('notices, status, terms and staff alerts');
create temp table q (k text primary key, v text);
create function pg_temp.q(p text) returns text language sql as $$ select v from q where k = p $$;
create function pg_temp.qp(p text, v text) returns void language sql as $$ insert into q values (p, v) on conflict (k) do update set v = excluded.v $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
update pb.setting set value = 'true' where key in ('push_on', 'monthly_statement_on', 'reminders_on', 'digest_on');
select test.mk_staff('CommsAdmin', 'admin'), test.mk_staff('CommsSupport', 'support');
select pg_temp.qp('adm', test.id('staff:CommsAdmin')::text), pg_temp.qp('sup', test.id('staff:CommsSupport')::text);
select pg_temp.qp('a', app.bot_start(976001, 'commsa', 'Ann', null) ->> 'id');
update pb.cardholder set email = 'comms-ann@example.test' where id = pg_temp.q('a')::uuid;

-- ---------------------------------------------------------------- notices
select pg_temp.qp('b', app.bot_start(976002, 'commsb', 'Bo', (select referral_code from pb.cardholder where telegram_user_id = 976001)) ->> 'id');
select test.ok('the referrer hears that a friend joined, once, and never who', (select count(*) = 1 and bool_and(title || body !~* 'commsb|976002') from pb.holder_notice where cardholder_id = pg_temp.q('a')::uuid and code = 'friend_joined'));
select app._post('commstest:1', 'adjust', pg_temp.q('a')::uuid, 'test', '1', 'Test money', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', pg_temp.q('a'), 'c', 20000), jsonb_build_object('k', 'adjust', 'c', -20000)));
select app._tier_buy_from_balance(pg_temp.q('a')::uuid, 'truffle', 'the cardholder');
select test.ok('a bought tier has a receipt with the amount, the end date and the balance', (select vars ->> 'amount' = app._usd((app._tier('truffle')).paid_price_cents) and vars ->> 'balance' = app._usd(20000 - (app._tier('truffle')).paid_price_cents) and vars ->> 'until' ~ '^[A-Z][a-z]+ \d+, \d{4}$' from pb.card_mail where cardholder_id = pg_temp.q('a')::uuid and code = 'tier_receipt'));
select app.comms_tick();
select test.eq('no renewal notice a year before', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.q('a')::uuid and code = 'tier_renewal'), 0::bigint);
update pb.cardholder set tier_paid_until = now() + interval '29 days' where id = pg_temp.q('a')::uuid;
select app.comms_tick(), app.comms_tick();
select test.eq('one renewal notice 30 days before', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.q('a')::uuid and code = 'tier_renewal'), 1::bigint);
update pb.cardholder set tier_paid_until = now() + interval '6 days' where id = pg_temp.q('a')::uuid;
select app.comms_tick();
select test.ok('and one more a week before', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.q('a')::uuid and code = 'tier_renewal' and title like '%in 6 days'));

-- licence invoices
insert into pb.business (id, name, slug, status, billing_email) values (test.id('comms-biz'), 'Comms Travel', 'comms-travel', 'active', 'bills@example.test');
insert into pb.licence_invoice (id, number, business_id, period, amount, token, network, address, pay_amount, due_at)
  values (test.id('comms-li'), 'LI-900001', test.id('comms-biz'), date_trunc('month', now())::date, 100, 'USDT', 'trc20', 'TADDRESSEXAMPLE00000000000000001', 100.009500, now() + interval '10 days');
select app.comms_tick();
select test.eq('an invoice due in ten days sends nothing yet', (select count(*) from pb.comms_mail where to_address = 'bills@example.test'), 0::bigint);
update pb.licence_invoice set due_at = now() + interval '2 days' where id = test.id('comms-li');
select app.comms_tick(), app.comms_tick();
update pb.licence_invoice set due_at = now() - interval '1 day' where id = test.id('comms-li');
select app.comms_tick(), app.comms_tick();
select app._licence_seen(test.id('comms-li'), 'txcomms000001', 100.009500, 99);
select app.comms_tick();
select test.eq('due, overdue and paid each send one email', (select string_agg(code, ',' order by id) from pb.comms_mail where to_address = 'bills@example.test'), 'licence_due,licence_overdue,licence_paid');
select test.ok('no receiving address in the email', (select bool_and(vars::text not like '%TADDRESS%') from pb.comms_mail where to_address = 'bills@example.test'));

-- an applicant's result
insert into pb.job_posting (id, slug, title, summary, body, status) values (test.id('comms-job'), 'comms-job', 'Support person', 'A role to test the result email.', 'Text', 'open');
insert into pb.job_application (id, posting_id, name, email) values (test.id('comms-app'), test.id('comms-job'), 'Sam Example', 'comms-sam@example.test');
select app._job_application_set(pg_temp.q('adm')::uuid, jsonb_build_object('id', test.id('comms-app'), 'status', 'reviewing'));
select test.eq('reading an application sends nothing', (select count(*) from pb.comms_mail where to_address = 'comms-sam@example.test'), 0::bigint);
select app._job_application_set(pg_temp.q('adm')::uuid, jsonb_build_object('id', test.id('comms-app'), 'status', 'declined')), app._job_application_set(pg_temp.q('adm')::uuid, jsonb_build_object('id', test.id('comms-app'), 'status', 'declined'));
select test.eq('the applicant hears the result once', (select string_agg(vars ->> 'result', ',') from pb.comms_mail where to_address = 'comms-sam@example.test'), 'declined');

-- ---------------------------------------------------------------- status
select test.ok('a part nobody checks is unknown, never working', (select c ->> 'status' = 'unknown' from jsonb_array_elements(app.status_public() -> 'components') c where c ->> 'key' = 'topups_dogecoin'));
select app.status_probe('{"topups_dogecoin": {"ok": true}}');
select test.ok('a checked part shows its state', (select c ->> 'status' = 'operational' from jsonb_array_elements(app.status_public() -> 'components') c where c ->> 'key' = 'topups_dogecoin'));
select app.status_probe('{"web": {"ok": true}}');
update pb.status_component set checked_at = now() - interval '61 minutes' where key = 'web';
select pg_temp.qp('web_n', (select sum(n)::text from pb.status_day where component = 'web')), pg_temp.qp('web_ok', (select sum(ok_n)::text from pb.status_day where component = 'web'));
select app.status_probe('{"web": {"ok": true}}');
select test.ok('an hour with no check of the website counts as down', (select sum(n) - pg_temp.q('web_n')::int between 59 and 62 and sum(ok_n) = pg_temp.q('web_ok')::int + 1 from pb.status_day where component = 'web'));

select pg_temp.qp('inc', app._incident('email', 'Email is late', 'minor', 'We are looking at it.', null, false)::text);
select test.eq('with no channel set nothing is posted, and the page names none', (select count(*)::text from pb.tg_message where body like '%Email is late%') || coalesce(app.status_public() ->> 'channel', '-'), '0-');
select app.status_channel_set(-100976, 'ExampleStatus');
select test.throws('a bad address is refused', $$select app.status_sub_ask('nobody')$$, 'valid email');
select test.ok('a new address is asked to confirm', app.status_sub_ask('Sub@Example.test') and app.status_sub_ask('waiting@example.test'));
select test.ok('confirming works', app.status_sub_confirm('sub@example.test'));
select app._incident_update(pg_temp.q('inc')::uuid, 'resolved', 'It is fixed.', null);
select test.ok('an update goes to the channel through the bot queue, with the status link', (select count(*) = 1 and bool_and(send_status = 'queued' and body like '%Email is late%It is fixed.%' and buttons::text like '%/status%') from pb.tg_message where chat_id = -100976));
select test.eq('the channel never shows in the team inbox', (select status from pb.tg_chat where chat_id = -100976), 'closed');
select test.eq('only a confirmed address gets the email', (select string_agg(to_address, ',') from pb.comms_mail where code = 'status_incident'), 'sub@example.test');
select test.ok('a confirmed address is not asked again, and can stop', not app.status_sub_ask('sub@example.test') and app.status_sub_stop('sub@example.test'));
select test.eq('stopping removes the address', (select count(*) from pb.status_sub where email = 'sub@example.test'), 0::bigint);
select app.status_channel_set(null, null);
select test.ok('the server facts name every network on offer', (select f -> 'networks' ? 'bitcoin' and f -> 'networks' ? 'bep20' and not f -> 'networks' ? 'xrpl' from app.status_facts() f));

-- ---------------------------------------------------------------- transparency
select test.throws('this month cannot be attested yet', format($$select app._adm_attestation_save(%L, jsonb_build_object('month', to_char(now(), 'YYYY-MM'), 'balances_usd', 1, 'points_usd', 1, 'held_usd', 1, 'attested_by', 'Example Audit'))$$, pg_temp.q('adm')), 'after it has ended');
select test.eq('no attestation yet: the public list is empty', jsonb_array_length(app.transparency_public() -> 'attestations'), 0);
select app._adm_attestation_save(pg_temp.q('adm')::uuid, jsonb_build_object('month', '2026-01', 'balances_usd', 1000.5, 'points_usd', 20, 'held_usd', 1100, 'attested_by', 'Example Audit', 'file', jsonb_build_object('key', 'attest/2026-01.pdf', 'name', 'jan.pdf', 'sha256', repeat('a', 64), 'bytes', 10)));
select app._adm_attestation_save(pg_temp.q('adm')::uuid, jsonb_build_object('month', '2026-01', 'balances_usd', 1000.75, 'points_usd', 20, 'held_usd', 1100, 'attested_by', 'Example Audit'));
select test.ok('a month is corrected in place and keeps its file', (select jsonb_array_length(t -> 'attestations') = 1 and t #>> '{attestations,0,balances_cents}' = '100075' and (t #>> '{attestations,0,file}')::boolean from app.transparency_public() t));
select test.ok('the storage key is never public', app.transparency_public()::text not like '%attest/2026%' and app._adm_transparency(null, '{}')::text not like '%attest/2026%');
select test.ok('test numbers are not live numbers', app.transparency_public() ->> 'live' = 'false');
select test.ok('the incident log has how long it took', (select i ? 'minutes' from jsonb_array_elements(app.transparency_public() -> 'incidents') i where i ->> 'title' = 'Email is late'));

-- ---------------------------------------------------------------- the terms
select pg_temp.qp('r', app._setting_set(pg_temp.q('adm')::uuid, '{"key": "card_points_expiry_months", "value": 6}')::text);
select test.ok('a shorter expiry waits: the setting is unchanged and the Admin is told', app._setting_num('card_points_expiry_months', 0) = 12 and pg_temp.q('r') like '%This starts on%');
select test.ok('it starts 60 days ahead at the earliest', (select effective_at >= now() + interval '60 days' and announce from pb.terms_change where key = 'card_points_expiry_months' and applied_at is null and cancelled_at is null));
select app.comms_tick(), app.comms_tick();
select test.eq('every active cardholder is told, once', (select count(*) from pb.holder_notice where dedupe like 'terms:' || (select id from pb.terms_change where key = 'card_points_expiry_months') || ':%'), (select count(*) from pb.cardholder where status = 'active'));
select test.ok('the notice says both values', (select vars ->> 'old' like '%12 months%' and vars ->> 'new' like '%6 months%' from pb.card_mail where cardholder_id = pg_temp.q('a')::uuid and code = 'rewards_terms_change' and vars::text like '%6 months%'));
select test.eq('it is not applied before its day', app._setting_num('card_points_expiry_months', 0), 12::numeric);
update pb.terms_change set effective_at = now() - interval '1 minute' where key = 'card_points_expiry_months' and applied_at is null;
select app.comms_tick();
select test.eq('on its day it is applied, and logged once', app._setting_num('card_points_expiry_months', 0)::text || (select count(*)::text from pb.terms_change where key = 'card_points_expiry_months'), '61');
select app._setting_set(pg_temp.q('adm')::uuid, '{"key": "card_points_expiry_months", "value": 12}');
select test.ok('a better change starts at once and is in the changelog', app._setting_num('card_points_expiry_months', 0) = 12 and app.terms_public() -> 'changes' @> '[{"old": "points expire after 6 months without a card payment", "new": "points expire after 12 months without a card payment", "coming": false}]');
select test.ok('a higher fee needs a second Admin first', (app._setting_set(pg_temp.q('adm')::uuid, '{"key": "card_fund_fee_bps", "value": 500}') ->> 'waiting')::boolean and not exists (select 1 from pb.terms_change where key = 'card_fund_fee_bps' and applied_at is null));
select test.mk_staff('CommsSecond', 'admin');
select test.ok('approved, it waits for the notice and the Admin is told', app._adm_card_approval_decide(test.id('staff:CommsSecond'), jsonb_build_object('id', (select id from pb.card_approval where kind = 'setting' and decided_at is null and payload ->> 'key' = 'card_fund_fee_bps'), 'approve', true)) ->> 'say' like '%after the notice%' and app._setting_num('card_fund_fee_bps', 0) = 400);
select app._adm_terms_cancel(pg_temp.q('adm')::uuid, jsonb_build_object('id', (select id from pb.terms_change where key = 'card_fund_fee_bps' and applied_at is null and cancelled_at is null)));
select test.ok('a waiting fee change can be stopped and leaves the public log', app._setting_num('card_fund_fee_bps', 0) = 400 and app._terms_log()::text not like '%5% of each top-up%');
update pb.setting set value = '0.6' where key = 'card_point_value_cents';
select test.ok('a point value changed by any other way is in the changelog too', app._terms_log() @> '[{"new": "1 point = 0.6 cents"}]');
update pb.setting set value = '0.5' where key = 'card_point_value_cents';
insert into pb.card_tier select (jsonb_populate_record(t, jsonb_build_object('version', t.version + 1, 'points_per_usd', t.points_per_usd / 2, 'effective_from', now()))).* from app._tier('vault') t;
select test.ok('a lower tier rate waits 60 days even when it was asked for today', (select effective_from >= now() + interval '59 days' from pb.card_tier where key = 'vault' order by version desc limit 1) and (app._tier('vault')).points_per_usd = 4);
delete from pb.card_tier where key = 'vault' and effective_from > now();
select test.ok('the terms page reads the live rules', (select t ->> 'min_redeem' = '2000' and jsonb_array_length(t -> 'tiers') = 3 and jsonb_array_length(t -> 'no_points') > 5 from app.terms_public() t));

-- ---------------------------------------------------------------- staff alerts by role
select app._staff_alert('A post to approve', 'Text', '/staff/social', 'socman:comms1', 'staff');
select test.eq('by default both roles get the email', (select count(*) from pb.staff_mail where dedupe like 'socman:comms1:%' and staff_id in (pg_temp.q('adm')::uuid, pg_temp.q('sup')::uuid)), 2::bigint);
select app._adm_staff_alert_set(pg_temp.q('adm')::uuid, '{"event": "social", "role": "support", "email": false, "push": false, "telegram": false}');
select app._staff_alert('Another post to approve', 'Text', '/staff/social', 'socman:comms2', 'staff');
select test.eq('support switched off: only the Admin gets it', (select string_agg(staff_id::text, ',') from pb.staff_mail where dedupe like 'socman:comms2:%' and staff_id in (pg_temp.q('adm')::uuid, pg_temp.q('sup')::uuid)), pg_temp.q('adm'));
select app._adm_staff_alert_set(pg_temp.q('adm')::uuid, jsonb_build_object('event', 'social', 'role', 'admin', 'email', true, 'push', true, 'telegram', true,
  'quiet_from', extract(hour from now() at time zone 'America/Toronto')::int::text, 'quiet_to', ((extract(hour from now() at time zone 'America/Toronto')::int + 3) % 24)::text));
select app._staff_alert('A night post', 'Text', '/staff/social', 'socman:comms3', 'staff');
select test.ok('in quiet hours the email waits for their end', (select send_after > now() + interval '1 hour' from pb.staff_mail where dedupe = 'socman:comms3:' || pg_temp.q('adm')));
select test.ok('and push stays silent', not app._staff_allows('admin', 'social', 'push') and app._staff_allows('admin', 'cases', 'push'));
select app.staff_native_push_put(pg_temp.q('sup')::uuid, repeat('w', 40), 'ios', 'Support phone');
select app._todo('A social to-do', '/staff/social', 'socman', 'comms:todo1'), app._todo('A case to-do', '/staff/cases', 'case', 'comms:todo2');
select test.eq('the phone alert follows the rule', (select string_agg(o.payload ->> 'title', ',') from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.staff_id = pg_temp.q('sup')::uuid), 'A case to-do');
select test.throws('somebody must hear about support', format($$select app._adm_staff_alert_set(%L, jsonb_build_object('event', 'support', 'role', r, 'email', false, 'push', false, 'telegram', false)) from unnest(array['super_admin', 'admin', 'support']) r$$, pg_temp.q('adm')), 'at least one role');
select test.throws('one quiet hour alone is refused', format($$select app._adm_staff_alert_set(%L, '{"event": "social", "role": "admin", "quiet_from": "22"}')$$, pg_temp.q('adm')), 'both quiet hours');
select test.eq('every event has a rule for each role and channel', (select count(*) from pb.staff_alert_event e, unnest(array['super_admin', 'admin', 'support']) r, unnest(array['email', 'push', 'telegram']) c where (e.event <> 'digest' or c = 'email') and not exists (select 1 from pb.staff_alert_rule x where x.event = e.event and x.role = r and x.channel = c)), 0::bigint);

-- the daily summary
delete from pb.reminder where kind = 'staff_digest';
update pb.setting set value = '0' where key = 'digest_hour_utc';
insert into pb.todo (title, url, source, created_at) values ('Comms admin thing', '/admin/cards', 'finance', now() - interval '400 days');
insert into pb.staff_notify (staff_id, email_on) values (pg_temp.q('sup')::uuid, true) on conflict (staff_id) do update set email_on = true;
create temp table dg as select x from jsonb_array_elements(app.reminders_due()) x where x ->> 'code' = 'staff_daily_digest';
select test.ok('the summary lists what waits longest, for an Admin', (select x #>> '{vars,items}' like 'Comms admin thing (400 days)%' from dg where x ->> 'to' = (select email::text from pb.staff where id = pg_temp.q('adm')::uuid)));
select test.ok('support does not see an Admin to-do', (select x #>> '{vars,items}' not like '%Comms admin thing%' from dg where x ->> 'to' = (select email::text from pb.staff where id = pg_temp.q('sup')::uuid)));
delete from pb.reminder where kind = 'staff_digest';
update pb.staff_notify set email_on = false where staff_id = pg_temp.q('sup')::uuid;
select test.eq('a person who switched the summary off gets none', (select count(*) from jsonb_array_elements(app.reminders_due()) x where x ->> 'code' = 'staff_daily_digest' and x ->> 'to' = (select email::text from pb.staff where id = pg_temp.q('sup')::uuid)), 0::bigint);
-- a digest is one update a line
insert into pb.notify_setting (cardholder_id, frequency) values (pg_temp.q('a')::uuid, 'daily') on conflict (cardholder_id) do update set frequency = 'daily', last_digest_at = null;
update pb.holder_notice set held = true where cardholder_id = pg_temp.q('a')::uuid;
select test.ok('the held updates are lines, not one sentence', (select x ->> 'titles' like E'%\n%' and x ->> 'titles' not like '%; %' from jsonb_array_elements(app.notify_digest_due()) x where x ->> 'to' = 'comms-ann@example.test'));
drop table dg;
