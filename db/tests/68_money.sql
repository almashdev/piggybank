-- Money safety (0068): what arrives is credited once or on a to-do list, and no order of issuer events makes money or
-- points out of nothing. The names in brackets are the findings of the December reviews.
select test.suite('money safety');
create temp table ctx (k text primary key, v text);
create function pg_temp.c(p text) returns text language sql as $$ select v from ctx where k = p $$;
create function pg_temp.put(p text, v text) returns void language sql as $$ insert into ctx values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.issue_all() returns void language plpgsql as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'cardholder' then jsonb_build_object('cardholder_ref', 'ch_' || left(md5(r ->> 'holder'), 10))
      when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', lpad((abs(hashtext(r ->> 'key')) % 10000)::text, 4, '0'), 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
end $$;
create sequence pg_temp.ev_seq;
create function pg_temp.ev(p jsonb) returns void language plpgsql as $$ begin
  perform app.issuer_event_put('fake', jsonb_build_object('eventId', 'evt65_' || nextval('pg_temp.ev_seq')) || p); perform app.issuer_events_process(100); end $$;
create function pg_temp.auth(p_id text, p_card text, p_cents bigint, p_more jsonb default '{}') returns jsonb language sql as $$
  select app.card_auth_decide(jsonb_build_object('auth_id', p_id, 'card_ref', p_card, 'amount', p_cents, 'mcc', 5411, 'merchant_name', 'SHOP', 'merchant_id', 'm_shop', 'channel', 'pos', 'country', 'US') || p_more) $$;
-- the nth fake person: an account, an active card, an address, and money on the balance
create function pg_temp.person(p_n int, p_cents bigint, p_tier text default 'piglet') returns uuid language plpgsql as $$
declare h uuid; begin
  h := (app.bot_start(650000 + p_n, 'm65_' || p_n, 'M' || p_n, null) ->> 'id')::uuid;
  update pb.cardholder set terms_accepted = app._setting_text('terms_version', '1'), tier = p_tier where id = h;
  perform app._first_card(h); perform pg_temp.issue_all();
  perform app.fund_address_put(h, 'usdt-trc20', 'T65ADDRESS' || lpad(p_n::text, 24, '0'), 'fake');
  if p_cents > 0 then perform app._post('t65:' || p_n, 'topup', h, null, null, 'Test top-up', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -p_cents), jsonb_build_object('k', 'holder', 'h', h, 'c', p_cents))); end if;
  perform pg_temp.put('h' || p_n, h::text); perform pg_temp.put('r' || p_n, (select issuer_card_id from pb.card where cardholder_id = h));
  return h; end $$;
create function pg_temp.h(p_n int) returns uuid language sql as $$ select v::uuid from ctx where k = 'h' || p_n $$;
create function pg_temp.seen(p_n int, p_hash text, p_amt text, p_more jsonb default '{}') returns jsonb language sql as $$
  select app.fund_deposit_seen(jsonb_build_object('asset', 'usdt-trc20', 'address', 'T65ADDRESS' || lpad(p_n::text, 24, '0'), 'tx_hash', p_hash, 'amount', p_amt, 'confirmations', 99, 'screening', 'clear', 'live_rate', '1') || p_more) $$;
create function pg_temp.bal(p_n int) returns text language sql as $$ select app._bal(pg_temp.h(p_n)) || '/' || app._held(pg_temp.h(p_n)) $$;
create function pg_temp.todo(p_like text) returns boolean language sql as $$ select exists (select 1 from pb.todo where title like p_like and done_at is null) $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select pg_temp.person(n, case n when 1 then 0 when 2 then 0 else 100000 end) from generate_series(1, 12) n;

-- ---------------------------------------------------------------- top-ups
select pg_temp.seen(1, 'batch00000000001', '100', '{"output_index": 0}'), pg_temp.seen(2, 'batch00000000001', '50', '{"output_index": 1}');
select test.eq('[H1] one transfer that pays two people credits both', pg_temp.bal(1) || ' ' || pg_temp.bal(2), '9600/0 4800/0');
select pg_temp.seen(1, 'batch00000000001', '100', '{"output_index": 2}');
select test.eq('[H1] two outputs of the same amount to one person are two top-ups', pg_temp.bal(1), '19200/0');
select pg_temp.seen(1, 'batch00000000001', '100', '{"output_index": 0}'), pg_temp.seen(1, 'batch00000000001', '100', '{"output_index": 2}'), pg_temp.seen(1, 'batch00000000001', '100');
select test.eq('[H1] the same outputs reported again credit nothing', pg_temp.bal(1), '19200/0');
select test.eq('[H1] an output that is someone else''s is not credited', pg_temp.seen(2, 'batch00000000001', '100', '{"output_index": 0}') ->> 'ok', 'false');
select test.ok('[H1] and a person looks at it', pg_temp.todo('One output of a transfer was reported for two people%'));
select pg_temp.seen(1, 'batch00000000001', '70');
select test.ok('[H1] another amount with no output number is a to-do, never dropped silently', pg_temp.bal(1) = '19200/0' and pg_temp.todo('A transfer was reported again with another amount%'));
select pg_temp.seen(2, '0x' || repeat('AB', 32), '10'), pg_temp.seen(2, '0x' || repeat('ab', 32), '10');
select test.eq('a hash in capitals and in small letters is one transfer', pg_temp.bal(2), '5760/0');
select test.eq('an unknown address is refused', pg_temp.seen(999, 'nobody0000000001', '10') ->> 'why', 'unknown address');
select test.ok('and a person looks at it', pg_temp.todo('A deposit of 10 usdt-trc20 was reported for an address we do not know'));

