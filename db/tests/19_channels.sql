-- 0019: every cardholder email is also an update in the portal and a push notice; urgent ones also go by Telegram.
select test.suite('19 updates on every channel');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
select app.ch_login_start('nia.notice@example.test', repeat('7', 64), 'n1');
select app.ch_login_start('omar.other@example.test', repeat('8', 64), 'n2');
create temp table t_n as select app.ch_login_finish(repeat('7', 64)) as nia, app.ch_login_finish(repeat('8', 64)) as omar;
update pb.cardholder set telegram_user_id = 97731 where email = 'nia.notice@example.test';
insert into pb.tg_chat (chat_id, first_name) values (97731, 'Nia');

select test.eq('a cardholder email makes an update', app.notice_after_email('{"code":"concierge_quote","to":"Nia.Notice@example.test","vars":{"offer":"Hotel night","amount":"40 USDT","network":"Tron"},"dedupe":"n-1"}') ->> 'notice', 'true');
select test.eq('with the values filled in', (select body from pb.holder_notice where dedupe = 'n-1'), 'Hotel night: pay 40 USDT on Tron to confirm it.');
select test.ok('a routine update is not sent by Telegram', not exists (select 1 from pb.tg_message where chat_id = 97731));
select app.notice_after_email('{"code":"concierge_quote_reminder","to":"nia.notice@example.test","vars":{"offer":"Hotel night","minutes":"20"},"dedupe":"n-2"}');
select test.eq('an urgent one also goes by Telegram from the bot', (select body from pb.tg_message where chat_id = 97731 and notice_code = 'concierge_quote_reminder'),
  'Your concierge quote for Hotel night closes in 20 minutes. Open your PiggyBank account to pay it, or ask us here for a new one.');
select test.ok('as an automatic message, queued for the sender', (select auto and send_status = 'queued' and staff_id is null from pb.tg_message where chat_id = 97731 and notice_code is not null));
select app.notice_after_email('{"code":"concierge_quote_reminder","to":"nia.notice@example.test","vars":{"offer":"Hotel night","minutes":"20"},"dedupe":"n-2"}');
select test.eq('a repeat adds nothing anywhere', (select count(*) from pb.tg_message where chat_id = 97731)::int + (select count(*) from pb.holder_notice where dedupe = 'n-2')::int, 2);
select app.notice_after_email('{"code":"cardholder_security_notice","to":"nia.notice@example.test","vars":{"what":"The password of your account was changed."},"dedupe":"n-3"}');
select app.notice_after_email('{"code":"cardholder_security_notice","to":"nia.notice@example.test","vars":{"what":"A password was set on your account."},"dedupe":"n-4"}');
select app.notice_after_email('{"code":"cardholder_security_notice","to":"nia.notice@example.test","vars":{"what":"Again."},"dedupe":"n-5"}');
select test.eq('at most the daily number of automatic Telegram messages', (select count(*)::int from pb.tg_message where chat_id = 97731 and notice_code is not null), 3);
update pb.tg_chat set status = 'blocked' where chat_id = 97731;
delete from pb.tg_message where chat_id = 97731;
select app.notice_after_email('{"code":"cardholder_security_notice","to":"nia.notice@example.test","vars":{"what":"Blocked check."},"dedupe":"n-6"}');
select test.ok('a chat that blocked the bot gets nothing', not exists (select 1 from pb.tg_message where chat_id = 97731));
update pb.tg_chat set status = 'open' where chat_id = 97731;
update pb.setting set value = 'false' where key = 'notify_tg_urgent';
select app.notice_after_email('{"code":"cardholder_security_notice","to":"nia.notice@example.test","vars":{"what":"Switch check."},"dedupe":"n-7"}');
select test.ok('with the switch off, nothing goes by Telegram', not exists (select 1 from pb.tg_message where chat_id = 97731));
update pb.setting set value = 'true' where key = 'notify_tg_urgent';

select test.eq('an address with no cardholder account gets the email only', app.notice_after_email('{"code":"concierge_paid","to":"nobody@example.test","vars":{}}') ->> 'notice', 'false');
select test.eq('a code with no update wording gets the email only', app.notice_after_email('{"code":"lead_welcome","to":"nia.notice@example.test","vars":{}}') ->> 'notice', 'false');
select test.eq('Nia sees her updates, all unread', (app.ch_notices((select nia from t_n)) ->> 'unread')::int, (select count(*)::int from pb.holder_notice h join pb.cardholder c on c.id = h.cardholder_id where c.email = 'nia.notice@example.test'));
select test.eq('Omar sees none of them, only his own welcome', (select string_agg(x ->> 'title', ' ') from jsonb_array_elements(app.ch_notices((select omar from t_n)) -> 'rows') x), 'Welcome to PiggyBank');
select app.ch_notices_read((select nia from t_n));
select test.eq('opening the list marks them read', (app.ch_notices((select nia from t_n)) ->> 'unread')::int, 0);
select test.throws('a made-up session reads nothing', $$select app.ch_notices(gen_random_uuid())$$, 'sign-in has ended');
select test.throws('a Telegram text on a routine update is refused', $$update pb.notice_kind set tg_body = 'This is not urgent at all.' where code = 'concierge_paid'$$, 'notice_kind_check');
select test.ok('no update wording has a long dash or a placeholder left over', not exists (select 1 from pb.notice_kind where concat(title, body, tg_body) ~ '[\u2013\u2014]|\{\{'));
update pb.holder_notice set created_at = now() - interval '400 days' where dedupe = 'n-1';
select test.eq('updates older than the keep days are purged', app.holder_notices_purge(), 1);

delete from pb.tg_message where chat_id = 97731; delete from pb.tg_chat where chat_id = 97731;
