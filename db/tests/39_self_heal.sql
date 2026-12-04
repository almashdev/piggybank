-- Site errors, self-healing and the Admin's quiet inbox (migration 0042).
select test.suite('self_heal');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000000a1', 'heal-admin@example.test', 'Hana Admin', 'admin', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000000a2', 'heal-sam@example.test', 'Sam Support', 'support', 'x', 'active');

-- site errors: a crash is one quiet To do, a message loses addresses and numbers, a bad path is skipped, one address is limited
select test.eq('a crash is logged', app.site_error_log('{"kind":"crash","path":"/fees","message":"Boom for kim@example.test at +1 555 0101 99","ip_key":"ipa"}'), 'ok');
select test.eq('the message keeps no address or number', (select count(*) from pb.site_error where message ~ '(@example|555)'), 0::bigint);
select app.site_error_log('{"kind":"crash","path":"/faq","message":"Boom for lee@example.test at +1 555 0102 77","ip_key":"ipb"}');
select test.eq('the same error again is still one open To do', (select count(*) from pb.todo where source = 'crash' and done_at is null), 1::bigint);
select test.eq('the crash To do lists both pages', (select cardinality(pages) from pb.crash_group limit 1), 2);
select test.eq('a web address is not a path', app.site_error_log('{"kind":"crash","path":"https://x.example.test/a","message":"x"}'), 'skipped');
select test.eq('a path over 300 characters is skipped', app.site_error_log(jsonb_build_object('kind', 'crash', 'path', '/' || repeat('a', 300), 'message', 'x')), 'skipped');
select test.eq('a path with a space is skipped', app.site_error_log('{"kind":"crash","path":"/a b","message":"x"}'), 'skipped');
select test.eq('an unknown kind is skipped', app.site_error_log('{"kind":"other","path":"/a","message":"x"}'), 'skipped');
do $$ declare i int; r text; begin for i in 1..12 loop r := app.site_error_log('{"kind":"crash","path":"/rate","message":"Rate test","ip_key":"flood"}'); end loop; perform test.eq('one address is limited to 10 an hour', r, 'limited'); end $$;
select test.eq('crash reports raise no alert or email', (select count(*) from pb.alert where code like 'self_heal%'), 0::bigint);
update pb.crash_group set last_at = now() - interval '25 hours';
select test.eq('crash To dos with no report for 24 hours close', app.crash_todos_sweep(), 2);
select test.ok('the sweep is in the audit chain', exists (select 1 from pb.audit_log where action = 'crash_todos_sweep'));

