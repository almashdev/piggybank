-- One conversation a person over every channel, email too, and what the team decides about it (0151, REQ-095).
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

-- a message that came while they read it: the button sends the time of the newest one on the screen
select pg_sleep(1.1);
select pg_temp.mark('op:sup', 'no_answer', 'telegram', '880000009', jsonb_build_object('at', clock_timestamp() - interval '1 minute'));
select test.eq('it still waits, for the team and for the agents', (select count(*) from pg_temp.rows('{}') x where x ->> 'ref' = '880000009') || ' ' || (select count(*) from app._agent_waits('tg:880000009')), '1 1');
select pg_temp.mark('op:sup', 'no_answer', 'telegram', '880000009', jsonb_build_object('at', clock_timestamp() + interval '1 day'));
select test.ok('a clock that is ahead marks nothing in the future', (select done_at <= clock_timestamp() from pb.inbox_state where conv = 'tg:880000009'));

-- a stranger who types her address in the chat: the chat gets HER lead (found by the address) and is still not hers
insert into pb.lead (id, name, email, source, telegram_user_id, telegram_username, message, status) values (test.id('op:annlead'), 'Op Ann', 'op-ann@example.test', 'telegram', 880000001, 'opann', null, 'contacted');
update pb.tg_chat set lead_id = test.id('op:annlead') where chat_id = 880000001;
insert into pb.visitor (id) values ('opstranger0001'), ('opform00000001');
insert into pb.chat (id, key_hash, visitor, contact_email, lead_id, ai, last_in_at) values (test.id('op:strange'), repeat('9c', 32), 'opstranger0001', 'op-ann@example.test', test.id('op:annlead'), false, now() - interval '3 minutes');
insert into pb.chat_message (chat_id, sender, body, at) values (test.id('op:strange'), 'visitor', 'Opstrange words', now() - interval '3 minutes');
update pb.lead set visitor = 'opstranger0001', message = 'Opstrange form words' where id = test.id('op:annlead');
select test.eq('a chat with her lead is a conversation of its own', (select (x ->> 'also') || ' ' || (x ->> 'refs') from pg_temp.rows('{}') x where x ->> 'ref' = test.id('op:strange')::text), '[] ["chat:' || test.id('op:strange') || '"]');
select test.eq('and her row does not count it', (select (x ->> 'also') || ' ' || (x ->> 'waits') from pg_temp.rows('{}') x where x ->> 'who' = 'op-ann@example.test'), '["telegram"] 2');
select test.eq('her account is only suggested beside it', (select (x -> 'guess' ->> 'id') || ' ' || jsonb_typeof(x -> 'holder') || ' ' || jsonb_array_length(x -> 'threads') from pg_temp.pane('chat', test.id('op:strange')::text) x), test.id('op:ann') || ' null 1');
select test.eq('the words of the stranger are not in her history', (select count(*) from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('holder', test.id('op:ann')))) x where x ->> 'body' like 'Opstrange%'), 0::bigint);
select test.eq('nor in that of her Telegram lead, chat and all', (select count(*) from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('lead', test.id('op:annlead')))) x where x ->> 'channel' = 'chat'), 0::bigint);
select pg_temp.mark('op:sup', 'link', 'chat', test.id('op:strange')::text, jsonb_build_object('holder', test.id('op:ann')));
select test.eq('a yes puts it there', (select count(*) from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('holder', test.id('op:ann')))) x where x ->> 'body' = 'Opstrange words'), 1::bigint);
select pg_temp.mark('op:sup', 'unlink', 'chat', test.id('op:strange')::text);
select test.eq('and undo takes it out again', (select jsonb_typeof(x -> 'holder') || ' ' || jsonb_array_length(x -> 'threads') from pg_temp.pane('chat', test.id('op:strange')::text) x), 'null 1');
update pb.lead set visitor = 'opform00000001' where id = test.id('op:form');
insert into pb.chat (id, key_hash, visitor, lead_id, last_in_at) values (test.id('op:fchat'), repeat('9d', 32), 'opform00000001', null, now());
insert into pb.chat_message (chat_id, sender, body) values (test.id('op:fchat'), 'visitor', 'Same browser');
select test.eq('a lead keeps the chats of the same browser', (select count(*) from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), jsonb_build_object('lead', test.id('op:form')))) x where x ->> 'body' = 'Same browser'), 1::bigint);

