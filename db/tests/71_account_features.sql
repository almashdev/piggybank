-- 0071: activation, will it work, allow once, locked cards, blocks by kind, subscriptions, the support thread, recovery,
-- Vault number and waitlist, renewal, concierge details, referral codes and notices, spending and statements.
select test.suite('account features');
create temp table a68 (k text primary key, v text);
create function pg_temp.g(p text) returns text language sql as $$ select v from a68 where k = p $$;
create function pg_temp.gp(p text, v text) returns void language sql as $$ insert into a68 values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.sid(p text) returns uuid language sql as $$ select v::uuid from a68 where k = 's:' || p $$;
-- a cardholder with a session, terms, an active card at the issuer, a PIN and a balance
create function pg_temp.mk(p text, p_tier text, p_cents bigint) returns uuid language plpgsql as $$
declare v uuid; s uuid; r jsonb;
begin
  insert into pb.cardholder (email, is_test, tier, pin_hash) values (p || '.a68@example.test', true, p_tier, public.crypt('482915', public.gen_salt('bf', 4))) returning id into v;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (v, now() + interval '1 day') returning id into s;
  perform pg_temp.gp(p, v::text); perform pg_temp.gp('s:' || p, s::text);
  perform app.ch_terms_accept(s);
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'cardholder' then jsonb_build_object('cardholder_ref', 'ch_' || left(md5(r ->> 'holder'), 10))
      when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', lpad((abs(hashtext(r ->> 'key')) % 10000)::text, 4, '0'), 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
  perform pg_temp.gp('k:' || p, (select id::text from pb.card where cardholder_id = v order by created_at limit 1));
  if p_cents > 0 then perform app._post('t68:' || p, 'topup', v, 'test', p, 'Test money', jsonb_build_array(jsonb_build_object('k', 'funding', 'c', -p_cents), jsonb_build_object('k', 'holder', 'h', v, 'c', p_cents))); end if;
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
  select app.card_auth_decide(jsonb_build_object('auth_id', p_id, 'card_ref', (select issuer_card_id from pb.card where id = p_card), 'amount', p_cents, 'mcc', 5411, 'merchant_id', 'm_68', 'merchant_name', 'SHOP 68', 'channel', 'online', 'country', 'US') || p_more) $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select pg_temp.mk('pig', 'piglet', 50000), pg_temp.mk('tru', 'truffle', 50000), pg_temp.mk('vau', 'vault', 200000);

select test.ok('a top-up notice says the time once', (select body || tg_body !~* 'about \{eta\}' from pb.notice_kind where code = 'fund_detected'));

-- physical card activation, against the issuer's answer
select app.ch_do(pg_temp.sid('pig'), 'physical_order', '{"country": "CA", "address": "v1.aaaa.bbbb.cccc"}');
select pg_temp.issue();
select pg_temp.gp('phys', (select id::text from pb.card where cardholder_id = pg_temp.g('pig')::uuid and kind = 'physical'));
select test.throws('a card that is not sent cannot be activated', format($$select app.ch_do(%L, 'card_activate', '{"card": "%s", "have_it": true, "pin": "482915"}')$$, pg_temp.sid('pig'), pg_temp.g('phys')), 'not sent yet');
create function pg_temp.iev(p_type text, p_n text) returns jsonb language sql as $$
  select app.issuer_event_put('blowfish_fake', jsonb_build_object('eventId', 'a68_' || p_n, 'type', p_type, 'cardId', (select issuer_card_id from pb.card where id = pg_temp.g('phys')::uuid), 'tracking', 'TRACK68'));
  select app.issuer_events_process(20) $$;
