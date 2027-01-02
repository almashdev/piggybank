-- Access and approvals (migration 0069, REQ-076).
select test.suite('access');
update pb.setting set value = '"fake"' where key in ('issuer_mode', 'payments_mode');
update pb.setting set value = 'true' where key in ('concierge_on', 'telegram_login_on', 'account_password_on', 'referrals_on', 'reviews_on');
update pb.setting set value = '"PiggyTestBot"' where key = 'telegram_bot';
create temp table t_ax (k text primary key, v text);
create function pg_temp.c(p text) returns text language sql as $$ select v from t_ax where k = p $$;
create function pg_temp.put(p text, v text) returns void language sql as $$ insert into t_ax values (p, v) on conflict (k) do update set v = excluded.v $$;
select pg_temp.put('ann', test.mk_staff('AxAnn', 'admin')::text), pg_temp.put('bob', test.mk_staff('AxBob', 'admin')::text), pg_temp.put('sue', test.mk_staff('AxSue', 'super_admin')::text), pg_temp.put('sam', test.mk_staff('AxSam', 'support')::text);
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language sql as $$ select app.door(pg_temp.c(p_who)::uuid, p_call, p_name, p) $$;
create function pg_temp.open_new() returns jsonb language sql as $$ select x from jsonb_array_elements(pg_temp.d('bob', 'admin_read', 'card_approvals')) x where x ->> 'decided_at' is null order by x ->> 'at' desc limit 1 $$;
-- a cardholder with an open session; p_old makes the sign-in an old one
create function pg_temp.holder(p_key text, p_old boolean default false) returns void language plpgsql as $$
declare h uuid := gen_random_uuid(); s uuid := gen_random_uuid();
begin
  insert into pb.cardholder (id, email, terms_accepted, last_sign_in_at) values (h, 'ax-' || p_key || '@example.test', app._setting_text('terms_version', '1'), now());
  insert into pb.cardholder_session (id, cardholder_id, created_at, expires_at) values (s, h, case when p_old then now() - interval '2 hours' else now() end, now() + interval '1 day');
  perform pg_temp.put(p_key, h::text); perform pg_temp.put(p_key || '_s', s::text);
end $$;
create function pg_temp.pin(p_key text) returns void language sql as $$ update pb.cardholder set pin_hash = crypt('482916', gen_salt('bf', 4)), pin_fails = 0, pin_locked_until = null where id = pg_temp.c(p_key)::uuid $$;

-- ---------------------------------------------------------------- settings
select test.eq('every stored setting passes its own rule', (select string_agg(s.key, ' ') from pb.setting s where app._setting_check(s, s.value) is distinct from s.value), null::text);
select test.eq('every number setting has a range', (select string_agg(key, ' ') from pb.setting where kind = 'number' and (lo is null or hi is null)), null::text);
select test.throws('a number under the range is refused', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "licence_day", "value": 0}')$$, 'from 1 to 28');
select test.throws('a number above the range is refused', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "digest_morning_hour", "value": 24}')$$, 'from 4 to 11');
select test.throws('a whole number setting refuses 1.5', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "licence_day", "value": 1.5}')$$, 'whole number');
select test.throws('a choice setting refuses another word', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "issuer_mode", "value": "sandbox"}')$$, 'choose one of off, fake, live');
select test.throws('a format setting says the form', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "support_email", "value": "not an address"}')$$, 'An email address, or empty');
select test.throws('a time zone must exist', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "social_tz", "value": "Mars/Base"}')$$, 'time zone');
select test.throws('a posting time must be a time', $$select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "social_times", "value": "{\"x\": \"25:00\"}"}')$$, 'time like');
select pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "social_times", "value": "{\"x\": \"12:45\"}"}');
select test.eq('posting times typed as text are stored as a list', (select value ->> 'x' from pb.setting where key = 'social_times'), '12:45');
select test.ok('the settings page gets the limits', (select x ->> 'min' = '1' and x ->> 'max' = '28' and x ->> 'whole' = 'true' from jsonb_array_elements(pg_temp.d('ann', 'admin_read', 'settings')) x where x ->> 'key' = 'licence_day'));
select test.eq('a money setting waits for a second Admin', pg_temp.d('ann', 'admin_do', 'setting_set', '{"key": "card_two_person_usd", "value": 300}') ->> 'waiting', 'true');
select test.eq('and has not changed yet', (select value from pb.setting where key = 'card_two_person_usd'), '250'::jsonb);
select test.throws('one open request for each setting', $$select pg_temp.d('bob', 'admin_do', 'setting_set', '{"key": "card_two_person_usd", "value": 9000}')$$, 'already waits');
select pg_temp.put('appr', pg_temp.open_new()::text);
select test.ok('the approver sees the old and the new value', pg_temp.c('appr')::jsonb -> 'diff' -> 0 @> '{"old": "250", "new": "300"}');
select test.throws('the Admin who asked cannot approve it', format($$select pg_temp.d('ann', 'admin_do', 'card_approval_decide', '{"id": "%s", "approve": true}')$$, pg_temp.c('appr')::jsonb ->> 'id'), 'second Admin');
select pg_temp.d('bob', 'admin_do', 'card_approval_decide', jsonb_build_object('id', pg_temp.c('appr')::jsonb ->> 'id', 'approve', true));
select test.eq('a second Admin applies it', (select value from pb.setting where key = 'card_two_person_usd'), '300'::jsonb);
update pb.setting set value = '250' where key = 'card_two_person_usd';

