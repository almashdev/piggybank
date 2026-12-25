-- The findings of the fresh review of REQ-075 to REQ-084 (migration 0084). Each check fails without its fix.
select test.suite('review fixes');
update pb.setting set value = '"fake"' where key in ('issuer_mode', 'payments_mode');
create temp table t_rf (k text primary key, v text);
create function pg_temp.c(p text) returns text language sql as $$ select v from t_rf where k = p $$;
create function pg_temp.put(p text, v text) returns void language sql as $$ insert into t_rf values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.holder(p_key text, p_age interval default '0') returns void language plpgsql as $$
declare h uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  insert into pb.cardholder (id, email, terms_accepted, last_sign_in_at) values (h, 'rf-' || p_key || '@example.test', app._setting_text('terms_version', '1'), now());
  insert into pb.cardholder_session (id, cardholder_id, created_at, expires_at) values (s, h, now() - p_age, now() + interval '1 day');
  perform pg_temp.put(p_key, h::text); perform pg_temp.put(p_key || '_s', s::text);
end $$;
create function pg_temp.passkey(p_key text) returns void language sql as $$
  insert into pb.passkey (id, cardholder_id, public_key, alg, name) values ('rf-' || p_key || repeat('0', 20), pg_temp.c(p_key)::uuid, repeat('k', 80), -7, 'Laptop') $$;
select pg_temp.put('ann', test.mk_staff('RfAnn', 'admin')::text), pg_temp.put('bob', test.mk_staff('RfBob', 'admin')::text);

-- ---------------------------------------------------------------- 1. a session alone sets no first PIN and no codes
select pg_temp.holder('old', '10 days');
select test.throws('an old session without a PIN cannot set one', format($$select app.ch_do(%L, 'pin_set', '{"new_pin": "482916"}')$$, pg_temp.c('old_s')), 'Sign out and sign in again');
select test.throws('nor make recovery codes', format($$select app.ch_do(%L, 'recovery_new', '{}')$$, pg_temp.c('old_s')), 'Sign out and sign in again');
update pb.cardholder set password_hash = 'scrypt$x' where id = pg_temp.c('old')::uuid;
select test.throws('with a password, the password is asked for', format($$select app.ch_do(%L, 'pin_set', '{"new_pin": "482916"}')$$, pg_temp.c('old_s')), 'current password');
select app.ch_prove(pg_temp.c('old_s')::uuid, '{"pw_ok": true}');
select test.eq('and then the PIN is set', app.ch_do(pg_temp.c('old_s')::uuid, 'pin_set', '{"new_pin": "482916"}') ->> 'ok', 'true');
select pg_temp.holder('new');
select test.eq('right after a sign-in nothing more is asked', (app.ch_do(pg_temp.c('new_s')::uuid, 'recovery_new', '{}') ->> 'ok') || (app.ch_do(pg_temp.c('new_s')::uuid, 'pin_set', '{"new_pin": "482916"}') ->> 'ok'), 'truetrue');

-- ---------------------------------------------------------------- 2. recovery and "Not me" end every other way in
select pg_temp.passkey('new');
update pb.cardholder set password_hash = 'scrypt$x', password_set_at = now() where id = pg_temp.c('new')::uuid;
insert into pb.cardholder_login (token_hash, cardholder_id, email, expires_at) values (md5('rf-login') || md5('rf-login2'), pg_temp.c('new')::uuid, 'rf-new@example.test', now() + interval '20 minutes');
select pg_temp.put('codes', app.ch_do(pg_temp.c('new_s')::uuid, 'recovery_new', '{"pin": "482916"}') ->> 'codes');
select pg_temp.put('rec_s', app.ch_recovery_sign_in(encode(digest(pg_temp.c('codes')::jsonb ->> 0, 'sha256'), 'hex'), 'rfip', 'rf-new@example.test')::text);
select test.ok('the recovery code signs in', pg_temp.c('rec_s') is not null and app.ch_session(pg_temp.c('new_s')::uuid) is null);
select test.eq('the passkey, the password, the PIN and the open links are gone', (select count(*) from pb.passkey where cardholder_id = pg_temp.c('new')::uuid) || ':' || (select count(*) from pb.cardholder_login where cardholder_id = pg_temp.c('new')::uuid)
  || ':' || (select (password_hash is null and pin_hash is null)::text from pb.cardholder where id = pg_temp.c('new')::uuid), '0:0:true');
select test.eq('the person sets a new PIN at once', app.ch_do(pg_temp.c('rec_s')::uuid, 'pin_set', '{"new_pin": "739104"}') ->> 'ok', 'true');
select test.ok('money still waits', (select money_out_hold_until > now() + interval '47 hours' from pb.cardholder where id = pg_temp.c('new')::uuid));
select pg_temp.passkey('old');
select app._op_session_not_me(h, '{}') from pb.cardholder h where id = pg_temp.c('old')::uuid;
select test.eq('Not me removes the passkeys too', (select count(*) from pb.passkey where cardholder_id = pg_temp.c('old')::uuid), 0::bigint);