-- [M11] a processor that first has no chain hash, then has one
select pg_temp.seen(2, 'nowpay77001', '20', '{"confirmations": 0, "provider_id": "77001"}'), pg_temp.seen(2, 'nowpay77001', '20', '{"chain_hash": "chain0000000077001", "provider_id": "77001"}'), pg_temp.seen(2, 'nowpay77001', '20', '{"chain_hash": "chain0000000077001", "provider_id": "77001"}');
select test.eq('[M11] one payment under one id is credited once', pg_temp.bal(2), '7680/0');
select pg_temp.seen(2, 'nowpay77001', '35', '{"provider_id": "77001"}');
select test.ok('[M11] more money under a credited id is a to-do', pg_temp.bal(2) = '7680/0' and pg_temp.todo('A top-up is now reported with another amount (20, then 35)'));
select pg_temp.seen(2, 'nowpay77002', '9', '{"confirmations": 0, "attention": "payment 77002 is partially paid"}');
select test.ok('[M11] a stopped payment with money in it is a to-do', pg_temp.todo('A top-up needs a person: payment 77002 is partially paid'));

-- [H2, B2] short for the tier: the money stays
create function pg_temp.quote(p_n int, p jsonb) returns uuid language sql as $$
  select (app._holder_run((select c from pb.cardholder c where id = pg_temp.h(p_n)), 'quote_new', jsonb_build_object('asset', 'usdt-trc20', 'rate', '1', 'rate_source', 'test') || p, 'web', true) #>> '{quote,id}')::uuid $$;
create function pg_temp.confirm(p_n int, p_id uuid) returns jsonb language sql as $$ select app.bot_do(650000 + p_n, 'quote_confirm', jsonb_build_object('id', p_id)) $$;
select pg_temp.person(20, 0), pg_temp.person(21, 0), pg_temp.person(22, 0), pg_temp.person(23, 0), pg_temp.person(24, 0), pg_temp.person(25, 0), pg_temp.person(26, 0);
select pg_temp.confirm(20, pg_temp.quote(20, '{"purpose": "tier_truffle"}'));
select test.eq('[H2] a short payment on a tier quote is credited', pg_temp.seen(20, 'short00000000001', '100') ->> 'status', 'credited');
select test.eq('[B2] and stays on the balance', pg_temp.bal(20) || ' ' || (select tier from pb.cardholder where id = pg_temp.h(20)), '9600/0 piglet');
select test.ok('[B2] the person hears why, the team too', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.h(20) and code = 'fund_tier_missed' and body like '%$99.00 is needed%') and pg_temp.todo('Truffle was paid for with crypto but not bought%'));
select test.ok('[B2] by email as well once there is an address', exists (select 1 from pb.notice_kind where code = 'fund_tier_missed' and locked));
select pg_temp.confirm(21, pg_temp.quote(21, '{"purpose": "tier_truffle"}'));
select pg_temp.seen(21, 'full000000000001', '103.13');
select test.ok('a full payment buys the tier once', (select tier = 'truffle' and tier_source = 'paid' from pb.cardholder where id = pg_temp.h(21)) and app._bal(pg_temp.h(21)) < 100 and (select count(*) = 1 from pb.money_txn where kind = 'tier_bought' and key like 'tier:' || pg_temp.h(21) || ':%'));
select pg_temp.seen(21, 'full000000000002', '110');
select test.eq('a second transfer on the used quote is a plain top-up', (select count(*) from pb.money_txn where kind = 'tier_bought' and key like 'tier:' || pg_temp.h(21) || ':%'), 1::bigint);

-- [M2] the locked rate covers what was quoted
select pg_temp.confirm(22, pg_temp.quote(22, '{"mode": "send_amount", "amount": "100"}'));
select pg_temp.seen(22, 'large00000000001', '1000', '{"live_rate": "0.5"}');
select test.eq('[M2] above the quote (and 1%) the rest gets today''s rate', (select gross_cents from pb.fund_deposit where tx_hash = 'large00000000001'), (10100 + 44950)::bigint);