-- ---------------------------------------------------------------- balance corrections
select pg_temp.holder('kim'), pg_temp.holder('lee');
select test.eq('a small correction is saved at once', pg_temp.d('ann', 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.c('kim'), 'usd', '200', 'memo', 'Goodwill credit')) ->> 'say', 'Saved.');
select test.ok('and every Admin is told', exists (select 1 from pb.alert where code = 'balance_corrected' and admin_only and url like '%' || pg_temp.c('kim')));
select test.eq('a second one on the same person that passes the limit together waits', pg_temp.d('bob', 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.c('kim'), 'usd', '100', 'memo', 'Goodwill again')) ->> 'waiting', 'true');
select test.eq('so does one by the same Admin on another person', pg_temp.d('ann', 'admin_do', 'card_adjust', jsonb_build_object('holder', pg_temp.c('lee'), 'usd', '-100', 'memo', 'Taken back')) ->> 'waiting', 'true');
select test.ok('the approver sees the balance before and after', pg_temp.d('bob', 'admin_read', 'card_approvals') @> '[{"kind": "adjust", "diff": [{"label": "Balance", "old": "$200.00", "new": "$300.00"}]}]');
update pb.card_approval set decided_at = now(), approved = false, decided_by = requested_by where decided_at is null;
select test.throws('less than a cent is not a correction', format($$select pg_temp.d('ann', 'admin_do', 'card_adjust', '{"holder": "%s", "usd": "0.001", "memo": "nothing"}')$$, pg_temp.c('kim')), 'Enter the correction');

-- ---------------------------------------------------------------- held deposits
insert into pb.fund_deposit (id, cardholder_id, asset_id, tx_hash, amount, screening, status, live_rate) select test.id('ax-dep'), pg_temp.c('lee')::uuid, (select id from pb.funding_asset order by id limit 1), 'ax-dep-tx-0001', 100, 'review', 'held', 1.0;
select test.throws('a rate far from the market is refused', format($$select pg_temp.d('ann', 'admin_do', 'card_deposit_release', '{"id": "%s", "rate": "5"}')$$, test.id('ax-dep')), 'within 2 percent');
select test.eq('a release waits for a second Admin', pg_temp.d('ann', 'admin_do', 'card_deposit_release', jsonb_build_object('id', test.id('ax-dep'), 'rate', '1.01')) ->> 'waiting', 'true');
select test.ok('the request names the rate, the market rate and the value', (select summary like '%at rate 1.01 (market 1), worth $101.00%' from pb.card_approval where kind = 'deposit_release' and decided_at is null));
select test.throws('one open request for each deposit', format($$select pg_temp.d('bob', 'admin_do', 'card_deposit_release', '{"id": "%s"}')$$, test.id('ax-dep')), 'already waits');
select test.ok('the cardholder page shows that it waits', pg_temp.d('ann', 'staff_read', 'card_holder', jsonb_build_object('id', pg_temp.c('lee'))) -> 'deposits' -> 0 ->> 'waiting' = 'true');

-- ---------------------------------------------------------------- tier rules
select test.throws('a tier value out of range is refused', $$select pg_temp.d('ann', 'admin_do', 'card_tier_save', '{"key": "piglet", "points_per_usd": "50"}')$$, 'from 0 to 20');
select test.throws('a payment limit above the day limit is refused', $$select pg_temp.d('ann', 'admin_do', 'card_tier_save', '{"key": "piglet", "limit_tx_usd": "999999"}')$$, 'above the day limit');
select test.throws('a past date is refused', $$select pg_temp.d('ann', 'admin_do', 'card_tier_save', '{"key": "piglet", "points_per_usd": "2", "effective_from": "2020-01-01"}')$$, 'never in the past');
select test.throws('nothing changed is said plainly', $$select pg_temp.d('ann', 'admin_do', 'card_tier_save', '{"key": "piglet", "effective_from": ""}')$$, 'Nothing is different');
select pg_temp.d('ann', 'admin_do', 'card_tier_save', '{"key": "truffle", "price_usd": "", "effective_from": ""}');
select test.eq('the approver sees the old price and none', pg_temp.open_new() -> 'diff' -> 0 ->> 'new', 'none');
select pg_temp.d('bob', 'admin_do', 'card_approval_decide', jsonb_build_object('id', pg_temp.open_new() ->> 'id', 'approve', true));
select test.ok('an empty price takes the tier off sale', (select paid_price_cents is null from pb.card_tier where key = 'truffle' order by version desc limit 1));
delete from pb.card_tier t where key = 'truffle' and version = (select max(version) from pb.card_tier where key = 'truffle');

-- ---------------------------------------------------------------- to-dos
select app._todo('Books do not balance', '/admin/ledger', 'ledger', 'ax:led');
select test.eq('support does not see an Admin to-do', (select count(*) from jsonb_array_elements(pg_temp.d('sam', 'staff_read', 'todos')) x where x ->> 'url' like '/admin%'), 0::bigint);
select test.ok('an Admin does', pg_temp.d('ann', 'staff_read', 'todos') @> '[{"title": "Books do not balance"}]');
select test.throws('support cannot tick it off', format($$select pg_temp.d('sam', 'staff_do', 'todo_done', '{"id": "%s"}')$$, (select id from pb.todo where dedupe = 'ax:led')), 'for administrators');
select test.throws('an approval to-do closes with the decision, not by hand', format($$select pg_temp.d('ann', 'staff_do', 'todo_done', '{"id": "%s"}')$$, (select t.id from pb.todo t join pb.card_approval a on t.dedupe = 'appr:' || a.id where a.decided_at is null limit 1)), 'second Admin');
select test.ok('and the list says why, to the Admin who can decide it', exists (select 1 from jsonb_array_elements(pg_temp.d('bob', 'staff_read', 'todos')) x where x ->> 'held' like 'Closes when%'));