-- ---------------------------------------------------------------- 3. a balance return above the limit of one Admin (the flow is in 68_money.sql)
select test.throws('one open request for each case', $$insert into pb.card_approval (kind, summary, payload, requested_by) select 'case_return', 'Test', '{"id": "rf-one"}', test.id('staff:RfAnn') from generate_series(1, 2)$$, 'card_approval_one_open');

-- ---------------------------------------------------------------- 4. an account that is opened again is not erased later
select pg_temp.holder('back');
select app.door(pg_temp.c('ann')::uuid, 'admin_do', 'cardholder_close', jsonb_build_object('id', pg_temp.c('back'), 'confirm', 'close'));
select test.ok('closing starts the period', (select delete_due_at is not null from pb.cardholder where id = pg_temp.c('back')::uuid));
select app.door(pg_temp.c('ann')::uuid, 'admin_do', 'cardholder_reopen', jsonb_build_object('id', pg_temp.c('back')));
select test.eq('opening it again ends the period', (select status || ':' || (delete_due_at is null and deletion_requested_at is null) from pb.cardholder where id = pg_temp.c('back')::uuid), 'active:true');

-- ---------------------------------------------------------------- 5 and 11. deposits that wait
select pg_temp.holder('dep');
select app.fund_address_put(pg_temp.c('dep')::uuid, 'usdt-trc20', 'RFADDRESS' || repeat('0', 24), 'fake');
insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, chain_hash, provider_id, amount, confirmations, status, created_at)
  select pg_temp.c('dep')::uuid, 'usdt-trc20', 'nowpay84' || lpad(n::text, 4, '0'), case when n = 25 then repeat('ab', 32) end, '84' || lpad(n::text, 4, '0'), 10, 99, 'confirming', now() - interval '3 days' + n * interval '1 minute' from generate_series(1, 25) n;
update pb.fund_deposit set checked_at = clock_timestamp() where status = 'confirming' and tx_hash not like 'nowpay84%';
select pg_temp.put('w1', (app.fund_waiting() -> 'again')::text), pg_temp.put('w2', (app.fund_waiting() -> 'again')::text);
select test.eq('twenty at a time', jsonb_array_length(pg_temp.c('w1')::jsonb), 20);
select test.eq('the next run takes the newer ones, so nobody waits behind a stuck one', (select count(*) from jsonb_array_elements(pg_temp.c('w2')::jsonb) x where x ->> 'tx_hash' in ('nowpay840021', 'nowpay840022', 'nowpay840023', 'nowpay840024', 'nowpay840025')), 5::bigint);
select test.ok('each says its chain hash and its provider id', pg_temp.c('w2')::jsonb @> jsonb_build_array(jsonb_build_object('tx_hash', 'nowpay840025', 'chain_hash', repeat('ab', 32), 'provider_id', '840025')) and pg_temp.c('w1')::jsonb -> 0 ? 'chain_hash');

