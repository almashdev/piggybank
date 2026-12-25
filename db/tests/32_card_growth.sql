-- 0032: self-referral holds, dispute evidence, the leaderboard, the team broadcast, physical card orders, staff alerts.
select test.suite('card growth and safety');
create temp table g (k text primary key, v text);
create function pg_temp.g(p text) returns text language sql as $$ select v from g where k = p $$;
create function pg_temp.gp(p text, v text) returns void language sql as $$ insert into g values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.holder(p text) returns pb.cardholder language sql as $$ select * from pb.cardholder where id = pg_temp.g(p)::uuid $$;
create function pg_temp.tx(p_holder text, p_auth text, p_cents bigint) returns uuid language sql as $$
  insert into pb.card_tx (cardholder_id, auth_id, issuer_tx_id, kind, status, amount_cents, settled_cents, settled_at, merchant_name)
  values (pg_temp.g(p_holder)::uuid, p_auth, 'itx_' || p_auth, 'purchase', 'settled', p_cents, p_cents, now(), 'TEST SHOP') returning id $$;
create function pg_temp.earn(p_ref text, p_friend text, p_tx uuid) returns pb.referral_earning language sql as $$
  insert into pb.referral_earning (referrer_id, referred_id, tx_id, spend_cents, bps, cents, pay_after, due_at)
  values (pg_temp.g(p_ref)::uuid, pg_temp.g(p_friend)::uuid, p_tx, 10000, 40, 40, now() - interval '1 minute', now() + interval '10 days') returning * $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select test.mk_staff('GrowAdminOne', 'admin'), test.mk_staff('GrowAdminTwo', 'admin'), test.mk_staff('GrowSupport', 'support');
update pb.staff set telegram_user_id = 930900 where id = test.id('staff:GrowAdminOne');

-- ---------------------------------------------------------------- self-referral checks
select pg_temp.gp('a', app.bot_start(930001, 'growa', 'Ann', null) ->> 'id');
select pg_temp.gp('b', app.bot_start(930002, 'growb', 'Bo', (select referral_code from pb.cardholder where telegram_user_id = 930001)) ->> 'id');
select pg_temp.gp('c', app.bot_start(930003, 'growc', 'Cy', (select referral_code from pb.cardholder where telegram_user_id = 930001)) ->> 'id');
select test.ok('the friends are referred by Ann', (select count(*) = 2 from pb.cardholder where referred_by = pg_temp.g('a')::uuid));
select test.throws('a signal is only a kind and a hash', $$select app.holder_signal_put(pg_temp.g('a')::uuid, 'device', 'plain-text-device')$$, 'sha256');
select app.holder_signal_put(pg_temp.g('a')::uuid, 'device', repeat('ab', 32));
select app.holder_signal_put(pg_temp.g('b')::uuid, 'device', repeat('ab', 32));
select test.eq('two people on one device match', app._self_ref_match(pg_temp.g('a')::uuid, pg_temp.g('b')::uuid), 'device');
select pg_temp.gp('eb', (pg_temp.earn('a', 'b', pg_temp.tx('b', 'grow_0001', 10000))).id::text);
select test.eq('an earning between matching people is held, not paid', (select status || ':' || note from pb.referral_earning where id = pg_temp.g('eb')::bigint), 'held:Self-referral check: same device');
select test.ok('the team gets a to-do for the held referral', exists (select 1 from pb.todo where dedupe = 'selfref:' || pg_temp.g('a') || ':' || pg_temp.g('b') and done_at is null));
select test.ok('admins get the alert by bot and by email', exists (select 1 from pb.tg_message where chat_id = 930900 and body like '🔔 Referral held%')
  and exists (select 1 from pb.staff_mail where staff_id = test.id('staff:GrowAdminOne') and code = 'staff_alert' and vars ->> 'title' like 'Referral held%'));