-- a lead is taken by its owner, with the rules of the Leads page
select test.eq('nobody has it', (select jsonb_typeof(x -> 'taken') || ' ' || (x ->> 'mine') || ' ' || (x ->> 'may_take') || ' ' || (x ->> 'waits') from pg_temp.pane('lead', test.id('op:form')::text) x), 'null false true true');
select pg_temp.mark('op:sup', 'take', 'lead', test.id('op:form')::text);
select test.eq('Take it makes them the owner, on Leads too', (select owner_id from pb.lead where id = test.id('op:form')), test.id('staff:op:sup'));
select test.eq('and it is under Mine', (select x ->> 'mine' from pg_temp.rows('{"show":"mine"}') x where x ->> 'ref' = test.id('op:form')::text), 'true');
select test.throws('a colleague is refused in the words of Leads', $$select pg_temp.mark('op:two', 'take', 'lead', test.id('op:form')::text)$$, 'This lead already has an owner.');
select test.eq('and is not offered it', (app._desk_person(test.id('staff:op:two'), jsonb_build_object('channel', 'lead', 'ref', test.id('op:form'))) ->> 'may_take'), 'false');
select test.throws('nor can they give it back', $$select pg_temp.mark('op:two', 'give_back', 'lead', test.id('op:form')::text)$$, 'You do not own this lead.');
select set_config('app.staff_role', 'admin', false);
select test.throws('an Admin hears who has it first', $$select pg_temp.mark('op:adm', 'take', 'lead', test.id('op:form')::text)$$, 'has this lead.');
select set_config('app.staff_role', 'support', false);
select pg_temp.mark('op:sup', 'give_back', 'lead', test.id('op:form')::text);
select test.ok('given back it has no owner', (select owner_id is null from pb.lead where id = test.id('op:form')));
-- no answer needed on a lead holds wherever a new lead is counted
create temp table op_n as select (app._menu_counts(test.id('staff:op:sup'), '{}') ->> 'leads')::int as menu, (app._dashboard(test.id('staff:op:sup'), '{}') ->> 'leads_unowned')::int as dash;
select test.ok('before: on Unanswered and on the work list', app._d_unanswered(test.id('staff:op:sup'), '{}')::text like '%' || test.id('op:form') || '%' and app._work_list(test.id('staff:op:sup'), '{}')::text like '%' || test.id('op:form') || '%');
select pg_temp.mark('op:sup', 'no_answer', 'lead', test.id('op:form')::text, jsonb_build_object('at', (select app._lead_json(l) ->> 'last_in_at' from pb.lead l where id = test.id('op:form'))));
select test.ok('after: on neither', app._d_unanswered(test.id('staff:op:sup'), '{}')::text not like '%' || test.id('op:form') || '%' and app._work_list(test.id('staff:op:sup'), '{}')::text not like '%' || test.id('op:form') || '%');
select test.eq('and out of the counts', (select (menu - (app._menu_counts(test.id('staff:op:sup'), '{}') ->> 'leads')::int) || ' ' || (dash - (app._dashboard(test.id('staff:op:sup'), '{}') ->> 'leads_unowned')::int) from op_n), '1 1');
select app.job_leads_unassigned();
select test.eq('no alert and no To do asks for an owner', (select count(*) from pb.todo where dedupe = 'lead:' || test.id('op:form') and done_at is null) + (select count(*) from pb.alert where dedupe = 'unassigned:' || test.id('op:form')), 0::bigint);
select test.eq('the button to undo it is there', (select x ->> 'done' from pg_temp.pane('lead', test.id('op:form')::text) x), 'true');
update pb.lead set last_in_at = clock_timestamp() where id = test.id('op:form');
select test.ok('the lead writes again: it waits again everywhere', (select x ->> 'waits' from pg_temp.pane('lead', test.id('op:form')::text) x) = 'true' and app._d_unanswered(test.id('staff:op:sup'), '{}')::text like '%' || test.id('op:form') || '%');
-- a website chat that was marked so is not unanswered on its own page either
select pg_temp.mark('op:sup', 'no_answer', 'chat', test.id('op:strange')::text);
select test.eq('the page of website chats agrees', (select x ->> 'waiting' from jsonb_array_elements(app._chats(test.id('staff:op:sup'), '{}')) x where x ->> 'id' = test.id('op:strange')::text), 'false');