-- ---------------------------------------------------------------- closing and reopening
select test.throws('an account with money cannot close', format($$select pg_temp.d('ann', 'admin_do', 'cardholder_close', '{"id": "%s", "confirm": "close"}')$$, pg_temp.c('kim')), 'a balance of \$200.00');
select test.throws('nor one with a held deposit', format($$select pg_temp.d('ann', 'admin_do', 'cardholder_close', '{"id": "%s"}')$$, pg_temp.c('lee')), 'top-up not finished');
select pg_temp.holder('mia');
insert into pb.card (id, cardholder_id, kind, design, colour, nickname, status, issuer_card_id) values (test.id('ax-card'), pg_temp.c('mia')::uuid, 'virtual', 'piglet', 'pink', 'Mine', 'active', 'fake_ax_1');
select test.throws('the word has to be typed', format($$select pg_temp.d('ann', 'admin_do', 'cardholder_close', '{"id": "%s", "confirm": "yes"}')$$, pg_temp.c('mia')), 'Type close');
select test.ok('an empty account closes', pg_temp.d('ann', 'admin_do', 'cardholder_close', jsonb_build_object('id', pg_temp.c('mia'), 'confirm', 'close')) ->> 'say' like 'Closed.%');
select test.ok('its card is ended here and at the issuer', (select status from pb.card where id = test.id('ax-card')) = 'terminated' and exists (select 1 from pb.issuer_cmd where op = 'terminate' and card_id = test.id('ax-card')));
select test.eq('its session is over', app.ch_session(pg_temp.c('mia_s')::uuid), null);
select test.throws('support cannot open it again', format($$select pg_temp.d('sam', 'admin_do', 'cardholder_reopen', '{"id": "%s"}')$$, pg_temp.c('mia')), 'administrators');
select pg_temp.d('ann', 'admin_do', 'cardholder_reopen', jsonb_build_object('id', pg_temp.c('mia')));
select test.eq('an Admin can', (select status from pb.cardholder where id = pg_temp.c('mia')::uuid), 'active');

-- ---------------------------------------------------------------- promo codes, redirects, partner admins, the team
select pg_temp.d('ann', 'admin_do', 'promo_save', '{"code": "AXDAY", "pct": 10, "expires_at": "2099-06-30"}');
select test.eq('a code works to the end of its last day in Toronto', (select expires_at at time zone 'America/Toronto' from pb.promo_code where code = 'AXDAY'), '2099-06-30 23:59:59'::timestamp);
select pg_temp.d('ann', 'admin_do', 'redirect_set', '{"from": "/ax-a", "to": "/ax-b"}'), pg_temp.d('ann', 'admin_do', 'redirect_set', '{"from": "/ax-b", "to": "/ax-c"}');
select test.throws('a loop of redirects is refused', $$select pg_temp.d('ann', 'admin_do', 'redirect_set', '{"from": "/ax-c", "to": "/ax-a?x=1"}')$$, 'itself');
insert into pb.business (id, slug, name, allowed_origins) values (test.id('ax-b'), 'ax-co', 'Ax Co', '{https://ax.example.test}');
select pg_temp.d('ann', 'admin_do', 'business_member_add', jsonb_build_object('business_id', test.id('ax-b'), 'email', 'ax-owner@example.test'));
select test.throws('removing a mistyped address makes no account', format($$select pg_temp.d('ann', 'admin_do', 'business_member_add', '{"business_id": "%s", "email": "ax-typo@example.test", "remove": true}')$$, test.id('ax-b')), 'not an admin');
select test.eq('no account was made', (select count(*) from pb.cardholder where email = 'ax-typo@example.test'), 0::bigint);
select pg_temp.d('ann', 'admin_do', 'business_member_add', jsonb_build_object('business_id', test.id('ax-b'), 'remove', true, 'member', (select id from pb.cardholder where email = 'ax-owner@example.test')));
select test.eq('an admin of the business can be removed', (select count(*) from pb.business_member where business_id = test.id('ax-b')), 0::bigint);
select pg_temp.d('ann', 'admin_do', 'business_save', jsonb_build_object('id', test.id('ax-b'), 'status', 'paused'));
select test.ok('pausing a business keeps its allowed addresses', (select status = 'paused' and allowed_origins = '{https://ax.example.test}' from pb.business where id = test.id('ax-b')));
update pb.business set status = 'active' where id = test.id('ax-b');
select pg_temp.d('sue', 'super_do', 'staff_flags_set', jsonb_build_object('id', test.id('staff:AxSam'), 'social_approver', true));
select test.ok('the team list shows the social approver and how the person is engaged', pg_temp.d('sue', 'super_read', 'staff') @> jsonb_build_array(jsonb_build_object('name', 'AxSam', 'social_approver', true, 'compliance', false, 'engagement', (select engagement from pb.staff where id = test.id('staff:AxSam')))));
select test.throws('an Admin cannot set it', format($$select pg_temp.d('ann', 'super_do', 'staff_flags_set', '{"id": "%s", "compliance": true}')$$, test.id('staff:AxSam')), '');
select pg_temp.put('va', pg_temp.d('bob', 'admin_do', 'view_as_start', jsonb_build_object('id', pg_temp.c('mia'))) ->> 'sid');
update pb.staff set status = 'suspended' where id = test.id('staff:AxBob');
select test.ok('suspending an Admin ends the view as at once', (select revoked_at is not null from pb.cardholder_session where id = pg_temp.c('va')::uuid));
update pb.staff set status = 'active' where id = test.id('staff:AxBob');

