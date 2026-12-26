-- Card platform (0026 to 0030): the money ledger, funding, authorization rules, issuer events in any order, points,
-- redemptions, tiers, referral payouts, disputes, cases, the PIN, bot buttons, status and transparency.
select test.suite('card platform');
create temp table ctx (k text primary key, v text);
create function pg_temp.c(p text) returns text language sql as $$ select v from ctx where k = p $$;
create function pg_temp.put(p text, v text) returns void language sql as $$ insert into ctx values (p, v) on conflict (k) do update set v = excluded.v $$;
-- the issuer answers a command (the server does this with the adapter)
create function pg_temp.issue_all() returns void language plpgsql as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'cardholder' then jsonb_build_object('cardholder_ref', 'ch_' || left(md5(r ->> 'holder'), 10))
      when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', lpad((abs(hashtext(r ->> 'key')) % 10000)::text, 4, '0'), 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
end $$;
create function pg_temp.ev(p jsonb) returns jsonb language sql as $$ select app.issuer_event_put('fake', p) $$;
create function pg_temp.run() returns jsonb language sql as $$ select app.issuer_events_process(100) $$;

update pb.setting set value = '"fake"' where key = 'issuer_mode';
-- ---------------------------------------------------------------- sign-up in the bot
select pg_temp.put('h1', app.bot_start(910001, 'amypig', 'Amy', null) ->> 'id');
select test.eq('a bot sign-up makes one account keyed to the Telegram user', (select count(*) from pb.cardholder where telegram_user_id = 910001), 1::bigint);
select test.eq('the same /start again makes no second account', app.bot_start(910001, 'amypig', 'Amy', null) ->> 'new', 'false');
select test.ok('a bot sign-up has no email and a referral code', (select email is null and referral_code ~ '^[a-z0-9]{8}$' from pb.cardholder where id = pg_temp.c('h1')::uuid));
select test.throws('money waits for the terms', $$select app.bot_do(910001, 'card_new', '{}')$$, 'terms');
with x as (insert into pb.cardholder_session (cardholder_id, expires_at) values (pg_temp.c('h1')::uuid, now() + interval '1 day') returning id) select pg_temp.put('s1', (select id::text from x));
select app.ch_terms_accept(pg_temp.c('s1')::uuid);
select test.eq('accepting the terms makes the first virtual card', (select count(*) from pb.card where cardholder_id = pg_temp.c('h1')::uuid and kind = 'virtual'), 1::bigint);
select pg_temp.issue_all();
select pg_temp.put('k1', (select id::text from pb.card where cardholder_id = pg_temp.c('h1')::uuid));
select pg_temp.put('r1', (select issuer_card_id from pb.card where id = pg_temp.c('k1')::uuid));
select test.ok('the issuer''s answer activates the card with its last four only', (select status = 'active' and last4 ~ '^[0-9]{4}$' and issuer_card_id is not null from pb.card where id = pg_temp.c('k1')::uuid));
select test.throws('an issuer answer with a card number is refused', $$select app.issuer_cmd_done(1, true, '{"pan": "4000000000000002"}')$$, 'card data');
select test.throws('an issuer event with a card number is refused', $$select app.issuer_event_put('fake', '{"eventId": "evt_x", "type": "card.shipped", "cardId": "c", "note": "4000 0000 0000 0002"}')$$, 'card data');
update pb.cardholder set email = 'amy.card@example.test' where id = pg_temp.c('h1')::uuid;

