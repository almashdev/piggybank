-- 0080: an account that is deleted leaves money records and nothing that says who it was.
select test.suite('account deletion');
create temp table z (k text primary key, v text);
create function pg_temp.z(p text) returns text language sql as $$ select v from z where k = p $$;
create function pg_temp.zp(p text, v text) returns void language sql as $$ insert into z values (p, v) on conflict (k) do update set v = excluded.v $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
update pb.setting set value = 'true' where key = 'push_on';
select test.mk_staff('DelAdmin', 'admin'), test.mk_staff('DelSupport', 'support');
select pg_temp.zp('adm', test.id('staff:DelAdmin')::text), pg_temp.zp('sup', test.id('staff:DelSupport')::text);

-- the support promise: each tier's reply time is on the case
select pg_temp.zp('vip', app.bot_start(977000333, 'delvip', 'Vip', null) ->> 'id');
update pb.cardholder set tier = 'vault' where id = pg_temp.z('vip')::uuid;
select app._op_support_open(h, '{"body": "Where is my card?"}') from pb.cardholder h where id = pg_temp.z('vip')::uuid;
select test.ok('a cardholder can open a support case, answered within the hours of the tier', (select first_reply_due between now() + interval '110 minutes' and now() + interval '2 hours' from pb.card_case where cardholder_id = pg_temp.z('vip')::uuid));
select app._case_open(pg_temp.z('vip')::uuid, 'freeze', 'unusual_activity', 'Cards are paused.', '', null, false);
select test.eq('a paused account of a higher tier gets the shorter time too', (select count(*) from pb.card_case where cardholder_id = pg_temp.z('vip')::uuid and first_reply_due <= now() + interval '2 hours'), 2::bigint);

-- one person who used everything; each personal value carries the marker zqxolo or the Telegram id 977000111 (long on purpose: a random 8 letter referral code can hold three given letters by chance)
select pg_temp.zp('h', app.bot_start(977000111, 'zqxolo_user', 'Zqxolo First', null) ->> 'id');
update pb.cardholder set email = 'zqxolo@example.test', issuer_ref = 'zqxoloissuer01', password_hash = 'scrypt$zqxolo', pin_hash = '$2b$10$zqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozqxolozq', leaderboard_name = 'Zqxolo Name', leaderboard_on = true, terms_accepted = app._setting_text('terms_version', '1') where id = pg_temp.z('h')::uuid;
insert into pb.cardholder_session (cardholder_id, expires_at) select pg_temp.z('h')::uuid, now() + interval '20 days';
select pg_temp.zp('sid', (select id::text from pb.cardholder_session where cardholder_id = pg_temp.z('h')::uuid));
insert into pb.visitor (id, first_path, last_path) values ('zqxolovisitor', '/', '/');
insert into pb.lead (name, email, telegram_user_id, telegram_username, message, visitor) values ('Zqxolo Lead', 'zqxolo@example.test', 977000111, 'zqxolo_user', 'zqxolo lead message', 'zqxolovisitor');
insert into pb.chat (key_hash, visitor) values (repeat('7', 64), 'zqxolovisitor');
insert into pb.chat_message (chat_id, sender, body) select id, 'visitor', 'zqxolo chat words' from pb.chat where visitor = 'zqxolovisitor';
insert into pb.consent (subject, channel, status) values ('zqxolo@example.test', 'email', 'granted');
insert into pb.greeting_run (code, on_date) values ('nowruz', '2036-03-20');
insert into pb.greeting_send (run_id, email, name) select id, 'zqxolo@example.test', 'Zqxolo' from pb.greeting_run where on_date = '2036-03-20';
insert into pb.card (id, cardholder_id, issuer_card_id, kind, design, colour, nickname, last4, status) values (test.id('zcard'), pg_temp.z('h')::uuid, 'card_zref_1', 'physical', 'piglet', 'pink', 'Zqxolo card', '4321', 'active');
insert into pb.card_shipment (card_id, status, address_enc, tracking, country) values (test.id('zcard'), 'shipped', 'v1.zqxoloaddress.aa.bb', 'zqxolotracking1', 'CA');
insert into pb.card_tx (id, cardholder_id, card_id, auth_id, issuer_tx_id, kind, status, amount_cents, settled_cents, settled_at, merchant_name)
  values (test.id('ztx'), pg_temp.z('h')::uuid, test.id('zcard'), 'zauth_0001', 'ztx_0001', 'purchase', 'settled', 1500, 1500, now(), 'Corner Shop');
