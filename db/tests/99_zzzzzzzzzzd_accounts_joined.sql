select test.suite('two accounts of one person become one');
create temp table t_s as select test.mk_staff('Joinone', 'admin') as a, test.mk_staff('Jointwo', 'admin') as b, test.mk_staff('Joinsup', 'support') as sup;
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language plpgsql as $$
declare v uuid; begin execute format('select %I from t_s', p_who) into v; return app.door(v, p_call, p_name, p); end $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
update pb.setting set value = '250' where key = 'card_two_person_usd';
create function pg_temp.person(p text, p_cents bigint, p_points int, p_tg bigint default null, p_email boolean default true) returns uuid language plpgsql as $$
begin
  insert into pb.cardholder (id, email, telegram_user_id, telegram_username, is_test, issuer_ref) values (test.id(p), case when p_email then p || '@example.test' end, p_tg, case when p_tg is not null then p || '_user' end, true, 'iss_' || p);
  insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('s:' || p), test.id(p), now() + interval '1 day');
  if p_cents <> 0 then perform app._post('jt:' || p, 'admin_adjust', test.id(p), 'test', p, 'Test money', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', test.id(p), 'c', p_cents), jsonb_build_object('k', 'adjust', 'c', -p_cents))); end if;
  if p_points > 0 then insert into pb.points_lot (cardholder_id, source, pts, state, available_at, gift_key) values (test.id(p), 'promo', p_points, 'available', now(), 'welcome'); end if;
  return test.id(p);
end $$;
-- by hand: the one that stays has 30.00 and 400 points. The one that goes has 12.50, 150 points and 50 that wait, and used 20 of them: 130.
-- together: 42.50, 530 points and 50 that wait
select pg_temp.person('jkeep', 3000, 400), pg_temp.person('jdrop', 1250, 150, 978200001), pg_temp.person('jfriend', 0, 0), pg_temp.person('jboss', 0, 0), pg_temp.person('jother', 500, 0);
insert into pb.points_lot (cardholder_id, source, pts, state) values (test.id('jdrop'), 'promo', 50, 'pending');
insert into pb.points_move (cardholder_id, delta, kind) values (test.id('jdrop'), -20, 'adjust');
update pb.cardholder set referred_by = test.id('jdrop') where id = test.id('jfriend');
update pb.cardholder set referred_by = test.id('jboss'), created_at = now() - interval '300 days' where id = test.id('jdrop');
insert into pb.card (id, cardholder_id, issuer_card_id, kind, nickname, last4, status) values (test.id('jcard'), test.id('jdrop'), 'card_join_1', 'virtual', 'Trips', '7788', 'active'), (test.id('jcard2'), test.id('jkeep'), 'card_join_2', 'virtual', 'Home', '1122', 'active');
insert into pb.card_shipment (card_id, status, address_enc, country) values (test.id('jcard'), 'shipped', 'v1.join.aa.bb', 'CA');
insert into pb.card_tx (id, cardholder_id, card_id, auth_id, kind, status, amount_cents, settled_cents, settled_at, merchant_name) values (test.id('jtx'), test.id('jdrop'), test.id('jcard'), 'jauth_0001', 'purchase', 'settled', 1500, 1500, now(), 'Corner Shop');
insert into pb.passkey (id, cardholder_id, public_key, alg, name) values ('joinpasskey0000000001', test.id('jdrop'), repeat('k', 60), -7, 'Phone');
insert into pb.deposit_address (cardholder_id, asset_id, address) values (test.id('jdrop'), 'usdt-trc20', 'JOINADDRESSDROP000000000000000001'), (test.id('jkeep'), 'usdt-trc20', 'JOINADDRESSKEEP000000000000000001'), (test.id('jdrop'), 'usdt-ton', 'JOINADDRESSDROP000000000000000002');
create function pg_temp.ask(p_keep text, p_other text, p_who text default 'a') returns uuid language sql as $$ select (pg_temp.d(p_who, 'admin_do', 'merge_ask', jsonb_build_object('id', test.id(p_keep), 'other', p_other, 'reason', 'The person wrote from both addresses')) ->> 'id')::uuid $$;

-- ------------------------------------------------------------------ 1. who may ask, and the person proves both sides
select test.throws('support cannot join accounts', $$select pg_temp.ask('jkeep', 'jdrop@example.test', 'sup')$$, 'administrators');
select test.throws('an address nobody has', $$select pg_temp.ask('jkeep', 'nobody@example.test')$$, 'No other open account');
select test.throws('an account is not joined to itself', $$select pg_temp.ask('jkeep', 'jkeep@example.test')$$, 'No other open account');
select test.throws('a reason is needed', $$select pg_temp.d('a', 'admin_do', 'merge_ask', jsonb_build_object('id', test.id('jkeep'), 'other', '@jdrop_user', 'reason', ''))$$, 'Say how you know');
create temp table t_m as select pg_temp.ask('jkeep', '@JDROP_user') id;
select test.throws('asked once', $$select pg_temp.ask('jkeep', 'jdrop@example.test')$$, 'already being joined');
select test.eq('both accounts are asked', (select count(*) from pb.holder_notice where code = 'account_merge_ask' and cardholder_id in (test.id('jkeep'), test.id('jdrop'))), 2::bigint);
select test.throws('an Admin alone joins nothing', $$select pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m)))$$, 'not confirmed both');
select test.eq('the preview shows both sides and money', (select (x #>> '{open,keep,balance_cents}') || ' ' || (x #>> '{open,drop,balance_cents}') || ' ' || (x #>> '{open,drop,points}') || ' ' || (x #>> '{open,drop,cards}') || ' ' || (x #>> '{open,money}') from (select pg_temp.d('a', 'staff_read', 'merge_view', jsonb_build_object('id', test.id('jdrop'))) x) q), '3000 1250 130 1 true');
select test.throws('a third person confirms nothing', $$select app.ch_merge_confirm(test.id('s:jother'), (select id from t_m))$$, 'nothing to confirm');
update pb.cardholder_session set created_at = now() - interval '2 hours' where id = test.id('s:jkeep');
select test.throws('an old sign-in alone is no proof', $$select app.ch_merge_confirm(test.id('s:jkeep'), (select id from t_m))$$, 'last 15 minutes');
update pb.cardholder_session set created_at = now() where id = test.id('s:jkeep');
create temp table t_c as select app.ch_merge_confirm(test.id('s:jkeep'), (select id from t_m)) ->> 'code' code;
select test.ok('the first side gets a code of six digits, kept only as a hash', (select code ~ '^[0-9]{6}$' and (select code_hash !~ code from pb.account_merge m where m.id = (select id from t_m)) from t_c));
select test.eq('the Security page shows it on the other side', (select x #>> '{merge,theirs}' || ' ' || (x #>> '{merge,mine}') from (select app.ch_get(test.id('s:jdrop'), 'security') x) q), 'true false');
select test.eq('a wrong code proves nothing', app.ch_merge_confirm(test.id('s:jdrop'), (select id from t_m), case when (select code from t_c) = '000000' then '000001' else '000000' end) ->> 'ok', 'false');
select test.ok('and is counted', (select code_tries = 1 and status = 'asked' from pb.account_merge where id = (select id from t_m)));
select test.ok('each side is told what the other one can do after it', (select count(*) = 2 and bool_and(body like '%whoever signs in to ' || case when cardholder_id = test.id('jkeep') then 'j***@example.test' else 'j***@example.test' end || ' can use the balance, cards and points of this one%') from pb.holder_notice where code = 'account_merge_ask' and dedupe like 'mergeask:' || (select id from t_m) || '%'));
-- blocked: said in plain words, and the code stays good
update pb.card set status = 'frozen', frozen_by = 'user' where id = test.id('jcard');
select test.throws('a frozen card stops it and is named', format($$select app.ch_merge_confirm(test.id('s:jdrop'), (select id from t_m), %L)$$, (select code from t_c)), 'The account that goes: a card is frozen');
update pb.card set status = 'active', frozen_by = null where id = test.id('jcard');
select test.ok('the right code proves the second side', (app.ch_merge_confirm(test.id('s:jdrop'), (select id from t_m), (select code from t_c)) ->> 'say') like 'Both accounts are confirmed%');
select test.ok('the team gets a To do', exists (select 1 from pb.todo where dedupe = 'merge:' || (select id from t_m) and done_at is null));

-- ------------------------------------------------------------------ 2. what stops it, each in its own words
create function pg_temp.why() returns text language sql as $$ select array_to_string(app._merge_why(m), ' ') from pb.account_merge m where id = (select id from t_m) $$;
select test.eq('nothing stops it now', pg_temp.why(), '');
insert into pb.dispute (id, cardholder_id, tx_id, reason, amount_cents, deadline_at) values (test.id('jdis'), test.id('jdrop'), test.id('jtx'), 'not_received', 1500, now() + interval '100 days');
select test.ok('an open dispute', pg_temp.why() like '%1 open dispute%'); delete from pb.dispute where id = test.id('jdis');
update pb.cardholder set deletion_requested_at = now() where id = test.id('jkeep');
select test.ok('a deletion that is asked for', pg_temp.why() like 'The account that stays: its deletion is asked for%'); update pb.cardholder set deletion_requested_at = null where id = test.id('jkeep');
update pb.cardholder set points_hold_reason = 'look' where id = test.id('jdrop');
select test.ok('points on hold', pg_temp.why() like '%points are on hold%'); update pb.cardholder set points_hold_reason = null where id = test.id('jdrop');
update pb.cardholder set money_out_hold_until = now() + interval '1 day' where id = test.id('jdrop');
select test.ok('a wait after a security change', pg_temp.why() like '%after a security change%'); update pb.cardholder set money_out_hold_until = null where id = test.id('jdrop');
update pb.cardholder set telegram_user_id = 978200002 where id = test.id('jkeep');
select test.ok('two Telegram accounts', pg_temp.why() like '%Both have a Telegram account%'); update pb.cardholder set telegram_user_id = null where id = test.id('jkeep');
insert into pb.fund_deposit (id, cardholder_id, asset_id, tx_hash, amount, status) values (test.id('jdep'), test.id('jdrop'), 'usdt-trc20', 'jointxearly1', 10, 'confirming');
select test.ok('a top-up on its way', pg_temp.why() like '%top-up not finished%'); delete from pb.fund_deposit where id = test.id('jdep');

-- ------------------------------------------------------------------ 3. money moves, so a second Admin approves
create temp table t_total as select (select sum(cents) from pb.money_entry) money, (select sum(pts - clawed) from pb.points_lot) + (select sum(delta) from pb.points_move) points;
select test.ok('it waits for a second Admin', pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m))) ->> 'say' like '%second Admin%' and app._bal(test.id('jkeep')) = 3000);
select test.throws('pressed again it does not ask twice', $$select pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m)))$$, 'waits for a second Admin');
create temp table t_ap as select approval_id id from pb.account_merge where id = (select id from t_m);
select test.throws('not the one who asked', $$select pg_temp.d('a', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from t_ap), 'approve', true))$$, 'not the one who asked');
select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from t_ap), 'approve', false));
select test.eq('declined: nothing moved and the proof still stands', (select status || ':' || app._bal(test.id('jdrop')) from pb.account_merge where id = (select id from t_m)), 'proven:1250');
select pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m)));
update pb.account_merge set expires_at = now() - interval '1 minute' where id = (select id from t_m);
select test.throws('a proof older than seven days joins nothing, also with a second Admin', $$select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select approval_id from pb.account_merge where id = (select id from t_m)), 'approve', true))$$, 'more than seven days ago');
update pb.account_merge set expires_at = now() + interval '7 days' where id = (select id from t_m);
-- what the team did in the inbox: a link, two "not them", and a question to support that was called done before the other account asked
insert into pb.chat (id, key_hash) values (test.id('jc1'), repeat('1a', 32)), (test.id('jc2'), repeat('2a', 32)), (test.id('jc3'), repeat('3a', 32));
insert into pb.support_message (cardholder_id, direction, body, at) values (test.id('jdrop'), 'in', 'Where is my card?', now() - interval '2 hours'), (test.id('jkeep'), 'in', 'Thanks', now() - interval '3 hours');
insert into pb.inbox_state (conv, link_to, not_them, done_at) values ('chat:' || test.id('jc1'), test.id('jdrop'), null, null), ('chat:' || test.id('jc2'), null, test.id('jdrop'), null), ('chat:' || test.id('jc3'), test.id('jkeep'), test.id('jdrop'), null), ('support:' || test.id('jkeep'), null, null, now() - interval '1 hour');
select app._todo('Reply to a cardholder', '/staff/cardholders/' || test.id('jdrop'), 'support', 'support:' || test.id('jdrop'));
select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select approval_id from pb.account_merge where id = (select id from t_m)), 'approve', true));
select test.eq('what was linked and what was ruled out points to the one account', (select string_agg(right(s.conv, 0) || n || ':' || coalesce((s.link_to = test.id('jkeep'))::text, '-') || ':' || coalesce((s.not_them = test.id('jkeep'))::text, '-'), ' ' order by n) from (values (1, 'jc1'), (2, 'jc2'), (3, 'jc3')) v(n, c) join pb.inbox_state s on s.conv = 'chat:' || test.id(v.c)), '1:true:- 2:-:true 3:true:-');
select test.ok('the open question of the account that went still waits, under the one that stays', app._inbox_done_at('support:' || test.id('jkeep')) = '-infinity' and not exists (select 1 from pb.inbox_state where conv = 'support:' || test.id('jdrop')) and (select url from pb.todo where dedupe = 'support:' || test.id('jkeep') and done_at is null) = '/staff/cardholders/' || test.id('jkeep'));
select test.eq('30.00 and 12.50 are 42.50, and nothing is left behind', app._bal(test.id('jkeep')) || ':' || app._bal(test.id('jdrop')), '4250:0');
select test.eq('530 points, 50 that wait, none left behind', app._pts_available(test.id('jkeep')) || ':' || app._pts_pending(test.id('jkeep')) || ':' || app._pts_available(test.id('jdrop')) || ':' || app._pts_pending(test.id('jdrop')), '530:50:0:0');
select test.ok('no money and no point was made or lost', (select money = (select sum(cents) from pb.money_entry) and points = (select sum(pts - clawed) from pb.points_lot) + (select sum(delta) from pb.points_move) from t_total));
select test.eq('the cards are together', (select string_agg(nickname, ',' order by nickname) from pb.card where cardholder_id = test.id('jkeep')), 'Home,Trips');
select test.eq('the history moved', (select cardholder_id from pb.card_tx where id = test.id('jtx')), test.id('jkeep'));
select test.eq('the friend counts for it, and who invited is kept', (select (select referred_by from pb.cardholder where id = test.id('jfriend')) = test.id('jkeep') and referred_by = test.id('jboss') from pb.cardholder where id = test.id('jkeep')), true);
select test.eq('nobody gets a second message that a friend joined: one each from before', (select count(*) from pb.holder_notice where code = 'friend_joined' and cardholder_id in (test.id('jkeep'), test.id('jboss'))), 2::bigint);
select test.eq('the passkey and Telegram open the one account', (select count(*) from pb.passkey where cardholder_id = test.id('jkeep')) || ':' || (select telegram_user_id from pb.cardholder where id = test.id('jkeep')), '1:978200001');
select test.ok('it counts from the older day', (select created_at < now() - interval '299 days' from pb.cardholder where id = test.id('jkeep')));
select test.eq('an address each coin: its own stays, the other one comes along', (select string_agg(asset_id || '=' || right(address, 5), ',' order by asset_id) from pb.deposit_address where cardholder_id = test.id('jkeep')), 'usdt-ton=00002,usdt-trc20=00001');
select test.eq('the posting address opens with the account it was sealed for', (select pg_temp.d('a', 'admin_read', 'card_shipment_address', jsonb_build_object('id', id)) ->> 'holder' from pb.card_shipment where card_id = test.id('jcard')), test.id('jdrop')::text);