-- self-healing: money is refused by the action itself and escalated at once
select app.heal_tick_report('[{"name":"ledger","ok":false,"error":"timeout while posting a payout"},{"name":"telegram","ok":false,"error":"socket hang up"},{"name":"payments","ok":false,"error":"x"},{"name":"heal","ok":false,"error":"x"}]'::jsonb);
select app.job_heal();
select test.eq('a failed money job opens a money incident', (select money from pb.heal_incident where key = 'ledger'), true);
select test.throws('heal_run_action refuses a money incident', $$select app._heal_run_action('rerun_job', '{"job":"ledger"}'::jsonb, i) from pb.heal_incident i where i.key = 'ledger'$$, 'Money is never fixed automatically');
select test.throws('heal_run_action refuses a money job by name', $$select app._heal_run_action('rerun_job', '{"job":"payments"}'::jsonb, i) from pb.heal_incident i where i.key = 'telegram'$$, 'Money is never fixed automatically');
select test.throws('heal_run_action refuses an action not on the list', $$select app._heal_run_action('drop_everything', '{}'::jsonb, i) from pb.heal_incident i where i.key = 'telegram'$$, 'Not a whitelisted action');
select test.eq('issuer and top-up jobs count as money', app._heal_is_money('tick', 'issuer_commands', null) and app._heal_is_money('tick', 'x', 'top-up failed'), true);
select test.eq('the engine ignores its own job', (select count(*) from pb.heal_incident where key = 'heal'), 0::bigint);
select test.eq('the money incident is escalated at once, never tried', (select status || attempts::text from pb.heal_incident where key = 'ledger'), 'escalated0');
select test.ok('the escalation makes a To do and a bug report', (select todo_id is not null and bug_report_id is not null from pb.heal_incident where key = 'ledger'));
select test.eq('and one urgent alert for the Admins only', (select count(*) from pb.alert where code = 'self_heal_escalated' and admin_only and tier = 'urgent' and title like '%ledger%'), 1::bigint);
select test.eq('a plain job failure gets a safe fix (run again)', (select count(*) from pb.heal_attempt a join pb.heal_incident i on i.id = a.incident_id where i.key = 'telegram' and a.action = 'rerun_job'), 1::bigint);
select test.eq('the tick is told to run that job again once', app.heal_tick_report('[]'::jsonb)::text, '["telegram"]');
select test.eq('and only once', app.heal_tick_report('[]'::jsonb)::text, '[]');
select app.heal_tick_report('[{"name":"telegram","ok":true}]'::jsonb);
select app.job_heal(now() + interval '5 minutes');
select test.eq('the incident clears when the job passes', (select status from pb.heal_incident where key = 'telegram'), 'healed');
select test.eq('the engine writes to the audit chain', (select count(*) > 0 from pb.audit_log where action like 'heal_%'), true);
select test.ok('the audit chain still verifies', app.audit_chain_ok());
select test.eq('only an Admin reads self-healing', (select count(*) from (select app._heal_status('00000000-0000-4000-8000-0000000000a1', '{}')) x), 1::bigint);
select test.throws('support cannot read self-healing', $$select app._heal_status('00000000-0000-4000-8000-0000000000a2', '{}')$$, 'Only an Admin');
select test.throws('support cannot resolve an incident', $$select app._heal_resolve('00000000-0000-4000-8000-0000000000a2', '{}')$$, 'Only an Admin');
select test.throws('a money incident cannot be saved as a fix', format($q$select app._heal_save_fix('00000000-0000-4000-8000-0000000000a1', '{"incident":"%s","action":"recheck"}')$q$, (select id from pb.heal_incident where key = 'ledger')), 'money');
select test.eq('an Admin resolves an escalated incident', app._heal_resolve('00000000-0000-4000-8000-0000000000a1', jsonb_build_object('incident', (select id from pb.heal_incident where key = 'ledger'), 'note', 'Checked by hand'))->>'status', 'healed');
select test.eq('the server and the door tables are closed to the browser roles', (select count(*) from information_schema.role_table_grants where table_schema = 'pb' and table_name like any (array['heal_%', 'site_error', 'crash_group', 'admin_%']) and grantee in ('anon', 'authenticated', 'PUBLIC', 'service_role')), 0::bigint);

