-- 0067: cases for every tier, lost cards, safety before terms, card notices, restricted and paused accounts, the points
-- minimum, concierge payments from the balance, deletion with a way back, leaderboard prizes.
select test.suite('account fixes');
create temp table a67 (k text primary key, v text);
create function pg_temp.g(p text) returns text language sql as $$ select v from a67 where k = p $$;
create function pg_temp.gp(p text, v text) returns void language sql as $$ insert into a67 values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.sid(p text) returns uuid language sql as $$ select v::uuid from a67 where k = 's:' || p $$;
-- a cardholder with a session, terms, an active card at the issuer, a PIN and a balance
create function pg_temp.mk(p text, p_tier text, p_cents bigint) returns uuid language plpgsql as $$
declare v uuid; s uuid; r jsonb;
begin
  insert into pb.cardholder (email, is_test, tier, pin_hash) values (p || '.a67@example.test', true, p_tier, public.crypt('482915', public.gen_salt('bf', 4))) returning id into v;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (v, now() + interval '1 day') returning id into s;
  perform pg_temp.gp(p, v::text); perform pg_temp.gp('s:' || p, s::text);
  perform app.ch_terms_accept(s);
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'cardholder' then jsonb_build_object('cardholder_ref', 'ch_' || left(md5(r ->> 'holder'), 10))
      when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', lpad((abs(hashtext(r ->> 'key')) % 10000)::text, 4, '0'), 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
  perform pg_temp.gp('k:' || p, (select id::text from pb.card where cardholder_id = v order by created_at limit 1));
  if p_cents > 0 then perform app._post('t67:' || p, 'topup', v, 'test', p, 'Test money', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -p_cents), jsonb_build_object('k', 'holder', 'h', v, 'c', p_cents))); end if;
  return v;
end $$;
create function pg_temp.issue() returns void language plpgsql as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', '4242', 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
end $$;
create function pg_temp.auth(p_card uuid, p_id text, p_cents bigint, p_more jsonb default '{}') returns jsonb language sql as $$
  select app.card_auth_decide(jsonb_build_object('auth_id', p_id, 'card_ref', (select issuer_card_id from pb.card where id = p_card), 'amount', p_cents, 'mcc', 5411, 'merchant_id', 'm_67', 'merchant_name', 'SHOP 67', 'channel', 'online', 'country', 'US') || p_more) $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select pg_temp.mk('pig', 'piglet', 50000), pg_temp.mk('tru', 'truffle', 50000), pg_temp.mk('vau', 'vault', 200000);

-- B1
select test.lives('a ' || t || ' opens a support case', format($$select app.ch_do(%L, 'support_open', '{"body": "Help me"}')$$, pg_temp.sid(t))) from unnest(array['pig', 'tru', 'vau']) t;
select test.eq('the reply time is the tier''s own', (select string_agg(round(extract(epoch from k.first_reply_due - k.created_at) / 3600)::text, ',' order by k.created_at) from pb.card_case k where k.type = 'support' and k.cardholder_id in (pg_temp.g('pig')::uuid, pg_temp.g('tru')::uuid, pg_temp.g('vau')::uuid)),
  (select string_agg((app._tier(t)).support_hours::text, ',' order by n) from unnest(array['piglet', 'truffle', 'vault']) with ordinality x (t, n)));

-- B4
update pb.cardholder set terms_accepted = 'old' where id = pg_temp.g('pig')::uuid;
select test.lives('a freeze works before the new terms are accepted', format($$select app.ch_do(%L, 'card_freeze', '{}')$$, pg_temp.sid('pig')));
select test.throws('money still waits for the terms', format($$select app.ch_do(%L, 'card_new', '{}')$$, pg_temp.sid('pig')), 'terms');
select app.ch_terms_accept(pg_temp.sid('pig'));
select app.ch_do(pg_temp.sid('pig'), 'card_unfreeze', jsonb_build_object('card', pg_temp.g('k:pig'), 'pin', '482915'));