-- the lists read the newest 500 of a channel: an old conversation opens with its person and is found
insert into pb.cardholder (id, email, telegram_user_id) values (test.id('op:old'), 'op-old@example.test', 880000002);
insert into pb.tg_chat (chat_id, username, status, last_in_at, last_out_at) values (880000002, 'opold', 'open', now() - interval '900 days', now() - interval '899 days');
insert into pb.tg_message (chat_id, direction, body, at, send_status) values (880000002, 'in', 'Opancient words', now() - interval '900 days', null), (880000002, 'out', 'Answered', now() - interval '899 days', 'sent');
insert into pb.support_message (cardholder_id, direction, body, at) values (test.id('op:old'), 'in', 'Old and waiting', now() - interval '1 minute');
insert into pb.tg_chat (chat_id, username, status, last_in_at) select 881000000 + g, 'opmany' || g, 'closed', now() - interval '1 day' from generate_series(1, 510) g;
select test.eq('beyond the newest 500 it still opens as hers', (select (x -> 'holder' ->> 'name') || ' ' || jsonb_array_length(x -> 'threads') from pg_temp.pane('telegram', '880000002') x), 'op-old@example.test 2');
select test.eq('and her other conversation lists it', (select count(*) from jsonb_array_elements((select x -> 'threads' from pg_temp.pane('support', test.id('op:old')::text) x)) t where t ->> 'ref' = '880000002'), 1::bigint);
select test.eq('search finds its words', (select (x ->> 'who') || ' ' || (x ->> 'refs' like '%telegram:880000002%') from pg_temp.rows('{"q":"opancient"}') x), 'op-old@example.test true');
delete from pb.tg_chat where chat_id between 881000001 and 881000510;

-- an account that is erased takes what a colleague linked to it
select set_config('app.actor', '', false);
insert into pb.cardholder (id, email, status, deletion_requested_at, delete_due_at) values (test.id('op:gone'), 'op-gone@example.test', 'closed', now() - interval '40 days', now() - interval '1 minute');
insert into pb.chat (id, key_hash, last_in_at) values (test.id('op:gchat'), repeat('9b', 32), now());
insert into pb.inbox_state (conv, link_to, linked_by) values ('chat:' || test.id('op:gchat'), test.id('op:gone'), test.id('staff:op:sup'));
insert into pb.tg_chat (chat_id, username, status, last_in_at) values (880000077, 'opgone', 'open', now()), (880000078, 'opother', 'open', now());
insert into pb.tg_message (chat_id, direction, body) values (880000077, 'in', 'Opgone telegram');
insert into pb.cardholder (id, email, telegram_user_id) values (test.id('op:other'), 'op-other@example.test', 880000078);
insert into pb.inbox_state (conv, link_to, linked_by) values ('tg:880000077', test.id('op:gone'), test.id('staff:op:sup')), ('tg:880000078', test.id('op:gone'), test.id('staff:op:sup'));
select app._todo('Reply in Telegram: opgone', '/staff/inbox/880000077', 'inbox', 'tg:880000077');
select app.deletion_erase(test.id('op:gone'));
select test.eq('a linked Telegram chat goes with its words and its To do', (select count(*) from pb.tg_chat where chat_id = 880000077) + (select count(*) from pb.tg_message where chat_id = 880000077) + (select count(*) from pb.inbox_state where conv = 'tg:880000077') + (select count(*) from pb.todo where dedupe = 'tg:880000077'), 0::bigint);
select test.eq('one that is the sign-in of another account stays', (select count(*) from pb.tg_chat where chat_id = 880000078), 1::bigint);
select test.eq('the linked chat and what we kept about it are gone', (select count(*) from pb.chat where id = test.id('op:gchat')) + (select count(*) from pb.inbox_state where link_to = test.id('op:gone') or conv = 'chat:' || test.id('op:gchat')), 0::bigint);