-- ---------------------------------------------------------------- the team's second step
insert into pb.session (id, staff_id, aal, expires_at) select test.id('ax-aal1-' || i), test.id('staff:AxSam'), 'aal1', now() + interval '1 hour' from generate_series(1, 4) i;
do $$ begin for i in 1..3 loop for n in 1..3 loop perform app.totp_fail(test.id('ax-aal1-' || i)); end loop; end loop; end $$;
select test.ok('nine wrong codes over three sign-ins do not lock yet', (select second_locked_until is null from pb.staff where id = test.id('staff:AxSam')));
select app.totp_fail(test.id('ax-aal1-4'));
select test.ok('the tenth locks the second step, whichever sign-in it came from', (select second_locked_until > now() + interval '14 minutes' from pb.staff where id = test.id('staff:AxSam')));
select test.eq('every half finished sign-in of that person ends', (select count(*) from pb.session where staff_id = test.id('staff:AxSam') and aal = 'aal1' and revoked_at is null), 0::bigint);
select test.ok('and the Admins are told', exists (select 1 from pb.todo where dedupe like 'totplock:%'));
insert into pb.session (id, staff_id, aal, expires_at) values (test.id('ax-aal1-9'), test.id('staff:AxSam'), 'aal1', now() + interval '1 hour');
update pb.staff set totp_secret_enc = 'x' where id = test.id('staff:AxSam');
select test.eq('a right code is refused while it is locked', app.totp_pass(test.id('ax-aal1-9'), 999999999) ->> 'error', 'locked');

-- ---------------------------------------------------------------- concierge money
insert into pb.offer (id, business_id, title, summary) values (test.id('ax-o'), test.id('ax-b'), 'Ax offer', 'An offer used by the access tests.');
create function pg_temp.quote(p_key text, p_who text, p_amount numeric, p_token text default 'USDT') returns void language sql as $$
  insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, price, token, network, address, pay_amount, quoted_at, expires_at)
  values (test.id(p_key), pg_temp.c(p_who)::uuid, test.id('ax-o'), test.id('ax-b'), 'quoted', p_amount, p_amount, p_token, 'axnet', 'AX-ADDRESS-0001', p_amount + 0.0011, now(), now() + interval '1 hour') $$;
select pg_temp.quote('ax-q1', 'kim', 60), pg_temp.quote('ax-q2', 'kim', 0.01, 'BTC'), pg_temp.quote('ax-q3', 'kim', 20), pg_temp.quote('ax-q4', 'kim', 30);
select test.throws('a quote in another coin is not a dollar amount', format($$select app.ch_do(%L, 'concierge_pay', '{"id": "%s"}')$$, pg_temp.c('kim_s'), test.id('ax-q2')), 'cannot be paid from your dollar balance');
select test.ok('a balance payment works', app.ch_do(pg_temp.c('kim_s')::uuid, 'concierge_pay', jsonb_build_object('id', test.id('ax-q1'))) ->> 'say' like '%Paid $60.00%');
select test.ok('it has an invoice like any other order', (select paid = 60 and network = 'card balance' from pb.invoice where request_id = test.id('ax-q1')));
select app.pay_seen(test.id('ax-q1'), 'ax-late-tx-0001', 60.0011, 50, 60);
select test.ok('a transfer for an order already paid from the balance is kept', exists (select 1 from pb.payment where txid = 'ax-late-tx-0001' and status = 'confirmed'));
select test.ok('the team has a to-do and the customer a notice', exists (select 1 from pb.todo where dedupe = 'payextra:ax-late-tx-0001') and exists (select 1 from pb.holder_notice where dedupe = 'cgextra:ax-late-tx-0001' and body like '%already paid%'));
select app.pay_seen(test.id('ax-q3'), 'ax-seen-tx-0003', 20.0011, 0, 20);
select test.throws('an order with a payment on its way cannot be cancelled', format($$select app.cg_cancel(%L, %L)$$, pg_temp.c('kim_s'), test.id('ax-q3')), 'already been seen');
select test.throws('or paid a second time', format($$select app.ch_do(%L, 'concierge_pay', '{"id": "%s"}')$$, pg_temp.c('kim_s'), test.id('ax-q3')), 'already been seen');
select test.eq('an order with no payment can be cancelled', app.cg_cancel(pg_temp.c('kim_s')::uuid, test.id('ax-q4')), true);
select test.ok('its address is still watched', app.pay_routes() @> '[{"network": "axnet", "address": "AX-ADDRESS-0001"}]');
select test.eq('and a late transfer finds the closed order by its amount', app.pay_match('USDT', 'axnet', 'ax-late-tx-0004', 30.0011, 50, 30, now()) ->> 'request_id', test.id('ax-q4')::text);
select test.ok('the customer is told', exists (select 1 from pb.holder_notice where dedupe = 'cgextra:ax-late-tx-0004' and body like '%already closed%'));
update pb.concierge_request set quoted_at = now() - interval '40 days', status = 'expired', expires_at = now() - interval '39 days' where network = 'axnet';
select test.ok('after 30 days the address is let go', not app.pay_routes() @> '[{"network": "axnet"}]');
update pb.concierge_request set status = 'paid' where id = test.id('ax-q1');
-- a refund: Admins only, over the limit a second one, and it takes the invoice and the partner's share back
insert into pb.referral_partner (code, name, rate_pct, key_hash) values ('axpal', 'Ax Pal', 10, repeat('a', 63) || '6');
insert into pb.referral_commission (partner_id, request_id, base, rate_pct, amount, token, status) select id, test.id('ax-q1'), 60, 10, 6, 'USDT', 'owed' from pb.referral_partner where code = 'axpal'
  on conflict do nothing;