-- ------------------------------------------------------------------ 4. the other account is over, and its ways in lead here
select test.ok('the other account is closed and its sign-in ended', (select status = 'closed' and merged_into = test.id('jkeep') and email is null and telegram_user_id is null from pb.cardholder where id = test.id('jdrop')) and app.ch_session(test.id('s:jdrop')) is null);
select app.ch_login_start('jdrop@example.test', repeat('8d', 32), 'join1');
create temp table t_in as select app.ch_login_finish(repeat('8d', 32)) sid;
select test.eq('the old address signs in to the one account', (select cardholder_id from pb.cardholder_session where id = (select sid from t_in)), test.id('jkeep'));
select test.throws('no new account takes the old address', $$insert into pb.cardholder (email, is_test) values ('jdrop@example.test', true)$$, 'already signs in to another account');
select test.eq('both addresses get the email', (select string_agg(to_address, ',' order by to_address) from pb.comms_mail where code = 'account_merged' and to_address like 'jdrop@%') || ':' || (select count(*) from pb.holder_notice where code = 'account_merged' and cardholder_id = test.id('jkeep')), 'jdrop@example.test:1');
select test.eq('the statement ends at 42.50 and shows both pasts, not the joining itself', (select (x ->> 'closing_cents') || ':' || (select count(*) from jsonb_array_elements(x -> 'lines')) from (select app.ch_get(test.id('s:jkeep'), 'statement') x) q), '4250:2');
select test.eq('points used before stay in the history', (select count(*) from jsonb_array_elements(app.ch_get(test.id('s:jkeep'), 'rewards') -> 'moves') m where (m ->> 'delta')::int = -20), 1::bigint);
select test.ok('it is in the audit log with both Admins', exists (select 1 from pb.audit_log where action = 'cardholder_merged' and target_id = test.id('jkeep')::text and detail ->> 'approval' is not null));
select test.throws('done once', $$select pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m)))$$, 'finished');
-- wherever a person is found by an address, the old address finds the one account
insert into pb.lead (id, name, email, source, form, is_test, status) values (test.id('jlead'), 'Join Lead', 'jdrop@example.test', 'form', 'contact', true, 'new');
update pb.lead set owner_id = test.id('staff:Joinsup'), claimed_at = now() where id = test.id('jlead');
select test.eq('nobody acted on the lead yet', app._lead_acted(test.id('jlead')), false);
insert into pb.support_message (cardholder_id, direction, body, staff_id, at) values (test.id('jkeep'), 'out', 'Here is your answer', test.id('staff:Joinsup'), now() + interval '1 second');
select test.ok('an answer in support counts for the lead with the old address', app._lead_acted(test.id('jlead')));
insert into pb.mail_thread (id, address, subject, last_in_at) values (test.id('jth'), 'jdrop@example.test', 'Old address', now());
insert into pb.mail_message (thread_id, direction, body, ses_id) values (test.id('jth'), 'in', 'It is me', 'join-ses-1');
insert into pb.tg_file (mail_id, storage_key, name, content_type, bytes, sha256) select id, 'email/jo/in.png', 'in.png', 'image/png', 10, repeat('c', 64) from pb.mail_message where ses_id = 'join-ses-1';
select test.eq('the desk suggests it', app._inbox_guess('email', test.id('jth')::text), test.id('jkeep'));
select test.eq('and shows it', (select app._desk_who(test.id('staff:Joinsup'), jsonb_build_object('channel', 'email', 'ref', test.id('jth'))) #>> '{holder,id}'), test.id('jkeep')::text);
select app._mail_waits(test.id('jth'));
select test.eq('an email from it opens no second lead', (select count(*) from pb.lead where email = 'jdrop@example.test'), 1::bigint);
delete from pb.lead where id = test.id('jlead'); update pb.mail_thread set lead_id = null where id = test.id('jth'); select app._mail_waits(test.id('jth'));
select test.eq('and makes none for a cardholder', (select count(*) from pb.lead where email = 'jdrop@example.test'), 0::bigint);
update pb.cardholder set person_only = true where id = test.id('jkeep');
select test.ok('"only a person writes" holds for it', app._person_only(null, 'jdrop@example.test', null, null)); update pb.cardholder set person_only = false where id = test.id('jkeep');
select test.ok('the agent leaves a test account alone', not exists (select 1 from app._agent_waits('mail:' || test.id('jth'))));
select test.ok('the history has the email', exists (select 1 from jsonb_array_elements(app._person_history(test.id('staff:Joinsup'), jsonb_build_object('holder', test.id('jkeep')))) x where x ->> 'body' like '%It is me%'));
select test.ok('the search finds the person by it', exists (select 1 from jsonb_array_elements(app._staff_search(test.id('staff:Joinsup'), '{"q":"jdrop@example"}')) x where x ->> 'href' = '/staff/cardholders/' || test.id('jkeep') or x ->> 'url' = '/staff/cardholders/' || test.id('jkeep')) and exists (select 1 from app._inbox_find('jdrop@example') f where f.holder = test.id('jkeep')));
select test.throws('asked with the old address it is the same account', $$select pg_temp.ask('jkeep', 'jdrop@example.test')$$, 'No other open account');
-- a payment to the old top-up address lands here
select app.fund_deposit_seen(jsonb_build_object('asset', 'usdt-trc20', 'address', 'JOINADDRESSDROP000000000000000001', 'tx_hash', 'jointxlate1', 'amount', '25', 'confirmations', 1));
select test.eq('a late top-up to the old address is for the one account', (select cardholder_id from pb.fund_deposit where tx_hash = 'jointxlate1'), test.id('jkeep'));
-- the person takes the old address away: with proof, its link dies, the sign-in it made ends, and it is a stranger's address again
select app.ch_login_start('jdrop@example.test', repeat('9d', 32), 'join2');
update pb.cardholder_session set created_at = now() - interval '2 hours' where id = test.id('s:jkeep');
select test.throws('not without proof', $$select app.ch_email_remove(test.id('s:jkeep'), 'jdrop@example.test')$$, 'last 15 minutes');
update pb.cardholder_session set created_at = now() where id = test.id('s:jkeep');
select test.throws('never the main address', $$select app.ch_email_remove(test.id('s:jkeep'), 'jkeep@example.test')$$, 'does not sign in to this account');
select test.throws('nobody removes the address of another person', $$select app.ch_email_remove(test.id('s:jother'), 'jdrop@example.test')$$, 'does not sign in to this account');
-- its passkey and its Telegram came with it, so they go with it. A passkey made after the joining stays
insert into pb.passkey (id, cardholder_id, public_key, alg, name) values ('joinpasskey0000000009', test.id('jkeep'), repeat('k', 60), -7, 'Laptop');
select test.eq('the Security page says it before', app.ch_get(test.id('s:jkeep'), 'security') #> '{more_emails,0}', '{"email": "jdrop@example.test", "passkeys": 1, "telegram": true, "left": {"email": "jkeep@example.test", "passkeys": 1, "telegram": false}}'::jsonb);
select test.eq('removed, and the answer says what went and what stays', app.ch_email_remove(test.id('s:jkeep'), ' JDROP@example.test ') - 'hours' - 'ok', '{"email": "jdrop@example.test", "passkeys": 1, "telegram": true, "left": {"email": "jkeep@example.test", "passkeys": 1, "telegram": false}}'::jsonb);
select test.eq('only the passkey of the person is left, and no Telegram', (select string_agg(name, ',') from pb.passkey where cardholder_id = test.id('jkeep')) || ':' || (select (telegram_user_id is null and telegram_username is null)::text from pb.cardholder where id = test.id('jkeep')), 'Laptop:true');
select test.ok('its link signs in nobody', app.ch_login_finish(repeat('9d', 32)) is null);
select test.ok('the other sign-in ended, this one stays, and money actions wait', app.ch_session((select sid from t_in)) is null and app.ch_session(test.id('s:jkeep')) is not null and (select money_out_hold_until > now() + interval '23 hours' from pb.cardholder where id = test.id('jkeep')));
select test.ok('it finds no account any more', app._holder_of_email('jdrop@example.test') is null and app.ch_get(test.id('s:jkeep'), 'security') -> 'more_emails' = '[]');
select test.throws('removed once', $$select app.ch_email_remove(test.id('s:jkeep'), 'jdrop@example.test')$$, 'does not sign in to this account');

-- ------------------------------------------------------------------ 5. "not mine", five wrong codes, no money, and the deletion
create temp table t_m2 as select pg_temp.ask('jother', 'jfriend@example.test') id;
select app.ch_merge_refuse(test.id('s:jfriend'), (select id from t_m2));
select test.ok('the person says no: it stops and an Admin is told', (select status = 'stopped' from pb.account_merge where id = (select id from t_m2)) and exists (select 1 from pb.alert where dedupe = 'mergeno:' || (select id from t_m2)));
create temp table t_m3 as select pg_temp.ask('jother', 'jfriend@example.test') id;
create temp table t_c3 as select app.ch_merge_confirm(test.id('s:jother'), (select id from t_m3)) ->> 'code' code;
select app.ch_merge_confirm(test.id('s:jfriend'), (select id from t_m3), lpad(((code::int + n) % 1000000)::text, 6, '0')) from t_c3, generate_series(1, 5) n;
select test.eq('five wrong codes stop it', (select status from pb.account_merge where id = (select id from t_m3)), 'stopped');
create temp table t_m4 as select pg_temp.ask('jother', 'jfriend@example.test') id;
create temp table t_c4 as select app.ch_merge_confirm(test.id('s:jother'), (select id from t_m4)) ->> 'code' code;
select app.ch_merge_confirm(test.id('s:jfriend'), (select id from t_m4), (select code from t_c4));
-- by hand: the side that goes has nothing, the side that stays has 5.00, and whoever holds the empty side gets into it
select test.ok('money on the side that stays needs a second Admin too', pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m4))) ->> 'say' like '%second Admin%' and app._bal(test.id('jother')) = 500);
create temp table t_ap4 as select approval_id id from pb.account_merge where id = (select id from t_m4);
select test.ok('the person can still say no while it waits', app.ch_merge_refuse(test.id('s:jother'), (select id from t_m4)) ->> 'say' like 'Stopped%');
select test.ok('and the second Admin has nothing to decide', (select decided_at is not null and not approved and decided_by is null from pb.card_approval where id = (select id from t_ap4)) and not exists (select 1 from pb.todo where dedupe = 'appr:' || (select id from t_ap4) and done_at is null));
select test.throws('approving it now joins nothing', $$select pg_temp.d('b', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from t_ap4), 'approve', true))$$, 'not waiting');
-- one that waited too long gives way to a new question
create function pg_temp.proven() returns uuid language plpgsql as $$ declare v uuid := pg_temp.ask('jother', 'jfriend@example.test'); c text; begin
  c := app.ch_merge_confirm(test.id('s:jother'), v) ->> 'code'; perform app.ch_merge_confirm(test.id('s:jfriend'), v, c); return v; end $$;
