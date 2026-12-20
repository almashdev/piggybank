-- REQ-049: the site applies a known fix to a matching test error by itself (kit self-heal.sql.tmpl, playbook queue.outbox).
-- A test email fails on a passing provider error; the minute tick's engine (app.job_heal) opens an incident, matches the
-- playbook, sends the email again and checks that the error is gone. No person acts. The clock is moved 4 days ahead so the
-- rows earlier test files left do not count.
select test.suite('self heal known fix');
select now() + interval '4 days' as heal_now \gset
update pb.heal_setting set enabled = true where id;
update pb.heal_playbook set enabled = true, consecutive_failures = 0 where key = 'queue.outbox';
insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, status, attempts, send_after, last_error, created_at)
values ('heal_probe', 'heal-probe@example.test', 'Heal probe', '<p>x</p>', 'x', 'transactional', 'failed', 5, :'heal_now'::timestamptz - interval '40 minutes',
        'SES 503 Service Unavailable', :'heal_now'::timestamptz - interval '30 minutes')
returning id as heal_mail \gset
set role service_role;
select app.job_heal(:'heal_now') as heal_run \gset
reset role;
select test.eq('the engine sees the failed email as a problem', (select status from pb.heal_incident where fingerprint = 'queue:outbox_failed' and last_seen = :'heal_now'), 'healing');
select test.eq('it picks the known fix by itself', (select p.key || ' ' || a.action || ' ' || a.result from pb.heal_attempt a join pb.heal_incident i on i.id = a.incident_id
  join pb.heal_playbook p on p.id = a.playbook_id where i.fingerprint = 'queue:outbox_failed' and a.started_at = :'heal_now'), 'queue.outbox requeue_outbox ok');
select test.eq('the fix sends the email again', (select status || ' ' || (send_after = :'heal_now'::timestamptz)::text from pb.notification_outbox where id = :'heal_mail'), 'queued true');
set role service_role;
select app.job_heal(:'heal_now'::timestamptz + interval '11 minutes') as heal_check \gset
reset role;
select test.eq('the check after the fix: healed by the playbook', (select status || ' ' || healed_by from pb.heal_incident where fingerprint = 'queue:outbox_failed' and first_seen = :'heal_now'), 'healed playbook');
select test.eq('the attempt is verified', (select verified from pb.heal_attempt a join pb.heal_incident i on i.id = a.incident_id where i.fingerprint = 'queue:outbox_failed' and a.started_at = :'heal_now'), true);
select test.eq('no person was asked: no escalation', (select escalated_at from pb.heal_incident where fingerprint = 'queue:outbox_failed' and first_seen = :'heal_now'), null::timestamptz);
