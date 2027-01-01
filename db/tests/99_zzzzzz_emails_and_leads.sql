-- 0132 (REQ-150): each message once, to the right person, never when it is switched off. T is a fixed time of day: 11:00 in Toronto, today.
select test.suite('emails and leads');
create function pg_temp.t(p text default '0') returns timestamptz language sql as $$ select ((now() at time zone 'America/Toronto')::date + time '11:00') at time zone 'America/Toronto' + p::interval $$;
create function pg_temp.mail(p_code text, p_who text) returns bigint language sql as $$ select count(*) from pb.card_mail where code = p_code and cardholder_id = test.id(p_who) $$;
create function pg_temp.out(p_code text, p_to text) returns bigint language sql as $$ select count(*) from pb.comms_mail where code = p_code and to_address = p_to $$;
create function pg_temp.tg(p_chat bigint, p_like text) returns bigint language sql as $$ select count(*) from pb.tg_message where chat_id = p_chat and direction = 'out' and body like p_like $$;
-- an empty desk: what the other files left is not part of this one
update pb.lead set status = 'lost';
update pb.cardholder set created_at = now() - interval '60 days' where created_at > now() - interval '30 days';
update pb.fund_quote set expires_at = now() - interval '30 days', created_at = now() - interval '31 days';
update pb.concierge_request set status = 'cancelled' where status in ('requested', 'quoted');
delete from pb.reminder where kind in ('business_waiting', 'business_silent', 'lead_repeat');
update pb.setting set value = 'true' where key in ('reminders_on', 'concierge_on', 'chat_on');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
update pb.setting set value = '4' where key = 'remind_business_hours';
update pb.setting set value = 'false' where key = 'chat_ai_on';
insert into pb.staff (id, email, name, role, status, password_hash) values (test.id('el:sup'), 'el-sup@example.test', 'Ela Sup', 'support', 'active', 'x'), (test.id('el:adm'), 'el-adm@example.test', 'Ela Adm', 'admin', 'active', 'x');

-- 1. welcome: when the account starts, once, not for an account that was there
insert into pb.cardholder_login (token_hash, email, expires_at) values (repeat('1e', 32), 'el-new@example.test', now() + interval '10 minutes');
select app.ch_login_finish(repeat('1e', 32));
select test.eq('a first sign-in is welcomed', (select count(*) from pb.card_mail m join pb.cardholder c on c.id = m.cardholder_id where c.email = 'el-new@example.test' and m.code = 'account_welcome'), 1::bigint);
insert into pb.cardholder_login (token_hash, email, cardholder_id, expires_at) select repeat('2e', 32), email::text, id, now() + interval '10 minutes' from pb.cardholder where email = 'el-new@example.test';
select app.ch_login_finish(repeat('2e', 32));
select test.eq('the next sign-in is not', (select count(*) from pb.card_mail m join pb.cardholder c on c.id = m.cardholder_id where c.email = 'el-new@example.test' and m.code = 'account_welcome'), 1::bigint);

-- 2. an unfinished card and top-up
insert into pb.cardholder (id, email, telegram_user_id, terms_accepted, created_at, last_sign_in_at, person_only) values
  (test.id('el:a'), 'el-a@example.test', 777100001, null, pg_temp.t('-30 hours'), now(), false), (test.id('el:old'), 'el-old@example.test', null, null, pg_temp.t('-20 days'), now(), false),
  (test.id('el:po'), 'el-po@example.test', null, null, pg_temp.t('-30 hours'), now(), true), (test.id('el:never'), 'el-never@example.test', null, null, pg_temp.t('-30 hours'), null, false),
  (test.id('el:b'), 'el-b@example.test', 777100002, '1', pg_temp.t('-20 days'), now(), false), (test.id('el:biz'), 'el-biz@example.test', null, '1', pg_temp.t('-20 days'), now(), false);