-- B3: at the virtual maximum a lost card still ends and is replaced
do $$ begin for i in 1..5 loop begin perform app.ch_do(pg_temp.sid('pig'), 'card_new', '{}'); exception when others then exit; end; end loop; end $$;
select pg_temp.issue();
select test.throws('the tier maximum still holds for a new card', format($$select app.ch_do(%L, 'card_new', '{}')$$, pg_temp.sid('pig')), 'includes');
select test.throws('the reason is lost, stolen or damaged', format($$select app.ch_do(%L, 'lost_gone', '{"card": "%s", "reason": "bored"}')$$, pg_temp.sid('pig'), pg_temp.g('k:pig')), 'lost, stolen');
select app.ch_do(pg_temp.sid('pig'), 'lost_gone', jsonb_build_object('card', pg_temp.g('k:pig'), 'reason', 'stolen'));
select test.ok('the lost card is ended and a replacement is made', (select status = 'terminated' and terminated_reason = 'stolen' from pb.card where id = pg_temp.g('k:pig')::uuid) and exists (select 1 from pb.card where replaces = pg_temp.g('k:pig')::uuid));
select pg_temp.issue();

-- B39: one notice for several cards, who did it in plain words
delete from pb.holder_notice where cardholder_id = pg_temp.g('pig')::uuid;
select app.ch_do(pg_temp.sid('pig'), 'card_freeze', '{}');
select test.eq('freezing several cards is one notice', (select string_agg(body, '|') from pb.holder_notice where cardholder_id = pg_temp.g('pig')::uuid and code in ('card_status', 'cards_status')), 'You did this.');
select pg_temp.gp('rate', (app._tier('piglet')).points_per_usd::text);
update pb.card_tier set points_per_usd = 1 where key = 'piglet' and version = (app._tier('piglet')).version;
select app._tier_set(pg_temp.g('tru')::uuid, 'piglet', 'admin', 'admin', 'test');
select test.ok('one point is one point', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('tru')::uuid and body like '%earn 1 point per dollar.'));
select app._tier_set(pg_temp.g('tru')::uuid, 'truffle', 'admin', 'admin', 'test');
update pb.card_tier set points_per_usd = pg_temp.g('rate')::numeric where key = 'piglet' and version = (app._tier('piglet')).version;

-- B49: paused and restricted accounts
select app.ch_do(pg_temp.sid('tru'), 'pause_set', '{"n": 1, "days": 5}');
select test.throws('no new card in a pause', format($$select app.ch_do(%L, 'card_new', '{}')$$, pg_temp.sid('tru')), 'End the pause');
select pg_temp.auth(pg_temp.g('k:tru')::uuid, 'a67_pause', 500);
select test.eq('the decline names the pause, the issuer hears frozen', (select decline_code from pb.card_tx where auth_id = 'a67_pause') || '/' || (pg_temp.auth(pg_temp.g('k:tru')::uuid, 'a67_pause', 500) ->> 'decline_code'), 'account_paused/card_frozen');
select app.ch_do(pg_temp.sid('tru'), 'pause_end', '{"pin": "482915"}');
select app.ch_do(pg_temp.sid('tru'), 'card_new', '{"nickname": "Late"}');
select app._case_open(pg_temp.g('tru')::uuid, 'freeze', 'unusual_activity', 'Payments are stopped.', null, null, true);
select pg_temp.issue();
select test.eq('a card made just before a restriction waits frozen', (select status || ':' || frozen_by from pb.card where cardholder_id = pg_temp.g('tru')::uuid and nickname = 'Late'), 'frozen:admin');
select test.throws('no new card while restricted', format($$select app.ch_do(%L, 'card_new', '{}')$$, pg_temp.sid('tru')), 'restricted');
select app.ch_do(pg_temp.sid('tru'), 'lost_gone', jsonb_build_object('card', pg_temp.g('k:tru')));
select test.ok('a lost card ends also then, without a new one', (select status = 'terminated' from pb.card where id = pg_temp.g('k:tru')::uuid) and not exists (select 1 from pb.card where replaces = pg_temp.g('k:tru')::uuid));

