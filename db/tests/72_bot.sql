-- The Telegram bot (0072, REQ-079): quotes, buttons, typed answers, masked card numbers, receipts, files, the top-up message
-- through its stages, concierge, alerts and the daily digest.
select test.suite('telegram bot');
create temp table bx (k text primary key, v text);
create function pg_temp.b(p text) returns text language sql as $$ select v from bx where k = p $$;
create function pg_temp.keep(p text, v text) returns text language sql as $$ insert into bx values (p, v) on conflict (k) do update set v = excluded.v returning v $$;
create function pg_temp.accept(p_tg bigint) returns void language plpgsql as $$
declare s uuid; r jsonb;
begin
  insert into pb.cardholder_session (cardholder_id, expires_at) select id, now() + interval '1 day' from pb.cardholder where telegram_user_id = p_tg returning id into s;
  perform app.ch_terms_accept(s);
  for r in select * from jsonb_array_elements(app.issuer_cmd_due(100)) loop
    perform app.issuer_cmd_done((r ->> 'id')::bigint, true, case r ->> 'op' when 'cardholder' then jsonb_build_object('cardholder_ref', 'ch_' || left(md5(r ->> 'holder'), 10))
      when 'issue' then jsonb_build_object('card_ref', 'card_' || left(md5(r ->> 'key'), 12), 'last4', lpad((abs(hashtext(r ->> 'key')) % 10000)::text, 4, '0'), 'exp_m', '12', 'exp_y', '2030') else '{}'::jsonb end);
  end loop;
end $$;
update pb.setting set value = '"fake"' where key = 'issuer_mode';
do $$ begin perform pg_temp.keep('h', app.bot_start(969001, 'bot_pat', 'Pat', null) ->> 'id'); perform pg_temp.keep('h2', app.bot_start(969002, 'bot_sam', 'Sam', null) ->> 'id'); end $$;

-- safety first, terms later
select test.lives('a freeze works before the terms are accepted', $$select app.bot_do(969002, 'card_freeze', '{}')$$);
select test.throws('money still waits for them', $$select app.bot_do(969002, 'card_new', '{}')$$, 'terms');
select pg_temp.accept(969001);