insert into pb.dispute (id, cardholder_id, tx_id, reason, details, amount_cents, deadline_at) values (test.id('zdis'), pg_temp.z('h')::uuid, test.id('ztx'), 'not_received', 'zqxolo details', 1500, now() + interval '100 days');
insert into pb.dispute_event (dispute_id, status, note) values (test.id('zdis'), 'submitted', 'zqxolo note');
insert into pb.dispute_evidence (dispute_id, cardholder_id, storage_key, content_type, bytes, sha256, label) values (test.id('zdis'), pg_temp.z('h')::uuid, 'disputes/2026/12/97700011-1977-0001-1197-700011100000.pdf', 'application/pdf', 10, repeat('a', 64), 'zqxolo receipt');
insert into pb.native_push (cardholder_id, token, platform, device) values (pg_temp.z('h')::uuid, 'zqxolopushtoken0000000000000000000000000000', 'ios', 'Zqxolo phone');
insert into pb.holder_signal (cardholder_id, kind, value_hash) values (pg_temp.z('h')::uuid, 'device', repeat('b', 64));
insert into pb.deposit_address (cardholder_id, asset_id, address) values (pg_temp.z('h')::uuid, 'usdt-trc20', 'ZQXOLOADDRESS0000000000000000000001');
insert into pb.cardholder_login (token_hash, cardholder_id, expires_at) values (repeat('c', 64), pg_temp.z('h')::uuid, now() + interval '1 hour');
select app.ch_support_send(pg_temp.z('sid')::uuid, 'zqxolo support words');
select app._case_open(pg_temp.z('h')::uuid, 'support', 'support', 'Nothing is restricted.', 'zqxolo needs this', null, false, 'zqxolo first case words');
select app._cev(pg_temp.z('h')::uuid, 'card_security', '{"what": "zqxolo happened."}', 'zqxolo:1');
select app._post('zpost:1', 'adjust', pg_temp.z('h')::uuid, 'test', '1', 'Test money', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', pg_temp.z('h'), 'c', 5000), jsonb_build_object('k', 'adjust', 'c', -5000)));
insert into pb.support_photo (cardholder_id, message_id, storage_key, content_type, bytes, sha256) select cardholder_id, id, 'support/2026/12/97700011-1977-0001-1197-700011100000.jpg', 'image/jpeg', 10, repeat('d', 64) from pb.support_message where cardholder_id = pg_temp.z('h')::uuid limit 1;
insert into pb.tg_message (chat_id, direction, body) values (977000111, 'in', 'zqxolo sent a photo');
insert into pb.tg_file (message_id, storage_key, name, content_type, bytes, sha256) select id, 'telegram/zqxolo-photo.jpg', 'zqxolo.jpg', 'image/jpeg', 10, repeat('e', 64) from pb.tg_message where body = 'zqxolo sent a photo';
insert into app.agent_item (role, source, source_ref, title, detail, status, outcome) values ('support', 'inbox', 'tg:977000111@1700000000', 'Telegram: @zqxolo_user waits for an answer', 'Telegram chat 977000111. Open it.', 'done', 'Answered.'),
  ('support', 'inbox', 'support:' || pg_temp.z('h') || '@1700000000', 'Cardholder support: a cardholder waits for an answer', null, 'done', 'zqxolo asked about a parcel.'), ('admin', 'staff', null, 'What happened with this account?', null, 'done', 'Read it.'),
  ('support', 'staff', null, 'Somebody else', null, 'done', 'Kept.');
insert into app.agent_call (item_id, tool, args, hash, state, answer) select id, 'cardholder_messages', jsonb_build_object('id', pg_temp.z('h')), 'x', 'read', '{"zqxolo": "words"}' from app.agent_item where title = 'What happened with this account?';
insert into pb.todo (title, url, source, dedupe) values ('Reply in Telegram: @zqxolo_user', '/staff/inbox/977000111', 'inbox', 'tg:977000111') on conflict do nothing;
insert into pb.bot_state (tg_user, expects, payload, expires_at) values (977000111, 'support', '{"t": "zqxolo"}', now() + interval '1 hour') on conflict (tg_user) do update set payload = excluded.payload;
insert into pb.native_push (staff_id, token, platform) values (test.id('staff:DelSupport'), 'teamphonetoken00000000000000000000000000', 'ios');
insert into pb.native_push_outbox (device_id, topic, payload) select id, 'support', '{"title": "Telegram", "url": "/staff/inbox/977000111"}' from pb.native_push where token like 'teamphonetoken%';
insert into pb.staff_mail (staff_id, code, vars, dedupe) values (test.id('staff:DelSupport'), 'staff_alert', '{"title": "Telegram", "link": "/staff/inbox/977000111"}', 'ztest:mail');
insert into pb.tg_app_open (hash, tg_user) values (repeat('e', 64), 977000111);
insert into pb.tg_group (chat_id, title) values (-977000999, 'Community');
insert into pb.tg_group_member (chat_id, tg_user) values (-977000999, 977000111);
insert into pb.holder_note (cardholder_id, body) values (pg_temp.z('h')::uuid, 'zqxolo called about a parcel');
insert into pb.passkey (id, cardholder_id, public_key, alg, name) values ('zqxolopasskey0000000000', pg_temp.z('h')::uuid, 'zqxolokey' || repeat('k', 60), -7, 'Zqxolo laptop');
insert into pb.sub_allow (cardholder_id, merchant_id, merchant_name) values (pg_temp.z('h')::uuid, 'zqxolomerchant', 'Zqxolo films');
insert into pb.vault_waitlist (cardholder_id) values (pg_temp.z('h')::uuid);
insert into pb.leaderboard_prize (month, cardholder_id, place, name, active, cents, status) values ('2026-01-01', pg_temp.z('h')::uuid, 1, 'Zqxolo Name', 3, 79900, 'paid'), ('2026-02-01', pg_temp.z('h')::uuid, 1, 'Zqxolo Name', 3, 79900, 'waiting');
insert into pb.notification_outbox (code, to_address, subject, html, body_text, category) values ('card_security', 'zqxolo@example.test', 'zqxolo', '<p>zqxolo</p>', 'zqxolo', 'transactional');

-- what the team wrote about the person beside the money (0091), and the counters that carry the number or the address
select test.mk_staff('DelAdminTwo', 'admin');
select app.door(test.id('sid:DelAdmin'), 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.z('h'), 'usd', '20', 'memo', 'for zqxolo'));
select app.door(test.id('sid:DelAdmin'), 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.z('h'), 'usd', '-20', 'memo', 'for zqxolo'));
select app.door(test.id('sid:DelAdmin'), 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.z('h'), 'usd', '900', 'memo', 'for zqxolo'));
select app._rate('tg:977000111', 5, interval '1 minute'), app._rate('chlogin:zqxolo@example.test', 5, interval '1 hour');