-- B33, B45
select pg_temp.auth(pg_temp.g('k:vau')::uuid, 'a67_notme', 700);
select test.ok('the web answer to Not me has no bot command', (app.ch_do(pg_temp.sid('vau'), 'not_me', jsonb_build_object('tx', (select id from pb.card_tx where auth_id = 'a67_notme'))) ->> 'say') !~ '/tx|/newcard');
select app.ch_do(pg_temp.sid('vau'), 'card_unfreeze', jsonb_build_object('card', pg_temp.g('k:vau'), 'pin', '482915'));
select test.eq('no decline sends a person to a list that is not there', (select count(*) from pb.decline_reason where fix ~ 'fees page|shown in your card settings'), 0::bigint);

-- B51: a day is a Toronto day
insert into pb.card_tx (cardholder_id, auth_id, kind, status, amount_cents, settled_cents, settled_at, auth_at, merchant_name) values (pg_temp.g('vau')::uuid, 'a67_late', 'purchase', 'settled', 100, 100, '2026-03-02 03:30Z', '2026-03-02 03:30Z', 'LATE SHOP');
select test.eq('a payment at 22:30 in Toronto is on that day', (app.ch_get(pg_temp.sid('vau'), 'txs', '{"from": "2026-03-01", "to": "2026-03-01"}') ->> 'total') || (app.ch_get(pg_temp.sid('vau'), 'txs', '{"from": "2026-03-02", "to": "2026-03-02"}') ->> 'total'), '10');

-- B55
insert into pb.points_lot (cardholder_id, source, pts, state) values (pg_temp.g('vau')::uuid, 'admin', 30000, 'available');
select test.throws('ten points are not a redemption', format($$select app.ch_do(%L, 'redeem', '{"points": 10}')$$, pg_temp.sid('vau')), 'at least 2,000');
select test.eq('two thousand are', app.ch_do(pg_temp.sid('vau'), 'redeem', '{"points": 2000}') ->> 'value_cents', '1000');
select test.throws('the same for merch', format($$select app.ch_do(%L, 'redeem_merch', '{"points": 100, "item": "Mug"}')$$, pg_temp.sid('vau')), 'at least 2,000');

-- B43: a concierge order from points and balance
insert into pb.business (id, name, slug, status) select '67676767-0000-4000-8000-000000000001', 'Trips 67', 'trips-67', 'active' where not exists (select 1 from pb.business where slug = 'trips-67');
insert into pb.offer (id, business_id, title, summary) values ('67676767-0000-4000-8000-000000000002', '67676767-0000-4000-8000-000000000001', 'Hotel 67', 'A room for a night, booked for you.');
create function pg_temp.quote(p_id text, p_amount numeric, p_token text) returns uuid language sql as $$
  insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, price, token, network, address, pay_amount, quoted_at, expires_at)
  values (p_id::uuid, pg_temp.g('vau')::uuid, '67676767-0000-4000-8000-000000000002', '67676767-0000-4000-8000-000000000001', 'quoted', p_amount, p_amount, p_token, 'trc20', 'TTESTADDRESS0000000000000000000067', p_amount + 0.0067, now(), now() + interval '1 hour') returning id $$;
select pg_temp.quote('67676767-0000-4000-8000-00000000000a', 50, 'USDT'), pg_temp.quote('67676767-0000-4000-8000-00000000000b', 5, 'USDC'), pg_temp.quote('67676767-0000-4000-8000-00000000000c', 1, 'BTC');
select test.eq('more points than the order needs are left alone', app.ch_do(pg_temp.sid('vau'), 'concierge_pay', '{"id": "67676767-0000-4000-8000-00000000000a", "points": 20000, "preview": true}') ->> 'points', '8000');
select app.ch_do(pg_temp.sid('vau'), 'concierge_pay', '{"id": "67676767-0000-4000-8000-00000000000a", "points": 4000}');
select test.eq('4,000 points pay $25 at 1.25x and the balance pays the rest', (select paid_from || ':' || paid_cents || ':' || paid_points || ':' || status from pb.concierge_request where id = '67676767-0000-4000-8000-00000000000a'), 'mixed:2500:4000:paid');
select test.ok('the order has its invoice', exists (select 1 from pb.invoice where request_id = '67676767-0000-4000-8000-00000000000a'));
select test.throws('a small order cannot use points under the minimum', $$select app.ch_do(pg_temp.sid('vau'), 'concierge_pay', '{"id": "67676767-0000-4000-8000-00000000000b", "points": 2000}')$$, 'least for one redemption');
select test.throws('a quote in another coin is not dollars', $$select app.ch_do(pg_temp.sid('vau'), 'concierge_pay', '{"id": "67676767-0000-4000-8000-00000000000c"}')$$, 'on chain only');
insert into pb.payment (request_id, network, token, txid, amount, confirmations, status) values ('67676767-0000-4000-8000-00000000000b', 'trc20', 'USDC', 'tx67seen000001', 5.0067, 0, 'seen');
select test.throws('an order with a transfer on its way is not paid twice', $$select app.ch_do(pg_temp.sid('vau'), 'concierge_pay', '{"id": "67676767-0000-4000-8000-00000000000b"}')$$, 'already see a transfer');