select app.ledger_sweep(500);
select test.throws('support cannot refund', format($$select pg_temp.d('sam', 'admin_do', 'card_concierge_refund', '{"id": "%s"}')$$, test.id('ax-q1')), 'administrators');
select test.eq('a refund that passes the limit with today''s corrections waits', pg_temp.d('ann', 'admin_do', 'card_concierge_refund', jsonb_build_object('id', test.id('ax-q1'))) ->> 'waiting', 'true');
select pg_temp.d('bob', 'admin_do', 'card_approval_decide', jsonb_build_object('id', (select id from pb.card_approval where kind = 'concierge_refund' and decided_at is null), 'approve', true));
select test.ok('approved, the money is back, the invoice is refunded and the commission void', app._bal(pg_temp.c('kim')::uuid) = 20000 and (select refunded_at is not null from pb.invoice where request_id = test.id('ax-q1')) and (select status = 'void' from pb.referral_commission where request_id = test.id('ax-q1')));
select app.ledger_sweep(500);
select test.eq('the books take both back to zero', (select sum(l.debit_cents - l.credit_cents) from app.journal_line l join app.journal j on j.id = l.journal_id where l.account_code in ('4010', '5100') and (j.source_key in (select p || v.id from pb.invoice v, unnest(array['inv:', 'invref:']) p where v.request_id = test.id('ax-q1')) or j.source_key in (select p || c.id from pb.referral_commission c, unnest(array['comm:', 'commvoid:']) p where c.request_id = test.id('ax-q1')))), 0::numeric);
-- reviews
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('ax-mia2'), pg_temp.c('mia')::uuid, now() + interval '1 day');
insert into pb.business_member (business_id, cardholder_id) values (test.id('ax-b'), pg_temp.c('mia')::uuid);
select pg_temp.quote('ax-q9', 'mia', 5);
update pb.concierge_request set status = 'paid', paid_at = now() where id = test.id('ax-q9');
select test.throws('a business admin cannot review the own business', format($$select app.ch_review_save(%L, %L, 5, 'Best service in the world.')$$, test.id('ax-mia2'), test.id('ax-q9')), 'you cannot review it');

-- ---------------------------------------------------------------- PINs and cards
select test.eq('weak PINs are refused, a random one is not', (select string_agg(p, ' ') from unnest(array['234567', '987654', '543210', '456789', '111111', '121212', '123123', '890123', '482916']) p where not app._weak_pin(p)), '482916');
select pg_temp.holder('nia');
select app.ch_do(pg_temp.c('nia_s')::uuid, 'card_new', '{"kind": "virtual"}');
update pb.card set status = 'terminated' where cardholder_id = pg_temp.c('nia')::uuid;
do $$ begin for i in 1..4 loop perform app.ch_do(pg_temp.c('nia_s')::uuid, 'card_new', '{"kind": "virtual"}'); update pb.card set status = 'terminated' where cardholder_id = pg_temp.c('nia')::uuid; end loop; end $$;
select test.throws('five new cards a day, ended ones count', format($$select app.ch_do(%L, 'card_new', '{"kind": "virtual"}')$$, pg_temp.c('nia_s')), '5 new cards a day');
insert into pb.card (id, cardholder_id, kind, design, colour, nickname, status, frozen_by) values (test.id('ax-frz'), pg_temp.c('nia')::uuid, 'virtual', 'piglet', 'pink', 'Frozen', 'frozen', 'admin');
select test.ok('a card frozen for a check can be ended as lost', app.ch_do(pg_temp.c('nia_s')::uuid, 'lost_gone', jsonb_build_object('card', test.id('ax-frz'))) ->> 'say' like '%new card has to wait%');
select test.eq('but brings no new card', (select count(*) from pb.card where replaces = test.id('ax-frz')), 0::bigint);

-- ---------------------------------------------------------------- proof before a sign-in setting changes
select pg_temp.holder('oli', true);
select test.throws('without a PIN or password an old sign-in is not enough', format($$select app.ch_password_set(%L, 'scrypt$1$1$1$YQ==$YQ==')$$, pg_temp.c('oli_s')), 'last 15 minutes');
select test.eq('the page can ask what is needed', app.ch_prove_need(pg_temp.c('oli_s')::uuid) ->> 'need', 'fresh');
select pg_temp.pin('oli');
select test.throws('with a PIN the password needs it', format($$select app.ch_password_set(%L, 'scrypt$1$1$1$YQ==$YQ==')$$, pg_temp.c('oli_s')), 'Enter your PIN');
select test.throws('so does the email', format($$select app.ch_email_change_start(%L, 'ax-new@example.test', repeat('a', 63) || '1')$$, pg_temp.c('oli_s')), 'Enter your PIN');
select test.throws('and connecting Telegram', format($$select app.ch_tg_link_start(%L, repeat('a', 63) || '2')$$, pg_temp.c('oli_s')), 'Enter your PIN');
select test.ok('a wrong PIN proves nothing', app.ch_prove(pg_temp.c('oli_s')::uuid, '{"pin": "000111"}') ->> 'error' like 'Wrong PIN%');
select test.ok('and is counted', (select pin_fails = 1 from pb.cardholder where id = pg_temp.c('oli')::uuid));
select test.eq('the right one does', app.ch_prove(pg_temp.c('oli_s')::uuid, '{"pin": "482916"}') ->> 'ok', 'true');
select test.ok('for one change', app.ch_password_set(pg_temp.c('oli_s')::uuid, 'scrypt$1$1$1$YQ==$YQ==') ->> 'email' like 'ax-oli%');
select test.throws('and only one', format($$select app.ch_password_remove(%L)$$, pg_temp.c('oli_s')), 'Enter your PIN');
-- the change of email waits, and the old address can stop it
select app.ch_prove(pg_temp.c('oli_s')::uuid, '{"pin": "482916"}');
select app.ch_email_change_start(pg_temp.c('oli_s')::uuid, 'ax-new@example.test', repeat('a', 63) || '1');
select test.eq('the link page shows a masked address before anything happens', app.ch_link_peek('email', repeat('a', 63) || '1') ->> 'who', 'a***@example.test');
select test.eq('confirming it starts the wait', app.ch_email_change_finish(repeat('a', 63) || '1', repeat('a', 63) || '3') ->> 'hours', '24');
select test.ok('money actions wait too', (select money_out_hold_until > now() + interval '23 hours' from pb.cardholder where id = pg_temp.c('oli')::uuid));
select test.eq('the old address stops it', app.ch_email_change_stop(repeat('a', 63) || '3') ->> 'ok', 'true');
update pb.cardholder_email_change set apply_at = now() where cardholder_id = pg_temp.c('oli')::uuid;
select app.ch_email_change_due();
select test.ok('the address stays and every session ended', (select email = 'ax-oli@example.test' from pb.cardholder where id = pg_temp.c('oli')::uuid) and app.ch_session(pg_temp.c('oli_s')::uuid) is null);
select pg_temp.holder('tgo');
update pb.cardholder set telegram_user_id = 660001, email = null where id = pg_temp.c('tgo')::uuid;
select test.throws('without an email Telegram stays connected', format($$select app.ch_tg_unlink(%L)$$, pg_temp.c('tgo_s')), 'Add an email address first');