-- [M3] a late transfer after the rate fell
select pg_temp.confirm(23, pg_temp.quote(23, '{"mode": "send_amount", "amount": "100"}'));
update pb.fund_quote set created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' where cardholder_id = pg_temp.h(23);
select test.eq('[M3] the person chooses', pg_temp.seen(23, 'late000000000001', '100', '{"live_rate": "0.90"}') ->> 'status', 'needs_ok');
select pg_temp.put('d23', (select id::text from pb.fund_deposit where tx_hash = 'late000000000001'));
update pb.fund_deposit set live_rate_at = now() - interval '6 minutes' where id = pg_temp.c('d23')::uuid;
create function pg_temp.accept(p jsonb default '{}') returns jsonb language sql as $$ select app._holder_run((select c from pb.cardholder c where id = pg_temp.h(23)), 'deposit_accept', jsonb_build_object('id', pg_temp.c('d23')) || p, 'web', true) $$;
select test.throws('[M3] an old rate is not used', 'select pg_temp.accept()', 'getting today''s rate');
select test.ok('[M3] the server knows which rates are wanted', app.fund_waiting() -> 'symbols' ? 'USDT');
select app.fund_rate_put('USDT', 0.5);
select test.eq('[M3] a much lower rate is asked about again', pg_temp.accept() ->> 'ok', 'false');
select test.eq('[M3] nothing was credited', pg_temp.bal(23), '0/0');
select test.eq('[M3] the new question names the new amount', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.h(23) and code = 'fund_rate_moved'), 2::bigint);
select pg_temp.accept('{"rate": "5", "live_rate": "5"}');
select test.eq('[M3] accepted: credited at the rate named, whatever the caller sends', pg_temp.bal(23), '4800/0');
select test.eq('[M3] a second press credits nothing', (pg_temp.accept() ->> 'say') || pg_temp.bal(23), 'This top-up was already handled.4800/0');

-- no rate at all: kept and tried again
select test.eq('without a rate the top-up waits', pg_temp.seen(24, 'norate0000000001', '40', '{"live_rate": ""}') ->> 'status', 'confirming');
select test.ok('and the server is told to look again', exists (select 1 from jsonb_array_elements(app.fund_waiting() -> 'again') x where x ->> 'tx_hash' = 'norate0000000001'));
update pb.fund_deposit set created_at = now() - interval '2 hours' where tx_hash = 'norate0000000001';
select app.fund_waiting();
select test.ok('after an hour a person hears of it', pg_temp.todo('A confirmed top-up waits for its rate%'));
select pg_temp.seen(24, 'norate0000000001', '40');
select test.eq('then it is credited', pg_temp.bal(24), '3840/0');

-- [H7] the worst verdict counts
select pg_temp.seen(25, 'flag000000000001', '30', '{"confirmations": 0}'), pg_temp.seen(25, 'flag000000000001', '30', '{"screening": "blocked"}');
select test.eq('[H7] clear at 0 confirmations, blocked later: held', (select status from pb.fund_deposit where tx_hash = 'flag000000000001') || ' ' || pg_temp.bal(25), 'held 0/0');
select pg_temp.seen(25, 'flag000000000002', '30', '{"confirmations": 0, "screening": "blocked"}'), pg_temp.seen(25, 'flag000000000002', '30');
select test.eq('[H7] a later clear does not undo a blocked', (select status from pb.fund_deposit where tx_hash = 'flag000000000002'), 'held');
select pg_temp.seen(26, 'flag000000000003', '30'), pg_temp.seen(26, 'flag000000000003', '30', '{"screening": "blocked"}'), pg_temp.seen(26, 'flag000000000003', '30', '{"screening": "blocked"}');
select test.ok('[H7] flagged after the credit: one case that freezes the cards, and a to-do', (select count(*) = 1 from pb.card_case where cardholder_id = pg_temp.h(26) and status in ('open', 'waiting_on_you')) and (select restricted_case is not null from pb.cardholder where id = pg_temp.h(26))
  and pg_temp.todo('A top-up was flagged (blocked) after it was credited%'));
select test.eq('[H7] the money is not touched', pg_temp.bal(26), '2880/0');
select test.eq('[H7] and the card declines', pg_temp.auth('auth65_26', pg_temp.c('r26'), 100) ->> 'approve', 'false');

-- ---------------------------------------------------------------- clearings [H3, H4, B22]
create function pg_temp.clr(p_tx text, p_auth text, p_cents bigint, p_n int, p_more jsonb default '{}') returns text language plpgsql as $$ begin
  perform pg_temp.ev(jsonb_build_object('type', 'transaction.cleared', 'txId', p_tx, 'authId', p_auth, 'cardId', pg_temp.c('r' || p_n), 'amount', p_cents, 'mcc', 5411) || p_more); return pg_temp.bal(p_n); end $$;