-- ---------------------------------------------------------------- funding
select app.fund_address_put(pg_temp.c('h1')::uuid, 'usdt-trc20', 'TTESTADDRESS0000000000000000000001', 'fake');
select pg_temp.put('q1', (app.bot_do(910001, 'quote_new', '{"asset": "usdt-trc20", "mode": "target_usd", "amount": "100", "rate": "1", "rate_source": "test"}') #>> '{quote,id}'));
select test.eq('a quote for $100 on the card: fee 4% grossed up', (select gross_cents || '/' || fee_cents || '/' || net_cents || '/' || trim_scale(send_amount) from pb.fund_quote where id = pg_temp.c('q1')::uuid), '10417/417/10000/104.17');
select test.ok('the rate is locked for 15 minutes', (select expires_at between now() + interval '14 minutes' and now() + interval '16 minutes' from pb.fund_quote where id = pg_temp.c('q1')::uuid));
select test.eq('send mode takes the fee on what is sent', app._fund_math('send_amount', 1000, 1, 400, 6) ->> 'net_cents', '96000');
select test.eq('eighteen-decimal coins keep their precision', app._fund_math('send_amount', 0.123456789012345678, 3000, 400, 18) ->> 'send', '0.123456789012345678');
select test.ok('the address shows only after confirm', (app.bot_get(910001, 'quote', jsonb_build_object('id', pg_temp.c('q1'))) ->> 'address') is null);
select test.ok('confirm shows the address and the network warning', (app.bot_do(910001, 'quote_confirm', jsonb_build_object('id', pg_temp.c('q1'))) #>> '{quote,warning}') like 'Only send USDT on TRON%');
select test.eq('a deposit while confirming waits', app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000001", "tx_hash": "hash000000000001", "amount": "104.17", "confirmations": 3, "screening": "clear"}') ->> 'status', 'confirming');
select test.eq('enough confirmations credit it', app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000001", "tx_hash": "hash000000000001", "amount": "104.17", "confirmations": 25, "screening": "clear"}') ->> 'status', 'credited');
select test.eq('the card gets exactly the quoted amount', app._bal(pg_temp.c('h1')::uuid), 10000::bigint);
select test.eq('the fee account gets the 4%', (select balance_cents from pb.money_account where kind = 'fees'), 417::bigint);
select test.eq('a repeat report credits nothing more', (app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000001", "tx_hash": "hash000000000001", "amount": "104.17", "confirmations": 30}') ->> 'status') || ':' || app._bal(pg_temp.c('h1')::uuid), 'credited:10000');
select test.ok('detected and credited notices were made, with an email for the address on file', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.c('h1')::uuid and code in ('fund_detected', 'fund_credited')) = 2);
select test.ok('the email for the address on file', exists (select 1 from pb.card_mail where cardholder_id = pg_temp.c('h1')::uuid and code = 'fund_credited'));
select test.ok('a bot message went out with the credited amount', exists (select 1 from pb.tg_message where chat_id = 910001 and body like '✅ $100.00 is on your card%'));
select test.eq('a flagged deposit is held, not taken, and opens a case', app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000001", "tx_hash": "hash000000000002", "amount": "50", "confirmations": 25, "screening": "review"}') ->> 'status', 'held');
select test.ok('the held deposit has a visible case with a reply deadline', exists (select 1 from pb.card_case where cardholder_id = pg_temp.c('h1')::uuid and type = 'funds_review' and first_reply_due > now()));
select test.eq('a dust deposit waits for more', app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000001", "tx_hash": "hash000000000003", "amount": "1", "confirmations": 25, "screening": "clear", "live_rate": "1"}') ->> 'status', 'dust');

-- ---------------------------------------------------------------- authorization rules
select test.eq('an approved payment', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0001', 'card_ref', pg_temp.c('r1'), 'amount', 4218, 'mcc', 4121, 'channel', 'online', 'merchant_name', 'UBER TRIP', 'merchant_id', 'm_uber', 'country', 'US')) ->> 'approve', 'true');
select test.eq('the hold moves money out of the spendable balance', app._bal(pg_temp.c('h1')::uuid) || '/' || app._held(pg_temp.c('h1')::uuid), '5782/4218');
select test.eq('the same authorization again gives the same answer', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0001', 'card_ref', pg_temp.c('r1'), 'amount', 4218)) ->> 'approve', 'true');
select test.eq('a payment over the balance is declined with the reason', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0002', 'card_ref', pg_temp.c('r1'), 'amount', 9000, 'mcc', 5411, 'channel', 'pos')) ->> 'decline_code', 'insufficient_funds');
select test.eq('fuel with a big hold says so', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0003', 'card_ref', pg_temp.c('r1'), 'amount', 9000, 'mcc', 5542, 'channel', 'pos')) ->> 'decline_code', 'preauth_hold');
select test.eq('over the tier''s limit', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0004', 'card_ref', pg_temp.c('r1'), 'amount', 300000, 'mcc', 5411)) ->> 'decline_code', 'limit_exceeded');
select test.ok('the decline notice names the fix and the top-up with the fee', exists (select 1 from pb.tg_message where chat_id = 910001 and body like '⛔ Declined: $90.00%Top up at least $%'));
select app.bot_do(910001, 'card_controls', jsonb_build_object('card', pg_temp.c('k1'), 'preset', 'gambling', 'on', true));
select test.eq('a blocked category is declined', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0005', 'card_ref', pg_temp.c('r1'), 'amount', 100, 'mcc', 7995)) ->> 'decline_code', 'mcc_blocked_user');
select app.bot_do(910001, 'card_controls', jsonb_build_object('card', pg_temp.c('k1'), 'online', false));
select test.eq('a switched-off channel is declined', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0006', 'card_ref', pg_temp.c('r1'), 'amount', 100, 'mcc', 5411, 'channel', 'online')) ->> 'decline_code', 'channel_disabled');
select app.bot_do(910001, 'card_controls', jsonb_build_object('card', pg_temp.c('k1'), 'online', true));
select app.bot_do(910001, 'merchant_block', jsonb_build_object('tx', (select id from pb.card_tx where auth_id = 'auth_0001')));
select test.eq('a blocked merchant is declined', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0007', 'card_ref', pg_temp.c('r1'), 'amount', 100, 'mcc', 4121, 'merchant_id', 'm_uber')) ->> 'decline_code', 'merchant_blocked');
select app.bot_do(910001, 'merchant_block', jsonb_build_object('merchant_id', 'm_uber', 'on', false, 'all', true));
select app.bot_do(910001, 'card_freeze', '{}');
select test.eq('a frozen card is declined', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0008', 'card_ref', pg_temp.c('r1'), 'amount', 100, 'mcc', 5411)) ->> 'decline_code', 'card_frozen');
select test.ok('freezing told the issuer', exists (select 1 from pb.issuer_cmd where card_id = pg_temp.c('k1')::uuid and op = 'freeze'));
select test.eq('unfreezing in the bot hands out a one-time web link (no PIN in chat)', app.bot_do(910001, 'card_unfreeze', jsonb_build_object('card', pg_temp.c('k1'))) ->> 'needs_web', 'true');
select test.ok('the link holds no PIN', not exists (select 1 from pb.web_confirm where payload ? 'pin'));

-- ---------------------------------------------------------------- the PIN
select test.throws('a weak PIN is refused', format($$select app.ch_do(%L, 'pin_set', '{"new_pin": "123456"}')$$, pg_temp.c('s1')), 'not all the same');
select test.eq('the PIN is set on the web', app.ch_do(pg_temp.c('s1')::uuid, 'pin_set', '{"new_pin": "482916"}') ->> 'ok', 'true');
select test.ok('only a bcrypt hash is kept', (select pin_hash like '$2%' and pin_hash not like '%482916%' from pb.cardholder where id = pg_temp.c('h1')::uuid));
select test.throws('the PIN cannot be set from the bot', $$select app.bot_do(910001, 'pin_set', '{"new_pin": "482916"}')$$, 'not available');
select test.ok('a wrong PIN is refused with tries left', app.ch_do(pg_temp.c('s1')::uuid, 'card_unfreeze', jsonb_build_object('card', pg_temp.c('k1'), 'pin', '000000')) ->> 'error' like 'Wrong PIN. 2 tries left.');
select app.ch_do(pg_temp.c('s1')::uuid, 'card_unfreeze', jsonb_build_object('card', pg_temp.c('k1'), 'pin', '000001'));
select test.ok('the third wrong PIN locks it', (app.ch_do(pg_temp.c('s1')::uuid, 'card_unfreeze', jsonb_build_object('card', pg_temp.c('k1'), 'pin', '000002')) ->> 'error') like '%locked%');
select test.ok('and alerts the person', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.c('h1')::uuid and body like '%PIN was entered wrong%'));
select test.ok('while locked even the right PIN waits', (app.ch_do(pg_temp.c('s1')::uuid, 'card_unfreeze', jsonb_build_object('card', pg_temp.c('k1'), 'pin', '482916')) ->> 'error') like '%locked%');
update pb.cardholder set pin_locked_until = null where id = pg_temp.c('h1')::uuid;
select test.eq('the bot''s web link runs with the right PIN', app.ch_confirm_run(pg_temp.c('s1')::uuid, (select token_hash from pb.web_confirm where op = 'card_unfreeze' order by created_at desc limit 1), '482916') ->> 'ok', 'true');
select test.eq('the card works again', (select status from pb.card where id = pg_temp.c('k1')::uuid), 'active');
select test.throws('a used web link does not run twice', format($$select app.ch_confirm_run(%L, %L, '482916')$$, pg_temp.c('s1'), (select token_hash from pb.web_confirm where op = 'card_unfreeze' order by created_at desc limit 1)), 'run out');
select test.ok('no PIN reaches the audit log', not exists (select 1 from pb.audit_log where detail::text like '%482916%'));

-- ---------------------------------------------------------------- issuer events, in any order
select pg_temp.ev(jsonb_build_object('eventId', 'evt_c1', 'type', 'transaction.cleared', 'txId', 'tx_0001', 'authId', 'auth_0001', 'cardId', pg_temp.c('r1'), 'amount', 4218));
select pg_temp.run();
select test.eq('clearing settles the hold', (select status || '/' || hold_cents from pb.card_tx where auth_id = 'auth_0001'), 'settled/0');
select test.eq('the balance after clearing', app._bal(pg_temp.c('h1')::uuid) || '/' || app._held(pg_temp.c('h1')::uuid), '5782/0');
select test.eq('points are confirmed (1 point a dollar on Piglet), unlocked after 7 days', (select pts || '/' || state from pb.points_lot where tx_id = (select id from pb.card_tx where auth_id = 'auth_0001')), '42/confirmed');
select test.eq('a webhook sent twice is stored once', pg_temp.ev(jsonb_build_object('eventId', 'evt_c1', 'type', 'transaction.cleared', 'txId', 'tx_0001', 'authId', 'auth_0001', 'cardId', pg_temp.c('r1'), 'amount', 4218)) ->> 'stored', 'false');
select pg_temp.ev(jsonb_build_object('eventId', 'evt_r1', 'type', 'transaction.refund', 'txId', 'tx_0001r', 'originalTxId', 'tx_0001', 'cardId', pg_temp.c('r1'), 'amount', 2000));
select pg_temp.run();
select test.eq('a partial refund credits the balance', app._bal(pg_temp.c('h1')::uuid), 7782::bigint);
select test.eq('and takes back the matching points', (select clawed from pb.points_lot where tx_id = (select id from pb.card_tx where auth_id = 'auth_0001')), 20);
-- out of order: the clearing arrives before its authorization
select pg_temp.ev(jsonb_build_object('eventId', 'evt_c2', 'type', 'transaction.cleared', 'txId', 'tx_0002', 'authId', 'auth_0101', 'cardId', pg_temp.c('r1'), 'amount', 1500));
select pg_temp.run();
select test.ok('a clearing before its authorization waits', (select processed_at is null from pb.issuer_event where event_id = 'evt_c2'));
select app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0101', 'card_ref', pg_temp.c('r1'), 'amount', 1500, 'mcc', 5812, 'merchant_name', 'CAFE'));
select pg_temp.run();
select test.eq('then settles once the authorization is in', (select status from pb.card_tx where auth_id = 'auth_0101'), 'settled');
select app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0102', 'card_ref', pg_temp.c('r1'), 'amount', 700, 'mcc', 5812, 'merchant_name', 'CAFE'));
select pg_temp.ev(jsonb_build_object('eventId', 'evt_v1', 'type', 'authorization.reversed', 'authId', 'auth_0102', 'amount', 700));
select pg_temp.run();
select test.eq('a reversal releases the hold', (select status from pb.card_tx where auth_id = 'auth_0102') || '/' || app._held(pg_temp.c('h1')::uuid), 'reversed/0');
select test.eq('and voids its pending points', (select state from pb.points_lot where tx_id = (select id from pb.card_tx where auth_id = 'auth_0102')), 'void');
select pg_temp.ev(jsonb_build_object('eventId', 'evt_f1', 'type', 'fee.charged', 'cardholderId', (select issuer_ref from pb.cardholder where id = pg_temp.c('h1')::uuid), 'amount', 150, 'kind', 'atm'));
select pg_temp.run();
select test.eq('an issuer fee is paid back: the person pays nothing', app._bal(pg_temp.c('h1')::uuid), 6282::bigint);
select test.ok('and the team is told', exists (select 1 from pb.todo where title like 'The issuer charged a fee%' and done_at is null));
select pg_temp.ev(jsonb_build_object('eventId', 'evt_s1', 'type', 'card.status_changed', 'cardId', pg_temp.c('r1'), 'status', 'frozen', 'by', 'issuer'));
select pg_temp.run();
select test.eq('an issuer freeze shows who froze it', (select frozen_by from pb.card where id = pg_temp.c('k1')::uuid), 'issuer');
select test.throws('the person cannot unfreeze an issuer freeze', format($$select app.ch_do(%L, 'card_unfreeze', '{"card": "%s", "pin": "482916"}')$$, pg_temp.c('s1'), pg_temp.c('k1')), 'issuer froze');
select pg_temp.ev(jsonb_build_object('eventId', 'evt_s2', 'type', 'card.status_changed', 'cardId', pg_temp.c('r1'), 'status', 'active', 'by', 'issuer'));
select pg_temp.run();

-- ---------------------------------------------------------------- 3DS and bot buttons
select pg_temp.ev(jsonb_build_object('eventId', 'evt_3ds1', 'type', '3ds.challenge', 'challengeId', 'ch3ds_0001', 'cardId', pg_temp.c('r1'), 'amount', 2500, 'merchant', jsonb_build_object('name', 'SHOP ONLINE')));
select pg_temp.run();
select pg_temp.put('n3', (select substr(b #>> '{0,data}', 3) from pb.tg_message m, jsonb_array_elements(m.buttons) b where m.notice_code = 'card_3ds' order by m.id desc limit 1));
select test.ok('a 3DS check arrives in the bot with Approve and Decline', pg_temp.c('n3') ~ '^[0-9a-f]{32}$');
select test.eq('a button of another Telegram user does nothing', app.bot_callback(910999, pg_temp.c('n3')) ->> 'stale', 'true');
select test.ok('Approve answers in place', (app.bot_callback(910001, pg_temp.c('n3')) ->> 'say') like '✅ Approved $25.00%');
select test.ok('and tells the issuer', exists (select 1 from pb.issuer_cmd where op = 'threeds' and args ->> 'approve' = 'true'));
select test.eq('the same button twice does nothing', app.bot_callback(910001, pg_temp.c('n3')) ->> 'stale', 'true');
select app._post('test:fund:h1', 'topup', pg_temp.c('h1')::uuid, null, null, 'Test top-up', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -20000), jsonb_build_object('k', 'holder', 'h', pg_temp.c('h1'), 'c', 20000)));
select pg_temp.put('np', (app.bot_prepare(910001, 'tier_buy', '{"tier": "truffle"}') ->> 'confirm'));
select test.ok('a money action shows its summary before Confirm', app.bot_prepare(910001, 'tier_buy', '{"tier": "truffle"}') ->> 'say' like 'Truffle: $99.00 a year%');
select test.ok('a confirm button expires after 60 seconds', (select expires_at <= now() + interval '61 seconds' from pb.bot_nonce where nonce = pg_temp.c('np')));

-- ---------------------------------------------------------------- tiers and points
select test.eq('Confirm buys Truffle from the balance', app.bot_callback(910001, pg_temp.c('np')) ->> 'tier', 'Truffle');
select test.ok('the tier is paid for a year and the money moved', (select tier = 'truffle' and tier_source = 'paid' and tier_paid_until > now() + interval '364 days' from pb.cardholder where id = pg_temp.c('h1')::uuid)
  and (select balance_cents from pb.money_account where kind = 'tiers') = 9900);
select test.eq('Truffle earns 2 points a dollar', app._earn_pts((select c from pb.cardholder c where id = pg_temp.c('h1')::uuid), 10000, 5411), 200);
select test.eq('excluded categories earn nothing', app._earn_pts((select c from pb.cardholder c where id = pg_temp.c('h1')::uuid), 10000, 6051), 0);
select test.eq('Vault above the PIN threshold needs the web', app.bot_do(910001, 'tier_buy', '{"tier": "vault"}') ->> 'needs_web', 'true');
select test.throws('a lot cannot go back to pending', $$update pb.points_lot set state = 'pending' where state = 'confirmed'$$, 'cannot go from');
select test.throws('settled points cannot change', $$update pb.points_lot set pts = pts + 1 where state = 'confirmed'$$, 'fixed');
update pb.points_lot set available_at = now() - interval '1 minute' where cardholder_id = pg_temp.c('h1')::uuid and state = 'confirmed';
select app.card_tick();
select test.ok('after the refund window the points are usable', app._pts_available(pg_temp.c('h1')::uuid) > 0 and exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.c('h1')::uuid and code = 'points_available'));
select test.throws('points stay locked under the minimum balance', $$select app.bot_do(910001, 'redeem', '{"points": 20}')$$, 'unlock at 2,000');
insert into pb.points_lot (cardholder_id, source, pts, state, note) values (pg_temp.c('h1')::uuid, 'promo', 3000, 'available', 'Test promotion');
select pg_temp.put('bal_before', app._bal(pg_temp.c('h1')::uuid)::text);
select pg_temp.put('red', app.bot_do(910001, 'redeem', '{"points": 2000}') ->> 'id');
select test.eq('2,000 points are $10.00 of statement credit', app._bal(pg_temp.c('h1')::uuid) - pg_temp.c('bal_before')::bigint, 1000::bigint);
select test.eq('undo within 10 minutes gives the points back', app.bot_do(910001, 'redeem_undo', jsonb_build_object('id', pg_temp.c('red'))) ->> 'ok', 'true');
select test.eq('and takes the credit back', app._bal(pg_temp.c('h1')::uuid), pg_temp.c('bal_before')::bigint);
select test.throws('points cannot be redeemed for crypto or cash', $$select app.bot_do(910001, 'withdraw', '{}')$$, 'not available');

-- ---------------------------------------------------------------- referral: money in the referrer's balance within 2 weeks
select pg_temp.put('h2', app.bot_start(910002, 'benpig', 'Ben', (select referral_code from pb.cardholder where id = pg_temp.c('h1')::uuid)) ->> 'id');
select test.ok('the referred account is tied to its referrer', (select referred_by = pg_temp.c('h1')::uuid from pb.cardholder where id = pg_temp.c('h2')::uuid));
select test.eq('a code of your own does nothing', (select referred_by from pb.cardholder where id = (app.bot_start(910003, 'x', 'X', (select referral_code from pb.cardholder where telegram_user_id = 910003)) ->> 'id')::uuid), null::uuid);
update pb.cardholder set terms_accepted = app._setting_text('terms_version', '1') where id = pg_temp.c('h2')::uuid;
select app._first_card(pg_temp.c('h2')::uuid);
select pg_temp.issue_all();
select app._post('test:fund:h2', 'topup', pg_temp.c('h2')::uuid, null, null, 'Test top-up', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -50000), jsonb_build_object('k', 'holder', 'h', pg_temp.c('h2'), 'c', 50000)));
select app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0201', 'card_ref', (select issuer_card_id from pb.card where cardholder_id = pg_temp.c('h2')::uuid), 'amount', 20000, 'mcc', 5411, 'merchant_name', 'GROCER'));
select pg_temp.ev(jsonb_build_object('eventId', 'evt_c201', 'type', 'transaction.cleared', 'txId', 'tx_0201', 'authId', 'auth_0201', 'amount', 20000));
select pg_temp.run();
select test.ok('$100 of settled spend makes the referred account active', (select referral_active_at is not null from pb.cardholder where id = pg_temp.c('h2')::uuid));
select test.eq('the referrer earns their tier''s share (Truffle 0.40%), due within 14 days', (select cents || '/' || status || '/' || (due_at - created_at < interval '15 days') from pb.referral_earning where referred_id = pg_temp.c('h2')::uuid), '80/pending/true');
select pg_temp.put('bal_before', app._bal(pg_temp.c('h1')::uuid)::text);
update pb.referral_earning set pay_after = now() - interval '1 minute' where referred_id = pg_temp.c('h2')::uuid;
select app.card_tick();
select test.eq('it is paid into the referrer''s card balance', app._bal(pg_temp.c('h1')::uuid) - pg_temp.c('bal_before')::bigint, 80::bigint);
insert into pb.referral_earning (referrer_id, referred_id, tx_id, spend_cents, bps, cents, pay_after, due_at, status)
  select pg_temp.c('h1')::uuid, pg_temp.c('h2')::uuid, (select id from pb.card_tx where auth_id = 'auth_0101'), 1500, 40, 6, now() + interval '9 days', now() + interval '1 day', 'held';
select app.card_tick();
select test.ok('Finance is told before an unpaid earning is late', exists (select 1 from pb.todo where source = 'finance' and title like 'Finance: a referral earning%' and done_at is null));

-- ---------------------------------------------------------------- disputes (free; no credit while open)
select pg_temp.put('d1', app.bot_do(910001, 'dispute_open', jsonb_build_object('tx', (select id from pb.card_tx where auth_id = 'auth_0101'), 'reason', 'not_received', 'details', 'It never came.')) ->> 'id');
select test.ok('a dispute says plainly there is no credit while it is open', exists (select 1 from pb.dispute_event where dispute_id = pg_temp.c('d1')::uuid and note like '%there is no credit while it is open%'));
select test.eq('a dispute gives no money back while it is open', (select count(*) from pb.money_txn where ref_id = (select id::text from pb.card_tx where auth_id = 'auth_0101') and kind like 'chargeback%'), 0::bigint);
select test.throws('one open dispute per payment', format($$select app.bot_do(910001, 'dispute_open', '{"tx": "%s", "reason": "not_received"}')$$, (select id from pb.card_tx where auth_id = 'auth_0101')), 'already has');
select pg_temp.put('bal_before', app._bal(pg_temp.c('h1')::uuid)::text);
select pg_temp.ev(jsonb_build_object('eventId', 'evt_cb1', 'type', 'chargeback.won', 'disputeId', 'dsp_0001', 'txId', 'tx_0002', 'amount', 1500));
select pg_temp.run();
select test.eq('a won dispute brings the money back', app._bal(pg_temp.c('h1')::uuid) - pg_temp.c('bal_before')::bigint, 1500::bigint);
select test.eq('and its status shows won', (select status from pb.dispute where id = pg_temp.c('d1')::uuid), 'won');
select test.eq('and its points are removed (they were usable, so as a negative move)', (select sum(delta) from pb.points_move where kind = 'clawback' and ref_id = (select id::text from pb.card_tx where auth_id = 'auth_0101')), -15::bigint);

-- ---------------------------------------------------------------- the account-action policy
select pg_temp.put('st', test.mk_staff('cardsupport', 'support')::text);
select pg_temp.put('a1', test.mk_staff('cardadmin1', 'admin')::text);
select pg_temp.put('a2', test.mk_staff('cardadmin2', 'admin')::text);
select pg_temp.put('case', app.door(pg_temp.c('st')::uuid, 'staff_do', 'card_freeze_holder', jsonb_build_object('holder', pg_temp.c('h1'), 'reason', 'unusual_activity')) ->> 'case');
select test.ok('a freeze by PiggyBank freezes every card and shows a case card', (select bool_and(status = 'frozen' and frozen_by = 'admin') from pb.card where cardholder_id = pg_temp.c('h1')::uuid and status <> 'terminated')
  and exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.c('h1')::uuid and code = 'case_update' and body like '%Reason: unusual activity%'));
-- the case was opened a few statements earlier: on a Sunday (Toronto) 5 business days is exactly 5 days from then, a moment less than 5 days from now
select test.ok('the case promises a first reply within 24 hours and a decision within 5 business days', (select first_reply_due <= now() + interval '24 hours' and decision_due >= now() + interval '5 days' - interval '1 minute' from pb.card_case where id = pg_temp.c('case')::uuid));
select test.eq('payments stop while restricted', app.card_auth_decide(jsonb_build_object('auth_id', 'auth_0301', 'card_ref', pg_temp.c('r1'), 'amount', 100, 'mcc', 5411)) ->> 'decline_code', 'card_frozen');
select app.door(pg_temp.c('st')::uuid, 'staff_do', 'card_case_reply', jsonb_build_object('id', pg_temp.c('case'), 'body', 'Hi, we are checking a payment pattern. Nothing needed from you.'));
select test.ok('the reply reaches the bot with the agent''s first name', exists (select 1 from pb.tg_message where chat_id = 910001 and body ilike '%cardsupport (PiggyBank Support):%'));
select test.throws('support staff cannot decide a case', format($$select app.door(%L, 'admin_do', 'card_case_decide', '{}')$$, pg_temp.c('st')), 'administrators');
select app.door(pg_temp.c('a1')::uuid, 'admin_do', 'card_case_decide', jsonb_build_object('id', pg_temp.c('case'), 'outcome', 'restored', 'decision', 'The payments were yours. Everything is back to normal.'));
select test.ok('a restored decision unfreezes the cards', (select bool_and(status = 'active') from pb.card where cardholder_id = pg_temp.c('h1')::uuid and status <> 'terminated') and (select restricted_case is null from pb.cardholder where id = pg_temp.c('h1')::uuid));

-- ---------------------------------------------------------------- two people for big manual changes
select test.eq('a correction above $250 waits for a second Admin', app.door(pg_temp.c('a1')::uuid, 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.c('h1'), 'usd', 300, 'memo', 'Goodwill test')) ->> 'waiting', 'true');
select test.throws('the Admin who asked cannot approve it', format($$select app.door(%L, 'admin_do', 'card_approval_decide', '{"id": "%s", "approve": true}')$$, pg_temp.c('a1'), (select id from pb.card_approval order by created_at desc limit 1)), 'second Admin');
select pg_temp.put('bal_before', app._bal(pg_temp.c('h1')::uuid)::text);
select app.door(pg_temp.c('a2')::uuid, 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from pb.card_approval order by created_at desc limit 1), 'approve', true));
select test.eq('a second Admin approves and it applies', app._bal(pg_temp.c('h1')::uuid) - pg_temp.c('bal_before')::bigint, 30000::bigint);
select test.eq('tier rules wait for a second Admin too', app.door(pg_temp.c('a1')::uuid, 'admin_do', 'card_tier_save', '{"key": "piglet", "points_per_usd": 1.5}') ->> 'waiting', 'true');
select app.door(pg_temp.c('a2')::uuid, 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from pb.card_approval order by created_at desc limit 1), 'approve', true));
select test.eq('an approved tier change is a new version, logged in the rewards terms', (select max(version) from pb.card_tier where key = 'piglet') || '/' || (select count(*) from pb.terms_change where what like 'Piglet rules changed%'), '2/1');

-- ---------------------------------------------------------------- lost card, pause
select pg_temp.put('gone', app.bot_do(910001, 'lost_gone', jsonb_build_object('card', pg_temp.c('k1')))::text);
select test.ok('a lost card is ended and a new virtual card is made', (select status from pb.card where id = pg_temp.c('k1')::uuid) = 'terminated' and exists (select 1 from pb.card where replaces = pg_temp.c('k1')::uuid));
select pg_temp.issue_all();
select app.bot_do(910001, 'pause_set', '{"days": 3}');
select test.ok('a pause freezes every card', (select bool_and(frozen_by = 'pause') from pb.card where cardholder_id = pg_temp.c('h1')::uuid and status not in ('terminated', 'pending_issue')));
update pb.cardholder set pause_until = now() - interval '1 minute' where id = pg_temp.c('h1')::uuid;
select app.card_tick();
select test.ok('and the cards wake up when it ends', (select bool_and(status = 'active') from pb.card where cardholder_id = pg_temp.c('h1')::uuid and status not in ('terminated', 'pending_issue')));

-- ---------------------------------------------------------------- recovery
select pg_temp.put('codes', app.ch_do(pg_temp.c('s1')::uuid, 'recovery_new', '{"pin": "482916"}') ->> 'codes');
select test.eq('ten recovery codes, shown once', jsonb_array_length(pg_temp.c('codes')::jsonb), 10);
select test.ok('a recovery code alone opens nothing', app.ch_recovery_sign_in(encode(digest(pg_temp.c('codes')::jsonb ->> 0, 'sha256'), 'hex'), 'ip1', 'nobody@example.test') is null);
select pg_temp.put('s1', app.ch_recovery_sign_in(encode(digest(pg_temp.c('codes')::jsonb ->> 0, 'sha256'), 'hex'), 'ip1', (select referral_code from pb.cardholder where id = pg_temp.c('h1')::uuid))::text);
select test.ok('and the right name signs in', pg_temp.c('s1') is not null);
select test.ok('once', app.ch_recovery_sign_in(encode(digest(pg_temp.c('codes')::jsonb ->> 0, 'sha256'), 'hex'), 'ip1', (select referral_code from pb.cardholder where id = pg_temp.c('h1')::uuid)) is null);
select test.ok('the lost Telegram account no longer opens the account', (select telegram_user_id is null from pb.cardholder where id = pg_temp.c('h1')::uuid));
update pb.cardholder set telegram_user_id = 910001 where id = pg_temp.c('h1')::uuid;
select test.ok('and holds money actions for 48 hours', (select money_out_hold_until > now() + interval '47 hours' from pb.cardholder where id = pg_temp.c('h1')::uuid));
select test.ok('during the hold a money action waits', (app.ch_do(pg_temp.c('s1')::uuid, 'tier_buy', '{"tier": "vault", "pin": "482916"}') ->> 'error') like 'After a recovery sign-in%');

-- ---------------------------------------------------------------- statements, status, transparency, invariants
select test.eq('the statement closes on the balance', (app.ch_get(pg_temp.c('s1')::uuid, 'statement', '{}') ->> 'closing_cents')::bigint, app._bal(pg_temp.c('h1')::uuid));
select test.ok('each statement line carries the balance after it', (select bool_and(x ? 'balance_cents') from jsonb_array_elements(app.ch_get(pg_temp.c('s1')::uuid, 'statement', '{}') -> 'lines') x));
select test.eq('the only fee in the year is the funding fee', (app.ch_get(pg_temp.c('s1')::uuid, 'spend', '{}') ->> 'fees_year_cents')::bigint, 417::bigint);
select app.status_probe('{"bot": {"ok": false}}'), app.status_probe('{"bot": {"ok": false}}'), app.status_probe('{"bot": {"ok": false}}');
select test.ok('three failed checks open an incident on the status page', (app.status_public() -> 'incidents') @> '[{"status": "investigating"}]' and (select status from pb.status_component where key = 'bot') = 'major_outage');
select app.status_probe('{"bot": {"ok": true}}'), app.status_probe('{"bot": {"ok": true}}'), app.status_probe('{"bot": {"ok": true}}');
select test.eq('three good checks resolve it', (select status from pb.status_component where key = 'bot'), 'operational');
select test.eq('the transparency page states the one fee', (app.transparency_public() ->> 'fee_bps'), '400');
select test.eq('the FX wording is the owner''s', app.transparency_public() ->> 'fx', 'No FX fees.');
select test.eq('reconciliation: the ledger agrees with itself', app.card_reconcile('{"model": "jit"}') ->> 'mismatches', '0');
select test.eq('every money movement balances (the whole ledger sums to zero)', (select coalesce(sum(cents), 0) from pb.money_entry), 0::numeric);
select test.eq('each kept balance equals its entries', (select count(*) from pb.money_account a where balance_cents <> coalesce((select sum(cents) from pb.money_entry e where e.account_id = a.id), 0)), 0::bigint);
select test.throws('money entries are append only', $$update pb.money_entry set cents = cents + 1$$, 'never changed');
select test.throws('an entry that does not balance is refused', $q$do $x$ begin set constraints all immediate; insert into pb.money_txn (key, kind, memo) values ('test:bad', 'test_bad', 'Bad entry'); insert into pb.money_entry (txn_id, account_id, cents) values ((select id from pb.money_txn where key = 'test:bad'), app._acct('fees'), 5); end $x$$q$, 'does not balance');
select test.ok('the security notice footer is on account messages', exists (select 1 from pb.tg_message where chat_id = 910001 and notice_code = 'card_security' and body like '%will never ask for your PIN, CVV or Telegram code.'));
select test.ok('a security notice has a short title that no phone cuts, and its words once', (select title = 'Security notice' and body like '{what}%' from pb.notice_kind where code = 'card_security'));
select test.ok('no bot message carries a card number', not exists (select 1 from pb.tg_message where body ~ '[0-9]([ -]?[0-9]){12,18}'));
select test.ok('one-tap bot buttons come as a single-use pair', (app.bot_buttons(910001, 'card_freeze', '{}') ->> 'confirm') ~ '^[0-9a-f]{32}$');
select test.throws('money actions never get a one-tap button', $$select app.bot_buttons(910001, 'redeem', '{"points": 2000}')$$, 'not available');