-- ---------------------------------------------------------------- sign-in links
select test.eq('asking for a link makes no account', app.ch_login_start('ax-ghost@example.test', repeat('b', 63) || '1', 'axip1') ->> 'send', 'true');
select test.eq('no row yet', (select count(*) from pb.cardholder where email = 'ax-ghost@example.test'), 0::bigint);
select test.eq('looking at the link uses nothing', app.ch_link_peek('login', repeat('b', 63) || '1') ->> 'who', 'a***@example.test');
select test.ok('pressing the button makes the account', app.ch_login_finish(repeat('b', 63) || '1') is not null);
select test.eq('and the link is spent', app.ch_link_peek('login', repeat('b', 63) || '1'), null);
select pg_temp.holder('pam');
insert into pb.holder_signal (cardholder_id, kind, value_hash) values (pg_temp.c('pam')::uuid, 'device', repeat('c', 64));
do $$ begin for i in 1..30 loop perform app.ch_login_start('ax-pam@example.test', encode(digest('ax-pam' || i, 'sha256'), 'hex'), 'axip' || (10 + i)); end loop; end $$;
select test.throws('thirty links an hour for one address', $$select app.ch_login_start('ax-pam@example.test', repeat('b', 63) || '2', 'axip50')$$, 'Too many tries');
select test.eq('the owner''s own browser is never blocked by a stranger', app.ch_login_start('ax-pam@example.test', repeat('b', 63) || '3', 'axip51', 'web', repeat('c', 64)) ->> 'send', 'true');
update pb.setting set value = '0' where key = 'signin_links_old_app_per_hour';
select test.eq('an old app version has its own small limit', app.ch_login_start('ax-q1@example.test', repeat('b', 63) || '4', 'axip32', 'app_old') ->> 'error', 'busy_old');
select test.eq('the new app and the website keep working', app.ch_login_start('ax-q2@example.test', repeat('b', 63) || '5', 'axip33', 'app') ->> 'send', 'true');
update pb.setting set value = '60' where key = 'signin_links_old_app_per_hour';
delete from app.rate_limit_hits where key like 'chlogin-all%';
update pb.setting set value = '1' where key = 'signin_links_per_hour';
select app.ch_login_start('ax-q3@example.test', repeat('b', 63) || '6', 'axip34');
select test.eq('the hourly limit for everybody holds', app.ch_login_start('ax-q4@example.test', repeat('b', 63) || '7', 'axip35') ->> 'error', 'busy');
select test.ok('and raises one alert', (select count(*) = 1 from pb.alert where code = 'signin_links_busy'));
update pb.setting set value = '2000' where key = 'signin_links_per_hour';

-- ---------------------------------------------------------------- a new device
select pg_temp.holder('rex');
select app.ch_session_seen(pg_temp.c('rex_s')::uuid, repeat('d', 64), 'Safari on iPhone', 'Canada');
select test.eq('the first sign-in of an account is no alert', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.c('rex')::uuid), 0::bigint);
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('ax-rex2'), pg_temp.c('rex')::uuid, now() + interval '1 day'), (test.id('ax-rex3'), pg_temp.c('rex')::uuid, now() + interval '1 day');
update pb.cardholder set telegram_user_id = 660002 where id = pg_temp.c('rex')::uuid;
select app.ch_session_seen(test.id('ax-rex2'), repeat('d', 64), 'Safari on iPhone', 'Canada');
select test.eq('a known browser is no alert', (select count(*) from pb.holder_notice where cardholder_id = pg_temp.c('rex')::uuid), 0::bigint);
select app.ch_session_seen(test.id('ax-rex3'), repeat('e', 64), 'Firefox on Windows', 'Peru');
select test.ok('a new one is, with its name and place', exists (select 1 from pb.holder_notice where dedupe = 'websess:' || test.id('ax-rex3') and body like '%Firefox on Windows, Peru%'));
select test.ok('by email too', exists (select 1 from pb.card_mail where dedupe = 'websess:' || test.id('ax-rex3')));
select test.ok('the list names each browser and marks this one', (select x @> '[{"device": "Firefox on Windows", "current": false}]' and x -> 0 ->> 'current' = 'true' from (select app.ch_get(pg_temp.c('rex_s')::uuid, 'sessions_list') x) q));
select app.ch_do(pg_temp.c('rex_s')::uuid, 'session_end', jsonb_build_object('id', test.id('ax-rex2')));
select test.ok('one browser can be signed out alone', app.ch_session(test.id('ax-rex2')) is null and app.ch_session(test.id('ax-rex3')) is not null);
select app.ch_do(pg_temp.c('rex_s')::uuid, 'session_end', jsonb_build_object('id', pg_temp.c('kim_s')));
select test.ok('never somebody else''s', app.ch_session(pg_temp.c('kim_s')::uuid) is not null);
select test.ok('Not me in the bot signs every browser out', app.bot_callback(660002, (select nonce from pb.bot_nonce where tg_user = 660002 and op = 'session_not_me' limit 1)) ->> 'ok' = 'true' and app.ch_session(test.id('ax-rex3')) is null and app.ch_session(pg_temp.c('rex_s')::uuid) is null);