select pg_temp.auth('auth65_3', pg_temp.c('r3'), 10000);
select test.eq('[H3] the first part of a split payment', pg_temp.clr('tx65_3a', 'auth65_3', 4000, 3), '90000/6000');
select test.eq('[H3] the second part takes the rest of the hold', pg_temp.clr('tx65_3b', 'auth65_3', 6000, 3), '90000/0');
select test.eq('[H3] a third part over the hold is charged in full', pg_temp.clr('tx65_3c', 'auth65_3', 500, 3), '89500/0');
select test.eq('[H3] a part sent again charges nothing', pg_temp.clr('tx65_3b', 'auth65_3', 6000, 3), '89500/0');
select test.eq('[H3] a part sent again with another amount charges nothing', pg_temp.clr('tx65_3b', 'auth65_3', 7000, 3), '89500/0');
select test.ok('[H3] but a person looks at it', pg_temp.todo('A settled payment was sent again with another amount%'));
select pg_temp.auth('auth65_4', pg_temp.c('r4'), 10000);
select pg_temp.clr('tx65_4a', 'auth65_4', 4000, 4);
select pg_temp.ev('{"type": "authorization.reversed", "authId": "auth65_4", "amount": 6000}');
select test.eq('[H3] the rest is released by the issuer', pg_temp.bal(4), '96000/0');
select pg_temp.auth('auth65_4b', pg_temp.c('r4'), 10000);
select test.eq('[H3] the last part frees the rest at once when the issuer says so', pg_temp.clr('tx65_4b', 'auth65_4b', 4000, 4, '{"final": true}'), '92000/0');
select pg_temp.auth('auth65_4c', pg_temp.c('r4'), 10000);
select pg_temp.clr('tx65_4c', 'auth65_4c', 1000, 4);
update pb.card_tx set settled_at = now() - interval '8 days' where auth_id = 'auth65_4c';
select app.card_tick();
select test.eq('[H3] or after a week', pg_temp.bal(4), '91000/0');
select pg_temp.auth('auth65_4d', pg_temp.c('r4'), 1000);
update pb.card_tx set auth_at = now() - interval '31 days' where auth_id = 'auth65_4d';
select app.card_tick();
select test.eq('[H3] a payment that never settled is released after 30 days', pg_temp.bal(4), '91000/0');
select test.eq('[H3] settled later all the same: charged in full', pg_temp.clr('tx65_4d', 'auth65_4d', 1000, 4), '90000/0');
select pg_temp.auth('auth65_4e', pg_temp.c('r4'), 5000000);
select test.eq('[H3] a declined payment charged anyway is taken', pg_temp.clr('tx65_4e', 'auth65_4e', 95000, 4), '-5000/0');
select test.ok('[H3] with a to-do for it and one for the balance below zero', pg_temp.todo('A payment we declined was charged anyway: $950.00%') and pg_temp.todo('A cardholder balance is below zero: -$50.00'));
select pg_temp.ev(jsonb_build_object('type', 'transaction.cleared', 'txId', 'tx65_4f', 'cardId', pg_temp.c('r4'), 'amount', 100, 'mcc', 5411));
select test.eq('[H3] a payment with no authorization is taken', pg_temp.bal(4), '-5100/0');
select pg_temp.auth('auth65_5x', pg_temp.c('r5'), 2000);
select pg_temp.ev(jsonb_build_object('type', 'authorization.declined', 'authId', 'auth65_5x', 'cardId', pg_temp.c('r5'), 'amount', 2000));
select test.eq('declined at the issuer after our yes: the hold goes back', pg_temp.bal(5), '100000/0');

select pg_temp.auth('auth65_5', pg_temp.c('r5'), 10000, '{"mcc": 5542, "merchant_name": "FUEL"}');
select test.eq('[H4] fuel holds $100', (select pts from pb.points_lot where tx_id = (select id from pb.card_tx where auth_id = 'auth65_5')), app._earn_pts((select c from pb.cardholder c where id = pg_temp.h(5)), 10000, 5542));
select test.eq('[H4] settles at $5 and frees the rest at once', pg_temp.clr('tx65_5', 'auth65_5', 500, 5, '{"mcc": 5542}'), '99500/0');
select test.eq('[H4, B22] and earns for $5', (select sum(pts) || '/' || max(state) from pb.points_lot where tx_id = (select id from pb.card_tx where auth_id = 'auth65_5')), app._earn_pts((select c from pb.cardholder c where id = pg_temp.h(5)), 500, 5542) || '/confirmed');

-- ---------------------------------------------------------------- refunds, disputes, referral pay [M4, S3, M5]
create function pg_temp.back(p jsonb, p_n int) returns text language plpgsql as $$ begin perform pg_temp.ev(p); return pg_temp.bal(p_n); end $$;
create function pg_temp.pts(p_auth text) returns bigint language sql as $$
  select coalesce(sum(case when l.state = 'void' then 0 else l.pts - l.clawed end), 0) + coalesce((select sum(m.delta) from pb.points_move m where m.ref_type = 'card_tx' and m.ref_id = t.id::text), 0) from pb.card_tx t left join pb.points_lot l on l.tx_id = t.id where t.auth_id = p_auth group by t.id $$;