select app.job_follow_ups(pg_temp.t('10 hours'));
select test.eq('nothing at nine in the evening', pg_temp.mail('card_unfinished', 'el:a'), 0::bigint);
update pb.setting set value = '0' where key = 'remind_unfinished_hours';
select app.job_follow_ups(pg_temp.t());
select test.eq('nothing while it is switched off', pg_temp.mail('card_unfinished', 'el:a'), 0::bigint);
update pb.setting set value = '24' where key = 'remind_unfinished_hours';
select app.job_follow_ups(pg_temp.t()); select app.job_follow_ups(pg_temp.t('1 hour')); select app.job_follow_ups(pg_temp.t('1 day'));
select test.eq('an unfinished card is reminded once, by email and in Telegram', pg_temp.mail('card_unfinished', 'el:a') || ' ' || pg_temp.tg(777100001, '%card is not made yet%'), '1 1');
select test.eq('not an old account, not "only a person writes", not one who never signed in, not one who finished', pg_temp.mail('card_unfinished', 'el:old') + pg_temp.mail('card_unfinished', 'el:po') + pg_temp.mail('card_unfinished', 'el:never') + pg_temp.mail('card_unfinished', 'el:b'), 0::bigint);
insert into pb.fund_quote (id, cardholder_id, asset_id, mode, purpose, send_amount, rate, rate_source, gross_cents, fee_bps, fee_cents, net_cents, expires_at, status, created_at, confirmed_at)
  select test.id('el:q' || w), test.id('el:' || w), (select id from pb.funding_asset order by id limit 1), 'target_usd', 'topup', 104, 1, 'test', 10417, 400, 417, 10000, pg_temp.t('-25 hours'), 'confirmed', pg_temp.t('-26 hours'), pg_temp.t('-26 hours') from unnest(array['a', 'b']) w;
insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, created_at) select test.id('el:a'), (select id from pb.funding_asset order by id limit 1), repeat('e1', 32), 104, pg_temp.t('-25 hours');
select app.job_follow_ups(pg_temp.t()); select app.job_follow_ups(pg_temp.t('2 hours'));
select test.eq('an unpaid top-up once; a deposit seen since means none', pg_temp.mail('topup_unfinished', 'el:b') || ' ' || pg_temp.mail('topup_unfinished', 'el:a'), '1 0');