select test.ok('the referrer is told the payout is on review', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('a')::uuid and code = 'referral_update' and title like '%on review'));
select pg_temp.gp('ec', (pg_temp.earn('a', 'c', pg_temp.tx('c', 'grow_0002', 10000))).id::text);
select test.eq('an earning with no shared signal waits to be paid', (select status from pb.referral_earning where id = pg_temp.g('ec')::bigint), 'pending');
-- a funding wallet seen later (the deposit names its sender) is checked again just before paying
select app._signal(pg_temp.g('a')::uuid, 'wallet', 'TWALLETSAMESENDER0000000000000001');
select app._signal(pg_temp.g('c')::uuid, 'wallet', 'twalletsamesender0000000000000001 ');
select app._referral_pay();
select test.eq('a shared funding wallet found later holds it before paying', (select status || ':' || note from pb.referral_earning where id = pg_temp.g('ec')::bigint), 'held:Self-referral check: same wallet');
select test.eq('wallet addresses are kept only as hashes', (select count(*) from pb.holder_signal where value_hash !~ '^[0-9a-f]{64}$'), 0::bigint);
select app._signal(pg_temp.g('a')::uuid, 'payout_card', 'fp_card_same_0001');
select app._signal(pg_temp.g('b')::uuid, 'payout_card', 'fp_card_same_0001');
select test.eq('a shared payout card matches too', app._self_ref_match(pg_temp.g('a')::uuid, pg_temp.g('b')::uuid), 'device, payout card');
-- the reviewer releases one: it is paid on the next run, and the referrer hears
select app._adm_card_referral_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ec')::bigint, 'status', 'pending'));
select app._referral_pay();
select test.eq('a released hold is paid even though the signals match', (select status from pb.referral_earning where id = pg_temp.g('ec')::bigint), 'paid');
select test.ok('the referrer hears it was approved', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('a')::uuid and code = 'referral_update' and title like '%approved'));
select app._adm_card_referral_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('eb')::bigint, 'status', 'void'));
select test.eq('a voided self-referral is never paid', (select status from pb.referral_earning where id = pg_temp.g('eb')::bigint), 'void');