select pg_temp.auth('auth65_6', pg_temp.c('r6'), 10000);
select pg_temp.clr('tx65_6', 'auth65_6', 10000, 6);
select test.eq('a refund', pg_temp.back('{"type": "transaction.refund", "txId": "tx65_6r", "originalTxId": "tx65_6", "cardId": "x01", "amount": 6000}', 6), '96000/0');
select test.eq('[M4] a won dispute on the same payment adds only what was left', pg_temp.back('{"type": "chargeback.won", "disputeId": "d6", "txId": "tx65_6", "amount": 10000}', 6), '100000/0');
select test.ok('[M4] and a person looks at the rest', pg_temp.todo('A dispute was won for $100.00 at SHOP, more than was left%'));
select test.eq('[M4] the same win again adds nothing', pg_temp.back('{"type": "chargeback.won", "disputeId": "d6", "txId": "tx65_6", "amount": 10000}', 6), '100000/0');
select test.eq('[M4] a second dispute id adds nothing', pg_temp.back('{"type": "chargeback.won", "disputeId": "d6b", "txId": "tx65_6", "amount": 10000}', 6), '100000/0');
select test.eq('[M4] a second refund adds nothing', pg_temp.back('{"type": "transaction.refund", "txId": "tx65_6r2", "originalTxId": "tx65_6", "cardId": "x01", "amount": 6000}', 6), '100000/0');
select test.eq('[M4] no points are left on a payment that came back', pg_temp.pts('auth65_6'), 0::bigint);
select test.eq('[S3] a win that is reversed goes back', pg_temp.back('{"type": "chargeback.lost", "disputeId": "d6", "txId": "tx65_6", "amount": 10000}', 6), '96000/0');
select test.eq('[S3] its points return', pg_temp.pts('auth65_6'), app._earn_pts((select c from pb.cardholder c where id = pg_temp.h(6)), 4000, 5411)::bigint);
select test.eq('[S3] lost again changes nothing', pg_temp.back('{"type": "chargeback.lost", "disputeId": "d6", "txId": "tx65_6", "amount": 10000}', 6), '96000/0');
select test.ok('[S3] a to-do says so', pg_temp.todo('A won dispute was reversed: $40.00%'));
select test.eq('[S3] won after all', pg_temp.back('{"type": "chargeback.won", "disputeId": "d6", "txId": "tx65_6", "amount": 10000}', 6), '100000/0');
select test.throws('[M4] a payment paid back in full cannot be disputed', format($$select app.bot_do(650006, 'dispute_open', '{"tx": "%s", "reason": "not_received"}')$$, (select id from pb.card_tx where auth_id = 'auth65_6')), 'already paid back');
insert into pb.issuer_event (issuer, event_id, type, payload, received_at) values ('fake', 'evt65_unknown', 'chargeback.won', '{"eventId": "evt65_unknown", "type": "chargeback.won", "disputeId": "d_none", "txId": "t_none", "amount": 700}', now() - interval '20 minutes');
select app.issuer_events_process(10);
select test.ok('a dispute on a payment we do not know is a to-do', pg_temp.todo('A dispute update (won, $7.00) names a payment we do not know'));

update pb.cardholder set referred_by = pg_temp.h(8) where id = pg_temp.h(7);
select pg_temp.auth('auth65_7', pg_temp.c('r7'), 30000);
select pg_temp.clr('tx65_7', 'auth65_7', 30000, 7);
select pg_temp.auth('auth65_7b', pg_temp.c('r7'), 40000);
select pg_temp.clr('tx65_7b', 'auth65_7b', 40000, 7);
select pg_temp.put('e7', (select id::text from pb.referral_earning where tx_id = (select id from pb.card_tx where auth_id = 'auth65_7'))), pg_temp.put('e7b', (select id::text from pb.referral_earning where tx_id = (select id from pb.card_tx where auth_id = 'auth65_7b')));
update pb.referral_earning set pay_after = now() - interval '1 minute' where id::text = pg_temp.c('e7');
select app.card_tick();
select pg_temp.put('paid7', (select cents::text from pb.referral_earning where id::text = pg_temp.c('e7')));
select test.ok('referral pay goes out', app._bal(pg_temp.h(8)) = 100000 + pg_temp.c('paid7')::bigint and pg_temp.c('paid7')::int > 0);
select pg_temp.back('{"type": "transaction.refund", "txId": "tx65_7r", "originalTxId": "tx65_7", "cardId": "x01", "amount": 30000}', 7);
select test.eq('[M5] the friend''s refund makes it owed', (select referral_owed_cents::text from pb.cardholder where id = pg_temp.h(8)), pg_temp.c('paid7'));
select test.ok('[M5] the referrer is told, the balance stays', app._bal(pg_temp.h(8)) = 100000 + pg_temp.c('paid7')::bigint and exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.h(8) and code = 'referral_update' and (title || body) like '%taken back%'));
update pb.referral_earning set pay_after = now() - interval '1 minute' where id::text = pg_temp.c('e7b');
select app.card_tick();
select test.eq('[M5] the next referral pay settles it', app._bal(pg_temp.h(8)), 100000 + (select cents from pb.referral_earning where id::text = pg_temp.c('e7b')));
select test.eq('[M5] nothing is owed any more', (select referral_owed_cents from pb.cardholder where id = pg_temp.h(8)), 0::bigint);

