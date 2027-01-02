-- One conversation a person over every channel, what the team decides about it, slow pages and failed jobs (0138).
select test.suite('one person');
select set_config('app.staff_role', 'support', false);
select test.mk_staff('op:sup'), test.mk_staff('op:two'), test.mk_staff('op:adm', 'admin');
create function pg_temp.rows(p jsonb) returns setof jsonb language sql as $$ select x from jsonb_array_elements(app._inbox_list(test.id('staff:op:sup'), p || '{"people":"1"}')) x $$;
create function pg_temp.pane(p_channel text, p_ref text) returns jsonb language sql as $$ select app._desk_person(test.id('staff:op:sup'), jsonb_build_object('channel', p_channel, 'ref', p_ref)) $$;
create function pg_temp.mark(p_who text, p_do text, p_channel text, p_ref text, p jsonb default '{}') returns jsonb language sql as $$ select app._inbox_mark(test.id('staff:' || p_who), p || jsonb_build_object('do', p_do, 'channel', p_channel, 'ref', p_ref)) $$;

-- Ann: an account with Telegram, a question to support, and a website chat where she typed her address
insert into pb.cardholder (id, email, telegram_user_id, telegram_username) values (test.id('op:ann'), 'op-ann@example.test', 880000001, 'opann'), (test.id('op:bob'), 'op-bob@example.test', null, null);
insert into pb.tg_chat (chat_id, username, status, last_in_at) values (880000001, 'opann', 'open', now() - interval '20 minutes'), (880000009, 'opelse', 'open', now() - interval '5 minutes');
insert into pb.tg_message (chat_id, direction, body, at) values (880000001, 'in', 'Opword telegram', now() - interval '20 minutes'), (880000009, 'in', 'Hello there', now() - interval '5 minutes');
insert into pb.support_message (cardholder_id, direction, body, at) values (test.id('op:ann'), 'in', 'Opword support', now() - interval '40 minutes');
insert into pb.chat (id, key_hash, contact_email, ai, last_in_at) values (test.id('op:chat'), repeat('9a', 32), 'op-ann@example.test', false, now() - interval '30 minutes');
insert into pb.chat_message (chat_id, sender, body, at) values (test.id('op:chat'), 'visitor', 'Opword chat', now() - interval '30 minutes');
insert into pb.lead (id, name, email, source, form, message, status, created_at) values (test.id('op:form'), 'Op Form', 'op-form@example.test', 'form', 'contact', 'Opword form', 'new', now() - interval '50 minutes');

select test.eq('her support question and her Telegram are one row, the longest wait opens', (select string_agg((x ->> 'channel') || ' ' || (x ->> 'also') || ' ' || (x ->> 'waits'), '; ') from pg_temp.rows('{}') x where x ->> 'who' = 'op-ann@example.test'), 'support ["telegram"] 2');
select test.eq('a chat where somebody typed her address is not hers', (select x ->> 'who' from pg_temp.rows('{}') x where x ->> 'ref' = test.id('op:chat')::text), 'Website visitor');
select test.eq('a contact form is in the inbox', (select (x ->> 'channel') || ' ' || (x ->> 'line') from pg_temp.rows('{"channel":"lead"}') x where x ->> 'ref' = test.id('op:form')::text), 'lead Opword form');
select test.eq('an app that is not updated yet still gets one row a conversation and no forms', (select string_agg(distinct x ->> 'channel', ' ' order by x ->> 'channel') from jsonb_array_elements(app._inbox_list(test.id('staff:op:sup'), '{}')) x where x ->> 'line' like 'Opword%'), 'chat support telegram');
select test.eq('the number in the menu counts people', (app._menu_counts(test.id('staff:op:sup'), '{}') ->> 'inbox')::bigint, (select count(*) from pg_temp.rows('{}')));
select test.eq('search reads the words of every channel', (select count(*) from pg_temp.rows('{"q":"opword"}')), 3::bigint);
select test.eq('and a name or an address', (select string_agg(x ->> 'who', ' ') from pg_temp.rows('{"q":"op-ann@"}') x where x ->> 'channel' <> 'chat'), 'op-ann@example.test');
select test.eq('a percent sign is only a sign', (select count(*) from pg_temp.rows('{"q":"%%"}')), 0::bigint);