-- ---------------------------------------------------------------- a forgotten PIN
select pg_temp.holder('sol'), pg_temp.pin('sol');
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('ax-sol2'), pg_temp.c('sol')::uuid, now() + interval '1 day');
select app.ch_do(pg_temp.c('sol_s')::uuid, 'pin_reset_start', jsonb_build_object('token_hash', repeat('f', 64)));
select test.throws('the new PIN cannot be weak', format($$select app.ch_do(%L, 'pin_reset_finish', jsonb_build_object('token_hash', repeat('f', 64), 'new_pin', '234567'))$$, pg_temp.c('sol_s')), 'in a row');
select test.eq('another person cannot use the link', app.ch_do(pg_temp.c('kim_s')::uuid, 'pin_reset_finish', jsonb_build_object('token_hash', repeat('f', 64), 'new_pin', '739104')) ->> 'ok', 'false');
select test.eq('the link sets a new PIN', app.ch_do(pg_temp.c('sol_s')::uuid, 'pin_reset_finish', jsonb_build_object('token_hash', repeat('f', 64), 'new_pin', '739104')) ->> 'ok', 'true');
select test.ok('money waits 24 hours, other browsers are out, the person is told', (select money_out_hold_until > now() + interval '23 hours' and crypt('739104', pin_hash) = pin_hash from pb.cardholder where id = pg_temp.c('sol')::uuid)
  and app.ch_session(test.id('ax-sol2')) is null and app.ch_session(pg_temp.c('sol_s')::uuid) is not null and exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.c('sol')::uuid and body like '%PIN was reset%'));
select pg_temp.put('sol_codes', app.ch_do(pg_temp.c('sol_s')::uuid, 'recovery_new', '{"pin": "739104"}') ->> 'codes');
select test.ok('a recovery code is 80 random bits', pg_temp.c('sol_codes')::jsonb ->> 0 ~ '^[0-9a-f]{5}(-[0-9a-f]{5}){3}$');
select test.eq('a recovery code resets the PIN too', app.ch_do(pg_temp.c('sol_s')::uuid, 'pin_reset_finish', jsonb_build_object('recovery_hash', encode(digest(pg_temp.c('sol_codes')::jsonb ->> 1, 'sha256'), 'hex'), 'new_pin', '640273')) ->> 'ok', 'true');

-- ---------------------------------------------------------------- Telegram: the number to match, and joining an empty account
select pg_temp.holder('tia');
update pb.cardholder set telegram_user_id = 660003 where id = pg_temp.c('tia')::uuid;
select app.ch_tg_login_start(repeat('1', 63) || 'a', repeat('1', 63) || 'b', '314159', 'axtg1', 'Chrome on Android', 'Kenya');
select app.tg_account_start(repeat('1', 63) || 'a', 660003);
select test.ok('the bot names the browser and the place', exists (select 1 from pb.tg_message where chat_id = 660003 and body like '%Chrome on Android%Kenya%' and body not like '%314159%'));
select app.bot_callback(660003, (select nonce from pb.bot_nonce where tg_user = 660003 and op = 'login_approve' and payload ->> 'n' <> '314159' limit 1));
select test.eq('a wrong number signs nobody in', app.ch_tg_login_finish(repeat('1', 63) || 'b'), null);
select app.bot_callback(660003, (select nonce from pb.bot_nonce where tg_user = 660003 and op = 'login_approve' and payload ->> 'n' = '314159'));
select test.eq('and the right one after it is too late', app.ch_tg_login_finish(repeat('1', 63) || 'b'), null);
select app.ch_tg_login_start(repeat('1', 63) || 'c', repeat('1', 63) || 'd', '271828', 'axtg1');
select app.tg_account_start(repeat('1', 63) || 'c', 660003);
select app.bot_callback(660003, (select nonce from pb.bot_nonce where tg_user = 660003 and op = 'login_approve' and payload ->> 'n' = '271828'));
select test.ok('the right number signs in', app.ch_tg_login_finish(repeat('1', 63) || 'd') is not null);
-- the chat has its own, empty account
select pg_temp.holder('una'), pg_temp.holder('bot1');
update pb.cardholder set telegram_user_id = 660004, email = null where id = pg_temp.c('bot1')::uuid;
insert into pb.card (cardholder_id, kind, design, colour, nickname) values (pg_temp.c('bot1')::uuid, 'virtual', 'piglet', 'pink', 'Unused');
select app.ch_tg_link_start(pg_temp.c('una_s')::uuid, repeat('1', 63) || 'e');
select test.eq('the bot asks before it joins', app.tg_account_start(repeat('1', 63) || 'e', 660004) ->> 'say', 'merge');
select test.ok('nothing moved yet', (select telegram_user_id is null from pb.cardholder where id = pg_temp.c('una')::uuid));
select app.bot_callback(660004, (select nonce from pb.bot_nonce where tg_user = 660004 and op = 'tg_merge'));
select test.ok('one tap joins them and closes the empty account', (select telegram_user_id = 660004 from pb.cardholder where id = pg_temp.c('una')::uuid) and (select status = 'closed' from pb.cardholder where id = pg_temp.c('bot1')::uuid)
  and not exists (select 1 from pb.card where cardholder_id = pg_temp.c('bot1')::uuid and status <> 'terminated'));