-- ---------------------------------------------------------------- tiers [L5, B7, B23]
update pb.cardholder set tier = 'vault', tier_source = 'spend' where id = pg_temp.h(9);
select test.throws('[B7] a higher tier earned by spend cannot buy a lower one', $$select app._tier_buy_from_balance(pg_temp.h(9), 'truffle', 'x')$$, 'above Truffle');
select test.throws('[B7] not by a quote either', $$select pg_temp.quote(9, '{"purpose": "tier_truffle"}')$$, 'above Truffle');
select app._post('t65:10v', 'topup', pg_temp.h(10), null, null, 'Test', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -500000), jsonb_build_object('k', 'holder', 'h', pg_temp.h(10), 'c', 500000)));
select app._tier_buy_from_balance(pg_temp.h(10), 'truffle', 'x');
select test.ok('[B23] the issuer gets the new limits and design', exists (select 1 from pb.issuer_cmd i, pb.card_tier t where i.cardholder_id = pg_temp.h(10) and i.op = 'limits' and t.key = 'truffle' and (i.args ->> 'tx')::bigint = t.limit_tx_cents and i.args ->> 'design' = 'truffle'));
select test.ok('[B23] the card on the screen changes too', (select bool_and(design = 'truffle' and colour <> 'pink') from pb.card where cardholder_id = pg_temp.h(10) and kind = 'virtual'));
select app._tier_buy_from_balance(pg_temp.h(10), 'vault', 'x');
select test.ok('[L5] Vault after Truffle runs one year, not two', (select tier_paid_until < now() + interval '366 days' from pb.cardholder where id = pg_temp.h(10)));
create temp table vault_free as select * from pb.vault_unit where status = 'available';
delete from pb.vault_unit where status = 'available';
select test.throws('no Vault number left: refused before any money moves', $$select app._tier_buy_from_balance(pg_temp.h(11), 'vault', 'x')$$, 'taken');
select test.throws('and no quote is given for it', $$select pg_temp.quote(11, '{"purpose": "tier_vault"}')$$, 'taken');
insert into pb.vault_unit select * from vault_free;

-- ---------------------------------------------------------------- previews, single-use cards, currency [L4, L6, L8]
select test.throws('[L4] a preview of an action that has none is refused', $$select app._holder_run((select c from pb.cardholder c where id = pg_temp.h(11)), 'deposit_accept', '{"preview": true}', 'web', true)$$, 'no preview');
insert into pb.points_lot (cardholder_id, source, pts, state, note) values (pg_temp.h(11), 'promo', 5000, 'available', 'Test');
select app._holder_run((select c from pb.cardholder c where id = pg_temp.h(11)), 'redeem', '{"points": 2000, "preview": true}', 'web', true);
select test.eq('[L4] a preview that is allowed does nothing', app._pts_available(pg_temp.h(11)) || ' ' || pg_temp.bal(11), '5000 100000/0');
update pb.cardholder set tier = 'truffle' where id = pg_temp.h(12);
select app._new_card((select c from pb.cardholder c where id = pg_temp.h(12)), 'disposable', 'One use', 'black');
select pg_temp.issue_all();
select pg_temp.put('r12d', (select issuer_card_id from pb.card where cardholder_id = pg_temp.h(12) and kind = 'disposable'));
select test.eq('[L6] a merchant''s check of $0 does not use up the card', (pg_temp.auth('auth65_12z', pg_temp.c('r12d'), 0) ->> 'approve') || (pg_temp.auth('auth65_12a', pg_temp.c('r12d'), 1000) ->> 'approve'), 'truetrue');
select test.eq('[L6] the second payment on a single-use card is declined', pg_temp.auth('auth65_12b', pg_temp.c('r12d'), 1000) ->> 'decline_code', 'card_used');
select test.eq('[L8] 9,000 of another currency is not $90', pg_temp.auth('auth65_12k', pg_temp.c('r12'), 9000, '{"currency": "KWD"}') ->> 'decline_code', 'currency_unsupported');
select test.ok('[L8] the message names no dollar amount', exists (select 1 from pb.tg_message where chat_id = 650012 and body like '%a payment in KWD%') and not exists (select 1 from pb.tg_message where chat_id = 650012 and body like '%$90.00%'));
select test.eq('[L8] with the billed dollar amount it is fine', pg_temp.auth('auth65_12e', pg_temp.c('r12'), 9000, '{"currency": "EUR", "billing_amount": "9800", "billing_currency": "USD"}') ->> 'approve', 'true');
select test.eq('[L8] and the dollar amount is held', (select hold_cents from pb.card_tx where auth_id = 'auth65_12e'), 9800::bigint);
select test.ok('every decline code has its reason and fix', not exists (select 1 from unnest(array['card_used', 'currency_unsupported']) x where not exists (select 1 from pb.decline_reason where code = x)));

