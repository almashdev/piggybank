-- 0090: the limit of one Admin holds for every way to move money by hand, every dollar we move is one command at the issuer,
-- and the issuer's answer about a deposit is never lost. Each check fails without the migration.
select test.suite('money rules');
update pb.setting set value = '"fake"' where key in ('issuer_mode', 'payments_mode');
create temp table t_mr (k text primary key, v text);
create function pg_temp.c(p text) returns text language sql as $$ select v from t_mr where k = p $$;
create function pg_temp.put(p text, v text) returns void language sql as $$ insert into t_mr values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.holder(p_key text) returns void language plpgsql as $$
declare h uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  insert into pb.cardholder (id, email, terms_accepted, last_sign_in_at, issuer_ref) values (h, 'mr-' || p_key || '@example.test', app._setting_text('terms_version', '1'), now(), 'mr_ref_' || p_key);
  insert into pb.cardholder_session (id, cardholder_id, expires_at) values (s, h, now() + interval '1 day');
  perform pg_temp.put(p_key, h::text), pg_temp.put(p_key || '_s', s::text);
end $$;
create function pg_temp.adjust(p_who text, p_holder text, p_usd text, p_extra jsonb default '{}') returns text language plpgsql as $$
begin return app.door(pg_temp.c(p_who)::uuid, 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.c(p_holder), 'usd', p_usd, 'memo', 'A correction to test') || p_extra) ->> 'say'; exception when others then return sqlerrm; end $$;
create function pg_temp.decide(p_who text, p_kind text, p_ok boolean default true) returns text language plpgsql as $$
begin return app.door(pg_temp.c(p_who)::uuid, 'admin_do', 'card_approval_decide', jsonb_build_object('approve', p_ok, 'id', (select id from pb.card_approval where kind = p_kind and decided_at is null order by created_at desc limit 1))) ->> 'approved'; exception when others then return sqlerrm; end $$;
-- plpgsql, so a call after a write in the same line sees it
create function pg_temp.bal(p text) returns bigint language plpgsql as $$ begin return app._bal(pg_temp.c(p)::uuid); end $$;
create function pg_temp.sent(p text) returns bigint language plpgsql as $$ begin return (select coalesce(sum(case op when 'credit' then 1 when 'debit' then -1 end * (args ->> 'cents')::bigint), 0)::bigint from pb.issuer_cmd where cardholder_id = pg_temp.c(p)::uuid and op in ('credit', 'debit')); end $$;
select pg_temp.put('ann', test.mk_staff('MrAnn', 'admin')::text), pg_temp.put('bob', test.mk_staff('MrBob', 'admin')::text), pg_temp.put('cat', test.mk_staff('MrCat', 'admin')::text);

-- ---------------------------------------------------------------- 1. corrections
select pg_temp.holder('a');
insert into pb.card_approval (id, kind, payload, summary, requested_by, decided_by, decided_at, approved)
  select test.id('mr-ap' || n), 'setting', jsonb_build_object('key', 'mr' || n), 'A setting', test.id('staff:MrBob'), test.id('staff:MrAnn'), now(), true from generate_series(1, 4) n;
select test.eq('a correction within the limit is saved', pg_temp.adjust('ann', 'a', '250', jsonb_build_object('approval', test.id('mr-ap1'))), 'Saved.');
select test.eq('an approval id in the form changes nothing: the next one waits', pg_temp.adjust('ann', 'a', '250', jsonb_build_object('approval', test.id('mr-ap2'))), 'Waiting for a second Admin.');
select test.eq('the balance has the first one only', pg_temp.bal('a'), 25000::bigint);
select test.eq('and the sum of one Admin counts it', app._two_person_sum(test.id('staff:MrAnn'), pg_temp.c('a')::uuid), 25000::bigint);
select test.ok('the request keeps no approval id of its own', (select not payload ? 'approval' from pb.card_approval where kind = 'adjust' and payload ->> 'holder' = pg_temp.c('a')));
select test.ok('the one who asked cannot approve', pg_temp.decide('ann', 'adjust') like 'A second Admin has to decide%');
select test.eq('a second Admin can', pg_temp.decide('bob', 'adjust') || ':' || pg_temp.bal('a'), 'true:50000');
select test.eq('an approved correction leaves the sum of one Admin', app._two_person_sum(test.id('staff:MrAnn'), pg_temp.c('a')::uuid), 25000::bigint);
select test.throws('one approval posts once', format($$select app._adjust_apply(%L, %L)$$, test.id('staff:MrAnn'), (select payload || jsonb_build_object('approval', id) from pb.card_approval where kind = 'adjust' and payload ->> 'holder' = pg_temp.c('a'))), 'already on the balance');
select test.eq('the issuer got each correction once', pg_temp.sent('a'), 50000::bigint);
select pg_temp.holder('b');
select pg_temp.adjust('cat', 'b', '1', '{"approval": "zz"}'), pg_temp.adjust('cat', 'b', '2', '{"approval": "zz"}');
select test.eq('and never more than the balance', pg_temp.bal('b') || ':' || pg_temp.sent('b'), '300:300');
-- the approval of another kind never takes a correction out of the sum
select app._post('adjust:' || test.id('mr-ap3'), 'admin_adjust', pg_temp.c('b')::uuid, 'staff', 'x', 'Correction: a test', jsonb_build_array(jsonb_build_object('k', 'adjust', 'c', -1000), jsonb_build_object('k', 'holder', 'h', pg_temp.c('b'), 'c', 1000)), test.id('staff:MrCat'));
select test.eq('only the approval of a correction leaves the sum', app._two_person_sum(test.id('staff:MrCat'), pg_temp.c('b')::uuid), 1300::bigint);