select test.throws('a joined account has nothing to sign in with, so it stays closed', format($$select pg_temp.d('ann', 'admin_do', 'cardholder_reopen', '{"id": "%s"}')$$, pg_temp.c('bot1')), 'joined to another');
select pg_temp.holder('vic'), pg_temp.holder('bot2');
update pb.cardholder set telegram_user_id = 660005, email = null where id = pg_temp.c('bot2')::uuid;
insert into pb.support_message (cardholder_id, direction, body) values (pg_temp.c('bot2')::uuid, 'in', 'Hello');
select app.ch_tg_link_start(pg_temp.c('vic_s')::uuid, repeat('1', 63) || 'f');
select test.ok('an account in use is never closed this way', app.tg_account_start(repeat('1', 63) || 'f', 660005) ->> 'say' like '%already connected%');

-- ---------------------------------------------------------------- the server names a session, never a person
select test.eq('guide me for the signed-in team member', app.staff_call(pg_temp.c('sam')::uuid, 'guide_me_state') ->> 'on', 'false');
select test.throws('without a session nothing is read', $$select app.staff_call(gen_random_uuid(), 'bug_reports_read')$$, 'Sign in again');
select test.throws('only the listed functions', $$select app.staff_call(pg_temp.c('sue')::uuid, 'investor_library_save')$$, 'not available');
select test.eq('guide me for the signed-in cardholder', app.ch_guide(pg_temp.c('kim_s')::uuid) ->> 'on', 'false');
select test.eq('the server role cannot name a person for these', (select count(*) from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('learn_admin_save', 'bug_report_update', 'guide_me_do', 'investor_library_save') and has_function_privilege('service_role', p.oid, 'execute')), 0::bigint);

-- ---------------------------------------------------------------- passkeys
select pg_temp.holder('wes'), pg_temp.pin('wes');
select test.throws('adding a passkey needs the PIN', format($$select app.ch_passkey_begin(%L, repeat('2', 64))$$, pg_temp.c('wes_s')), 'Enter your PIN');
select app.ch_prove(pg_temp.c('wes_s')::uuid, '{"pin": "482916"}');
select app.ch_passkey_begin(pg_temp.c('wes_s')::uuid, repeat('2', 64));
select app.ch_passkey_add(pg_temp.c('wes_s')::uuid, repeat('2', 64), jsonb_build_object('id', repeat('A', 22), 'key', repeat('k', 120), 'alg', -7, 'count', 5, 'name', 'My phone'));
select test.throws('one challenge adds one passkey', format($$select app.ch_passkey_add(%L, repeat('2', 64), '{"id": "BBBBBBBBBBBBBBBBBBBBBB", "key": "%s", "alg": -7}')$$, pg_temp.c('wes_s'), repeat('k', 120)), 'too long');
select app.passkey_start(repeat('3', 64), 'axpk'), app.passkey_start(repeat('4', 64), 'axpk');
select test.eq('it signs in', app.ch_session(app.ch_passkey_finish(repeat('3', 64), repeat('A', 22), 6)) ->> 'email', 'ax-wes@example.test');
select test.eq('a challenge works once', app.ch_passkey_finish(repeat('3', 64), repeat('A', 22), 7), null);
select test.eq('a counter that goes back is a copied key', app.ch_passkey_finish(repeat('4', 64), repeat('A', 22), 6), null);
select app.staff_passkey_begin(pg_temp.c('ann')::uuid, repeat('5', 64));
select app.staff_passkey_add(pg_temp.c('ann')::uuid, repeat('5', 64), jsonb_build_object('id', repeat('C', 22), 'key', repeat('k', 120), 'alg', -7));
insert into pb.session (id, staff_id, aal, expires_at) values (test.id('ax-pk'), test.id('staff:AxAnn'), 'aal1', now() + interval '1 hour'), (test.id('ax-pk2'), test.id('staff:AxBob'), 'aal1', now() + interval '1 hour');
select app.staff_passkey_start(test.id('ax-pk'), repeat('6', 64));
select test.eq('a team passkey is the second step after the password', app.staff_passkey_pass(test.id('ax-pk'), repeat('6', 64), repeat('C', 22), 0), true);
select test.eq('and the session is a full one', (select aal from pb.session where id = test.id('ax-pk')), 'aal2');
insert into pb.passkey_challenge (hash, purpose, session_id) values (repeat('7', 64), 'staff_second', test.id('ax-pk2'));
select test.eq('never for a colleague', app.staff_passkey_pass(test.id('ax-pk2'), repeat('7', 64), repeat('C', 22), 0), false);
update pb.session set second_factor_at = now() - interval '11 minutes' where id = pg_temp.c('ann')::uuid;
select test.throws('adding one needs a second step of the last 10 minutes', format($$select app.staff_passkey_begin(%L, repeat('8', 64))$$, pg_temp.c('ann')), 'second step again');