-- ---------------------------------------------------------------- balance returned [H6]
select pg_temp.put('ad1', test.mk_staff('money65a', 'admin')::text), pg_temp.put('ad2', test.mk_staff('money65b', 'admin')::text);
select pg_temp.put('case', app._case_open(pg_temp.h(11), 'funds_review', 'funds_source', 'Test case for a return.', 'Nothing for now.', null, true)::text);
create function pg_temp.decide() returns jsonb language sql as $$ select app.door(pg_temp.c('ad1')::uuid, 'admin_do', 'card_case_decide', jsonb_build_object('id', pg_temp.c('case'), 'outcome', 'returned', 'decision', 'We send your balance back to you.')) $$;
select pg_temp.decide();
select test.eq('[H6] $1,000 waits for a second Admin', pg_temp.bal(11) || ' ' || (select status from pb.card_case where id = pg_temp.c('case')::uuid), '100000/0 open');
select test.throws('[H6] asking twice makes one request', 'select pg_temp.decide()', 'already waits');
select test.throws('[H6] a made-up approval is refused', format($$select app.door(%L, 'admin_do', 'card_case_decide', jsonb_build_object('id', %L, 'outcome', 'returned', 'decision', 'We send your balance back.', 'approval', gen_random_uuid()))$$, pg_temp.c('ad1'), pg_temp.c('case')), 'already waits');
select pg_temp.put('ap', (select id::text from pb.card_approval where kind = 'case_return' and payload ->> 'id' = pg_temp.c('case')));
select test.throws('[H6] not by the same Admin', format($$select app.door(%L, 'admin_do', 'card_approval_decide', '{"id": "%s", "approve": true}')$$, pg_temp.c('ad1'), pg_temp.c('ap')));
select app.door(pg_temp.c('ad2')::uuid, 'admin_do', 'card_approval_decide', jsonb_build_object('id', pg_temp.c('ap'), 'approve', true));
select test.eq('[H6] at the decision the money leaves the balance', pg_temp.bal(11) || ' ' || (select balance_cents from pb.money_account where kind = 'returning'), '0/0 100000');
select test.eq('[H6] so nobody spends it', pg_temp.auth('auth65_11', pg_temp.c('r11'), 100) ->> 'approve', 'false');
select app.door(pg_temp.c('ad1')::uuid, 'admin_do', 'card_case_returned', jsonb_build_object('id', pg_temp.c('case'), 'ref', 'transfer 1'));
select test.eq('[H6] sent: the money set aside becomes returned', (select string_agg(kind || ' ' || balance_cents, ', ' order by kind) from pb.money_account where kind in ('returning', 'returns')), 'returning 0, returns 100000');

-- ---------------------------------------------------------------- [finding 10] transfers carry their time
insert into pb.licence_invoice select (jsonb_populate_record(null::pb.licence_invoice, to_jsonb(i) || jsonb_build_object('id', gen_random_uuid(), 'number', 'LI-650651', 'amount', 77.11, 'token', 'USDT', 'network', 't65', 'pay_amount', 77.119456, 'status', 'open', 'issued_at', now(), 'paid_at', null, 'period', '2031-01-01'))).* from pb.licence_invoice i limit 1;
select test.eq('there is an open invoice to test with', (select count(*) from pb.licence_invoice where network = 't65'), 1::bigint);
select test.eq('an old transfer of the same amount does not pay it', app.pay_match('USDT', 't65', 'old-transfer-65-1', 77.119456, 99, null, now() - interval '1 day') ->> 'kind', 'unmatched');
select test.eq('nor one with no time', app.pay_match('USDT', 't65', 'old-transfer-65-2', 77.119456, 99) ->> 'kind', 'unmatched');
select test.ok('both are to-dos', pg_temp.todo('%but is older than it: check it') and pg_temp.todo('%but no time: check it'));
select app.pay_match('USDT', 't65', 'new-transfer-65-3', 77.119456, 99, null, now());
select test.eq('one made after it does', (select status from pb.licence_invoice where network = 't65'), 'paid');

-- ---------------------------------------------------------------- the books always add up
create function pg_temp.invariants() returns text language sql as $$
  select string_agg(w, '; ') from (
    select 'entries of ' || t.key || ' do not add up to zero' w from pb.money_txn t join pb.money_entry e on e.txn_id = t.id group by t.id, t.key having sum(e.cents) <> 0
    union all select 'balance of ' || a.kind || ' is not the sum of its entries' from pb.money_account a left join pb.money_entry e on e.account_id = a.id group by a.id having a.balance_cents <> coalesce(sum(e.cents), 0)
    union all select 'holds of ' || cardholder_id || ' differ from the hold account' from pb.card_tx group by cardholder_id having sum(hold_cents) <> app._held(cardholder_id)
    union all select 'more came back than was paid on ' || id from pb.card_tx where refunded_cents + charged_back_cents > coalesce(settled_cents, 0)
    union all select 'a hold below zero on ' || id from pb.card_tx where hold_cents < 0
    union all select 'points of ' || l.tx_id || ' are more than what was really paid earns' from pb.points_lot l join pb.card_tx t on t.id = l.tx_id
       where l.source = 'spend' and l.state in ('confirmed', 'available') and l.pts - l.clawed - l.moved_back > l.pts::numeric * (t.settled_cents - t.refunded_cents - t.charged_back_cents) / t.settled_cents
  ) q $$;
select test.eq('after everything above the books add up', pg_temp.invariants(), null);

