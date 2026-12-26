-- 0124: an agent always answers and never promises money (REQ-050). The kit's own test covers the rules; here: the fixed text really
-- goes out through this site's own replies, for each kind of wait and with nothing opened, the alerts still count who got only that, and a
-- person's answer closes the To do.
select test.suite('agents always answer');
select app._agent_setup_make((select jsonb_object_agg(role, md5(role) || md5(role)) from app.agent_role));
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed, answers)
  select distinct r.staff_id, ps.section_id, 1, 1, 10000, true, '[]'::jsonb from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code;
select app._agent_switch(role, true) from app.agent_role;
update app.agent_role set max_per_day = 500, max_per_hour = 120 where true;
delete from app.agent_item where status in ('queued', 'running');
select test.mk_staff('aa_admin', 'admin'); select test.mk_staff('aa_sup', 'support');
create function pg_temp.op(p_op text, p_args jsonb default '{}') returns jsonb language sql as $$ select app.agent_op(md5('support') || md5('support'), p_op, p_args) $$;
create function pg_temp.start(p_ref text) returns uuid language plpgsql as $$
declare v uuid; begin
  update app.agent_setting set swept_at = null; perform pg_temp.op('sweep');
  update app.agent_item set status = 'running', claimed_at = now() where role = 'support' and split_part(source_ref, '@', 1) = p_ref and status = 'queued' returning id into v;
  if v is null then raise exception 'no work for %', p_ref; end if;
  return v; end $$;
create function pg_temp.end_it(p_item uuid, p_result text default 'hand_back') returns text language plpgsql as $$
declare v jsonb := pg_temp.op('finish', jsonb_build_object('id', p_item, 'result', p_result, 'summary', 'Checked.')); begin
  return (select v ->> 'status' || ' ' || (outcome like '%They were told%') from app.agent_item where id = p_item); end $$;
create function pg_temp.todos() returns text language sql as $$
  select string_agg((select count(*) from pb.todo t where t.dedupe = r.v and t.done_at is null)::text, '' order by r.n)
    from unnest(array['tg:555077001', 'chat:' || test.id('aa:chat'), 'support:' || test.id('aa:h'), 'lead:' || test.id('aa:lead')]) with ordinality r(v, n) $$;

-- a real message has opened a To do of its own already
insert into pb.todo (title, url, source, dedupe) values ('A cardholder wrote', '/staff/cardholders', 'support', 'support:' || test.id('aa:h')), ('Reply in Telegram', '/staff/inbox', 'inbox', 'tg:555077001');
insert into pb.lead (id, name, telegram_user_id, telegram_username, source) values (test.id('aa:lt'), 'Tia', 555077001, 'aa_tia', 'telegram');
insert into pb.tg_chat (chat_id, username, first_name, lead_id, last_in_at) values (555077001, 'aa_tia', 'Tia', test.id('aa:lt'), now());
insert into pb.tg_message (chat_id, at, direction, body, auto) values (555077001, now() - interval '90 minutes', 'in', 'Which coins can I top up with?', false);
insert into pb.chat (id, key_hash, ai, path, visitor, last_in_at) values (test.id('aa:chat'), repeat('7', 64), false, '/fees', null, now());
insert into pb.chat_message (chat_id, at, sender, body) values (test.id('aa:chat'), now() - interval '40 minutes', 'visitor', 'How do I get a card?');
insert into pb.cardholder (id, email, is_test) values (test.id('aa:h'), 'aa-holder@example.org', false);
insert into pb.support_message (cardholder_id, at, direction, body) values (test.id('aa:h'), now() - interval '5 hours', 'in', 'What does a top-up cost?');
insert into pb.lead (id, name, email, source, form, message, created_at) values (test.id('aa:lead'), 'Fay', 'aa-fay@example.org', 'form', 'contact', 'Can my shop take part?', now() - interval '1 hour');

select test.eq('each conversation gets the fixed text, with no record opened; a contact form gets a To do alone', (select string_agg(x.k || ' ' || pg_temp.end_it(pg_temp.start(x.ref)), ', ' order by x.k) from (values
  ('chat', 'chat:' || test.id('aa:chat')), ('lead', 'lead:' || test.id('aa:lead')), ('support', 'support:' || test.id('aa:h')), ('tg', 'tg:555077001')) x(k, ref)),
  'chat handed_back true, lead handed_back false, support handed_back true, tg handed_back true');