-- ---------------------------------------------------------------- 2. leaderboard prizes
select test.eq('the prize amounts wait for a second Admin', app.door(pg_temp.c('ann')::uuid, 'admin_do', 'setting_set', '{"key": "card_leaderboard_prizes_usd", "value": "900,250"}') ->> 'say', 'Waiting for a second Admin.');
select pg_temp.decide('bob', 'setting', false);
update pb.leaderboard_prize set decided_at = now() - interval '2 days' where decided_at is not null;   -- what the suites before decided
select pg_temp.put('dan', test.mk_staff('MrDan', 'admin')::text);
select pg_temp.holder('p1'), pg_temp.holder('p2'), pg_temp.holder('p3');
insert into pb.leaderboard_prize (id, month, cardholder_id, place, name, active, cents, flag) values (test.id('mr-z1'), '2025-03-01', pg_temp.c('p1')::uuid, 1, 'One', 5, 79900, 'Check: 2 of the friends share signals'), (test.id('mr-z2'), '2025-03-01', pg_temp.c('p2')::uuid, 2, 'Two', 4, 25000, null), (test.id('mr-z3'), '2025-03-01', pg_temp.c('p3')::uuid, 3, 'Three', 3, 25000, null);
create function pg_temp.prize(p_who text, p_id text, p_ok boolean) returns text language plpgsql as $$
begin return coalesce(app.door(pg_temp.c(p_who)::uuid, 'admin_do', 'card_prize_decide', jsonb_build_object('id', test.id(p_id), 'approve', p_ok)) ->> 'say', 'done'); exception when others then return sqlerrm; end $$;
select test.eq('a prize above the limit waits for a second Admin', pg_temp.prize('dan', 'mr-z1', true), 'Waiting for a second Admin.');
select app._lb_prize_tick();
select test.eq('and is not paid', pg_temp.bal('p1') || ':' || (select status from pb.leaderboard_prize where id = test.id('mr-z1')), '0:waiting');
select test.eq('the approvals page names it, the person and the balance before and after', (select x ->> 'kind' || ':' || (x ->> 'holder' = pg_temp.c('p1'))::text || ':' || (x #>> '{diff,0,old}') || ' ' || (x #>> '{diff,0,new}') || ':' || (x ->> 'summary' like 'Leaderboard prize of $799.00 for m***@example.test, place 1, March 2025. Check: 2 of%')::text
  from jsonb_array_elements(app.door(pg_temp.c('bob')::uuid, 'admin_read', 'card_approvals')) x where x ->> 'kind' = 'prize' and x ->> 'decided_at' is null), 'prize:true:$0.00 $799.00:true');
select test.eq('the list of prizes says that it waits', (select x ->> 'waiting' from jsonb_array_elements(app.door(pg_temp.c('bob')::uuid, 'admin_read', 'card_prizes') -> 'rows') x where x ->> 'id' = test.id('mr-z1')::text), 'true');
select test.eq('it cannot be asked twice, or declined on the side', pg_temp.prize('bob', 'mr-z1', true) || pg_temp.prize('bob', 'mr-z1', false), repeat('This prize already waits for a second Admin.', 2));
select test.ok('the one who asked cannot approve it', pg_temp.decide('dan', 'prize') like 'A second Admin has to decide%');
select test.eq('a refusal leaves the prize to decide again', pg_temp.decide('bob', 'prize', false), 'false');
select pg_temp.prize('dan', 'mr-z1', true);
select test.eq('a second Admin approves', pg_temp.decide('bob', 'prize'), 'true');
select app._lb_prize_tick();
select test.eq('then it is paid, once, and the issuer hears it', pg_temp.bal('p1') || ':' || pg_temp.sent('p1'), '79900:79900');
select test.eq('one within the limit needs one Admin', pg_temp.prize('dan', 'mr-z2', true), 'done');
select test.eq('the next one is added to it, so it waits', pg_temp.prize('dan', 'mr-z3', true), 'Waiting for a second Admin.');
select test.eq('and a correction by the same Admin is added too', pg_temp.adjust('dan', 'b', '5'), 'Waiting for a second Admin.');
select pg_temp.decide('bob', 'adjust', false), pg_temp.decide('bob', 'prize', false);
select test.eq('declining needs one Admin', pg_temp.prize('dan', 'mr-z3', false), 'done');

-- ---------------------------------------------------------------- 3. every dollar we move is one command at the issuer
-- a new kind of entry on a card balance has to be put on one of these two lists, and then into the flow below
select test.eq('every kind of entry on a card balance is sorted', (select string_agg(distinct x.kind, ' ') from pb.money_txn x join pb.money_entry e on e.txn_id = x.id join pb.money_account m on m.id = e.account_id and m.kind = 'holder' where coalesce(x.ref_type, '') <> 'test' and x.kind <> all (array[
  'card_hold', 'card_release', 'card_settle', 'card_refund', 'chargeback_won', 'chargeback_reversed', 'issuer_fee', 'issuer_adjust',   -- the issuer did it and told us
  'topup', 'tier_bought', 'referral_paid', 'leaderboard_prize', 'points_credit', 'points_credit_undo', 'concierge_paid', 'concierge_refund', 'physical_card', 'physical_card_refund', 'admin_adjust', 'balance_set_aside', 'issuer_fee_back'])), null);  -- we did it
select pg_temp.holder('m');
select test.eq('a PIN', app.ch_do(pg_temp.c('m_s')::uuid, 'pin_set', '{"new_pin": "482916"}') ->> 'ok', 'true');
select app.fund_address_put(pg_temp.c('m')::uuid, 'usdt-trc20', 'MRADDRESS' || repeat('0', 24), 'fake');
create function pg_temp.dep(p_hash text, p jsonb) returns text language sql as $$ select app.fund_deposit_seen(jsonb_build_object('asset', 'usdt-trc20', 'address', 'MRADDRESS' || repeat('0', 24), 'tx_hash', p_hash, 'amount', '900', 'confirmations', 40, 'live_rate', '1', 'provider', 'fake') || p) ->> 'status' $$;
create function pg_temp.same(p text) returns text language plpgsql as $$ begin return case when pg_temp.bal('m') = pg_temp.sent('m') then 'same' else p || ': balance ' || pg_temp.bal('m') || ', issuer ' || pg_temp.sent('m') end; end $$;
select test.eq('a top-up', pg_temp.dep('mrdeposit001', '{"screening": "clear"}') || ':' || pg_temp.same('top-up'), 'credited:same');
select app.ch_do(pg_temp.c('m_s')::uuid, 'tier_buy', '{"tier": "truffle", "pin": "482916"}');
select test.eq('a tier', (select tier from pb.cardholder where id = pg_temp.c('m')::uuid) || ':' || pg_temp.same('tier'), 'truffle:same');
update pb.cardholder set tier_paid_until = now() + interval '5 days' where id = pg_temp.c('m')::uuid;
select app.ch_do(pg_temp.c('m_s')::uuid, 'tier_renew', '{"pin": "482916"}');
select test.eq('its next year', pg_temp.same('renewal'), 'same');
select pg_temp.put('fee', (select value::text from pb.setting where key = 'card_physical_first_usd'));
update pb.setting set value = '15' where key = 'card_physical_first_usd';
select pg_temp.put('card', app.ch_do(pg_temp.c('m_s')::uuid, 'physical_order', '{"country": "CA", "address": "v1.aaaa.bbbb.cccc", "pin": "482916"}') ->> 'card');
update pb.setting set value = pg_temp.c('fee')::jsonb where key = 'card_physical_first_usd';
select test.eq('a physical card', (select fee_cents from pb.card_shipment where card_id = pg_temp.c('card')::uuid) || ':' || pg_temp.same('physical card'), '1500:same');
select app.door(pg_temp.c('ann')::uuid, 'admin_do', 'card_shipment_set', jsonb_build_object('id', (select id from pb.card_shipment where card_id = pg_temp.c('card')::uuid), 'status', 'cancelled'));
select test.eq('and its refund', (select count(*) from pb.money_txn where cardholder_id = pg_temp.c('m')::uuid and kind = 'physical_card_refund') || ':' || pg_temp.same('physical card refund'), '1:same');
insert into pb.business (id, slug, name) values (test.id('mr-b'), 'mr-shop', 'Mr Shop');
insert into pb.offer (id, business_id, title, summary) values (test.id('mr-o'), test.id('mr-b'), 'Test offer', 'A summary of the offer for the test');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, token, network, amount, pay_amount, address, quoted_at, expires_at)
  values (test.id('mr-r'), pg_temp.c('m')::uuid, test.id('mr-o'), test.id('mr-b'), 'quoted', 'USDT', 'trc20', 50, 50, 'MRTESTADDR0001', now(), now() + interval '1 day');