-- B5, B16: quotes
select test.ok('no quote ever has more than eight decimals', (select bool_and(length(split_part(app.bot_do(969001, 'quote_new', jsonb_build_object('asset', a.id, 'mode', 'target_usd', 'amount', 20000, 'rate', '3517.123456789', 'rate_source', 'test')) #>> '{quote,send}', '.', 2)) <= 8)
  from pb.funding_asset a where a.enabled and a.decimals > 8 and a.maintenance is null));
select test.throws('there is a most for one top-up', $$select app.bot_do(969001, 'quote_new', '{"asset": "usdt-trc20", "mode": "target_usd", "amount": "25001", "rate": "1", "rate_source": "test"}')$$, 'most for one top-up is $25,000.00');
select test.throws('also when the amount is in coins', $$select app.bot_do(969001, 'quote_new', '{"asset": "btc-bitcoin", "mode": "send_amount", "amount": "1", "rate": "90000", "rate_source": "test"}')$$, 'most for one top-up');
select test.lives('the most itself is fine', $$select app.bot_do(969001, 'quote_new', '{"asset": "usdt-trc20", "mode": "target_usd", "amount": "25000", "rate": "1", "rate_source": "test"}')$$);

-- B13, B17: buttons
create temp table bm as select app.bot_menu(969001, jsonb_build_array(jsonb_build_object('op', 'card_new', 'p', '{"kind":"virtual"}'::jsonb), jsonb_build_object('op', 'cancel'))) as n;
select test.eq('two buttons, two single-use codes', (select jsonb_array_length(n) from bm), 2);
select test.eq('Cancel says nothing changed', app.bot_callback(969001, (select n ->> 1 from bm)) ->> 'say', 'Cancelled. Nothing changed.');
select test.eq('and its neighbour is dead with it', app.bot_callback(969001, (select n ->> 0 from bm)) ->> 'stale', 'true');
select test.eq('a second press is told apart from an old button', app.bot_callback(969001, (select n ->> 1 from bm)) ->> 'used', 'true');
select test.eq('a button nobody made is only old', app.bot_callback(969001, repeat('a', 32)) ->> 'used', 'false');
select test.throws('money needs the summary first', $$select app.bot_menu(969001, '[{"op":"redeem","p":{"points":2000}}]')$$, 'not available');
select test.throws('and cannot hide behind Cancel', $$select app.bot_menu(969001, '[{"op":"cancel","p":{"op":"tier_buy","p":{"tier":"vault"}}}]')$$, 'not available');
select test.throws('twelve buttons at most', $$select app.bot_menu(969001, (select jsonb_agg('{"op":"cancel"}'::jsonb) from generate_series(1, 13)))$$, 'Too many');
do $$ begin perform pg_temp.keep('q', app.bot_do(969001, 'quote_new', '{"asset": "usdt-trc20", "mode": "target_usd", "amount": "50", "rate": "1", "rate_source": "test"}') #>> '{quote,id}'); end $$;
select test.eq('Cancel on an offer', (app.bot_callback(969001, app.bot_menu(969001, jsonb_build_array(jsonb_build_object('op', 'cancel', 'p', jsonb_build_object('op', 'quote_cancel', 'p', jsonb_build_object('id', pg_temp.b('q')))))) ->> 0) ->> 'op'), 'cancel');
select test.eq('takes the offer back', (select status from pb.fund_quote where id = pg_temp.b('q')::uuid), 'cancelled');

-- typed answers
select app.bot_expect(969001, 'topup_amount', '{"asset":"btc"}');
select test.eq('what was asked comes with the next message', app.bot_gate(96900101, 969001) -> 'expected', '{"expects": "topup_amount", "p": {"asset": "btc"}}'::jsonb);
select test.eq('and only with that one', app.bot_gate(96900102, 969001) -> 'expected', 'null'::jsonb);
select app.bot_expect(969001, 'topup_amount', '{}'); update pb.bot_state set expires_at = now() - interval '1 second' where tg_user = 969001;
select test.eq('after 15 minutes it is forgotten', app.bot_gate(96900103, 969001) -> 'expected', 'null'::jsonb);

-- B19: card numbers, CVV and PIN
select test.eq('a card number is masked, however it is spaced', app._mask_cards('my card 4000-0000 0000 0002 fails'), 'my card [card number hidden] fails');
select test.eq('also with its CVV typed right after it', app._mask_cards('4000000000000002 123 and 4000 0000 0000 0002 12'), '[card number hidden] 123 and [card number hidden] 12');
select test.eq('so are a CVV and a PIN', app._mask_cards('cvv is 123, pin: 4821'), 'cvv is [hidden], pin: [hidden]');
select test.eq('an order number, an amount and an address stay', app._mask_cards('order 4000000000000003 0.123456789012345678 TTESTADDRESS4000000000000002'), 'order 4000000000000003 0.123456789012345678 TTESTADDRESS4000000000000002');

-- B20: the lead without a second greeting; one receipt with a time
select app.tg_inbound('{"update_id":96900110,"chat_id":969001,"user_id":969001,"text":"/start","message_id":1,"welcome":false}');
select test.eq('the bot greets, so the inbox does not', (select count(*) from pb.tg_message where chat_id = 969001 and auto and send_status = 'queued' and body not like '%card%' and direction = 'out' and update_id is null and at > now() - interval '1 second' and body = app._setting_text('bot_welcome')), 0::bigint);
select app.tg_inbound('{"update_id":96900111,"chat_id":969001,"user_id":969001,"text":"my card 4000000000000002 fails","message_id":2,"receipt":true}');
select test.eq('the inbox never holds the card number', (select body from pb.tg_message where update_id = 96900111), 'my card [card number hidden] fails');
select test.ok('the receipt names a time in Toronto', app.bot_receipt(969001) ~ 'Our team replies in this chat by [A-Z][a-z]{2,8} [1-9]\d?, [1-9]\d?:\d\d [ap]m \(Toronto time\)');
select test.ok('and does not repeat while the chat goes on', app.bot_receipt(969001) is null);
update pb.tg_chat set last_receipt_at = now() - interval '31 minutes' where chat_id = 969001;
select test.ok('half an hour later it does', app.bot_receipt(969001) is not null);

-- B18: files and threads
select test.ok('a file belongs to its message', app.tg_file_add('{"update_id":96900111,"key":"telegram/2026/12/x.jpg","name":"photo","type":"image/jpeg","bytes":10,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}') is not null);
select test.ok('a file with no message is refused', app.tg_file_add('{"update_id":1969,"key":"telegram/2026/12/y.jpg","name":"photo","type":"image/jpeg","bytes":10,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}') is null);
select test.mk_staff('bot_sup', 'support');
select test.eq('the team sees it in the chat', jsonb_path_query_first(app.door(test.id('sid:bot_sup'), 'staff_read', 'inbox_thread', '{"chat_id":"969001"}'), '$.messages[*].files[0].name') #>> '{}', 'photo');
select test.eq('and opens it through the door', app.door(test.id('sid:bot_sup'), 'staff_read', 'inbox_file', jsonb_build_object('id', (select id from pb.tg_file limit 1))) ->> 'key', 'telegram/2026/12/x.jpg');
update pb.tg_message set send_status = 'sent' where send_status = 'queued';
select app.door(test.id('sid:bot_sup'), 'staff_do', 'inbox_reply', '{"chat_id":"969001","body":"We are on it."}');
select test.eq('a team reply answers the last message in Telegram', (select x ->> 'reply_to' from jsonb_array_elements(app.tg_outbox_due(100)) x where x ->> 'body' like '%We are on it.%'), '2');
select test.eq('nothing is old yet', jsonb_array_length(app.tg_files_due()), 0);
update pb.tg_file set created_at = now() - interval '181 days';
select test.eq('old files are due to go', jsonb_array_length(app.tg_files_due()), 1);
do $$ begin perform pg_temp.keep('case', app.bot_do(969001, 'support_open', '{"body":"The first message of a case."}')::text); end $$;
select test.lives('an answer to a case message goes to that case', format($$select app.bot_case_reply(969001, %L, 'More about my pin 1234')$$, (select app._case_no(number) from pb.card_case where cardholder_id = pg_temp.b('h')::uuid order by number desc limit 1)));
select test.ok('without the PIN in it', exists (select 1 from pb.card_case_message where body = 'More about my pin [hidden]'));
select test.throws('never to somebody else''s', format($$select app.bot_case_reply(969002, %L, 'hello there')$$, (select app._case_no(number) from pb.card_case where cardholder_id = pg_temp.b('h')::uuid order by number desc limit 1)));

-- the top-up message
select app.fund_address_put(pg_temp.b('h')::uuid, 'usdt-trc20', 'TTESTADDRESS0000000000000000000069', 'fake');
do $$ begin perform pg_temp.keep('q2', app.bot_do(969001, 'quote_new', '{"asset": "usdt-trc20", "mode": "target_usd", "amount": "100", "rate": "1", "rate_source": "test"}') #>> '{quote,id}'); perform app.bot_do(969001, 'quote_confirm', jsonb_build_object('id', pg_temp.b('q2'))); perform app.bot_track(969001, pg_temp.b('q2')::uuid, 4242); end $$;
select app.bot_track(969002, pg_temp.b('q2')::uuid, 1);
select test.ok('somebody else cannot take it over', (select bot_message_id from pb.fund_quote where id = pg_temp.b('q2')::uuid) = 4242);
select app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000069", "tx_hash": "hashbot000000001", "amount": "104.17", "confirmations": 3, "screening": "clear"}');
select test.ok('step 2 edits that message', exists (select 1 from pb.tg_message where chat_id = 969001 and edit_message_id = 4242 and body like '⏳ Step 2 of 3%3 of 20 confirmations%'), (select string_agg(body, ' | ') from pb.tg_message where edit_message_id = 4242));
select test.eq('and no second message says the same', (select count(*) from pb.tg_message where chat_id = 969001 and notice_code = 'fund_detected'), 0::bigint);
select app.fund_deposit_seen('{"asset": "usdt-trc20", "address": "TTESTADDRESS0000000000000000000069", "tx_hash": "hashbot000000001", "amount": "104.17", "confirmations": 25, "screening": "clear"}');
select test.eq('step 3 replaces it', (select count(*) || ':' || bool_and(body like '✅ Step 3 of 3: $100.00 is on your card%') from pb.tg_message where chat_id = 969001 and edit_message_id = 4242 and send_status = 'queued'), '1:true');
select test.eq('the next top-up offers the last one again', app.bot_get(969001, 'topup_start', '{}') #>> '{last,asset}', 'usdt-trc20');
select set_config('app.bot_quiet', '', false);
select app.bot_do(969001, 'card_freeze', '{}');
select test.eq('a freeze in the bot sends no message about itself', (select count(*) from pb.tg_message where chat_id = 969001 and notice_code in ('card_status', 'cards_status') and body like '🧊%'), 0::bigint);
select test.ok('the web notice is still there', exists (select 1 from pb.holder_notice where cardholder_id = pg_temp.b('h')::uuid and code in ('card_status', 'cards_status')));

-- the web link peek
do $$ begin perform pg_temp.keep('tok', app.bot_web_link(969001, '/account')); end $$;
select test.eq('a signed-in browser learns whose link it is', app.ch_tg_web_peek(encode(public.digest(pg_temp.b('tok'), 'sha256'), 'hex'))::text, pg_temp.b('h'));
select test.ok('an unknown link says nothing', app.ch_tg_web_peek(repeat('0', 64)) is null);

-- concierge
update pb.setting set value = 'true' where key = 'concierge_on';
insert into pb.business (id, slug, name) values (test.id('bt'), 'bot-tours', 'Bot Tours');
insert into pb.offer (id, business_id, title, summary) values (test.id('bto'), test.id('bt'), 'Airport lounge', 'A lounge pass for the day you fly.');
select test.ok('the bot lists the offers', app.bot_get(969001, 'concierge', '{}') -> 'offers' @> '[{"title":"Airport lounge"}]');
do $$ begin perform pg_temp.keep('cg', app.bot_do(969001, 'concierge_ask', jsonb_build_object('offer', test.id('bto'), 'note', 'Two people, card 4000000000000002')) ->> 'id'); end $$;
select test.eq('a request keeps the note without a card number', (select note from pb.concierge_request where id = pg_temp.b('cg')::uuid), 'Two people, card [card number hidden]');
select test.eq('and leaves no session behind', (select count(*) from pb.cardholder_session where cardholder_id = pg_temp.b('h')::uuid and expires_at < now() + interval '10 minutes'), 0::bigint);
update pb.concierge_request set status = 'quoted', amount = 40, token = 'USDT', network = 'ledger', address = 'TEST-LEDGER-ADDRESS-00069', pay_amount = 40.001, quoted_at = now(), expires_at = now() + interval '1 day' where id = pg_temp.b('cg')::uuid;
select test.eq('a price comes to the chat with its button', (select buttons #>> '{0,0,data}' from pb.tg_message where chat_id = 969001 and notice_code = 'concierge_quote'), 'c:/cg ' || pg_temp.b('cg'));
select test.throws('somebody else cannot cancel it', format($$select app.bot_do(969002, 'concierge_cancel', '{"id":"%s"}')$$, pg_temp.b('cg')));
select test.eq('the person can', app.bot_do(969001, 'concierge_cancel', jsonb_build_object('id', pg_temp.b('cg'))) ->> 'ok', 'true');

-- alerts and digest
select test.eq('alerts start on, the digest off', (select bool_and((t ->> 'on')::boolean) || ':' || (a ->> 'digest') from (select app.bot_get(969001, 'alerts', '{}') a) x, jsonb_array_elements(a -> 'topics') t group by a), 'true:false');
select app.bot_do(969001, 'alerts_set', '{"topic":"news","on":false}');
select test.eq('one switch turns one topic off', (select string_agg(t ->> 'topic', ',') from jsonb_array_elements(app.bot_get(969001, 'alerts', '{}') -> 'topics') t where not (t ->> 'on')::boolean), 'news');
select test.throws('a locked alert has no switch', $$select app.bot_do(969001, 'alerts_set', '{"topic":"security","on":false}')$$, 'always on');
select test.throws('quiet hours are hours', $$select app.bot_do(969001, 'alerts_set', '{"quiet_from":"22","quiet_to":"24"}')$$, '0 to 23');
select app.bot_do(969001, 'alerts_set', '{"quiet_from":"22","quiet_to":"8","digest":true}');
update pb.setting set value = '0' where key = 'bot_digest_hour';
select test.eq('nothing happened yesterday: nothing is sent', app.job_bot_digest(), 0);
update pb.notify_setting set bot_digest_on = null where cardholder_id = pg_temp.b('h')::uuid;
update pb.fund_deposit set credited_at = ((((now() at time zone 'America/Toronto')::date - 1)::timestamp + interval '12 hours') at time zone 'America/Toronto') where tx_hash = 'hashbot000000001';
update pb.notify_setting set tz = 'America/Toronto' where cardholder_id = pg_temp.b('h')::uuid;
select test.eq('a day with a top-up sends one digest', app.job_bot_digest() || ':' || app.job_bot_digest(), '1:0');
select test.ok('with the money first', exists (select 1 from pb.tg_message where chat_id = 969001 and body like '🐷 Yesterday: $0.00 over 0 payments · topped up $100.00%'));