-- B46
select test.throws('deletion needs the word', $$select app.ch_do(pg_temp.sid('vau'), 'delete_request', '{"confirm": "yes"}')$$, 'Type delete');
select app.ch_do(pg_temp.sid('vau'), 'delete_request', '{"confirm": "Delete"}');
select test.ok('the team has the to-do', exists (select 1 from pb.todo where dedupe = 'delete:' || pg_temp.g('vau') and done_at is null));
select app.ch_do(pg_temp.sid('vau'), 'delete_cancel', '{}');
select test.ok('a cancelled deletion closes the to-do', (select deletion_requested_at is null from pb.cardholder where id = pg_temp.g('vau')::uuid) and not exists (select 1 from pb.todo where dedupe = 'delete:' || pg_temp.g('vau') and done_at is null));

-- B42: prepared monthly, approved by an Admin, then paid
select test.eq('the promise is made from the setting', app._lb_prize_text() like 'Prizes this month: place 1 $799.00, places 2 to 5 $250.00.%', true);
select test.mk_staff('PrizeAdmin', 'admin');
update pb.cardholder set leaderboard_on = false;
update pb.cardholder set leaderboard_on = true, leaderboard_name = 'Prize Pig' where id = pg_temp.g('vau')::uuid;
update pb.cardholder set referred_by = pg_temp.g('vau')::uuid, referral_active_at = (date_trunc('month', now() at time zone 'America/Toronto') - interval '10 days') at time zone 'America/Toronto' where id = pg_temp.g('pig')::uuid;
delete from pb.reminder where kind = 'lb_prizes'; delete from pb.leaderboard_prize;
select pg_temp.gp('bal', app._bal(pg_temp.g('vau')::uuid)::text);
select app._lb_prize_tick();
select test.eq('last month''s winner waits, unpaid', (select status || ':' || place || ':' || cents from pb.leaderboard_prize where cardholder_id = pg_temp.g('vau')::uuid) || ':' || (app._bal(pg_temp.g('vau')::uuid) - pg_temp.g('bal')::bigint), 'waiting:1:79900:0');
select app._lb_prize_tick();
select test.eq('the list is made once a month', (select count(*) from pb.leaderboard_prize), 1::bigint);
select test.eq('still nothing is paid', app._bal(pg_temp.g('vau')::uuid), pg_temp.g('bal')::bigint);
select app._adm_card_prize_decide(test.id('staff:PrizeAdmin'), jsonb_build_object('id', (select id from pb.leaderboard_prize), 'approve', true));
select app._lb_prize_tick(), app._lb_prize_tick();
select test.eq('approved: paid once into the balance', app._bal(pg_temp.g('vau')::uuid) - pg_temp.g('bal')::bigint, 79900::bigint);
select test.ok('the winner is told and the to-do is closed', exists (select 1 from pb.holder_notice where code = 'leaderboard_prize' and cardholder_id = pg_temp.g('vau')::uuid) and not exists (select 1 from pb.todo where dedupe like 'lbprize:%' and done_at is null));
select test.throws('a decision is final', format($$select app._adm_card_prize_decide(%L, '{"id": "%s", "approve": false}')$$, test.id('staff:PrizeAdmin'), (select id from pb.leaderboard_prize)), 'already decided');