select test.throws('points below zero are refused', format($$select app.ch_do(%L, 'concierge_pay', %L)$$, pg_temp.c('m_s'), jsonb_build_object('id', test.id('mr-r'), 'points', -5, 'pin', '482916')), 'zero or more');
select test.throws('and cannot be stored', $$update pb.concierge_request set paid_points = -5 where id = test.id('mr-r')$$, 'paid_points');
select app.ch_do(pg_temp.c('m_s')::uuid, 'concierge_pay', jsonb_build_object('id', test.id('mr-r'), 'pin', '482916'));
select test.eq('a concierge order', (select status from pb.concierge_request where id = test.id('mr-r')) || ':' || pg_temp.same('concierge'), 'paid:same');
select app._cg_refund_apply(test.id('staff:MrAnn'), test.id('mr-r'));
select test.eq('and its refund', (select status from pb.concierge_request where id = test.id('mr-r')) || ':' || pg_temp.same('concierge refund'), 'cancelled:same');
select app.issuer_event_put('fake', jsonb_build_object('eventId', 'mr_fee_1', 'type', 'fee.charged', 'at', now(), 'cardholderId', 'mr_ref_m', 'amount', 75, 'kind', 'fx'));
select app.issuer_events_process(50);
-- the issuer took 75 there by itself; our command gives it back
select test.eq('an issuer fee that we pay back', (select args ->> 'cents' from pb.issuer_cmd where cardholder_id = pg_temp.c('m')::uuid and key = 'credit:feeback:mr_fee_1') || ':' || (pg_temp.sent('m') - pg_temp.bal('m')), '75:75');