-- every column of every table, as text
create temp table zleft (t text, n bigint);
create function pg_temp.scan() returns text language plpgsql as $$
declare r record; n bigint;
begin
  delete from zleft;
  for r in select s.nspname, c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace where c.relkind = 'r' and s.nspname in ('pb', 'app', 'public') loop
    execute format('select count(*) from %I.%I x where x::text ~* %L', r.nspname, r.relname, 'zqxolo|977000111|"last4": "4321"') into n;
    if n > 0 then insert into zleft values (r.nspname || '.' || r.relname, n); end if;
  end loop;
  return (select string_agg(t || ' ' || zleft.n, ', ' order by t) from zleft);
end $$;
select pg_temp.scan();
select test.ok('the person is really in many tables before', (select count(*) >= 18 from zleft));

-- the audit log says that it changed, never to what
select test.eq('the audit log holds no personal value of a cardholder', (select count(*) from pb.audit_log where detail::text ~* 'zqxolo|977000111'), 0::bigint);
select test.ok('the audit log names the personal fields that changed', exists (select 1 from pb.audit_log where target_id = pg_temp.z('h') and action = 'row_update' and detail -> 'personal_changed' @> '["email"]'));
select test.eq('and holds no spending PIN hash of anyone', (select count(*) from pb.audit_log where target_kind = 'cardholder' and detail::text ~ 'pin_hash'), 0::bigint);

