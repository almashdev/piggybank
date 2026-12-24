-- Phone alerts for the native app (migration 0050, REQ-070).
select test.suite('phone_alerts');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select app.ch_login_start('pa@example.test', repeat('9', 63) || '1', 'pa1');
create temp table t_pa as select app.ch_login_finish(repeat('9', 63) || '1') as sid, null::uuid as holder;
update t_pa set holder = (select id from pb.cardholder where email = 'pa@example.test');
select app.ch_native_push_put((select sid from t_pa), repeat('a', 40), 'ios', 'Test phone');

select app._push((select holder from t_pa), 'support', 'PiggyBank support replied', 'my secret card question', '/account');
select test.eq('a cardholder notice queues one phone alert, whatever the web push switch says', (select count(*) from pb.native_push_outbox), 1::bigint);
select test.eq('the alert carries the title and a fixed line, never the message text',
  (select payload ->> 'title' || '|' || (payload ->> 'body') from pb.native_push_outbox), 'PiggyBank support replied|Open PiggyBank to read it.');
select test.ok('no part of the message text is in the payload', (select payload::text !~ 'secret' from pb.native_push_outbox));
select app._push(null, 'support', 'A cardholder wrote to support', null, '/staff/cardholders');
select test.eq('a team notice is not a phone alert', (select count(*) from pb.native_push_outbox), 1::bigint);

select test.eq('the sender is handed the due alert with its token', (select app.native_push_due(10) -> 0 ->> 'token'), repeat('a', 40));
select test.eq('it is not handed out again at once', jsonb_array_length(app.native_push_due(10)), 0);
select app.native_push_done(jsonb_build_object('results', jsonb_build_array(jsonb_build_object('id', (select id from pb.native_push_outbox where topic = 'support'), 'outcome', 'sent'))));
select test.eq('sent is recorded', (select status from pb.native_push_outbox where topic = 'support'), 'sent');
select test.ok('the phone remembers the send', (select last_sent_at is not null from pb.native_push where token = repeat('a', 40)));

select test.eq('the test alert reaches the cardholder''s phone', app.ch_native_push_test((select sid from t_pa)), 1);
select test.throws('a stranger cannot send a test alert', $$select app.ch_native_push_test(gen_random_uuid())$$, 'sign-in');
select app.native_push_done(jsonb_build_object('results', jsonb_build_array(jsonb_build_object('id', (select max(id) from pb.native_push_outbox), 'outcome', 'gone'))));
select test.ok('a removed app retires its phone', (select gone_at is not null from pb.native_push where token = repeat('a', 40)));
select app._push((select holder from t_pa), 'support', 'Again', null, '/account');
select test.eq('a retired phone gets nothing new', (select count(*) from pb.native_push_outbox), 2::bigint);

-- three refusals in a row retire a phone
select app.ch_native_push_put((select sid from t_pa), repeat('b', 40), 'android', 'Other phone');
do $$ declare i int; begin
  for i in 1..3 loop
    perform app._push((select holder from t_pa), 'support', 'Refused ' || i, null, '/account');
    update pb.native_push_outbox set send_after = now() where status = 'queued';
    perform app.native_push_done(jsonb_build_object('results', (select jsonb_agg(jsonb_build_object('id', id, 'outcome', 'refused', 'error', '400')) from pb.native_push_outbox where status = 'queued' and device_id = (select id from pb.native_push where token = repeat('b', 40)))));
  end loop;
end $$;
select test.ok('three refusals retire the phone', (select gone_at is not null from pb.native_push where token = repeat('b', 40)));