-- a suggestion, a yes, and back
select test.eq('the account is only suggested', (select (x -> 'guess' ->> 'name') || ' ' || jsonb_typeof(x -> 'holder') from pg_temp.pane('chat', test.id('op:chat')::text) x), 'op-ann@example.test null');
select test.throws('another account than the suggested one is refused', $$select pg_temp.mark('op:sup', 'link', 'chat', test.id('op:chat')::text, jsonb_build_object('holder', test.id('op:bob')))$$, 'This suggestion is gone. Open the conversation again.');
select pg_temp.mark('op:sup', 'link', 'chat', test.id('op:chat')::text, jsonb_build_object('holder', test.id('op:ann')));
select test.eq('after a yes the chat is in her conversation', (select (x ->> 'also') || ' ' || (x ->> 'waits') from pg_temp.rows('{}') x where x ->> 'who' = 'op-ann@example.test'), '["chat", "telegram"] 3');
select test.eq('with who linked it, and all three to open', (select (x -> 'linked' ->> 'by' is not null)::text || ' ' || (x -> 'holder' ->> 'id' = test.id('op:ann')::text)::text || ' ' || jsonb_array_length(x -> 'threads') from pg_temp.pane('chat', test.id('op:chat')::text) x), 'true true 3');
select test.eq('it is in the audit log', (select detail ->> 'cardholder' from pb.audit_log where action = 'inbox_link' and target_id = 'chat:' || test.id('op:chat')), test.id('op:ann')::text);
select test.eq('her history has every channel, newest first', (select string_agg(x ->> 'channel', ' ' order by n) from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('holder', test.id('op:ann')))) with ordinality y(x, n)), 'telegram chat support');
select pg_temp.mark('op:sup', 'unlink', 'chat', test.id('op:chat')::text);
select test.eq('undone: apart again and not suggested a second time', (select jsonb_typeof(x -> 'holder') || ' ' || jsonb_typeof(x -> 'guess') from pg_temp.pane('chat', test.id('op:chat')::text) x), 'null null');
-- emails of the account are in the history, sign-in emails never
insert into pb.notification_outbox (code, to_address, subject, html, body_text, category) values ('cardholder_magic_link', 'op-ann@example.test', 'Op sign-in', 'x', 'x', 'transactional'), ('card_issued', 'op-ann@example.test', 'Op card is ready', 'x', 'x', 'transactional');
select test.eq('an email about the card shows, a sign-in email does not', (select string_agg(x ->> 'body', ', ') from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('holder', test.id('op:ann')))) x where x ->> 'channel' = 'email'), 'Op card is ready');
select test.eq('a lead has a history of its own', (select string_agg(x ->> 'body', ', ') from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('lead', test.id('op:form')))) x), 'Opword form');

-- who has it
select pg_temp.mark('op:sup', 'take', 'telegram', '880000009');
select test.eq('it is under Mine', (select count(*) from pg_temp.rows('{"show":"mine"}') x where x ->> 'ref' = '880000009'), 1::bigint);
select test.ok('a colleague does not take it by accident', (select count(*) = 0 from pb.inbox_state where conv = 'tg:880000009' and taken_by is distinct from test.id('staff:op:sup')));
select test.throws('without saying so', $$select pg_temp.mark('op:two', 'take', 'telegram', '880000009')$$, 'has this conversation.');
select test.throws('and cannot give back what is not theirs', $$select pg_temp.mark('op:two', 'give_back', 'telegram', '880000009')$$, 'You do not have this conversation.');
select test.eq('the agents leave it alone', app._inbox_taken('tg:880000009'), true);
select pg_temp.mark('op:sup', 'give_back', 'telegram', '880000009');
select test.eq('given back', app._inbox_taken('tg:880000009'), false);
select test.throws('an agent decides none of this', format($$select app._inbox_mark(%L, '{"do":"take","channel":"telegram","ref":"880000009"}')$$, (select staff_id from app.agent_role where staff_id is not null limit 1)), 'A person decides this one.');
select test.throws('a conversation that is not there', $$select pg_temp.mark('op:sup', 'take', 'chat', '00000000-0000-4000-8000-00000000dead')$$, 'That conversation is not here any more.');
select test.throws('a case ends with a decision', format($$select pg_temp.mark('op:sup', 'no_answer', 'case', %L)$$, (select id from pb.card_case limit 1)), 'A case ends with a decision. Open the case to decide it.');