select pg_temp.iev('card.shipped', 's1');
select test.eq('the issuer''s "shipped" moves the card and the order', (select k.status || '/' || s.status || '/' || s.tracking from pb.card k join pb.card_shipment s on s.card_id = k.id where k.id = pg_temp.g('phys')::uuid), 'shipped/shipped/TRACK68');
select test.throws('activation needs the card in hand', format($$select app.ch_do(%L, 'card_activate', '{"card": "%s", "pin": "482915"}')$$, pg_temp.sid('pig'), pg_temp.g('phys')), 'in your hand');
select test.throws('activation needs the PIN', format($$select app.ch_do(%L, 'card_activate', '{"card": "%s", "have_it": true}')$$, pg_temp.sid('pig'), pg_temp.g('phys')), 'PIN');
select app.ch_do(pg_temp.sid('pig'), 'card_activate', jsonb_build_object('card', pg_temp.g('phys'), 'have_it', true, 'pin', '482915'));
select test.eq('the card waits for the issuer', (select status from pb.card where id = pg_temp.g('phys')::uuid), 'shipped');
select pg_temp.issue();
select test.ok('the issuer''s yes makes it active, once, with a notice', (select status = 'active' and activated_at is not null from pb.card where id = pg_temp.g('phys')::uuid) and exists (select 1 from pb.holder_notice where dedupe = 'act:' || pg_temp.g('phys')));
select pg_temp.iev('card.shipped', 's2');
select test.eq('a late "shipped" never undoes an active card', (select status from pb.card where id = pg_temp.g('phys')::uuid), 'active');

-- will it work, with nothing written
select test.eq('a price in reach works', app.ch_get(pg_temp.sid('pig'), 'will_it_work', jsonb_build_object('card', pg_temp.g('k:pig'), 'amount', '20', 'category', 'Groceries')) ->> 'works', 'true');
select test.ok('a price above the balance says why and what to do', (app.ch_get(pg_temp.sid('pig'), 'will_it_work', jsonb_build_object('card', pg_temp.g('k:pig'), 'amount', '900')) ->> 'say') like 'Not yet.%Top up%');
select test.eq('asking is not a payment', (select count(*) from pb.card_tx where cardholder_id = pg_temp.g('pig')::uuid), 0::bigint);