-- ask, see what is in the way, stop, ask again
select app.ch_delete_request(pg_temp.z('sid')::uuid);
select test.ok('asking sets a day 30 days ahead', (select delete_due_at between now() + interval '29 days' and now() + interval '31 days' from pb.cardholder where id = pg_temp.z('h')::uuid));
select test.eq('and tells the person once', (select count(*) from pb.card_mail where cardholder_id = pg_temp.z('h')::uuid and code = 'account_deletion_asked'), 1::bigint);
select app.ch_delete_request(pg_temp.z('sid')::uuid);
select test.eq('asking twice moves nothing and sends nothing', (select count(*) from pb.card_mail where cardholder_id = pg_temp.z('h')::uuid and code = 'account_deletion_asked'), 1::bigint);
select test.eq('the page lists the balance, the dispute, the case and the open decision', jsonb_array_length(app.ch_delete_state(pg_temp.z('sid')::uuid) -> 'blockers'), 4);
select test.ok('the decision in plain words', app.ch_delete_state(pg_temp.z('sid')::uuid) -> 'blockers' ? 'Our team still has to decide about money on this account.');
select test.ok('the balance is named with its amount', app.ch_delete_state(pg_temp.z('sid')::uuid) -> 'blockers' ->> 0 like 'Your balance is $50.00.%');
select test.eq('the account works until the day', app.ch_session(pg_temp.z('sid')::uuid) ->> 'id', pg_temp.z('h'));
select test.ok('it can be stopped', app.ch_delete_cancel(pg_temp.z('sid')::uuid));
select test.ok('stopped means no day and no request', (select delete_due_at is null and deletion_requested_at is null and status = 'active' from pb.cardholder where id = pg_temp.z('h')::uuid));
select test.eq('the to-do for staff closes', (select count(*) from pb.todo where dedupe = 'delete:' || pg_temp.z('h') and done_at is null), 0::bigint);
select test.eq('stopping is confirmed once', (select count(*) from pb.card_mail where cardholder_id = pg_temp.z('h')::uuid and code = 'account_deletion_cancelled'), 1::bigint);
select test.eq('stopping twice does nothing', app.ch_delete_cancel(pg_temp.z('sid')::uuid), false);
select app.ch_delete_request(pg_temp.z('sid')::uuid);

-- not before the day, and not with money inside
select app.deletion_tick();
select test.eq('nothing closes before the day', (select status from pb.cardholder where id = pg_temp.z('h')::uuid), 'active');
select test.eq('erasing early is refused', app.deletion_erase(pg_temp.z('h')::uuid), false);
update pb.cardholder set delete_due_at = now() - interval '1 minute' where id = pg_temp.z('h')::uuid;
select app.deletion_tick();
select test.eq('with a balance, a case and a dispute it waits', (select status from pb.cardholder where id = pg_temp.z('h')::uuid), 'active');
select test.eq('and a person gets a to-do', (select count(*) from pb.todo where dedupe = 'delblock:' || pg_temp.z('h') and done_at is null), 1::bigint);
select app._post('zpost:2', 'adjust', pg_temp.z('h')::uuid, 'test', '2', 'Test money back', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', pg_temp.z('h'), 'c', -5000), jsonb_build_object('k', 'adjust', 'c', 5000)));
update pb.dispute set status = 'lost' where id = test.id('zdis');
update pb.card_case set status = 'closed', legal_hold = true where cardholder_id = pg_temp.z('h')::uuid;
select app.deletion_tick();
select test.eq('a legal hold stops it too', (select status from pb.cardholder where id = pg_temp.z('h')::uuid), 'active');
update pb.card_case set legal_hold = false where cardholder_id = pg_temp.z('h')::uuid;
select app.deletion_tick();
select test.eq('a correction that waits for a second Admin stops it too', (select status from pb.cardholder where id = pg_temp.z('h')::uuid), 'active');
select app._adm_card_approval_decide(test.id('staff:DelAdminTwo'), jsonb_build_object('approve', false, 'id', (select id from pb.card_approval where decided_at is null and payload ->> 'holder' = pg_temp.z('h'))));
select test.throws('the words of a money entry do not change before the day', format($$update pb.money_txn set memo = 'Erased with the account.' where cardholder_id = %L$$, pg_temp.z('h')), 'never changed');

-- the day has come
select app.deletion_tick();
select test.eq('the account closes', (select status from pb.cardholder where id = pg_temp.z('h')::uuid), 'closed');
select test.eq('its sessions end', app.ch_session(pg_temp.z('sid')::uuid), null);
select test.eq('its card ends', (select status from pb.card where id = test.id('zcard')), 'terminated');
select test.eq('the job waits until the issuer ended the card', (select count(*) from jsonb_array_elements(app.deletion_due()) x where x ->> 'id' = pg_temp.z('h')), 0::bigint);
update pb.issuer_cmd set status = 'done' where cardholder_id = pg_temp.z('h')::uuid;
select test.eq('then it hands over the email and the stored files', (select (x ->> 'email') || ' ' || (x ->> 'mailed') || ' ' || (select string_agg(k, ' ' order by k) from jsonb_array_elements_text(x -> 'keys') k) from jsonb_array_elements(app.deletion_due()) x where x ->> 'id' = pg_temp.z('h')), 'zqxolo@example.test false disputes/2026/12/97700011-1977-0001-1197-700011100000.pdf support/2026/12/97700011-1977-0001-1197-700011100000.jpg telegram/zqxolo-photo.jpg');
insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, dedupe) values ('account_deletion_done', 'zqxolo@example.test', 'Deleted', '<p>x</p>', 'x', 'transactional', 'deldone:' || pg_temp.z('h'));
select test.eq('it waits for the last email to leave', (select count(*) from jsonb_array_elements(app.deletion_due()) x where x ->> 'id' = pg_temp.z('h')), 0::bigint);
update pb.notification_outbox set status = 'sent' where dedupe = 'deldone:' || pg_temp.z('h');
select test.eq('and then it is ready', (select x ->> 'mailed' from jsonb_array_elements(app.deletion_due()) x where x ->> 'id' = pg_temp.z('h')), 'true');
select test.ok('it erases', app.deletion_erase(pg_temp.z('h')::uuid));
select test.eq('NO personal value is left in any table (the tables that still hold one)', pg_temp.scan(), null);
select test.eq('what an agent read about somebody else stays', (select string_agg(title, ',') from app.agent_item where detail is null and source_ref is null and title in ('Somebody else', 'What happened with this account?')), 'Somebody else');
select test.ok('the ended card keeps no digits and no name', (select last4 is null and nickname = 'Card' from pb.card where id = test.id('zcard')));
select test.ok('the money records stay', (select count(*) = 4 from pb.money_txn where cardholder_id = pg_temp.z('h')::uuid) and exists (select 1 from pb.card_tx where id = test.id('ztx') and amount_cents = 1500));
select test.eq('a paid prize stays as money, an unpaid one goes', (select string_agg(status || ':' || name, ' ') from pb.leaderboard_prize where cardholder_id = pg_temp.z('h')::uuid), 'paid:Deleted account');
select test.eq('it runs once', app.deletion_erase(pg_temp.z('h')::uuid), false);
select test.ok('the audit chain still verifies', app.audit_chain_ok());
select test.eq('the erasure is in the audit log, without a name', (select count(*) from pb.audit_log where action = 'cardholder_erased' and target_id = pg_temp.z('h')), 1::bigint);
select test.throws('nobody can write a name back on an erased row', format($$update pb.cardholder set email = 'x@example.test' where id = %L$$, pg_temp.z('h')), 'cardholder_erased_is_empty');
select test.ok('the same person can open a new account', (app.bot_start(977000111, 'zqxolo_user', 'Zqxolo First', null) ->> 'new')::boolean);