-- no answer needed
select app._todo('Reply in Telegram: opelse', '/staff/inbox/880000009', 'inbox', 'tg:880000009');
select test.eq('the agents see it wait', (select count(*) from app._agent_waits('tg:880000009')), 1::bigint);
select pg_temp.mark('op:sup', 'no_answer', 'telegram', '880000009');
select test.eq('it waits no more, for the team or for an agent, and its To do is done', (select count(*) from pg_temp.rows('{}') x where x ->> 'ref' = '880000009') + (select count(*) from app._agent_waits('tg:880000009')) + (select count(*) from pb.todo where dedupe = 'tg:880000009' and done_at is null), 0::bigint);
insert into pb.tg_message (chat_id, direction, body, at) values (880000009, 'in', 'One more thing', clock_timestamp() + interval '1 second');
update pb.tg_chat set last_in_at = clock_timestamp() + interval '1 second' where chat_id = 880000009;
select test.eq('the next message waits again, alone', (select count(*) from pg_temp.rows('{}') x where x ->> 'ref' = '880000009') || ' ' || (select n from app._agent_waits('tg:880000009')), '1 1');

-- an account that is erased takes what a colleague linked to it
select set_config('app.actor', '', false);
insert into pb.cardholder (id, email, status, deletion_requested_at, delete_due_at) values (test.id('op:gone'), 'op-gone@example.test', 'closed', now() - interval '40 days', now() - interval '1 minute');
insert into pb.chat (id, key_hash, last_in_at) values (test.id('op:gchat'), repeat('9b', 32), now());
insert into pb.inbox_state (conv, link_to, linked_by) values ('chat:' || test.id('op:gchat'), test.id('op:gone'), test.id('staff:op:sup'));
select app.deletion_erase(test.id('op:gone'));
select test.eq('the linked chat and what we kept about it are gone', (select count(*) from pb.chat where id = test.id('op:gchat')) + (select count(*) from pb.inbox_state where link_to = test.id('op:gone') or conv = 'chat:' || test.id('op:gchat')), 0::bigint);

-- slow pages: a pattern and a time, nothing else
select test.eq('a page with a record or a search in it is left out', app.page_time_add('[{"route":"/staff/inbox","ms":9000},{"route":"/staff/leads?q=ann","ms":9000},{"route":"/staff/x","ms":"9"}]'), 1);
delete from pb.page_time;
insert into pb.page_time (at, route, ms) select now() - interval '1 day', '/staff/inbox', 6000 from generate_series(1, 5) union all select now() - interval '1 day', '/staff/todos', 100 from generate_series(1, 9) union all select now() - interval '1 day', '/staff/leads', 9000 from generate_series(1, 4);
select test.eq('one page was slow; four openings say nothing', app.slow_pages_tick(now()), 1);
select test.eq('a day is never told twice', app.slow_pages_tick(now()), 0);
select test.eq('one To do for the Admins, with the page and the time', (select title || ' ' || url || ' ' || admin_only from pb.todo where source = 'slow_pages' and done_at is null), 'Slow team pages on ' || to_char((now() at time zone 'America/Toronto')::date - 1, 'FMMonth FMDD') || ': /staff/inbox 6.0 s (opened 5 times) /admin/health true');
insert into pb.page_time (at, route, ms) select now(), '/staff/inbox', 7000 from generate_series(1, 5);
select app.slow_pages_tick(now() + interval '1 day');
select test.eq('the next slow day writes in the same To do', (select count(*) || ' ' || bool_and(title like '%7.0 s%') from pb.todo where source = 'slow_pages'), '1 true');

-- a failed job stays until its next good run
delete from pb.heal_tick_run;
select app.heal_tick_report('[{"name":"op_daily","ok":false,"error":"boom"}]', now() - interval '20 hours');
select test.eq('a daily job that failed is still a problem 20 hours later', (select count(*) from app._heal_signals(now()) where key = 'op_daily'), 1::bigint);
select app.heal_tick_report('[{"plan":["op_daily","op_other"]}]');
select test.eq('while it is in the plan', (select count(*) from app._heal_signals(now()) where key = 'op_daily'), 1::bigint);
select app.heal_tick_report('[{"plan":["op_other"]}]');
select test.eq('and forgotten when it is taken out', (select count(*) from app._heal_signals(now()) where key = 'op_daily'), 0::bigint);