-- ---------------------------------------------------------------- 6. a second Admin's approval keeps the notice period
select pg_temp.put('fee', (select value #>> '{}' from pb.setting where key = 'card_fund_fee_bps'));
select app.door(pg_temp.c('ann')::uuid, 'admin_do', 'setting_set', '{"key": "card_fund_fee_bps", "value": 700}');
select app.door(pg_temp.c('bob')::uuid, 'admin_do', 'card_approval_decide', jsonb_build_object('approve', true, 'id', (select id from pb.card_approval where kind = 'setting' and decided_at is null and payload ->> 'key' = 'card_fund_fee_bps')));
select test.eq('a higher fee is approved, announced and not in force yet', (select value #>> '{}' from pb.setting where key = 'card_fund_fee_bps') || ':' || (select count(*) from pb.terms_change where key = 'card_fund_fee_bps' and new_value = '700' and applied_at is null and cancelled_at is null and announce and effective_at > now() + interval '59 days'), pg_temp.c('fee') || ':1');
update pb.terms_change set cancelled_at = now() where key = 'card_fund_fee_bps' and applied_at is null;

-- ---------------------------------------------------------------- 8. a Telegram message leaves once
-- what the suites before left waiting is not ours
update pb.tg_message set send_status = 'sent' where send_status = 'queued';
update pb.card_mail set sent_at = now() where sent_at is null; update pb.staff_mail set sent_at = now() where sent_at is null; update pb.comms_mail set sent_at = now() where sent_at is null;
insert into pb.tg_chat (chat_id, username, first_name) values (840001, 'rf_t', 'Rf');
insert into pb.tg_message (chat_id, direction, body, send_status) values (840001, 'out', 'rf once', 'queued');
create function pg_temp.due(p_body text) returns bigint language sql as $$ select count(*) from jsonb_array_elements(app.tg_outbox_due(50)) x where x ->> 'body' = p_body $$;
select test.eq('two senders, one message', pg_temp.due('rf once') || ':' || pg_temp.due('rf once'), '1:0');
select app.tg_outbox_done((select id from pb.tg_message where body = 'rf once'), false, null, 'timeout');
select test.eq('a failure gives it back at once', pg_temp.due('rf once'), 1::bigint);
update pb.tg_message set claimed_at = now() - interval '6 minutes' where body = 'rf once';
select test.eq('and a sender that died, after five minutes', pg_temp.due('rf once'), 1::bigint);
select app.tg_outbox_done((select id from pb.tg_message where body = 'rf once'), true, 5);
select test.eq('sent is sent', pg_temp.due('rf once'), 0::bigint);

select app.tg_inbound('{"update_id":840077,"chat_id":840001,"user_id":840001,"message_id":1,"text":"/start login_abcdefgh12345678","first_name":"Rf"}');
select test.eq('the code of a bot link is not kept in the conversation', (select body from pb.tg_message where update_id = 840077), '/start');

-- ---------------------------------------------------------------- 13. an email is done when it is queued, not when it is read
insert into pb.comms_mail (code, to_address, vars, dedupe) values ('card_security', 'rf-mail@example.test', '{}', 'rf:c');
insert into pb.card_mail (cardholder_id, code, vars, dedupe) values (pg_temp.c('dep')::uuid, 'card_security', '{}', 'rf:h');
insert into pb.staff_mail (staff_id, code, vars, dedupe) values (test.id('staff:RfAnn'), 'staff_alert', '{}', 'rf:s');
create function pg_temp.mail(p_list text) returns bigint language plpgsql as $$ declare n bigint; begin execute format('select count(*) from jsonb_array_elements(app.%I(50)) x where x ->> ''dedupe'' like ''rf:%%''', p_list || '_mail_due') into n; return n; end $$;
select test.eq(l || ': read once, kept until it is queued', pg_temp.mail(l) || ':' || pg_temp.mail(l), '1:0') from unnest(array['comms', 'card', 'staff']) l;
update pb.comms_mail set claimed_at = now() - interval '11 minutes' where dedupe = 'rf:c'; update pb.card_mail set claimed_at = now() - interval '11 minutes' where dedupe = 'rf:h'; update pb.staff_mail set claimed_at = now() - interval '11 minutes' where dedupe = 'rf:s';
select test.eq(l || ': offered again after a failure', pg_temp.mail(l), 1::bigint) from unnest(array['comms', 'card', 'staff']) l;
select app.mail_queued('comms', (select id from pb.comms_mail where dedupe = 'rf:c')), app.mail_queued('card', (select id from pb.card_mail where dedupe = 'rf:h')), app.mail_queued('staff', (select id from pb.staff_mail where dedupe = 'rf:s'));
update pb.comms_mail set claimed_at = null where dedupe = 'rf:c'; update pb.card_mail set claimed_at = null where dedupe = 'rf:h'; update pb.staff_mail set claimed_at = null where dedupe = 'rf:s';
select test.eq(l || ': never again once it is queued', pg_temp.mail(l), 0::bigint) from unnest(array['comms', 'card', 'staff']) l;

-- ---------------------------------------------------------------- 9. erasure waits for held money
select pg_temp.holder('hold');
select test.eq('nothing is in the way', app._delete_blockers(pg_temp.c('hold')::uuid), '[]'::jsonb);
insert into pb.money_account (kind, cardholder_id, balance_cents) values ('hold', pg_temp.c('hold')::uuid, 1250);
select test.ok('money held for a payment is', app._delete_blockers(pg_temp.c('hold')::uuid)::text like '%$12.50 is still held for a payment.%');
delete from pb.money_account where kind = 'hold' and cardholder_id = pg_temp.c('hold')::uuid;

-- ---------------------------------------------------------------- 14. strangers cannot use up the links of an address
create function pg_temp.link(p_n int, p_ip text) returns text language plpgsql as $$ begin return app.ch_login_start('rf-link@example.test', md5('rf' || p_n) || md5('x' || p_n), p_ip) ->> 'send'; exception when others then return sqlerrm; end $$;
select pg_temp.link(n, 'rfip' || (n % 4)) from generate_series(1, 12) n;
select test.eq('after twelve tries from four networks a fifth still gets a link', pg_temp.link(13, 'rfip9'), 'true');
select pg_temp.link(n, 'rfip' || (100 + n)) from generate_series(14, 31) n;
select test.ok('there is still a limit for one address', pg_temp.link(40, 'rfip200') like 'Too many tries for this address%');