-- 3. the business asks, the cardholder answers; a decline with a reason
insert into pb.business (id, slug, name) values (test.id('el:co'), 'el-co', 'El Co');
insert into pb.business_member (business_id, cardholder_id) values (test.id('el:co'), test.id('el:biz'));
insert into pb.offer (id, business_id, title, summary) values (test.id('el:of'), test.id('el:co'), 'City trip', 'A weekend in a city of your choice.');
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('el:sb'), test.id('el:biz'), now() + interval '1 day'), (test.id('el:s2'), test.id('el:b'), now() + interval '1 day'), (test.id('el:sa'), test.id('el:a'), now() + interval '1 day');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, created_at) values (test.id('el:r'), test.id('el:b'), test.id('el:of'), test.id('el:co'), pg_temp.t('-1 hour'));
create function pg_temp.biz(p_kind text, p_text text) returns jsonb language sql as $$ select app.biz_answer(test.id('el:sb'), jsonb_build_object('request', test.id('el:r'), 'kind', p_kind, 'text', p_text)) $$;
select test.throws('no link', $$select pg_temp.biz('ask', 'Fill this in at https://example.test/form')$$, 'without a link');
select test.throws('no card secret', $$select pg_temp.biz('ask', 'Please send your card PIN')$$, 'Never ask');
select test.throws('no identity document', $$select pg_temp.biz('ask', 'Send a photo of your passport')$$, 'identity documents');
select test.throws('no wallet address', $$select pg_temp.biz('ask', 'Pay to 0x52908400098527886E0F7030069857D2E4169EE7 please')$$, 'wallet address');
select test.throws('not by somebody else', $$select app.biz_answer(test.id('el:s2'), jsonb_build_object('request', test.id('el:r'), 'kind', 'ask', 'text', 'Which dates?'))$$, 'not yours');
update pb.cardholder set terms_accepted = app._setting_text('terms_version', '1') where id in (test.id('el:b'), test.id('el:biz'));
select pg_temp.biz('ask', 'Order 4417-AB: is 12 King Street West, Unit 5 the address on list_v2.pdf?');
select test.eq('a street, a file name and an order number pass; the person hears it by email and Telegram', pg_temp.mail('concierge_question', 'el:b') || ' ' || pg_temp.tg(777100002, '%12 King Street West%'), '1 1');
select test.throws('one open question at a time', $$select pg_temp.biz('ask', 'And which dates?')$$, 'already asked');
select test.eq('the business is not chased while the question is open', jsonb_array_length(app._business_waiting(pg_temp.t('5 hours'))), 0);
update pb.concierge_ask set asked_at = pg_temp.t('-25 hours') where request_id = test.id('el:r');
select app.job_follow_ups(pg_temp.t()); select app.job_follow_ups(pg_temp.t('3 hours'));
select test.eq('the open question is brought up once more, not twice', pg_temp.mail('concierge_question_reminder', 'el:b'), 1::bigint);
select test.throws('not answered by another cardholder', $$select app._op_concierge_answer((select c from pb.cardholder c where id = test.id('el:a')), jsonb_build_object('id', test.id('el:r'), 'text', 'Yes'))$$, 'not found');
select app.ch_do(test.id('el:s2'), 'concierge_answer', jsonb_build_object('id', test.id('el:r'), 'text', 'Yes, card 4111 1111 1111 1111'));
select test.eq('the business hears about the answer, and a card number in it is hidden', pg_temp.out('business_request_answered', 'el-biz@example.test') || ' ' || (select answer like '%hidden%' and answer !~ '4111' from pb.concierge_ask where request_id = test.id('el:r')), '1 true');
select test.throws('an answered question is closed', $$select app.ch_do(test.id('el:s2'), 'concierge_answer', jsonb_build_object('id', test.id('el:r'), 'text', 'Again'))$$, 'no open question');
-- 4. the business does not answer: the clock starts again at the answer, 4 h, 12 h more, 24 h more, then the Admins
update pb.concierge_ask set answered_at = pg_temp.t('-2 days') where request_id = test.id('el:r');
select test.eq('first', jsonb_array_length(app._business_waiting(pg_temp.t('-2 days 1 hour')::timestamptz + interval '4 hours')), 1);
select test.eq('not again after two hours', jsonb_array_length(app._business_waiting(pg_temp.t('-2 days') + interval '7 hours')), 0);
select test.eq('not at night', jsonb_array_length(app._business_waiting(pg_temp.t('-2 days') + interval '18 hours')), 0);
select test.eq('second the next morning', jsonb_array_length(app._business_waiting(pg_temp.t('-1 day'))), 1);
select test.eq('third a day later', jsonb_array_length(app._business_waiting(pg_temp.t('1 hour'))), 1);
select test.eq('there is no fourth', jsonb_array_length(app._business_waiting(pg_temp.t('1 day 2 hours'))), 0);
select app._business_waiting(pg_temp.t('1 day 3 hours')); select app._business_waiting(pg_temp.t('1 day 4 hours'));
select test.eq('an Admin hears it once', (select count(*) || ' ' || count(distinct staff_id) filter (where staff_id = test.id('el:sup')) from pb.staff_mail where vars ->> 'title' = 'A concierge request has no answer' and staff_id in (test.id('el:adm'), test.id('el:sup'))), '1 0');
select pg_temp.biz('decline', 'we are full on those dates.');
select test.eq('a decline carries the reason and says what is sure', (select vars ->> 'why' from pb.card_mail where code = 'concierge_closed' and dedupe = 'cgclosed:' || test.id('el:r')), 'the business could not take it: we are full on those dates. Nothing was charged.');
select test.throws('a declined request takes no more', $$select pg_temp.biz('ask', 'One more thing?')$$, 'already has an answer');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, created_at, status, amount, pay_amount, token, network, address, quoted_at, expires_at) values (test.id('el:r2'), test.id('el:b'), test.id('el:of'), test.id('el:co'), now(), 'quoted', 50, 50.000777, 'USDT', 'el', 'TEST-EL', now(), now() + interval '1 hour');
select app.cg_cancel(test.id('el:s2'), test.id('el:r2'));
select test.ok('a cancelled price is not called "nothing was charged"', (select vars ->> 'why' not like '%Nothing was charged%' and vars ->> 'why' like '%Already sent a payment%' from pb.card_mail where dedupe = 'cgclosed:' || test.id('el:r2')));

-- leads without an owner
create function pg_temp.leadmail() returns bigint language sql as $$ select count(*) from pb.staff_mail where staff_id = test.id('el:sup') and vars ->> 'title' like '%no owner yet' $$;
insert into pb.lead (id, email, source, form, created_at, unassigned_alerted_at) values (test.id('el:l1'), 'el-l1@other.test', 'form', 'hero', pg_temp.t('-40 minutes'), pg_temp.t('-35 minutes')), (test.id('el:l0'), 'el-l0@other.test', 'form', 'hero', pg_temp.t('-9 days'), pg_temp.t('-9 days'));
select app.job_follow_ups(pg_temp.t()); select app.job_follow_ups(pg_temp.t('10 minutes'));
select test.eq('a lead without an owner is brought up again once, and the old one is not counted', pg_temp.leadmail() || ' ' || (select max(vars ->> 'title') from pb.staff_mail where staff_id = test.id('el:sup') and vars ->> 'title' like '%no owner yet'), '1 1 new lead has no owner yet');
select app.job_follow_ups(pg_temp.t('40 minutes')); select test.eq('the next wait is longer', pg_temp.leadmail(), 1::bigint);
select app.job_follow_ups(pg_temp.t('65 minutes')); select app.job_follow_ups(pg_temp.t('4 hours')); select app.job_follow_ups(pg_temp.t('7 hours')); select app.job_follow_ups(pg_temp.t('1 day'));
select test.eq('three times at most', pg_temp.leadmail(), 3::bigint);
update pb.lead set owner_id = test.id('el:sup') where id = test.id('el:l1');
select app.job_follow_ups(pg_temp.t('1 day 1 hour'));
select test.eq('claimed: the To do goes', (select count(*) from pb.todo where dedupe like 'lead_repeat:%' and done_at is null), 0::bigint);