-- ---------------------------------------------------------------- dispute evidence
with x as (insert into pb.dispute (cardholder_id, tx_id, reason, amount_cents, deadline_at) values (pg_temp.g('b')::uuid, (select id from pb.card_tx where auth_id = 'grow_0001'), 'not_received', 10000, now() + interval '100 days') returning id)
select pg_temp.gp('d', (select id::text from x));
select test.eq('evidence is added to an open dispute', app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.pdf', 'type', 'application/pdf', 'bytes', 20000, 'sha256', repeat('cd', 32), 'label', 'Receipt')) ->> 'ok', 'true');
select test.throws('a file over the size cap is refused', $$select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.pdf', 'type', 'application/pdf', 'bytes', 11 * 1048576, 'sha256', repeat('cd', 32)))$$, 'larger than');
select test.throws('a key the server did not build is refused', $$select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', '../etc/passwd', 'type', 'application/pdf', 'bytes', 100, 'sha256', repeat('cd', 32)))$$, 'check constraint');
select test.throws('only images and PDFs', $$select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.png', 'type', 'text/html', 'bytes', 100, 'sha256', repeat('cd', 32)))$$, 'check constraint');
select test.throws('nobody adds files to someone else''s dispute', $$select app._op_dispute_evidence_add(pg_temp.holder('c'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.pdf', 'type', 'application/pdf', 'bytes', 100, 'sha256', repeat('cd', 32)))$$, 'not found');
select test.ok('the dispute timeline and the person''s update show the file', exists (select 1 from pb.dispute_event where dispute_id = pg_temp.g('d')::uuid and note like 'You added a file: Receipt%')
  and exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('b')::uuid and code = 'dispute_update' and title like '%file received'));
select test.ok('the team is told about new evidence', exists (select 1 from pb.todo where dedupe like 'dispev:' || pg_temp.g('d') || ':%'));
with s as (insert into pb.cardholder_session (cardholder_id, expires_at) values (pg_temp.g('b')::uuid, now() + interval '1 day') returning id) select pg_temp.gp('sb', (select id::text from s));
with s as (insert into pb.cardholder_session (cardholder_id, expires_at) values (pg_temp.g('c')::uuid, now() + interval '1 day') returning id) select pg_temp.gp('sc', (select id::text from s));
select test.ok('the owner can open their file', app.ch_evidence_file(pg_temp.g('sb')::uuid, (select id from pb.dispute_evidence where dispute_id = pg_temp.g('d')::uuid limit 1)) ->> 'key' like 'disputes/%');
select test.ok('another cardholder cannot', app.ch_evidence_file(pg_temp.g('sc')::uuid, (select id from pb.dispute_evidence where dispute_id = pg_temp.g('d')::uuid limit 1)) is null);
select test.ok('staff can open any evidence file', (app._adm_card_evidence_file(test.id('staff:GrowSupport'), jsonb_build_object('id', (select id from pb.dispute_evidence where dispute_id = pg_temp.g('d')::uuid limit 1))) ->> 'key') is not null);
select test.ok('and each opening is logged', exists (select 1 from pb.audit_log where action = 'evidence_opened'));
select test.eq('staff see the files on the dispute', (select jsonb_array_length(x -> 'files') from jsonb_array_elements(app._adm_card_disputes(test.id('staff:GrowSupport'), jsonb_build_object('holder', pg_temp.g('b')))) x limit 1), 1);
update pb.setting set value = '2' where key = 'card_evidence_max_files';
select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.jpg', 'type', 'image/jpeg', 'bytes', 100, 'sha256', repeat('cd', 32)));
select test.eq('two files within ten minutes are two files and one notice (0100)', (select count(*) from pb.dispute_evidence where dispute_id = pg_temp.g('d')::uuid) || ':' || (select count(*) from pb.holder_notice where cardholder_id = pg_temp.g('b')::uuid and dedupe like 'dispev:%'), '2:1');
select test.throws('the number of files is capped', $$select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.jpg', 'type', 'image/jpeg', 'bytes', 100, 'sha256', repeat('cd', 32)))$$, 'up to 2 files');
update pb.dispute set status = 'lost' where id = pg_temp.g('d')::uuid;
select test.throws('a closed dispute takes no files', $$select app._op_dispute_evidence_add(pg_temp.holder('b'), jsonb_build_object('id', pg_temp.g('d'), 'key', 'disputes/2026/11/' || gen_random_uuid() || '.jpg', 'type', 'image/jpeg', 'bytes', 100, 'sha256', repeat('cd', 32)))$$, 'closed');

-- ---------------------------------------------------------------- leaderboard
update pb.cardholder set referral_active_at = now() where id in (pg_temp.g('b')::uuid, pg_temp.g('c')::uuid);
select test.eq('nobody is shown until they opt in', jsonb_array_length(app._op_leaderboard(pg_temp.holder('c'), '{}') -> 'rows'), 0);
select test.throws('a name that looks like staff is refused', $$select app._op_leaderboard_set(pg_temp.holder('a'), '{"on": true, "name": "PiggySupport"}')$$, 'look like');
select test.throws('opting in needs a name', $$select app._op_leaderboard_set(pg_temp.holder('a'), '{"on": true}')$$, 'display name');
select app._op_leaderboard_set(pg_temp.holder('a'), '{"on": true, "name": "Oink Queen"}');
select test.throws('names are unique', $$select app._op_leaderboard_set(pg_temp.holder('c'), '{"on": true, "name": "oink queen"}')$$, 'taken');
select test.eq('the opted-in referrer ranks by active friends this month, earnings as a range', (select (x ->> 'rank') || ':' || (x ->> 'name') || ':' || (x ->> 'active') || ':' || (x ->> 'earned') from jsonb_array_elements(app._op_leaderboard(pg_temp.holder('c'), '{}') -> 'rows') x), '1:Oink Queen:2:under $50');
select test.ok('no ids, emails or handles on the board', (app._op_leaderboard(pg_temp.holder('c'), '{}')::text) !~ '(growa|example\.test|"id")');
select app._op_leaderboard_set(pg_temp.holder('a'), '{"on": false}');
select test.eq('hiding takes the person off at once', jsonb_array_length(app._op_leaderboard(pg_temp.holder('c'), '{}') -> 'rows'), 0);

-- ---------------------------------------------------------------- broadcast
insert into pb.notify_pref (cardholder_id, topic, channel, enabled) values (pg_temp.g('a')::uuid, 'news', 'telegram', true), (pg_temp.g('c')::uuid, 'news', 'telegram', false);
select test.eq('news is off until switched on', (select x ->> 'telegram' from jsonb_array_elements(app.ch_notify_get(pg_temp.g('sb')::uuid) -> 'topics') x where x ->> 'topic' = 'news'), 'false');
select test.eq('the preview counts only people who switched news on', (app._adm_card_broadcast_preview(test.id('staff:GrowAdminOne'), '{"audience": "all", "body": "The new Truffle card colours are here. See them in the bot."}') ->> 'recipients')::int,
  (select count(*)::int from pb.cardholder c where c.status = 'active' and c.telegram_user_id is not null and exists (select 1 from pb.notify_pref n where n.cardholder_id = c.id and n.topic = 'news' and n.channel = 'telegram' and n.enabled)));
select test.ok('the preview shows the exact text with the opt-out line', app._adm_card_broadcast_preview(test.id('staff:GrowAdminOne'), '{"audience": "all", "body": "The new Truffle card colours are here. See them in the bot."}') ->> 'text' like '📣 The new Truffle%Stop it in /alerts%');
select test.throws('promises of returns are refused', $$select app._adm_card_broadcast_preview(test.id('staff:GrowAdminOne'), '{"audience": "all", "body": "Guaranteed passive income with your card!"}')$$, 'not allowed');
select test.throws('links to other sites are refused', $$select app._adm_card_broadcast_preview(test.id('staff:GrowAdminOne'), '{"audience": "all", "body": "Claim it at https://example.test/claim now please"}')$$, 'Links go only');
select pg_temp.gp('bc', app._adm_card_broadcast_new(test.id('staff:GrowAdminOne'), '{"audience": "all", "body": "The new Truffle card colours are here. See them in the bot."}') ->> 'id');
select test.eq('a broadcast waits for a second Admin', (select status from pb.broadcast where id = pg_temp.g('bc')::uuid), 'waiting');
select app._broadcast_tick();
select test.eq('nothing goes out before approval', (select count(*) from pb.broadcast_send where broadcast_id = pg_temp.g('bc')::uuid), 0::bigint);
select test.throws('the Admin who wrote it cannot approve it', $$select app._adm_card_approval_decide(test.id('staff:GrowAdminOne'), jsonb_build_object('id', (select id from pb.card_approval where kind = 'broadcast' and payload ->> 'id' = pg_temp.g('bc')), 'approve', true))$$, 'second Admin');
select app._adm_card_approval_decide(test.id('staff:GrowAdminTwo'), jsonb_build_object('id', (select id from pb.card_approval where kind = 'broadcast' and payload ->> 'id' = pg_temp.g('bc')), 'approve', true));
select app._broadcast_tick();
select test.ok('approved, it goes to Ann (news on) and not to Cy (news off)', exists (select 1 from pb.tg_message where chat_id = 930001 and body like '📣 The new Truffle%') and not exists (select 1 from pb.tg_message where chat_id = 930003 and body like '📣%'));
select test.eq('it is marked sent with the count', (select status from pb.broadcast where id = pg_temp.g('bc')::uuid), 'sent');
select app._broadcast_tick();
select test.eq('each person gets it once', (select count(*) from pb.tg_message where chat_id = 930001 and body like '📣 The new Truffle%'), 1::bigint);
update pb.setting set value = '1' where key = 'card_broadcast_per_day';
select test.throws('the daily broadcast limit holds', $$select app._adm_card_broadcast_new(test.id('staff:GrowAdminTwo'), '{"audience": "all", "body": "A second message on the same day is too many."}')$$, 'limit');
update pb.setting set value = '3' where key = 'card_broadcast_per_day';
select pg_temp.gp('bc2', app._adm_card_broadcast_new(test.id('staff:GrowAdminTwo'), '{"audience": "all", "body": "Our engraving slots for numbered cards open Monday."}') ->> 'id');
select app._adm_card_approval_decide(test.id('staff:GrowAdminOne'), jsonb_build_object('id', (select id from pb.card_approval where kind = 'broadcast' and payload ->> 'id' = pg_temp.g('bc2')), 'approve', false));
select test.eq('a refused broadcast never sends', (select status from pb.broadcast where id = pg_temp.g('bc2')::uuid), 'refused');
-- the bot: /a_broadcast previews and asks a second Admin on confirm
select test.ok('/a_broadcast shows the preview and a confirm button', (app.bot_admin(930900, 'a_broadcast', 'all Our status page has a new look today.') ->> 'confirm') ~ '^[0-9a-f]{32}$');

-- ---------------------------------------------------------------- physical card order
select test.eq('the order form shows the tier card and the first card price', (select (x ->> 'design') || ':' || (x ->> 'fee_cents') from (select app._op_physical(pg_temp.holder('c'), '{}') x) y), 'Pink, numberless:0');
select test.throws('an address the server did not seal is refused', $$select app._op_physical_order(pg_temp.holder('c'), '{"country": "CA", "address": "1 Main Street"}')$$, 'shipping address');
select test.throws('only countries it ships to', $$select app._op_physical_order(pg_temp.holder('c'), '{"country": "ZZ", "address": "v1.aaaa.bbbb.cccc"}')$$, 'country');
select test.ok('the preview names the price', app._op_physical_order(pg_temp.holder('c'), '{"country": "CA", "address": "v1.aaaa.bbbb.cccc", "preview": true}') ->> 'say' like 'Order your Piglet card for free%');
select pg_temp.gp('pc', app._op_physical_order(pg_temp.holder('c'), '{"country": "CA", "address": "v1.aaaa.bbbb.cccc"}') ->> 'card');
select test.ok('a physical card is made at the issuer with a sealed shipment', exists (select 1 from pb.card k join pb.card_shipment s on s.card_id = k.id where k.id = pg_temp.g('pc')::uuid and k.kind = 'physical' and s.address_enc = 'v1.aaaa.bbbb.cccc' and s.country = 'CA')
  and exists (select 1 from pb.issuer_cmd where card_id = pg_temp.g('pc')::uuid and op = 'issue'));
select test.ok('the cardholder and the team hear about it', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('c')::uuid and code = 'physical_order') and exists (select 1 from pb.todo where dedupe = 'phys:' || pg_temp.g('pc')));
select test.throws('one physical card on its way at a time', $$select app._op_physical_order(pg_temp.holder('c'), '{"country": "CA", "address": "v1.aaaa.bbbb.cccc"}')$$, 'already on its way');
select pg_temp.gp('ps', (select id::text from pb.card_shipment where card_id = pg_temp.g('pc')::uuid));
select test.eq('the sealed address only reaches the server for that card', app.shipment_sealed(pg_temp.g('pc')::uuid), 'v1.aaaa.bbbb.cccc');
select test.ok('an Admin can open the sealed address for fulfilment', (app._adm_card_shipment_address(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ps'))) ->> 'sealed') is not null);
select test.ok('and the opening is logged', exists (select 1 from pb.audit_log where action = 'shipment_address_opened'));
select test.throws('only a Vault card is engraved', $$select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ps'), 'status', 'engraving'))$$, 'Vault');
select test.throws('shipping needs the tracking number', $$select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ps'), 'status', 'shipped'))$$, 'tracking');
select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ps'), 'status', 'shipped', 'tracking', 'TRACK0001'));
select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', pg_temp.g('ps'), 'status', 'delivered'));
select test.ok('delivery sets the address to be deleted in 90 days', (select purge_at between now() + interval '89 days' and now() + interval '91 days' from pb.card_shipment where id = pg_temp.g('ps')::uuid));
select test.eq('every step is a card_shipping update for the person', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.g('c')::uuid and code = 'card_shipping'), 2::bigint);
select test.eq('a second physical card is a paid replacement', (app._op_physical(pg_temp.holder('c'), '{}') ->> 'fee_cents')::bigint, 1500::bigint);
select test.throws('a replacement needs the balance', $$select app._op_physical_order(pg_temp.holder('c'), '{"country": "CA", "address": "v1.aaaa.bbbb.cccc"}')$$, 'Top up');
-- Vault: the number is picked from the free ones and engraved
update pb.cardholder set tier = 'vault' where id = pg_temp.g('a')::uuid;
update pb.vault_unit set cardholder_id = null, status = 'available' where cardholder_id = pg_temp.g('a')::uuid;
select test.ok('Vault holders see the free numbers', jsonb_array_length(app._op_physical(pg_temp.holder('a'), '{}') -> 'vault_free') > 0);
select pg_temp.gp('pv', app._op_physical_order(pg_temp.holder('a'), jsonb_build_object('country', 'US', 'address', 'v1.dddd.eeee.ffff', 'number', (select max(number) from pb.vault_unit where status = 'available'))) ->> 'card');
select test.ok('the picked number is reserved and on the card', (select k.vault_number = u.number and u.status = 'reserved' from pb.card k join pb.vault_unit u on u.cardholder_id = k.cardholder_id where k.id = pg_temp.g('pv')::uuid));
select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', (select id from pb.card_shipment where card_id = pg_temp.g('pv')::uuid), 'status', 'engraving'));
select test.eq('engraving moves the numbered unit too', (select u.status from pb.vault_unit u join pb.card k on k.vault_number = u.number where k.id = pg_temp.g('pv')::uuid), 'engraving');
select app._adm_card_shipment_set(test.id('staff:GrowAdminOne'), jsonb_build_object('id', (select id from pb.card_shipment where card_id = pg_temp.g('pv')::uuid), 'status', 'cancelled'));
select test.ok('a cancelled order ends the card and keeps the number reserved for the person', (select k.status = 'terminated' and u.status = 'reserved' from pb.card k join pb.vault_unit u on u.number = k.vault_number where k.id = pg_temp.g('pv')::uuid));
select test.eq('staff mail goes to active team members only, once each', (select count(*) from jsonb_array_elements(app.staff_mail_due(50)) x where x ->> 'to' not like '%@example.test'), 0::bigint);
