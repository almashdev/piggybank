-- Phone alerts for the team (migration 0053, REQ-094).
select test.suite('staff_push');
delete from pb.native_push;
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000000d1', 'sp-admin@example.test', 'Sia Admin', 'admin', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000000d2', 'sp-sam@example.test', 'Sam Support', 'support', 'x', 'active'),
  ('00000000-0000-4000-8000-0000000000d3', 'sp-off@example.test', 'Ola Ended', 'support', 'x', 'ended');
select app.staff_native_push_put('00000000-0000-4000-8000-0000000000d1', repeat('p', 40), 'ios', 'Admin phone');
select app.staff_native_push_put('00000000-0000-4000-8000-0000000000d2', repeat('q', 40), 'android', 'Sam phone');
select test.throws('an ended staff member cannot register a phone', $$select app.staff_native_push_put('00000000-0000-4000-8000-0000000000d3', repeat('r', 40), 'ios')$$, 'sign-in');
select test.eq('registering the same phone again adds nothing', (app.staff_native_push_put('00000000-0000-4000-8000-0000000000d2', repeat('q', 40), 'android', 'Sam phone') and (select count(*) from pb.native_push) = 2), true);

select app._alert('lead_hot', 'urgent', 'A lead is hot', 'Jo Smith, jo@example.test', '/staff/leads/1', 'hot:1');
select test.eq('a team alert reaches every active staff phone', (select count(*) from pb.native_push_outbox), 2::bigint);
select test.eq('the alert carries the title, a fixed line and the page to open',
  (select payload ->> 'title' || '|' || (payload ->> 'body') || '|' || (payload ->> 'url') from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.staff_id = '00000000-0000-4000-8000-0000000000d2'),
  'A lead is hot|Open PiggyBank to read it.|/staff/leads/1');
select test.ok('no part of the alert body is in the payload', (select bool_and(payload::text !~ 'Smith') from pb.native_push_outbox));
select app._alert('lead_hot', 'urgent', 'A lead is hot', null, '/staff/leads/1', 'hot:1');
select test.eq('the same alert twice sends once', (select count(*) from pb.native_push_outbox), 2::bigint);

select app._alert('usage_cap', 'urgent', 'A daily ceiling was reached', null, '/admin/usage', 'cap:1', true);
select test.eq('an Admin alert reaches the Admin phone only', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where o.topic = 'staff' and o.payload ->> 'url' = '/admin/usage' and d.staff_id = '00000000-0000-4000-8000-0000000000d1'), 1::bigint);
select test.eq('and not the support phone', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where o.payload ->> 'url' = '/admin/usage' and d.staff_id = '00000000-0000-4000-8000-0000000000d2'), 0::bigint);

select app._alert('digest', 'digest', 'Weekly digest', null, '/staff', 'dg:1');
select test.eq('a digest is no phone alert', (select count(*) from pb.native_push_outbox where payload ->> 'title' = 'Weekly digest'), 0::bigint);

select app._todo('Send $1,250.00 back for case 12, then record it', '/staff/cases?id=1', 'finance', 'caseret:1');
select test.eq('a to-do is a phone alert', (select count(*) from pb.native_push_outbox where payload ->> 'url' = '/staff/cases?id=1'), 2::bigint);
select test.ok('a money amount in a title is hidden', (select bool_and(payload ->> 'title' = 'Send an amount back for case 12, then record it') from pb.native_push_outbox where payload ->> 'url' = '/staff/cases?id=1'));
select app._todo('Reply in the website chat', '/staff/chat/1', 'chat', 'chat:1');
select app._todo('My own note', null, 'manual', null);
select test.eq('a chat to-do and a manual to-do add no second alert', (select count(*) from pb.native_push_outbox where payload ->> 'title' in ('Reply in the website chat', 'My own note')), 0::bigint);

-- the person's own switch and quiet hours
insert into pb.staff_notify (staff_id, push_on) values ('00000000-0000-4000-8000-0000000000d2', false);
select app._alert('lead_unassigned', 'normal', 'A lead is waiting for an owner', null, '/staff/leads/2', 'un:2');
select test.eq('a person who turned alerts off gets none', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where o.payload ->> 'url' = '/staff/leads/2' and d.staff_id = '00000000-0000-4000-8000-0000000000d2'), 0::bigint);
select test.eq('the others still do', (select count(*) from pb.native_push_outbox o where o.payload ->> 'url' = '/staff/leads/2'), 1::bigint);

-- delivery is the existing minute tick
select test.eq('the sender is handed a staff alert with its token', (select count(*) from jsonb_array_elements(app.native_push_due(50)) e where e ->> 'token' = repeat('p', 40)), 4::bigint);

-- sign-out of the team retires the phone; a phone shared with a cardholder keeps the cardholder's alerts
select test.eq('team sign-out retires the phone', app.staff_native_push_remove('00000000-0000-4000-8000-0000000000d2', repeat('q', 40)), 1);
select test.ok('the phone is gone', (select gone_at is not null from pb.native_push where token = repeat('q', 40)));
select app._alert('lead_hot', 'urgent', 'Another', null, '/staff/leads/3', 'hot:3');
select test.eq('a retired phone gets nothing new', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where o.payload ->> 'url' = '/staff/leads/3' and d.token = repeat('q', 40)), 0::bigint);

update pb.setting set value = '"fake"' where key = 'issuer_mode';
select app.ch_login_start('sp@example.test', repeat('8', 63) || '1', 'sp1');
create temp table t_sp as select app.ch_login_finish(repeat('8', 63) || '1') as sid, null::uuid as holder;
update t_sp set holder = (select id from pb.cardholder where email = 'sp@example.test');
select app.ch_native_push_put((select sid from t_sp), repeat('p', 40), 'ios', 'Admin phone');
select app._push((select holder from t_sp), 'support', 'PiggyBank support replied', null, '/account');
select test.eq('one phone holds both sign-ins: the cardholder notice arrives', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.token = repeat('p', 40) and o.topic = 'support'), 1::bigint);
select app.ch_native_push_remove((select sid from t_sp), repeat('p', 40));
select test.ok('turning customer alerts off keeps the team phone', (select gone_at is null and staff_id is not null from pb.native_push where token = repeat('p', 40)));
select app.staff_native_push_remove('00000000-0000-4000-8000-0000000000d1');
select test.ok('turning the team off too retires it', (select gone_at is not null from pb.native_push where token = repeat('p', 40)));