-- 5. the chat
select test.throws('a contact needs a chat', $$select app.chat_contact(repeat('c', 64), '{"email":"el-c@other.test"}')$$, 'Write your message first');
select app.chat_send(repeat('c', 64), 'Do you ship to Spain?', 'el-ip');
select test.throws('a wrong address is said so', $$select app.chat_contact(repeat('c', 64), '{"email":"nope"}')$$, 'valid email');
select app.chat_contact(repeat('c', 64), '{"email":"el-c@other.test","telegram":"@el_name","ip_key":"el-ip"}');
create temp table t_el as select c.id, c.lead_id from pb.chat c where key_hash = repeat('c', 64);
select test.eq('the contact is a lead, linked to the chat, without a second alert', (select l.email || ' ' || l.form || ' ' || (l.unassigned_alerted_at is not null) from pb.lead l where l.id = (select lead_id from t_el)), 'el-c@other.test chat true');
select test.eq('the team sees it', app._chat_thread(null, jsonb_build_object('id', (select id from t_el))) -> 'chat' ->> 'contact_telegram', 'el_name');
select app._chat_reply(test.id('el:sup'), jsonb_build_object('id', (select id from t_el), 'body', 'Yes, we do.'));
select app.job_follow_ups(now() + interval '1 minute');
select test.eq('not in the first minutes', pg_temp.out('chat_reply', 'el-c@other.test'), 0::bigint);
select app._chat_replies_due(now() + interval '6 minutes'); select app._chat_replies_due(now() + interval '12 minutes');
select test.eq('an answer nobody saw goes by email, once', pg_temp.out('chat_reply', 'el-c@other.test'), 1::bigint);
select app._chat_reply(test.id('el:sup'), jsonb_build_object('id', (select id from t_el), 'body', 'It takes two weeks.'));
select test.eq('the browser knows the contact is given', app.chat_read(repeat('c', 64), 0) ->> 'contact', 'true');
select app._chat_replies_due(now() + interval '6 minutes');
select test.eq('an answer that was read does not', pg_temp.out('chat_reply', 'el-c@other.test'), 1::bigint);

-- 6. a partner hears about the payout
insert into pb.referral_partner (id, name, email, code, rate_pct, key_hash) values (test.id('el:p'), 'El Partner', 'el-partner@other.test', 'elpartner', 5, repeat('e', 64));
insert into pb.referral_commission (partner_id, request_id, base, rate_pct, amount, token) values (test.id('el:p'), test.id('el:r2'), 100, 5, 5, 'USDT');
select app._referral_commission_paid(test.id('el:adm'), jsonb_build_object('id', (select id from pb.referral_commission where partner_id = test.id('el:p')), 'ref', 'tx-el-0001'));
select test.eq('with the reference', (select vars ->> 'ref' from pb.comms_mail where code = 'partner_payout_sent' and to_address = 'el-partner@other.test'), 'tx-el-0001');

-- 7. gone quiet
select set_config('app.staff_role', 'support', false);
insert into pb.lead (id, email, source, form, status, owner_id, claimed_at, created_at) values (test.id('el:g1'), 'el-g1@other.test', 'form', 'hero', 'contacted', test.id('el:sup'), now() - interval '9 days', now() - interval '9 days'),
  (test.id('el:g2'), 'el-g2@other.test', 'form', 'hero', 'contacted', test.id('el:sup'), now() - interval '2 days', now() - interval '9 days'), (test.id('el:g3'), 'el-g3@other.test', 'form', 'hero', 'contacted', test.id('el:sup'), now() - interval '9 days', now() - interval '9 days');