-- Four people, 1,500 random steps in any order, with repeats: hold, settle in parts, forced, release, refund, dispute opened,
-- won, lost. The model beside it is one line per event that the rules allow; the balance must equal it at the end.
create temp table rtx (auth text, tx text, n int, cents bigint);
select pg_temp.person(n, 5000000, 'vault') from generate_series(41, 44) n;
do $$
declare i int; r int; n int; x record; v bigint; bad text;
begin
  perform setseed(0.65);
  for i in 1..1500 loop
    r := floor(random() * 100); n := 41 + floor(random() * 4)::int; v := 1 + floor(random() * 20000)::bigint;
    if r < 28 then
      perform pg_temp.auth('auth65r_' || i, pg_temp.c('r' || n), v, jsonb_build_object('mcc', (array[5411, 5542, 7995, 5812])[1 + floor(random() * 4)::int]) || case when random() < 0.15 then '{"currency": "KWD"}' else '{}' end::jsonb);   -- some declined
      insert into rtx values ('auth65r_' || i, null, n, v);
    else
      select * into x from rtx order by random() limit 1;
      if x.auth is null then continue; end if;
      if r < 58 then
        v := case when random() < 0.4 then x.cents else 1 + floor(random() * x.cents * 1.2)::bigint end;
        perform pg_temp.clr('tx65r_' || i, x.auth, v, x.n, case when random() < 0.2 then '{"final": true}' else '{}' end::jsonb);
        if exists (select 1 from pb.card_tx where issuer_tx_id = 'tx65r_' || i) then insert into rtx values (x.auth, 'tx65r_' || i, x.n, v); end if;
      elsif r < 66 then perform pg_temp.ev(jsonb_build_object('type', 'authorization.reversed', 'authId', x.auth, 'amount', v));
      elsif x.tx is null then continue;
      elsif r < 70 then perform pg_temp.clr(x.tx, x.auth, x.cents, x.n);   -- sent again
      elsif r < 82 then perform pg_temp.ev(jsonb_build_object('type', 'transaction.refund', 'txId', 'rr' || i, 'originalTxId', x.tx, 'cardId', pg_temp.c('r' || x.n), 'amount', 1 + floor(random() * x.cents * 1.5)::bigint));
      elsif r < 86 then   -- a win is turned around
        perform pg_temp.ev(jsonb_build_object('type', 'chargeback.lost', 'disputeId', d.issuer_dispute_id, 'txId', t.issuer_tx_id, 'amount', v)) from (select * from pb.dispute where won_cents > 0 and issuer_dispute_id like 'rd_%' order by random() limit 1) d join pb.card_tx t on t.id = d.tx_id;
      else perform pg_temp.ev(jsonb_build_object('type', 'chargeback.' || (array['opened', 'won', 'won', 'lost', 'lost', 'representment'])[1 + floor(random() * 6)::int], 'disputeId', 'rd_' || x.tx || '_' || floor(random() * 2), 'txId', x.tx, 'amount', 1 + floor(random() * x.cents * 1.5)::bigint));
      end if;
    end if;
    if i % 200 = 0 then update pb.points_lot set available_at = now() - interval '1 minute' where state = 'confirmed' and random() < 0.5; perform app.card_tick(); end if;
    if i % 50 = 0 then bad := pg_temp.invariants(); if bad is not null then raise exception 'step %: %', i, bad; end if; end if;
  end loop;
end $$;
select test.ok('the random run did what it should cover', (select count(*) > 100 from pb.card_tx where auth_id like 'auth65r_%' and status = 'settled') and (select count(*) > 50 from pb.card_tx where issuer_tx_id like 'tx65r_%' and original_tx is not null)
  and (select count(*) > 10 from pb.card_tx t join pb.card_tx o on o.id = t.original_tx where t.issuer_tx_id like 'tx65r_%' and o.status = 'declined')
  and (select count(*) > 20 from pb.money_txn where kind = 'chargeback_won') and (select count(*) > 3 from pb.money_txn where kind = 'chargeback_reversed' and cardholder_id in (select pg_temp.h(n) from generate_series(41, 44) n)) and (select count(*) > 50 from pb.money_txn where kind = 'card_refund'));
select test.eq('no event is stuck with an error', (select count(*) from pb.issuer_event where error is not null and processed_at is null and event_id like 'evt65%'), 0::bigint);
select test.eq('after 1,500 random events the books add up', pg_temp.invariants(), null);
select test.eq('and every balance is what went in, less what was really paid', (select string_agg(n || ': ' || app._bal(pg_temp.h(n)) + app._held(pg_temp.h(n)) - (5000000 - (select coalesce(sum(settled_cents - refunded_cents - charged_back_cents), 0) from pb.card_tx where cardholder_id = pg_temp.h(n) and kind <> 'refund')), ', ') from generate_series(41, 44) n
  where app._bal(pg_temp.h(n)) + app._held(pg_temp.h(n)) <> 5000000 - (select coalesce(sum(settled_cents - refunded_cents - charged_back_cents), 0) from pb.card_tx where cardholder_id = pg_temp.h(n) and kind <> 'refund')), null);
select test.eq('every settlement the issuer sent was charged, once', (select sum(settled_cents) from pb.card_tx where issuer_tx_id like 'tx65r_%'), (select sum(cents)::numeric from (select distinct tx, cents from rtx where tx is not null) q));
select test.ok('no points balance goes below zero', not exists (select 1 from generate_series(41, 44) n where app._pts_available(pg_temp.h(n)) < 0));