-- an administrator closes an account: the same holding period, and it can be kept
select pg_temp.zp('h2', app.bot_start(977000222, 'delb', 'Del B', null) ->> 'id');
select app._cardholder_close(pg_temp.z('adm')::uuid, jsonb_build_object('id', pg_temp.z('h2')));
select test.ok('closing by an administrator starts the holding period', (select status = 'closed' and delete_due_at > now() + interval '29 days' from pb.cardholder where id = pg_temp.z('h2')::uuid));
select app._cardholder_keep(pg_temp.z('adm')::uuid, jsonb_build_object('id', pg_temp.z('h2')));
select test.eq('keeping it opens the account again', (select status from pb.cardholder where id = pg_temp.z('h2')::uuid), 'active');
select test.throws('there is nothing to keep twice', format('select app._cardholder_keep(%L, %L)', pg_temp.z('adm'), jsonb_build_object('id', pg_temp.z('h2'))), 'No deletion is waiting');

-- (the amounts and who decided stay: only the words went)
select test.eq('a correction keeps its amount and its Admin', (select string_agg(e.cents || ':' || t.memo, ' ' order by e.cents) from pb.money_txn t join pb.money_entry e on e.txn_id = t.id join pb.money_account m on m.id = e.account_id and m.kind = 'holder'
  where t.cardholder_id = pg_temp.z('h')::uuid and t.kind = 'admin_adjust' and t.by_staff = test.id('staff:DelAdmin')), '-2000:Erased with the account. 2000:Erased with the account.');
select test.eq('and a refused request keeps its amount', (select (payload ->> 'usd') || ':' || summary || ':' || approved from pb.card_approval where payload ->> 'holder' = pg_temp.z('h')), '900:Erased with the account.:false');

-- a new table about a cardholder must be sorted: erased with the account, or a money record that stays (then add it here and in deletion_erase)
select test.eq('every table about a cardholder is erased or on the list of records that stay', (
  select string_agg(distinct c.table_name::text, ' ' order by c.table_name::text) from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
   where c.table_schema = 'pb' and t.table_type = 'BASE TABLE' and c.column_name = 'cardholder_id'
     and pg_get_functiondef('app.deletion_erase(uuid)'::regprocedure) !~ ('''' || c.table_name || '''|update pb\.' || c.table_name || ' ')
     and c.table_name <> all (array['card_tx', 'fund_deposit', 'fund_quote', 'money_account', 'money_txn', 'points_lot', 'points_move', 'redemption', 'tier_change', 'vault_unit'])), null);