select test.eq('it is in Telegram, in the chat and in the account', (select count(*) from pb.tg_message where chat_id = 555077001 and direction = 'out' and body = app._agent_hold_text() and send_status = 'queued') || ':'
  || (select count(*) from pb.chat_message where chat_id = test.id('aa:chat') and sender = 'staff' and body = app._agent_hold_text()) || ':' || (select count(*) from pb.support_message where cardholder_id = test.id('aa:h') and direction = 'out' and body = app._agent_hold_text()), '1:1:1');
select test.eq('each has one To do', pg_temp.todos(), '1111');
select test.eq('the lead stays new for a person', (select status || ':' || (owner_id is null) from pb.lead where id = test.id('aa:lt')), 'new:true');
select test.eq('the site gets the email to send', (select string_agg(m ->> 'tool' || ' ' || (m #>> '{answer,email}') || ' ' || ((m #>> '{answer,body}') = app._agent_hold_text()), ',') from jsonb_array_elements(pg_temp.op('held') -> 'mails') m where m #>> '{answer,email}' like 'aa-%'), 'reply_cardholder aa-holder@example.org true');
select test.eq('once', pg_temp.op('held') -> 'mails', '[]'::jsonb);

-- the alerts of 0120 still count them, from their own message
select test.eq('they still wait for a person', (select string_agg(conv || ' ' || who, ',' order by conv) from app._agent_held_waits() where conv in ('tg:555077001', 'support:' || test.id('aa:h'))), 'support:' || test.id('aa:h') || ' a cardholder,tg:555077001 @aa_tia');
select test.eq('since their message, not since our text', (select since between now() - interval '91 minutes' and now() - interval '89 minutes' from app._agent_held_waits() where conv = 'tg:555077001'), true);
select app.waiting_sweep();
select test.eq('after an hour the team is alerted', (select count(*) from pb.reminder where kind = 'waiting' and key like 'tg:555077001@%'), 1::bigint);
select test.eq('after four hours the Admins get the email', (select count(*) from pb.reminder where kind = 'waiting_late' and key like 'support:' || test.id('aa:h') || '@%'), 1::bigint);

-- a person writes the decision: the agent tells them, although the fixed text went out (tried and taken back, so the To dos below stay)
create function pg_temp.decided(p_conv text, p_read text, p_tool text, p_key text) returns text language plpgsql as $$
declare v uuid; r jsonb; k jsonb := jsonb_build_object(p_key, split_part(p_conv, ':', 2), 'body', 'Open the bot and press Start.'); begin
  select id into v from app.agent_item where split_part(source_ref, '@', 1) = p_conv order by created_at desc limit 1;
  perform app.agent_desk_do(test.id('staff:aa_sup'), 'answer', jsonb_build_object('id', v, 'note', 'Tell them to open the bot.'));
  update app.agent_item set status = 'running', claimed_at = now() where split_part(source_ref, '@', 1) = p_conv and status = 'queued' returning id into v;
  perform pg_temp.op('call', jsonb_build_object('id', v, 'tool', p_read, 'args', jsonb_build_object(p_key, split_part(p_conv, ':', 2)))), pg_temp.op('call', jsonb_build_object('id', v, 'tool', 'site_facts', 'args', '{}'::jsonb));
  perform pg_temp.op('call', jsonb_build_object('id', v, 'tool', p_tool, 'args', k));
  r := pg_temp.op('call', jsonb_build_object('id', v, 'tool', p_tool, 'args', k, 'confirm', true));
  raise exception using errcode = 'ZZ001', message = coalesce(r ->> 'message', case when r ? 'result' then 'sent' else r::text end);
exception when sqlstate 'ZZ001' then return sqlerrm; end $$;
select test.eq('the decision reaches them: Telegram', pg_temp.decided('tg:555077001', 'telegram_chat', 'reply_telegram', 'chat_id'), 'sent');
select test.eq('the decision reaches them: chat', pg_temp.decided('chat:' || test.id('aa:chat'), 'website_chat', 'reply_chat', 'id'), 'sent');
select test.eq('the decision reaches them: cardholder', pg_temp.decided('support:' || test.id('aa:h'), 'cardholder_messages', 'reply_cardholder', 'id'), 'sent');

-- a person answers: the To dos close
select app._inbox_reply(test.id('staff:aa_sup'), '{"chat_id":"555077001","body":"USDT, for example."}');
insert into pb.support_message (cardholder_id, at, direction, body, staff_id) values (test.id('aa:h'), now() + interval '1 second', 'out', 'See the fees page.', test.id('staff:aa_sup'));
select app.waiting_sweep(now() + interval '2 seconds');
select test.eq('a person''s answer closes the To do, the others stay open', pg_temp.todos(), '0101');

-- a new message is answered at once; a promise is refused, an answer goes out, and "done" without an answer is not done
insert into pb.chat_message (chat_id, at, sender, body) values (test.id('aa:chat'), now(), 'visitor', 'And how do I start?');
update pb.chat_message set at = now() - interval '35 minutes' where chat_id = test.id('aa:chat') and body = 'And how do I start?';
select pg_temp.start('chat:' || test.id('aa:chat')) as i \gset
create function pg_temp.say(p_item uuid, p_text text, p_yes boolean default false) returns jsonb language sql as $$ select pg_temp.op('call', jsonb_build_object('id', p_item, 'tool', 'reply_chat', 'args', jsonb_build_object('id', test.id('aa:chat'), 'body', p_text), 'confirm', p_yes)) $$;
select pg_temp.op('call', jsonb_build_object('id', :'i'::uuid, 'tool', 'website_chat', 'args', jsonb_build_object('id', test.id('aa:chat')))), pg_temp.op('call', jsonb_build_object('id', :'i'::uuid, 'tool', 'site_facts', 'args', '{}'::jsonb));
select test.ok('money is never promised', pg_temp.say(:'i', 'We will refund your top-up today.') ->> 'message' ~ 'Only a person gives money|This business never says that');
select test.ok('nor in other words', pg_temp.say(:'i', 'The next month is on us.') ->> 'message' ~ 'Only a person gives money|gives nothing away');
select test.ok('nobody is told to wait with paying', pg_temp.say(:'i', 'Please hold off on paying for now.') ->> 'message' like 'Never tell anybody to wait%');
select test.ok('an answer goes out', pg_temp.say(:'i', 'Open the bot and press Start.') ? 'preview' and pg_temp.say(:'i', 'Open the bot and press Start.', true) ? 'result');
select test.eq('an answer ends it', pg_temp.end_it(:'i', 'done'), 'done false');

-- "a person will reply" ends nothing: it opens a To do, and the clock keeps running
insert into pb.chat_message (chat_id, at, sender, body) values (test.id('aa:chat'), now(), 'visitor', 'Can I pick the picture on my card?');
update pb.chat_message set at = now() - interval '20 minutes' where chat_id = test.id('aa:chat') and body = 'Can I pick the picture on my card?';
update app.agent_item set finished_at = finished_at - interval '1 minute' where finished_at is not null;
select pg_temp.start('chat:' || test.id('aa:chat')) as k \gset
select pg_temp.op('call', jsonb_build_object('id', :'k'::uuid, 'tool', 'website_chat', 'args', jsonb_build_object('id', test.id('aa:chat')))), pg_temp.op('call', jsonb_build_object('id', :'k'::uuid, 'tool', 'site_facts', 'args', '{}'::jsonb));
select test.ok('the words go out', pg_temp.say(:'k', 'A person on our team will check it and write to you here.') ? 'preview' and pg_temp.say(:'k', 'A person on our team will check it and write to you here.', true) ? 'result');
select test.eq('an agent that leaves it to a person hands it over', pg_temp.end_it(:'k', 'done') || pg_temp.todos(), 'handed_back false0101');
select test.ok('and they still wait', exists (select 1 from app._agent_held_waits() where conv = 'chat:' || test.id('aa:chat')));
select test.ok('a chat id that is no number is refused in words', not app._person_only_conv('tg:abc'));

-- "only a person writes to them": the mark of the account
select pg_temp.op('sweep');
insert into pb.support_message (cardholder_id, at, direction, body) values (test.id('aa:h'), now() + interval '2 seconds', 'in', 'One more question, please.');
update pb.support_message set at = now() - interval '20 minutes' where cardholder_id = test.id('aa:h') and body like 'One more%';
select pg_temp.start('support:' || test.id('aa:h')) as j \gset
select test.eq('done is refused while they wait', pg_temp.end_it(:'j', 'done'), 'handed_back false');
select app.agent_desk_do(test.id('staff:aa_sup'), 'person_only', jsonb_build_object('id', :'j'::uuid));
select test.ok('the account carries the mark', (select person_only from pb.cardholder where id = test.id('aa:h')));
select test.throws('no agent is sent back to them', format($$select app.agent_desk_do(%L, 'answer', '{"id":"%s","note":"Say yes."}')$$, test.id('staff:aa_sup'), :'j'), 'Only a person writes');
select app.agent_desk_do(test.id('staff:aa_sup'), 'agents_again', jsonb_build_object('id', :'j'::uuid));
select test.ok('and it comes off', (select not person_only from pb.cardholder where id = test.id('aa:h')));
select test.throws('nobody is marked who is not known yet', format($$select app._agent_leave(%L, 'chat:%s', true)$$, test.id('staff:aa_sup'), test.id('aa:chat')), 'We do not know who this is');
select test.ok('nothing here is open to the server role or a browser', not has_table_privilege('service_role', 'app.agent_hold_mail', 'select') and not has_function_privilege('service_role', 'app._agent_hold(app.agent_item)', 'execute') and not has_function_privilege('anon', 'app._agent_handbacks(timestamptz)', 'execute'));
update app.agent_role set enabled = false where true;

-- "we have passed your question on" says it too (a real answer of Dec 26)
select test.ok('a person must act after: ' || x, app._agent_says_person(x)) from unnest(array['A late arrival at 21:00 is decided by our team, so we have passed your question on.', 'I have passed your questions along.', 'I''ve asked our team about the crib.', 'We are passing this on to the owner.', 'We''ve passed on your question.', 'Your question has been passed on to our team.', 'I have let the team know.', 'I have flagged this for our team.', 'I am checking with our team.', 'I''ve asked the owner.', 'I will pass this on.']) x;
select test.ok('nobody waits after: ' || x, not app._agent_says_person(x)) from unnest(array['Our team writes the price after seeing the details, and the quote is free.', 'Once you send your dates, we have passed that on in a minute.', 'We have sent it to your email on Monday.', 'The keys are passed on at check-in.', 'We asked our team to always wear shoe covers.', 'We are handing it over at check-in.', 'We passed them on to you with no markup.', 'We have shared this link to our pricing page.']) x;
-- more ways to give something away, and what may still be said
select test.ok('gives something away too: ' || b, app._agent_gives(lower(b), lower(b)) is not null) from unnest(array[
  'You will be paid in 2 days.', 'You''ll get paid tomorrow.', 'We extended your offer by a week.', 'We can hold that price for you until Friday.', 'Your offer is good for two more days.', 'We will top up your offer.', 'I can bump up the price for you.',
  'There is a bonus for you.', 'You get a bonus with this one.', 'We''ll match that price.', 'We can beat their offer.', 'We owe you one.', 'Expect something extra in your payout.', 'Your money is on its way.', 'Your payout will arrive on Monday.',
  'We''ll add a bonus if you accept today.', 'If you send it this week we''ll top up your offer.', 'Accept today and we''ll give you a bonus, no strings.', 'We''ve upped your offer.', 'We''ll increase our offer for you.', 'We''ll bump it up a bit.', 'We''ll give you a bit extra.', 'You''ll get more than the quote.',
  'I''ve extended it for you by 3 days.', 'Your offer has been extended to Friday.', 'We''ll extend the deadline.', 'We''ll honour that price for another week.', 'I''ve given you until Friday.', 'You will have your money by Friday.', 'Your money should reach you by Friday.', 'The money will be in your account tomorrow.', 'Your payment is being sent today.', 'We''ll pay you today.']) b;
select test.eq('may still be said: ' || b, app._agent_gives(lower(b), lower(b)), null) from unnest(array[
  'Your offer is on your page, with its last day.', 'You can extend your rental on its page.', 'We do not match prices.', 'We cannot extend the offer.', 'There is no bonus.', 'You are paid by e-Transfer after we inspect the device.', 'We keep your booking details on your page.',
  'We match you with a host near you.', 'Your order is on its way.', 'We hold the deposit on your card.', 'The price is open to see on the page.', 'We raise the ladder at the front.', 'You need a little extra time to set it up.', 'Accept the offer on your page, then send the device.',
  'We keep the price list on our site.', 'You are paid by bank transfer.', 'We match the offer to the condition of your phone.', 'We''ll keep your booking for 24 hours while you pay.', 'We can match your price list to the area.', 'We''ll send a bonus card with your flyers.', 'We pay you by e-Transfer once the device is checked.', 'Ask us, and we do not extend offers.']) b;

-- REQ-142 and REQ-143 on this site's own chat: who writes again after the agent read it is seen, also when the item was closed
create temp table six_i as select i.id, i.source_ref from app.agent_item i join app.agent_call c on c.item_id = i.id and c.state = 'read' and c.theirs is not null join app.agent_tool t on t.role = i.role and t.tool = c.tool and t.tag = 'chat'
  where i.source = 'inbox' order by i.id limit 1;
select test.eq('their words in our chat are known', (select count(*) from six_i), 1::bigint);
update app.agent_call c set theirs = app._agent_wrote_again(i) from app.agent_item i join six_i s on s.id = i.id where c.item_id = i.id and c.theirs is not null and app._agent_wrote_again(i) is not null; -- the checks above wrote in this chat after the read
select test.ok('nothing new: nothing to read again', app._agent_wrote_again(i) is null) from app.agent_item i join six_i s on s.id = i.id where i.status <> 'queued';
do $$ declare m pb.chat_message; begin
  select x.* into m from pb.chat_message x, six_i s where to_jsonb(x)::text like '%' || substring(s.source_ref from '[0-9a-f-]{36}') || '%' and coalesce(to_jsonb(x) ->> 'sender', to_jsonb(x) ->> 'author') in ('visitor', 'guest') limit 1;
  insert into pb.chat_message overriding system value select (jsonb_populate_record(m, jsonb_build_object('body', 'One more thing: do you work on Sunday?', 'at', clock_timestamp(), 'created_at', clock_timestamp(),
    'id', case when pg_typeof(m.id)::text = 'uuid' then to_jsonb(gen_random_uuid()) else (select to_jsonb(max((to_jsonb(y) ->> 'id')::bigint) + 100000) from pb.chat_message y) end))).*;
end $$;
select test.ok('and their new message is seen', app._agent_wrote_again(i) is not null) from app.agent_item i join six_i s on s.id = i.id;
select test.ok('the website''s AI never says it: ' || x, app.site_words_error(x) is not null) from unnest(array['Your deposit has been paid in full.', 'We will refund you today.', 'You still owe the rest.']) x;
select test.ok('and this it may say', app.site_words_error('Yes, we work on Sundays. Everything is on our website.') is null);
drop table six_i;

-- a lead nobody answered is found for 60 days
do $$ declare v uuid; v2 uuid; begin
  insert into pb.lead (name, email, message, created_at) values ('Old Asker', 'old.asker@' || 'agents-guest.ca', 'Do you still answer?', now() - interval '40 days') returning id into v;
  insert into pb.lead (name, email, message, created_at) values ('Older Asker', 'older.asker@' || 'agents-guest.ca', 'Do you still answer?', now() - interval '70 days') returning id into v2;
  perform test.ok('a lead of 40 days ago without an answer is still found', exists (select 1 from app.agent_role r, app._agent_work(r.role) w where w.source = 'inbox' and w.ref like 'lead:' || v || '@%'));
  perform test.ok('one of 70 days ago is left', not exists (select 1 from app.agent_role r, app._agent_work(r.role) w where w.source = 'inbox' and w.ref like 'lead:' || v2 || '@%'));
end $$;