-- blocks by kind of shop, and allow once
select app.ch_do(pg_temp.sid('pig'), 'card_category', jsonb_build_object('card', pg_temp.g('k:pig'), 'category', 'Groceries', 'on', true));
select test.throws('only kinds on the list', format($$select app.ch_do(%L, 'card_category', '{"card": "%s", "category": "Everything"}')$$, pg_temp.sid('pig'), pg_temp.g('k:pig')), 'from the list');
select test.ok('the issuer gets the codes of that kind', (select args -> 'blocked_mccs' @> '[5411]' from pb.issuer_cmd where card_id = pg_temp.g('k:pig')::uuid and op = 'controls' order by id desc limit 1));
select test.eq('a blocked kind of shop is declined', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b1', 1500) ->> 'decline_code', 'mcc_blocked_user');
select pg_temp.gp('t1', (select id::text from pb.card_tx where auth_id = 'a68_b1'));
select test.throws('allow once needs the PIN', format($$select app.ch_do(%L, 'allow_once', '{"tx": "%s"}')$$, pg_temp.sid('pig'), pg_temp.g('t1')), 'PIN');
select app.ch_do(pg_temp.sid('pig'), 'allow_once', jsonb_build_object('tx', pg_temp.g('t1'), 'pin', '482915'));
select test.eq('not for another shop', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b2', 1500, '{"merchant_id": "m_else"}') ->> 'decline_code', 'mcc_blocked_user');
select test.eq('not for more money', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b3', 1501) ->> 'decline_code', 'mcc_blocked_user');
select test.eq('the same payment passes', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b4', 1500) ->> 'approve', 'true');
select test.eq('once', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b5', 1500) ->> 'decline_code', 'mcc_blocked_user');
select app.ch_do(pg_temp.sid('pig'), 'allow_once', jsonb_build_object('tx', (select id from pb.card_tx where auth_id = 'a68_b5'), 'pin', '482915'));
update pb.card_pass set expires_at = now() - interval '1 second' where closed_at is null;
select test.eq('after ten minutes it is over', pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_b6', 1500) ->> 'decline_code', 'mcc_blocked_user');
select app._account_tick();
select test.ok('the issuer gets the person''s own rules back', not exists (select 1 from pb.card_pass where closed_at is null) and (select args -> 'blocked_mccs' @> '[5411]' from pb.issuer_cmd where card_id = pg_temp.g('k:pig')::uuid and op = 'controls' order by id desc limit 1));
select app.ch_do(pg_temp.sid('pig'), 'card_category', jsonb_build_object('card', pg_temp.g('k:pig'), 'category', 'Groceries', 'on', false));
select pg_temp.auth(pg_temp.g('k:pig')::uuid, 'a68_big', 99999900);
select test.throws('no pass above the balance or the tier', format($$select app.ch_do(%L, 'allow_once', '{"tx": "%s", "pin": "482915"}')$$, pg_temp.sid('pig'), (select id from pb.card_tx where auth_id = 'a68_big')));
-- a blocked shop shows its name
select app.ch_do(pg_temp.sid('pig'), 'merchant_block', jsonb_build_object('tx', pg_temp.g('t1'), 'on', true));
select test.ok('a blocked shop is shown by name and on the payment', (select app._card_json(k) -> 'blocked_names' @> '[{"id": "m_68", "name": "SHOP 68"}]' from pb.card k where id = pg_temp.g('k:pig')::uuid) and (app.ch_get(pg_temp.sid('pig'), 'tx', jsonb_build_object('id', pg_temp.g('t1'))) ->> 'merchant_blocked')::boolean);
select app.ch_do(pg_temp.sid('pig'), 'merchant_block', jsonb_build_object('merchant_id', 'm_68', 'on', false));

-- a card locked to one shop
select test.throws('the end date is ahead', format($$select app.ch_do(%L, 'card_new', '{"lock": true, "until": "2020-01-01"}')$$, pg_temp.sid('tru')), 'end date');
select pg_temp.gp('lk', app.ch_do(pg_temp.sid('tru'), 'card_new', jsonb_build_object('nickname', 'Films', 'lock', true, 'monthly_usd', '30', 'until', (now() + interval '40 days')::date::text)) #>> '{card,id}');
select pg_temp.issue();
select test.eq('the first shop takes it', pg_temp.auth(pg_temp.g('lk')::uuid, 'a68_l1', 1000) ->> 'approve', 'true');
select pg_temp.gp('l2', pg_temp.auth(pg_temp.g('lk')::uuid, 'a68_l2', 1000, '{"merchant_id": "m_other"}') ->> 'decline_code');
select test.eq('another shop does not, and the issuer hears a code it knows', pg_temp.g('l2') || '/' || (select decline_code from pb.card_tx where auth_id = 'a68_l2'), 'merchant_blocked/merchant_locked');
select test.eq('its monthly limit holds', pg_temp.auth(pg_temp.g('lk')::uuid, 'a68_l3', 2500) ->> 'decline_code', 'limit_exceeded');
update pb.card set lock_until = now() - interval '1 minute' where id = pg_temp.g('lk')::uuid;
select pg_temp.auth(pg_temp.g('lk')::uuid, 'a68_l4', 100);
select test.eq('after its end date it stops', (select decline_code from pb.card_tx where auth_id = 'a68_l4'), 'lock_ended');
select test.throws('taking the lock off needs the PIN', format($$select app.ch_do(%L, 'card_lock', '{"card": "%s", "on": false}')$$, pg_temp.sid('tru'), pg_temp.g('lk')), 'PIN');

-- subscriptions
create function pg_temp.paid(p text, p_mid text, p_cents bigint, p_days int) returns uuid language sql as $$
  insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, status, amount_cents, settled_cents, auth_at, settled_at, merchant_name, merchant_id, mcc)
  values (pg_temp.g(p)::uuid, pg_temp.g('k:' || p)::uuid, 'a68_' || p || p_mid || p_days, 'purchase', 'settled', p_cents, p_cents, now() - make_interval(days => p_days), now() - make_interval(days => p_days), upper(p_mid), p_mid, 5815) returning id $$;
select pg_temp.paid('vau', 'm_film', 999, 62), pg_temp.paid('vau', 'm_film', 999, 31), pg_temp.paid('vau', 'm_shop', 500, 9), pg_temp.paid('vau', 'm_shop', 900, 4);
insert into pb.card_tx (cardholder_id, card_id, auth_id, kind, status, amount_cents, hold_cents, merchant_name, merchant_id, mcc) values (pg_temp.g('vau')::uuid, pg_temp.g('k:vau')::uuid, 'a68_rise', 'purchase', 'pending', 1299, 1299, 'M_FILM', 'm_film', 5815);
update pb.card_tx set status = 'settled', settled_cents = 1299, hold_cents = 0, settled_at = now() where auth_id = 'a68_rise';
select test.eq('a monthly payment is a subscription, a shop visited twice is not', (select string_agg(x ->> 'merchant_id' || ':' || (x ->> 'before_cents') || '>' || (x ->> 'last_cents'), ',') from jsonb_array_elements(app.ch_get(pg_temp.sid('vau'), 'subscriptions', '{}') -> 'rows') x), 'm_film:999>1299');
select test.ok('a price rise is told', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.g('vau')::uuid and code = 'subscription_change' and body like '%$9.99%'));
select app.ch_do(pg_temp.sid('vau'), 'sub_allow', '{"merchant_id": "m_film", "on": true}');
select app.ch_do(pg_temp.sid('vau'), 'pause_set', '{"days": 3}');
select test.eq('in a pause the allowed subscription is paid', pg_temp.auth(pg_temp.g('k:vau')::uuid, 'a68_p1', 999, '{"merchant_id": "m_film", "mcc": 5815}') ->> 'approve', 'true');
select pg_temp.auth(pg_temp.g('k:vau')::uuid, 'a68_p2', 100);
select test.eq('and nothing else', (select decline_code from pb.card_tx where auth_id = 'a68_p2'), 'account_paused');
select app.ch_do(pg_temp.sid('vau'), 'sub_allow', '{"merchant_id": "m_film", "on": false}');
select test.eq('taking it back puts the card to sleep', (select frozen_by from pb.card where id = pg_temp.g('k:vau')::uuid), 'pause');
select app.ch_do(pg_temp.sid('vau'), 'pause_end', '{"pin": "482915"}');

-- one thread
select app.ch_do(pg_temp.sid('pig'), 'support_send', '{"body": "First question"}');
select app.ch_do(pg_temp.sid('pig'), 'support_open', '{"body": "A case"}');
select app.ch_do(pg_temp.sid('pig'), 'support_photo', jsonb_build_object('key', 'support/2026/12/68686868-0000-4000-8000-000000000001.png', 'type', 'image/png', 'bytes', 1000, 'sha256', repeat('ab', 32), 'body', 'See this'));
select test.ok('messages, the case and the photo are one thread', (select count(*) filter (where x ->> 'case' is not null) >= 2 and bool_or(x ->> 'body' = 'First question') and bool_or(jsonb_array_length(x -> 'photos') = 1) from jsonb_array_elements(app.ch_get(pg_temp.sid('pig'), 'thread', '{}') -> 'messages') x));
select test.eq('the promised reply time is the tier''s', (app.ch_get(pg_temp.sid('pig'), 'thread', '{}') ->> 'reply_by')::timestamptz, (select min(at) + interval '24 hours' from pb.support_message where cardholder_id = pg_temp.g('pig')::uuid));
select test.ok('only the owner opens a photo', app.ch_support_photo(pg_temp.sid('pig'), (select id from pb.support_photo where cardholder_id = pg_temp.g('pig')::uuid)) is not null and app.ch_support_photo(pg_temp.sid('tru'), (select id from pb.support_photo where cardholder_id = pg_temp.g('pig')::uuid)) is null);
select test.throws('a file from elsewhere is not a support photo', $$select app.ch_do(pg_temp.sid('pig'), 'support_photo', jsonb_build_object('key', 'disputes/2026/12/68686868-0000-4000-8000-000000000002.png', 'type', 'image/png', 'bytes', 10, 'sha256', repeat('ab', 32)))$$, 'storage_key');
-- photos of one pick are one message (0100); other words, or an answer in between, start a new one
select app.ch_do(pg_temp.sid('pig'), 'support_photo', jsonb_build_object('key', 'support/2026/12/' || gen_random_uuid() || '.png', 'type', 'image/png', 'bytes', 1000, 'sha256', repeat('ab', 32), 'body', w)) from unnest(array['Three pictures', 'Three pictures', 'Three pictures', 'Another thing']) w;
select test.eq('photos with the same words within ten minutes are one message', (select string_agg(m.body || ':' || (select count(*) from pb.support_photo f where f.message_id = m.id), ', ' order by m.id) from pb.support_message m where m.cardholder_id = pg_temp.g('pig')::uuid and m.body in ('Three pictures', 'Another thing')), 'Three pictures:3, Another thing:1');

-- wrong network
select test.throws('a recovery needs the transaction id', $$select app.ch_do(pg_temp.sid('pig'), 'recovery_open', '{"coin": "USDT", "network": "Polygon", "amount": "50", "tx_hash": "lost it"}')$$, 'transaction id');
select app.ch_do(pg_temp.sid('pig'), 'recovery_open', jsonb_build_object('coin', 'USDT', 'network', 'Polygon', 'amount', '50', 'tx_hash', '0x' || repeat('ab', 32)));
select test.eq('it is a case of its own kind', (select count(*) from pb.card_case where cardholder_id = pg_temp.g('pig')::uuid and type = 'recovery'), 1::bigint);
select test.throws('one case for one transfer', $$select app.ch_do(pg_temp.sid('pig'), 'recovery_open', jsonb_build_object('coin', 'USDT', 'network', 'Polygon', 'amount', '50', 'tx_hash', '0x' || repeat('ab', 32)))$$, 'already open');

-- Vault: a chosen number, and the waitlist
select pg_temp.gp('num', (select max(number)::text from pb.vault_unit where status = 'available'));
select app.ch_do(pg_temp.sid('tru'), 'vault_pref', jsonb_build_object('number', pg_temp.g('num')::int));
select app._tier_set(pg_temp.g('tru')::uuid, 'vault', 'paid', 'paid', 'test');
select test.eq('the chosen number is the one kept', (select number::text from pb.vault_unit where cardholder_id = pg_temp.g('tru')::uuid), pg_temp.g('num'));
select test.throws('no wait while a number is available', $$select app.ch_do(pg_temp.sid('pig'), 'vault_wait', '{"on": true}')$$, 'available now');
create temp table free68 as select number from pb.vault_unit where status = 'available';
update pb.vault_unit set status = 'reserved', cardholder_id = null where false;
create temp table fill68 as select number, gen_random_uuid() id from free68;
insert into pb.cardholder (id, email, is_test) select id, 'fill' || number || '.a68@example.test', true from fill68;
update pb.vault_unit u set status = 'reserved', cardholder_id = f.id from fill68 f where f.number = u.number;
select test.ok('all taken: the waitlist takes a place', (app.ch_do(pg_temp.sid('pig'), 'vault_wait', '{"on": true}') ->> 'say') like '%number 1 on the waitlist%');
select app._account_tick();
select test.ok('nobody is told while none is free', (select told_at is null from pb.vault_waitlist where cardholder_id = pg_temp.g('pig')::uuid));
update pb.vault_unit set status = 'available', cardholder_id = null where number in (select number from free68);
delete from pb.cardholder where id in (select id from fill68);
select app._account_tick();
select test.ok('a free number tells the first in line', exists (select 1 from pb.holder_notice where code = 'vault_free' and cardholder_id = pg_temp.g('pig')::uuid));

-- a paid year ends
update pb.cardholder set tier = 'truffle', tier_source = 'paid', tier_paid_until = now() + interval '20 days' where id = pg_temp.g('pig')::uuid;
select app.comms_tick(), app.comms_tick();
select test.eq('one reminder 30 days before', (select count(*) from pb.holder_notice where code = 'tier_renewal' and cardholder_id = pg_temp.g('pig')::uuid), 1::bigint);
select app.ch_do(pg_temp.sid('pig'), 'tier_renew', '{}');
select test.ok('renewing adds a year to the end date', (select tier_paid_until between now() + interval '384 days' and now() + interval '386 days' from pb.cardholder where id = pg_temp.g('pig')::uuid));
select test.throws('not twice', $$select app.ch_do(pg_temp.sid('pig'), 'tier_renew', '{}')$$, 'You can renew from');

-- concierge details and re-order
insert into pb.business (id, name, slug, status) values ('68686868-0000-4000-8000-000000000001', 'Trips 68', 'trips-68', 'active');
insert into pb.offer (id, business_id, title, summary) values ('68686868-0000-4000-8000-000000000002', '68686868-0000-4000-8000-000000000001', 'Hotel 68', 'A room for a night, booked for you.');
select test.throws('the last day is after the first', $$select app.ch_do(pg_temp.sid('pig'), 'concierge_request', jsonb_build_object('offer', '68686868-0000-4000-8000-000000000002', 'from', (now() + interval '9 days')::date::text, 'to', (now() + interval '5 days')::date::text))$$, 'after the first');
select pg_temp.gp('rq', app.ch_do(pg_temp.sid('pig'), 'concierge_request', jsonb_build_object('offer', '68686868-0000-4000-8000-000000000002', 'category', 'stay', 'budget', '300', 'note', 'Quiet room', 'from', (now() + interval '5 days')::date::text, 'to', (now() + interval '9 days')::date::text)) ->> 'id');
select test.eq('the business sees the details', (select (x ->> 'category') || ':' || (x ->> 'budget')::numeric::int from (select app._cg_json(r, false) x from pb.concierge_request r where id = pg_temp.g('rq')::uuid) q), 'stay:300');
update pb.concierge_request set status = 'cancelled' where id = pg_temp.g('rq')::uuid;
select pg_temp.gp('rq2', app.ch_do(pg_temp.sid('pig'), 'concierge_request', jsonb_build_object('again', pg_temp.g('rq'))) ->> 'id');
select test.eq('order again copies it', (select note || ':' || category || ':' || (reorder_of = pg_temp.g('rq')::uuid) from pb.concierge_request where id = pg_temp.g('rq2')::uuid), 'Quiet room:stay:true');

-- referrals
select test.eq('every account has a code', (select count(*) from pb.cardholder where referral_code is null), 0::bigint);
update pb.cardholder set referred_by = pg_temp.g('vau')::uuid where id = pg_temp.g('pig')::uuid;
select test.ok('the referrer hears a friend joined, without a name', exists (select 1 from pb.holder_notice where code = 'friend_joined' and cardholder_id = pg_temp.g('vau')::uuid and body like 'Friends who joined so far: %' and body not like '%example%'));
insert into pb.referral_earning (referrer_id, referred_id, tx_id, spend_cents, bps, cents, pay_after, due_at, status, paid_at) values (pg_temp.g('vau')::uuid, pg_temp.g('pig')::uuid, pg_temp.g('t1')::uuid, 1000, 40, 440, now(), now(), 'paid', app._day_start() - interval '3 hours');
select app._referral_notices((now() at time zone 'America/Toronto')::date), app._referral_notices((now() at time zone 'America/Toronto')::date);
select test.eq('yesterday''s earnings are one message', (select string_agg(title, '|') from pb.holder_notice where code = 'referral_paid' and cardholder_id = pg_temp.g('vau')::uuid), '$4.40 from your referrals');

-- phone wallets, spending, statements
select app.ch_do(pg_temp.sid('pig'), 'wallet_notify', '{"on": true}');
update pb.setting set value = 'true' where key = 'card_wallets_on';
select app._account_tick(), app._account_tick();
select test.eq('who asked is told once', (select count(*) from pb.holder_notice where code = 'wallet_ready' and cardholder_id = pg_temp.g('pig')::uuid), 1::bigint);
update pb.setting set value = 'false' where key = 'card_wallets_on';
select test.eq('twelve months to compare', jsonb_array_length(app.ch_get(pg_temp.sid('vau'), 'spend', '{}') -> 'months'), 12);
select test.ok('a year statement holds the whole year', (app.ch_get(pg_temp.sid('vau'), 'statement', jsonb_build_object('year', to_char(now() at time zone 'America/Toronto', 'YYYY'))) ->> 'month') ~ '^20[0-9]{2}$'
  and jsonb_array_length(app.ch_get(pg_temp.sid('vau'), 'statement', jsonb_build_object('year', to_char(now() at time zone 'America/Toronto', 'YYYY'))) -> 'lines') >= 1);