insert into pb.lead (id, email, source, form, path, status, created_at) values (test.id('el:g4'), 'el-g4@other.test', 'unfinished_form', 'hero', '/fees', 'new', now() - interval '2 days');
insert into pb.email_suppression (address, reason) values ('el-g3@other.test', 'unsubscribe');
select test.eq('the list: quiet and unfinished, not fresh, not one who said stop', (select string_agg(x ->> 'email', ' ' order by x ->> 'email') from jsonb_array_elements(app._leads_list(test.id('el:sup'), '{"status":"quiet"}')) x), 'el-g1@other.test el-g4@other.test');
select test.throws('a fresh one is refused', $$select app._lead_follow_up(test.id('el:sup'), jsonb_build_object('id', test.id('el:g2')))$$, 'not quiet');
select test.throws('an agent never presses it', $$select app._lead_follow_up((select staff_id from app.agent_role where staff_id is not null limit 1), jsonb_build_object('id', test.id('el:g1')))$$, 'A person');
select test.eq('many at once, each once', (select r ->> 'done' || ' ' || jsonb_array_length(r -> 'refused') from (select app._bulk(test.id('el:sup'), jsonb_build_object('act', 'lead_follow_up', 'items', jsonb_build_array(jsonb_build_object('id', test.id('el:g1')), jsonb_build_object('id', test.id('el:g4')), jsonb_build_object('id', test.id('el:g1'))))) r) x), '2 1');
select test.eq('the right words to each', pg_temp.out('lead_follow_up', 'el-g1@other.test') || ' ' || (select vars ->> 'path' from pb.comms_mail where code = 'form_finish' and to_address = 'el-g4@other.test'), '1 /fees');

-- 8. one person, two leads
insert into pb.visitor (id) values ('elvisitor0001');
insert into pb.lead (id, email, source, visitor, status) values (test.id('el:m1'), 'el-m@other.test', 'form', 'elvisitor0001', 'contacted'), (test.id('el:m3'), 'el-m3@other.test', 'form', 'elvisitor0001', 'new');
insert into pb.lead (id, telegram_user_id, telegram_username, source, visitor) values (test.id('el:m2'), 777100009, 'el_m', 'telegram', 'elvisitor0001');
insert into pb.lead_note (lead_id, staff_id, body) values (test.id('el:m2'), test.id('el:sup'), 'Asked about fees.');
select test.throws('two different addresses stay apart', $$select app._lead_merge(test.id('el:sup'), jsonb_build_object('id', test.id('el:m1'), 'other', test.id('el:m3')))$$, 'do not look like one person');
select app._lead_merge(test.id('el:sup'), jsonb_build_object('id', test.id('el:m1'), 'other', test.id('el:m2')));
select test.eq('one lead with both ways and the notes', (select l.email || ' ' || l.telegram_username || ' ' || l.status || ' ' || (select count(*) from pb.lead_note n where n.lead_id = l.id) || ' ' || (select count(*) from pb.lead where id = test.id('el:m2')) from pb.lead l where l.id = test.id('el:m1')), 'el-m@other.test el_m contacted 2 0');

-- 9. unproven addresses share a small number
delete from app.rate_limit_hits where key like 'unproven%';
update pb.setting set value = '10' where key = 'unproven_mail_per_day';
create function pg_temp.q(p_to text, p_code text, n text) returns text language sql as $$ select app.email_queue(jsonb_build_object('to', p_to, 'code', p_code, 'subject', 's', 'html', '<p>x</p>', 'text', 'x', 'category', 'transactional', 'dedupe', 'el:' || p_to || n)) ->> 'status' $$;
select test.eq('five a day to one address', (select string_agg(pg_temp.q('el-u@other.test', 'lead_welcome', i::text), ' ') from generate_series(1, 6) i), 'queued queued queued queued queued suppressed');
select test.eq('ten a day to all of them', (select count(*) filter (where pg_temp.q('el-u' || i || '@other.test', 'lead_welcome', '') = 'queued') from generate_series(1, 8) i), 5::bigint);
select test.eq('an Admin hears it once', (select count(*) from pb.alert where code = 'unproven_mail'), 1::bigint);
select test.eq('a proven address and a sign-in link are not held back', pg_temp.q('el-a@example.test', 'lead_welcome', 'p') || ' ' || pg_temp.q('el-v@other.test', 'cardholder_magic_link', 'p'), 'queued queued');

-- 10. a bounce
select test.eq('an address we never wrote to is not ours to block', app.email_bounced('el-stranger@other.test', 'bounce', 'other-system-1'), false);
update pb.notification_outbox set status = 'sent', sent_at = now(), message_id = 'el-msg-1' where to_address = 'el-u1@other.test';
select test.eq('our own email counts', app.email_bounced('EL-U1@other.test', 'bounce', 'el-msg-1'), true);
select test.eq('and nothing more goes there', app.email_may_send('el-u1@other.test', 'transactional'), false);