-- ---------------------------------------------------------------- 4. the issuer's answer about a deposit
create function pg_temp.answer() returns text language plpgsql as $$ begin return (select issuer_screening from pb.fund_deposit where tx_hash = 'mrdeposit002'); end $$;
create function pg_temp.waits(p_hash text) returns text language plpgsql as $$
declare v text;
begin
  update pb.fund_deposit set checked_at = clock_timestamp() where status = 'confirming'; update pb.fund_deposit set checked_at = null where tx_hash = p_hash;
  select coalesce(x ->> 'issuerScreening', 'none') into v from jsonb_array_elements(app.fund_waiting() -> 'again') x where x ->> 'tx_hash' = p_hash;
  return coalesce(v, 'not waiting');
end $$;
select test.eq('a deposit waits for our own check', pg_temp.dep('mrdeposit002', '{"screening": "pending", "issuer_screening": "clear"}'), 'confirming');
select test.eq('and carries what the issuer said', pg_temp.waits('mrdeposit002'), 'clear');
select test.eq('a later look without an answer changes nothing', pg_temp.dep('mrdeposit002', '{"screening": "pending"}') || ':' || pg_temp.waits('mrdeposit002'), 'confirming:clear');
select test.eq('a worse answer replaces it', pg_temp.dep('mrdeposit002', '{"screening": "review", "issuer_screening": "review"}') || ':' || pg_temp.answer(), 'held:review');
select test.eq('a better one does not', pg_temp.dep('mrdeposit002', '{"screening": "clear", "issuer_screening": "clear"}') || ':' || pg_temp.answer(), 'held:review');
select test.eq('an issuer that says nothing stays a deposit with no answer', pg_temp.dep('mrdeposit003', '{"screening": "pending"}') || ':' || pg_temp.waits('mrdeposit003'), 'confirming:none');