create temp table t_m5 as select pg_temp.proven() id;
select pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m5)));
update pb.account_merge set expires_at = now() - interval '1 minute' where id = (select id from t_m5);
create temp table t_m6 as select pg_temp.proven() id;
select test.ok('the old one is over, its approval too', (select m.status = 'stopped' and a.decided_at is not null and not a.approved from pb.account_merge m join pb.card_approval a on a.id = m.approval_id where m.id = (select id from t_m5)));
-- without money on either side one Admin is enough
select app._post('jt:away', 'admin_adjust', test.id('jother'), 'test', 'away', 'Test money', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', test.id('jother'), 'c', -500), jsonb_build_object('k', 'adjust', 'c', 500)));
select test.ok('without money on either side one Admin is enough', pg_temp.d('a', 'admin_do', 'merge_do', jsonb_build_object('id', (select id from t_m6))) ->> 'say' like 'Joined%');
insert into pb.mail_thread (id, address, subject, last_in_at) values (test.id('jth2'), 'jfriend@example.test', 'Old address', now());
insert into pb.mail_message (thread_id, direction, body, ses_id) values (test.id('jth2'), 'in', 'Hi', 'join-ses-2');
insert into pb.tg_file (mail_id, storage_key, name, content_type, bytes, sha256) select id, 'email/jo/two.png', 'two.png', 'image/png', 10, repeat('d', 64) from pb.mail_message where ses_id = 'join-ses-2';
update pb.cardholder set status = 'closed', delete_due_at = now() - interval '1 minute' where id = test.id('jother');
select test.ok('a deletion names the files sent from the joined address', app.deletion_due(100) @> jsonb_build_array(jsonb_build_object('id', test.id('jother'), 'keys', jsonb_build_array('email/jo/two.png'))));
select app.deletion_tick();
select test.ok('a deletion takes the joined account with it', (select delete_due_at <= now() from pb.cardholder where id = test.id('jfriend')));
select app.deletion_erase(test.id('jother'));
select test.ok('and the address of the joined account', not exists (select 1 from pb.cardholder_email where email = 'jfriend@example.test') and not exists (select 1 from pb.comms_mail where to_address = 'jfriend@example.test'));

-- ------------------------------------------------------------------ 6. an account that had another one in it: each address takes only what came with it
select pg_temp.person('jc1', 0, 0, 978200011), pg_temp.person('jc2', 0, 0), pg_temp.person('jc3', 0, 0);
insert into pb.passkey (id, cardholder_id, public_key, alg, name) values ('joinpasskey00000000c1', test.id('jc1'), repeat('k', 60), -7, 'First'), ('joinpasskey00000000c2', test.id('jc2'), repeat('k', 60), -7, 'Second');
create function pg_temp.join(p_keep text, p_drop text) returns void language plpgsql as $$ declare v uuid; begin
  insert into pb.account_merge (keep_id, drop_id, status, reason, keep_ok_at, drop_ok_at) values (test.id(p_keep), test.id(p_drop), 'proven', 'The same person', now(), now()) returning id into v; perform app._merge_apply(test.id('staff:Joinone'), v, null); end $$;
select pg_temp.join('jc2', 'jc1'), pg_temp.join('jc3', 'jc2');
select test.eq('each came with its own', (select string_agg((x ->> 'email') || ' ' || (x ->> 'passkeys') || ' ' || (x ->> 'telegram'), ', ' order by x ->> 'email') from jsonb_array_elements(app.ch_get(test.id('s:jc3'), 'security') -> 'more_emails') x), 'jc1@example.test 1 true, jc2@example.test 1 false');
select app.ch_email_remove(test.id('s:jc3'), 'jc2@example.test');
select test.eq('the first one keeps its passkey and its Telegram', (select string_agg(name, ',') from pb.passkey where cardholder_id = test.id('jc3')) || ':' || (select telegram_user_id from pb.cardholder where id = test.id('jc3')), 'First:978200011');
-- somebody without another way in keeps the last one
alter table pb.cardholder disable trigger user; update pb.cardholder set email = null where id = test.id('jc3'); alter table pb.cardholder enable trigger user;
select test.throws('never the last way in', $$select app.ch_email_remove(test.id('s:jc3'), 'jc1@example.test')$$, 'Nothing else signs you in');
select test.eq('and then nothing is gone', (select count(*) from pb.passkey where cardholder_id = test.id('jc3')), 1::bigint);