-- the Admin's quiet inbox: a staff email to an Admin waits for the daily email unless its kind goes at once
select app.email_queue('{"to":"heal-admin@example.test","code":"staff_alert","subject":"A held referral","html":"x","text":"x","category":"staff"}');
select test.eq('a held kind is suppressed in the outbox, with the reason', (select status || ':' || last_error from pb.notification_outbox where subject = 'A held referral'), 'suppressed:admin digest');
select app.email_queue('{"to":"heal-admin@example.test","code":"staff_site_alert","subject":"Stuck","html":"x","text":"x","category":"staff"}');
select test.eq('a kind set to at once is queued', (select status from pb.notification_outbox where subject = 'Stuck'), 'queued');
select app.email_queue('{"to":"heal-sam@example.test","code":"staff_alert","subject":"For Sam","html":"x","text":"x","category":"staff"}');
select test.eq('mail to a non-admin team member is untouched', (select status from pb.notification_outbox where subject = 'For Sam'), 'queued');
select app.email_queue('{"to":"holder@example.test","code":"cardholder_digest","subject":"Hello holder","html":"x","text":"x","category":"transactional"}');
select test.eq('mail to a cardholder is untouched', (select status from pb.notification_outbox where subject = 'Hello holder'), 'queued');
select app.email_queue('{"to":"heal-admin@example.test","code":"staff_invite","subject":"Invite","html":"x","text":"x","category":"staff"}');
select test.eq('a locked kind always goes at once', (select status from pb.notification_outbox where subject = 'Invite'), 'queued');
select test.eq('the daily email waits for 07:00 Toronto', (select count(*) from app._admin_digest_due((current_date::timestamp + interval '2 hours') at time zone 'America/Toronto')), 0::bigint);
update pb.admin_digest_line set created_at = now() - interval '2 days';
select test.eq('then one email per Admin lists the held lines', (select jsonb_array_length(lines) from app._admin_digest_due(((current_date + 1)::timestamp + interval '9 hours') at time zone 'America/Toronto') where email = 'heal-admin@example.test'), 1);
select test.eq('it is marked sent once', app.admin_digest_done('00000000-0000-4000-8000-0000000000a1', (select jsonb_agg(l.id) from pb.admin_digest_line l)), 1);
select test.eq('an Admin may choose off for a kind', app._email_rule_set('00000000-0000-4000-8000-0000000000a1', '{"template":"staff_alert","mode":"off"}') ->> 'mode', 'off');
select test.throws('a locked kind cannot be switched off', $$select app._email_rule_set('00000000-0000-4000-8000-0000000000a1', '{"template":"staff_invite","mode":"off"}')$$, 'always goes at once');
select test.throws('support cannot set the rules', $$select app._email_rule_set('00000000-0000-4000-8000-0000000000a2', '{"template":"staff_alert","mode":"off"}')$$, 'Only an Admin');

-- REQ-178 (migration 0043): a new staff agreement version is one tap for someone who signed an earlier one
update pb.staff set name = 'Hana Admin' where id = '00000000-0000-4000-8000-0000000000a1';
insert into pb.staff_agreement (staff_id, version, engagement, typed_name, drawn_png) values ('00000000-0000-4000-8000-0000000000a1', 'old-test', 'employee', 'Hana Admin', 'data:image/png;base64,' || repeat('A', 300));
select test.eq('an earlier signature is reported', (app._agreement_state('00000000-0000-4000-8000-0000000000a1', '{}') ->> 'signed_before')::boolean, true);
select test.eq('the one-tap state knows a drawing is on file', (app._agreement_state('00000000-0000-4000-8000-0000000000a1', '{}') ->> 'can_tap')::boolean, true);
select test.eq('a person who never signed is not signed_before', (app._agreement_state('00000000-0000-4000-8000-0000000000a2', '{}') ->> 'signed_before')::boolean, false);
select test.throws('one tap is refused with no earlier signature', $$select app._agreement_sign('00000000-0000-4000-8000-0000000000a2', '{"again": true}')$$, 'Draw your signature');
select test.eq('one tap signs the current version', (app._agreement_sign('00000000-0000-4000-8000-0000000000a1', '{"again": true}') ->> 'ok')::boolean, true);
select test.eq('the one-tap acceptance carries the drawing on file', (select drawn_png is not null from pb.staff_agreement where staff_id = '00000000-0000-4000-8000-0000000000a1' and version = app._setting_text('staff_agreement_version', '1')), true);
select test.eq('and stores it with the version and the person', (select count(*) from pb.staff_agreement where staff_id = '00000000-0000-4000-8000-0000000000a1' and version = app._setting_text('staff_agreement_version', '1')), 1::bigint);
select test.eq('a link token in a path is not kept', app.site_error_log('{"kind":"crash","path":"/unsubscribe/abcdefghijklmnopqrstuvwxyz0123","message":"Boom with abcdefghijklmnopqrstuvwxyz0123456789 inside","ip_key":"ipt"}'), 'ok');
select test.eq('the stored path and message hold no token', (select count(*) from pb.site_error where path ~ 'abcdefghij' or message ~ 'abcdefghij'), 0::bigint);