-- ---- email. Dora has an account with Telegram; emails come from her address, and the From line proves nothing
create function pg_temp.mail(n text, p_from text, p_subject text, p_body text, p jsonb default '{}') returns text language sql as $$
  select app.mail_in(jsonb_build_object('ses_id', 'op-' || n, 'message_id', '<op-' || n || '@mail.people.example>', 'from', p_from, 'name', 'Op Writer', 'subject', p_subject, 'body', p_body, 'proven', false) || p) ->> 'thread' $$;
create function pg_temp.hist(p jsonb) returns setof jsonb language sql as $$ select x from jsonb_array_elements(app._person_history(test.id('staff:op:sup'), p)) x $$;
select set_config('app.staff_role', 'support', false);
insert into pb.cardholder (id, email, telegram_user_id, telegram_username) values (test.id('op:dora'), 'op-dora@people.example', 880000101, 'opdora');
insert into pb.lead (id, name, source, telegram_user_id, telegram_username, status) values (test.id('op:doralead'), 'Dora in Telegram', 'telegram', 880000101, 'opdora', 'contacted');
insert into pb.support_message (cardholder_id, direction, body, at) values (test.id('op:dora'), 'in', 'Opdora support', now() - interval '3 hours');
select pg_temp.mail('d1', 'op-dora@people.example', 'My card', 'Opmail first') as d1, pg_temp.mail('d2', 'op-dora@people.example', 'Another thing', 'Opmail second') as d2 \gset
select test.eq('two emails from one address are one row, and not hers', (select string_agg((x ->> 'who') || ' ' || (x ->> 'waits') || ' ' || (x ->> 'refs' like '%' || :'d1' || '%') || ' ' || (x ->> 'refs' like '%' || :'d2' || '%') || ' ' || (x ->> 'also'), ';') from pg_temp.rows('{"channel":"email"}') x where x ->> 'ref' in (:'d1', :'d2')), 'Op Writer 2 true true []');
select test.eq('her own row does not count them', (select (x ->> 'also') || ' ' || (x ->> 'waits') from pg_temp.rows('{}') x where x ->> 'who' = 'op-dora@people.example'), '[] 1');
select pg_temp.pane('email', :'d1') as pane \gset
select test.eq('beside an email her account is only suggested', ((:'pane'::jsonb) ->> 'by_address') || ' ' || ((:'pane'::jsonb) #>> '{guess,id}') || ' ' || jsonb_typeof((:'pane'::jsonb) -> 'holder') || ' ' || jsonb_array_length((:'pane'::jsonb) -> 'threads'), 'true ' || test.id('op:dora') || ' null 2');
select test.ok('nothing of the account is in it, nor her Telegram lead', :'pane' !~ 'balance_cents|"tier"|Dora in Telegram|opdora"');
select test.eq('her history has the emails, each marked as not verified', (select string_agg((x ->> 'channel') || ':' || (x ->> 'unsure') || ':' || replace(x ->> 'body', E'\n', '/'), ' | ' order by x ->> 'body') from pg_temp.hist(jsonb_build_object('holder', test.id('op:dora'))) x where x ->> 'body' like '%Op%'), 'email:true:Another thing/Opmail second | email:true:My card/Opmail first | support:false:Opdora support');
select test.eq('search finds the words of an email, and the address', (select count(*) from pg_temp.rows('{"q":"opmail second"}') x where x ->> 'refs' like '%' || :'d2' || '%') || ' ' || (select count(*) from pg_temp.rows('{"q":"op-dora@"}') x where x ->> 'channel' = 'email'), '1 1');
-- a yes, for every conversation from that address, and back
select pg_temp.mark('op:sup', 'link', 'email', :'d1', jsonb_build_object('holder', test.id('op:dora')));
select test.eq('after a yes it is one conversation with her support question', (select (x ->> 'channel') || ' ' || (x ->> 'also') || ' ' || (x ->> 'waits') from pg_temp.rows('{}') x where x ->> 'who' = 'op-dora@people.example'), 'support ["email"] 3');
select test.eq('beside the email stands who it is, and nothing that is in the account', (select string_agg(k, ' ' order by k) from jsonb_object_keys(pg_temp.pane('email', :'d2') -> 'holder') k), 'id name person_only');
select test.eq('and the emails in her history are no longer in doubt', (select bool_or((x ->> 'unsure')::boolean) from pg_temp.hist(jsonb_build_object('holder', test.id('op:dora'))) x), false);
select pg_temp.mark('op:sup', 'unlink', 'email', :'d2');
select test.eq('undone for both, not suggested again, and out of her history', (select count(*) from pb.inbox_state where conv in ('mail:' || :'d1', 'mail:' || :'d2') and link_to is null and not_them = test.id('op:dora')) || ' ' || jsonb_typeof(pg_temp.pane('email', :'d1') -> 'guess') || ' ' || (select count(*) from pg_temp.hist(jsonb_build_object('holder', test.id('op:dora'))) x where x ->> 'channel' = 'email'), '2 null 0');
-- take it, no answer needed
select pg_temp.mark('op:sup', 'take', 'email', :'d1');
select test.eq('a taken email is under Mine and the agents leave it', (select count(*) from pg_temp.rows('{"show":"mine"}') x where x ->> 'ref' = :'d1') || ' ' || app._inbox_taken('mail:' || :'d1'), '1 true');
select test.throws('a colleague does not take it by accident', format($$select pg_temp.mark('op:two', 'take', 'email', %L)$$, :'d1'), 'has this conversation.');
select pg_temp.mark('op:sup', 'give_back', 'email', :'d1');
select test.eq('it waits, for the agents too, with its To do', (select count(*) from app._agent_waits('mail:' || :'d1')) || ' ' || (select count(*) from pb.todo where dedupe = 'mail:' || :'d1' and done_at is null), '1 1');
select pg_temp.mark('op:sup', 'no_answer', 'email', :'d1', jsonb_build_object('at', (select max(at) from pb.mail_message where thread_id = :'d1')));
select test.eq('no answer needed: nobody and nothing waits', (select count(*) from app._agent_waits('mail:' || :'d1')) || ' ' || (select count(*) from pb.todo where dedupe = 'mail:' || :'d1' and done_at is null) || ' ' || (pg_temp.pane('email', :'d1') ->> 'done') || ' ' || (select x ->> 'waits' from pg_temp.rows('{}') x where x ->> 'refs' like '%' || :'d2' || '%'), '0 0 true 1');
select pg_temp.mail('d3', 'op-dora@people.example', 'Re: My card', 'And one more question');
select test.eq('their next email waits again', (select count(*) from app._agent_waits('mail:' || :'d1')) || ' ' || (pg_temp.pane('email', :'d1') ->> 'waits'), '1 true');
-- set aside: in its own list, found by a search, labelled in a history, and never as something to answer
select pg_temp.mail('a1', 'op-fay@people.example', 'Opnews of May', 'Opaside words', '{"why":"list"}') as a1, pg_temp.mail('a2', 'op-fay@people.example', 'Opcode', 'Your code is 12', '{"why":"code"}') as a2 \gset
insert into pb.cardholder (id, email) values (test.id('op:fay'), 'op-fay@people.example');
select test.eq('it is under Set aside with its reason, in no other list', (select string_agg((x ->> 'why') || ' ' || (x ->> 'refs'), '') from pg_temp.rows('{"show":"aside"}') x where x ->> 'ref' = :'a1') || ' ' || (select count(*) from pg_temp.rows('{"show":"all"}') x where x ->> 'ref' = :'a1'), 'list ["email:' || :'a1' || '"] 0');
select test.eq('a search finds it and says that it was set aside', (select string_agg((x ->> 'status') || ' ' || (x ->> 'why') || ' ' || (x ->> 'waits') || ' ' || (x ->> 'last_at' is not null), '') from pg_temp.rows('{"q":"opaside"}') x), 'aside list 0 true');
select test.eq('also in the list of what was set aside, and only that', (select count(*) from pg_temp.rows('{"show":"aside","q":"opaside"}')) || ' ' || (select count(*) from pg_temp.rows('{"show":"aside","q":"opmail"}')), '1 0');
select test.eq('her history says that it was set aside; a sign-in code is not there', (select string_agg((x ->> 'why') || ':' || (x ->> 'unsure') || ':' || coalesce(x ->> 'by', 'nobody'), ' ') from pg_temp.hist(jsonb_build_object('holder', test.id('op:fay'))) x where x ->> 'channel' = 'email'), 'list:false:nobody');
select test.eq('nobody is suggested beside it', jsonb_typeof(pg_temp.pane('email', :'a1') -> 'guess'), 'null');
select test.throws('and nobody takes it before it is a customer', format($$select pg_temp.mark('op:sup', 'take', 'email', %L)$$, :'a1'), 'This email was set aside.');
select app._mail_customer(test.id('staff:op:sup'), jsonb_build_object('id', :'a1')) \g /dev/null
select test.eq('This is a customer: it waits like any other', (select (x ->> 'waits') || ' ' || (x ->> 'status') from pg_temp.rows('{}') x where x ->> 'ref' = :'a1'), '1 open');
select app._mail_set_status(test.id('staff:op:sup'), jsonb_build_object('id', :'a2', 'status', 'blocked')) \g /dev/null
select test.eq('one that was blocked from there is still found', (select x ->> 'refs' like '%' || :'a2' || '%' from pg_temp.rows('{"q":"opcode"}') x), true);

-- a lead by email has its emails, our answers and its calls in one history, each once
select pg_temp.mail('l1', 'op-shop@people.example', 'Licence', 'Oplead question') as l1 \gset
select lead_id as shop from pb.mail_thread where id = :'l1' \gset
select app._mail_reply(test.id('staff:op:sup'), jsonb_build_object('id', :'l1', 'body', 'Opanswer')) \g /dev/null
insert into pb.licence_call (lead_id, starts_at, ends_at, status, created_at) values (:'shop', '2031-06-02 15:00+00', '2031-06-02 15:30+00', 'cancelled', now() + interval '1 minute');
select test.eq('the history of the lead', (select string_agg((x ->> 'channel') || ':' || (x ->> 'out') || ':' || replace(x ->> 'body', E'\n', '/'), ' | ' order by x ->> 'channel' desc, x ->> 'out' desc) from pg_temp.hist(jsonb_build_object('lead', :'shop')) x), 'email:true:Licence/Opanswer | email:false:Licence/Oplead question | call:false:Booked a call about the licence for Monday, June 2, 11:00 am, Toronto time. It was cancelled.');

-- growth sees no cardholder: the door keeps all of it shut
select test.mk_staff('op:gro', 'growth') as gro \gset
select test.throws('growth reads no history', format($$select app.door(%L, 'staff_read', 'person_history', %L)$$, :'gro', jsonb_build_object('holder', test.id('op:dora'))), 'growth role');
select test.throws('no inbox', format($$select app.door(%L, 'staff_read', 'inbox_all', '{"people":"1"}')$$, :'gro'), 'growth role');
select test.throws('no person beside a conversation', format($$select app.door(%L, 'staff_read', 'desk_person', '{}')$$, :'gro'), 'growth role');
select test.throws('and marks nothing', format($$select app.door(%L, 'staff_do', 'inbox_mark', '{}')$$, :'gro'), 'growth role');

-- an erased account takes a linked email along, from another address too, with its file
insert into pb.cardholder (id, email, status, deletion_requested_at, delete_due_at) values (test.id('op:hal'), 'op-hal-new@people.example', 'closed', now() - interval '40 days', now() - interval '1 minute');
select pg_temp.mail('h1', 'op-hal-old@people.example', 'Old address', 'Ophal words', '{"files":[{"key":"email/op/hal.png","name":"hal.png","type":"image/png","bytes":10,"sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}') as h1 \gset
insert into pb.inbox_state (conv, link_to, linked_by) values ('mail:' || :'h1', test.id('op:hal'), test.id('staff:op:sup'));
select set_config('app.actor', '', false);
select test.ok('the deletion names its file', (select app.deletion_due(100) @> jsonb_build_array(jsonb_build_object('id', test.id('op:hal'), 'keys', jsonb_build_array('email/op/hal.png')))));
select test.ok('it erases', app.deletion_erase(test.id('op:hal')));
select test.eq('the email, its To do and what we kept about it are gone', (select count(*) from pb.mail_thread where id = :'h1') + (select count(*) from pb.todo where dedupe = 'mail:' || :'h1') + (select count(*) from pb.inbox_state where conv = 'mail:' || :'h1'), 0::bigint);
