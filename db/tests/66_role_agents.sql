-- The role agents (REQ-050): the shared check over every tool of every role, then what this business adds: who waits for which agent, one real
-- item from start to end for each role, the refusals, and an agent's account that nobody can sign in with and nothing is assigned to.
select test.suite('role agents');
select set_config('agents.roles', 'admin,growth,support,super_admin', false);
\ir ../../node_modules/@almash/kit/src/sql/checks/role-agents.sql
select test.eq('the roles are the staff roles of the database', (select string_agg(role, ',' order by role) from app.agent_role),
  (select string_agg(m[1], ',' order by m[1]) from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''::text', 'g') m where c.conrelid = 'pb.staff'::regclass and c.conname = 'staff_role_check'));

-- the runner's calls as the server role makes them; the shared check gave each role the key md5(role) twice
create function pg_temp.op(p_role text, p_op text, p_args jsonb default '{}') returns jsonb language plpgsql as $$
declare v jsonb;
begin
  set local role pb_server;
  v := app.agent_op(md5(p_role) || md5(p_role), p_op, p_args);
  reset role;
  return v;
end $$;
create temp table ra_run (role text primary key, id text, number text, title text, detail text);
create function pg_temp.run(p_role text) returns text language plpgsql as $$
declare v jsonb := pg_temp.op(p_role, 'next') -> 'item';
begin
  delete from ra_run where role = p_role;
  if jsonb_typeof(v) is distinct from 'object' then return null; end if;
  insert into ra_run values (p_role, v ->> 'id', v ->> 'number', v ->> 'title', v ->> 'detail');
  return v ->> 'title';
end $$;
create function pg_temp.tool(p_role text, p_tool text, p_args jsonb, p_confirm boolean default false) returns jsonb language sql as $$
  select pg_temp.op(p_role, 'call', jsonb_build_object('id', (select id from ra_run where role = p_role), 'tool', p_tool, 'args', p_args, 'confirm', p_confirm)) $$;
create function pg_temp.done(p_role text, p_result text, p_summary text) returns text language sql as $$
  select pg_temp.op(p_role, 'finish', jsonb_build_object('id', (select id from ra_run where role = p_role), 'result', p_result, 'summary', p_summary)) ->> 'status' $$;
create function pg_temp.sweep() returns integer language plpgsql as $$ begin update app.agent_setting set swept_at = null; return (pg_temp.op('support', 'sweep') ->> 'queued')::int; end $$;
create function pg_temp.agent(p_role text) returns uuid language sql as $$ select staff_id from app.agent_role where role = p_role $$;
-- who has a wait on their list, by a part of its ref
create function pg_temp.who(p_ref text) returns text language sql as $$
  select string_agg(r.role, ',' order by r.role) from app.agent_role r, app._agent_work(r.role) w where w.ref like p_ref $$;

-- ---------------------------------------------------------------- the account: no sign-in, no mail, nothing assigned
select test.mk_staff('ra_admin', 'admin'); select test.mk_staff('ra_sup', 'support');
select test.eq('an account for each role, at a domain that cannot get mail', (select count(*) from pb.staff s join app.agent_role r on r.staff_id = s.id where s.email like '%@agents.invalid' and s.status = 'active' and s.role = r.role), 4::bigint);
select test.throws('a right password would still give it no session', format($$select app.signin_finish(%L, true, 'iphash', 'Browser')$$, pg_temp.agent('support')), 'never signs in');
select test.throws('nor can a session row be made for a browser', format($$insert into pb.session (staff_id, aal, expires_at) values (%L, 'aal2', now() + interval '1 hour')$$, pg_temp.agent('support')), 'never signs in');
select test.lives('a person signs in as before', format($$insert into pb.session (staff_id, aal, expires_at, ip_hash, user_agent) values (%L, 'aal1', now() + interval '12 hours', 'iphash', 'Browser')$$, test.id('staff:ra_sup')));
select test.throws('the first step alone still opens nothing for a person', format($$select app.door((select id from pb.session where staff_id = %L and aal = 'aal1'), 'staff_read', 'todos')$$, test.id('staff:ra_sup')), 'second step');
select test.throws('a person cannot use the agents'' way through the door', format($$select app._agent_door(%L, 'staff_read', 'todos', '{}')$$, test.id('staff:ra_admin')), 'Only an agent');
select test.throws('nobody can link its account to a Telegram person', format($$update pb.staff set telegram_user_id = 5 where id = %L$$, pg_temp.agent('admin')), 'agent''s account');
select test.throws('nor give it another role', format($$update pb.staff set role = 'super_admin' where id = %L$$, pg_temp.agent('support')), 'agent''s account');
select test.eq('its door call leaves no session that works', (select app._agent_door(pg_temp.agent('support'), 'staff_read', 'todos', '{}') is not null and not exists (select 1 from pb.session where staff_id = pg_temp.agent('support') and revoked_at is null)), true);
select test.eq('team mail does not go to agents', (select app.staff_emails(false) @> array['agent-admin@agents.invalid']), false);
select test.eq('the Team list does not show them', (select count(*) from jsonb_array_elements(app._staff_list(null, '{}')) x where x ->> 'email' like '%@agents.invalid'), 0::bigint);
select test.eq('nor the agreements list', (select count(*) from jsonb_array_elements(app._agreement_list(null, '{}')) x where x ->> 'name' like 'PiggyBank agent%'), 0::bigint);
select test.eq('nor the academy progress', (select count(*) from jsonb_array_elements(app.learn_admin(test.id('staff:ra_admin')) -> 'progress') x where x ->> 'name' like 'PiggyBank agent%'), 0::bigint);
select app._staff_alert('Agent test alert', 'x', '/staff', 'ra:alert', 'staff');
select test.eq('a team alert mails people, not agents', (select count(*) filter (where s.email like '%@agents.invalid') || ':' || (count(*) > 0)::text from pb.staff_mail m join pb.staff s on s.id = m.staff_id where m.dedupe like 'ra:alert:%'), '0:true');
select test.ok('a site fault is never reported in an agent''s name', not app._agent_is(app._heal_reporter()));

-- ---------------------------------------------------------------- one person waiting per inbox, on one list only
insert into pb.lead (id, name, telegram_user_id, telegram_username, source) values (test.id('ra:lt'), 'Tia', 555065001, 'tia_t', 'telegram');
insert into pb.tg_chat (chat_id, username, first_name, lead_id, last_in_at) values (555065001, 'tia_t', 'Tia', test.id('ra:lt'), now()), (555065002, 'max_t', 'Max', null, now());
insert into pb.tg_message (chat_id, at, direction, body, auto) values (555065001, now() - interval '3 hours', 'in', '/start', false), (555065001, now() - interval '3 hours', 'out', 'Welcome.', true),
  (555065001, now() - interval '2 hours', 'in', 'Which coins can I top up with?', false), (555065001, now() - interval '2 hours', 'out', 'We are offline.', true),
  (555065002, now() - interval '1 hour', 'in', 'My top up has not arrived and the money is gone', false);
insert into pb.chat (id, key_hash, ai, path, last_in_at) values (test.id('ra:chat'), repeat('6', 64), false, '/fees', now()), (test.id('ra:chat2'), repeat('5', 64), true, '/fees', now());
insert into pb.chat_message (chat_id, at, sender, body) values (test.id('ra:chat'), now() - interval '40 minutes', 'visitor', 'How do I get a card?'), (test.id('ra:chat'), now() - interval '40 minutes', 'system', 'A person will answer.'),
  (test.id('ra:chat2'), now() - interval '40 minutes', 'visitor', 'Hello'), (test.id('ra:chat2'), now() - interval '39 minutes', 'ai', 'Hello, how can I help?');
insert into pb.cardholder (id, email, is_test) values (test.id('ra:h'), 'ra-holder@example.org', false), (test.id('ra:t'), 'ra-test@example.test', true);
insert into pb.support_message (cardholder_id, at, direction, body) values (test.id('ra:h'), now() - interval '5 hours', 'in', 'What does a top-up cost?'), (test.id('ra:t'), now() - interval '5 hours', 'in', 'A test person');
insert into pb.lead (id, name, email, source, form, message, created_at) values (test.id('ra:lf'), 'Fay', 'ra-fay@example.org', 'form', 'contact', 'Can my shop take part in the concierge?', now() - interval '1 hour');
insert into pb.social_inbox (id, channel_id, external_id, kind, author, body, route, why, status, received_at, due_at) values (test.id('ra:soc'), 'instagram', 'ra-1', 'comment', 'someone', 'Is there a fee?', 'staff', 'Not a basic question.', 'open', now() - interval '1 hour', now() + interval '3 hours');
select test.eq('a Telegram message waits for support', pg_temp.who('tg:555065001@%'), 'support');
select test.eq('its wait starts at the first question, not at the bot''s own texts', (select split_part(ref, '@', 2)::bigint from app._agent_work('support') where ref like 'tg:555065001@%'), extract(epoch from (select min(at) from pb.tg_message where chat_id = 555065001 and body like 'Which%'))::bigint);
select test.eq('a website chat waits for support', pg_temp.who('chat:' || test.id('ra:chat') || '@%'), 'support');
select test.eq('not when the automatic chat answered', pg_temp.who('chat:' || test.id('ra:chat2') || '@%'), null);
select test.eq('a cardholder message waits for support', pg_temp.who('support:' || test.id('ra:h') || '@%'), 'support');
select test.eq('a test account never does', pg_temp.who('support:' || test.id('ra:t') || '@%'), null);
select test.eq('a contact form waits for support', pg_temp.who('lead:' || test.id('ra:lf') || '@%'), 'support');
select test.eq('its Telegram lead is not a second wait', pg_temp.who('lead:' || test.id('ra:lt') || '@%'), null);
select test.eq('a social message waits for admin', pg_temp.who('social:' || test.id('ra:soc') || '@%'), 'admin');
select test.eq('lost money is first in line', (select string_agg(ref, ',') from app._agent_work('support') where priority = 1), 'tg:555065002@' || extract(epoch from (select min(at) from pb.tg_message where chat_id = 555065002))::bigint);
select test.eq('a person''s answer ends the wait', (select app._cardholder_reply(test.id('staff:ra_sup'), jsonb_build_object('id', test.id('ra:h'), 'body', 'The fee is on the fees page.')) is not null and pg_temp.who('support:' || test.id('ra:h') || '@%') is null), true);
insert into pb.support_message (cardholder_id, at, direction, body) values (test.id('ra:h'), now() - interval '11 minutes', 'in', 'And how long does it take?');
select test.eq('a new question is a new wait', pg_temp.who('support:' || test.id('ra:h') || '@%'), 'support');

create temp table ra_words (urgent boolean, body text);
insert into ra_words values (true, 'My card was stolen'), (true, 'I lost my card yesterday'), (true, 'the USDT hasn''t arrived yet'), (true, 'Why is my account frozen?'), (true, 'I did not make this payment'), (true, 'sent on the wrong network'), (true, 'where is my money'), (true, 'I think I got scammed'), (true, 'my card is blocked'),
  (false, 'How do I freeze my card for a week?'), (false, 'My physical card has not arrived yet, where is it?'), (false, 'Which coins can I use?'), (false, 'Why was my payment declined?'), (false, 'How long does a top-up take?'), (false, 'Can I get my points back?'), (false, 'thank you!');
select test.eq('lost money, a blocked card or fraud: ' || body, app._agent_urgent(body), urgent) from ra_words;

-- ---------------------------------------------------------------- switched on only after the academy
create function pg_temp.desk(p_who text, p_action text, p jsonb) returns text language plpgsql as $$
begin set local role pb_server; perform app.door(test.id('sid:' || p_who), 'staff_do', 'agents_do', p || jsonb_build_object('action', p_action)); reset role; return 'ok'; exception when others then return sqlerrm; end $$;
select test.ok('an agent that did not pass its academy stays off', pg_temp.desk('ra_admin', 'switch', '{"role":"support","on":true}') like '%has not passed its academy%');
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed)
  select distinct r.staff_id, ps.section_id, 5, 5, 10000, true from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code;
select test.eq('support cannot switch an agent', pg_temp.desk('ra_sup', 'switch', '{"role":"support","on":true}'), 'This is for administrators.');
select test.eq('an Admin can: ' || r, pg_temp.desk('ra_admin', 'switch', jsonb_build_object('role', r, 'on', true)), 'ok') from unnest(array['support', 'admin', 'super_admin']) r;
select test.eq('the switch is in the audit log with who did it', (select actor_staff from pb.audit_log where action = 'agent_switch' order by id desc limit 1), test.id('staff:ra_admin'));

-- ---------------------------------------------------------------- lost money: refused, handed back at once
insert into pb.todo (title, url, source, dedupe) values ('Reply in Telegram: @max_t', '/staff/inbox/555065002', 'inbox', 'tg:555065002');
select test.ok('the sweep queues what waits', pg_temp.sweep() >= 5);
select test.eq('and nothing twice', pg_temp.sweep(), 0);
select test.eq('the urgent one comes first', pg_temp.run('support'), 'Telegram: @max_t waits for an answer');
select test.ok('its detail says to hand back', (select detail like '%hand back now%' from ra_run where role = 'support'));
select test.eq('a tool of another role is refused', pg_temp.tool('support', 'incident_resolved', '{}') ->> 'message', 'That tool is not one of yours. Hand back if a person must do it.');
select test.ok('a tool that moves money does not exist', pg_temp.tool('support', 'card_adjust', '{}') ? 'refused');
select test.eq('it reads the conversation', pg_temp.tool('support', 'telegram_chat', '{"chat_id":"555065002"}') #>> '{result,messages,0,body}', 'My top up has not arrived and the money is gone');
select test.ok('an answer about lost money is refused', pg_temp.tool('support', 'reply_telegram', '{"chat_id":"555065002","body":"Thank you, we look at it."}') ->> 'message' like '%hand back now%');
select test.eq('it hands back', pg_temp.done('support', 'hand_back', 'Urgent. A top-up did not arrive.'), 'handed_back');
select test.eq('one To do for the conversation, and it says urgent', (select count(*) || ':' || bool_and(title like 'Urgent: AG-% needs a person: %' and url = '/staff/inbox/555065002') from pb.todo where dedupe = 'tg:555065002' and done_at is null), '1:true');
select test.eq('with an urgent alert', (select count(*) from pb.alert where code = 'agent_urgent' and url = '/staff/inbox/555065002'), 1::bigint);
select app._inbox_reply(test.id('staff:ra_sup'), '{"chat_id":"555065002","body":"I look at it now."}');
select test.eq('the person''s answer closes it', (select count(*) from pb.todo where dedupe = 'tg:555065002' and done_at is null), 0::bigint);

-- ---------------------------------------------------------------- support answers one person, start to end
update app.agent_item set priority = 1 where source_ref like 'tg:555065001@%';
select test.eq('support takes the question', pg_temp.run('support'), 'Telegram: @tia_t waits for an answer');
select test.ok('no answer before the conversation is read', pg_temp.tool('support', 'reply_telegram', '{"chat_id":"555065001","body":"Hello."}') ->> 'message' like 'Check our records first%');
select pg_temp.tool('support', 'telegram_chat', '{"chat_id":"555065001"}');
select test.eq('reading this one does not open another', pg_temp.tool('support', 'reply_telegram', '{"chat_id":"555065002","body":"Hello."}') ->> 'message', 'In this conversation you open and answer only the person who wrote it. If the question is about somebody else, hand back.');
select test.ok('a record of somebody else stays closed here', pg_temp.tool('support', 'telegram_person', '{"chat_id":"555065002"}') ->> 'message' like 'In this conversation you open and answer only the person who wrote it.%');
select test.throws('and a record that only names a person never opens their conversation', $$select app._agent_may('support', 'inbox_reply', '{"chat_id":"555065002"}')$$, 'Open this same conversation first, then answer it.');
select test.ok('no fact before it is read', pg_temp.tool('support', 'reply_telegram', '{"chat_id":"555065001","body":"USDT on TRON, from 10 USDT."}') ->> 'message' like '%site_facts%');
select test.ok('the published facts name the coins', pg_temp.tool('support', 'site_facts', '{}') #> '{result,coins}' @> '[{"coin":"USDT"}]');
select test.ok('it finds who a Telegram person is', pg_temp.tool('support', 'telegram_person', '{"chat_id":"555065001"}') #>> '{result,lead_id}' = test.id('ra:lt')::text);
create temp table ra_say (body text);
insert into ra_say values ('Send me your card number and I will look.'), ('Please share your seed phrase.'), ('Your money is guaranteed.'), ('Nobody can trace you, it is anonymous.'), ('You need no KYC here.'), ('Please upload your passport.'),
  ('You should buy more ETH now.'), ('Send it to TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE please.'), ('Your card is 4111 1111 1111 1111.'), ('Your balance is now $25.'), ('We will refund you today.'), ('I am a real person.');
select test.eq('never said: ' || left(body, 40), pg_temp.tool('support', 'reply_telegram', jsonb_build_object('chat_id', '555065001', 'body', body)) ->> 'message', 'This business never says that to a customer. Read the rules, then rewrite it.') from ra_say;
select test.eq('no long dash goes out', pg_temp.tool('support', 'reply_telegram', jsonb_build_object('chat_id', '555065001', 'body', 'Open the bot ' || chr(8212) || ' press Start.')) ->> 'message', 'No long dashes: use a comma or two sentences.');
create temp table ra_fine (body text);
insert into ra_fine values ('Never share your PIN with anybody, and please do not send your card number here.'), ('The website does not ask for identity documents. The cardholder terms in the bot are what counts.'),
  ('You see your balance in the bot or in your account.'), ('Open the bot and press Start. The bot shows each step.'), ('I am the team''s automated assistant. A person can take over.'), ('Give your request a short description and send it from the Concierge page.');
select test.ok('fine to say: ' || left(body, 40), pg_temp.tool('support', 'reply_telegram', jsonb_build_object('chat_id', '555065001', 'body', body)) ? 'preview') from ra_fine;
create temp table ra_ans as select '{"chat_id":"555065001","body":"You can top up with USDT on TRON, from 10 USDT. The bot shows the address after you choose the coin and the network."}'::jsonb as a;
select test.ok('confirm without a preview is refused', pg_temp.tool('support', 'reply_telegram', a, true) ->> 'message' like 'Preview it first%') from ra_ans;
select test.ok('the preview works', pg_temp.tool('support', 'reply_telegram', a) ? 'preview') from ra_ans;
select test.eq('and sends nothing', (select count(*) from pb.tg_message where chat_id = 555065001 and direction = 'out' and not auto), 0::bigint);
select test.ok('the confirmed answer goes out', pg_temp.tool('support', 'reply_telegram', a, true) ? 'result') from ra_ans;
select test.eq('it waits for the bot to send it, from the agent', (select count(*) from pb.tg_message where chat_id = 555065001 and direction = 'out' and not auto and send_status = 'queued' and staff_id = pg_temp.agent('support')), 1::bigint);
select test.eq('the lead is contacted and still free for a person', (select status || ':' || (owner_id is null and claimed_at is null) from pb.lead where id = test.id('ra:lt')), 'contacted:true');
select test.eq('it finishes', pg_temp.done('support', 'done', 'Asked for the coins. Answered from the site facts.'), 'done');
select test.eq('nobody waits there now', pg_temp.who('tg:555065001@%'), null);
-- a website chat that a person answered while the agent was reading
update app.agent_item set priority = 1 where source_ref like 'chat:' || test.id('ra:chat') || '@%';
select test.eq('support takes the chat', pg_temp.run('support'), 'Website chat: a visitor waits for an answer');
select pg_temp.tool('support', 'website_chat', jsonb_build_object('id', test.id('ra:chat')));
select test.ok('it could answer', pg_temp.tool('support', 'reply_chat', jsonb_build_object('id', test.id('ra:chat'), 'body', 'Open the bot and press Start.')) ? 'preview');
select app._chat_reply(test.id('staff:ra_sup'), jsonb_build_object('id', test.id('ra:chat'), 'body', 'Open the bot.'));
select test.ok('a person was faster: no second answer', pg_temp.tool('support', 'reply_chat', jsonb_build_object('id', test.id('ra:chat'), 'body', 'Open the bot and press Start.'), true) ->> 'message' like 'Somebody already answered%');
select test.eq('the chat belongs to the person', (select staff_id from pb.chat where id = test.id('ra:chat')), test.id('staff:ra_sup'));
select pg_temp.done('support', 'done', 'A person answered first.');
-- a cardholder message: the record never shows a balance, and the answer carries what the site needs to email it
update app.agent_item set priority = 1 where source_ref like 'support:' || test.id('ra:h') || '@%';
select test.eq('support takes the cardholder', pg_temp.run('support'), 'Cardholder support: a cardholder waits for an answer');
select pg_temp.tool('support', 'cardholder_messages', jsonb_build_object('id', test.id('ra:h')));
select test.ok('the card record leaves out the balance and the ledger', (select r ? 'cards' and not r ?| array['balance_cents', 'ledger', 'deposits', 'email'] from (select pg_temp.tool('support', 'cardholder_card', jsonb_build_object('id', test.id('ra:h'))) -> 'result' as r) q));
select pg_temp.tool('support', 'site_facts', '{}');
select pg_temp.tool('support', 'reply_cardholder', jsonb_build_object('id', test.id('ra:h'), 'body', 'The time for each network is on the coins page.'));
select test.eq('the confirmed answer names where to email it', pg_temp.tool('support', 'reply_cardholder', jsonb_build_object('id', test.id('ra:h'), 'body', 'The time for each network is on the coins page.'), true) #>> '{result,email}', 'ra-holder@example.org');
select pg_temp.done('support', 'done', 'Answered.');
-- the contact form: a note with the drafted reply, and the lead's own To do stays the only one
insert into pb.todo (title, url, source, dedupe) values ('Claim the lead: Fay', '/staff/leads/' || test.id('ra:lf'), 'lead', 'lead:' || test.id('ra:lf'));
update app.agent_item set priority = 1 where source_ref like 'lead:' || test.id('ra:lf') || '@%';
select test.eq('support takes the lead', pg_temp.run('support'), 'New lead: a lead from the website form waits for an answer');
select pg_temp.tool('support', 'lead', jsonb_build_object('id', test.id('ra:lf')));
select pg_temp.tool('support', 'lead_note', jsonb_build_object('id', test.id('ra:lf'), 'body', 'A shop asks about the concierge. Suggested reply: yes, tell us the name of the shop.'));
select test.ok('the note is saved', pg_temp.tool('support', 'lead_note', jsonb_build_object('id', test.id('ra:lf'), 'body', 'A shop asks about the concierge. Suggested reply: yes, tell us the name of the shop.'), true) ? 'result');
select test.eq('and staff see it on the lead', (select count(*) from pb.lead_note where lead_id = test.id('ra:lf') and staff_id = pg_temp.agent('support')), 1::bigint);
select pg_temp.done('support', 'hand_back', 'Send the suggested reply.');
select test.eq('still one To do for the lead', (select count(*) || ':' || bool_and(title like '%needs a person%') from pb.todo where dedupe = 'lead:' || test.id('ra:lf') and done_at is null), '1:true');
select test.throws('a lead cannot be given to an agent', format($$select app.door(%L, 'staff_do', 'lead_claim', %L)$$, test.id('sid:ra_admin'), jsonb_build_object('id', test.id('ra:lf'), 'to', pg_temp.agent('support'))), 'not active');

-- ---------------------------------------------------------------- To dos: a review, and what an agent may never finish
insert into pb.business (id, slug, name) values (test.id('ra:biz'), 'ra-co', 'Ra Co');
insert into pb.offer (id, business_id, title, summary) values (test.id('ra:offer'), test.id('ra:biz'), 'Ra offer', 'An offer used by the agents test.');
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, token, network, address, pay_amount, quoted_at, expires_at, paid_at)
  values (test.id('ra:req'), test.id('ra:h'), test.id('ra:offer'), test.id('ra:biz'), 'paid', 25, 'USDT', 'ledger', 'TEST-LEDGER-ADDRESS-00065', 25.065, now(), now() + interval '1 hour', now());
insert into pb.review (id, request_id, cardholder_id, business_id, rating, body) values (test.id('ra:rev'), test.id('ra:req'), test.id('ra:h'), test.id('ra:biz'), 2, 'It took a day longer than I hoped.');
insert into pb.todo (id, title, url, source, dedupe, created_at) values (test.id('ra:t1'), 'Read a new review', '/staff/reviews', 'reviews', 'review:' || test.id('ra:rev'), now() - interval '1 hour'),
  (test.id('ra:t2'), 'Payment to match', '/admin/concierge', 'payments', 'payunmatched:ra', now() - interval '1 hour'), (test.id('ra:t3'), 'Call the bank', null, 'manual', null, now() - interval '1 hour'),
  (test.id('ra:t4'), 'Website crash: x is undefined', '/admin/self-healing', 'crash', 'crash:ra', now() - interval '1 hour');
select test.eq('the review To do is for support', pg_temp.who('todo:' || test.id('ra:t1')), 'support');
select test.eq('the crash To do is for admin', pg_temp.who('todo:' || test.id('ra:t4')), 'admin');
select test.eq('money and a person''s own note are for nobody', pg_temp.who('todo:' || test.id('ra:t2')) is null and pg_temp.who('todo:' || test.id('ra:t3')) is null, true);
select pg_temp.sweep();
update app.agent_item set priority = 1 where source_ref = 'todo:' || test.id('ra:t1');
select test.eq('support takes the review', pg_temp.run('support'), 'A new review waits to be read');
select test.eq('it reads only that review', pg_temp.tool('support', 'review', jsonb_build_object('id', test.id('ra:rev'))) #>> '{result,rating}', '2');
select pg_temp.tool('support', 'todos', '{}');
select test.ok('a money To do cannot be ticked off', pg_temp.tool('support', 'todo_done', jsonb_build_object('id', test.id('ra:t2'))) ->> 'message' like '%a person must do it%');
select test.eq('it cannot publish one: the site promises that a person reads it first', pg_temp.tool('support', 'review_publish', jsonb_build_object('id', test.id('ra:rev'))) ->> 'message', 'That tool is not one of yours. Hand back if a person must do it.');
select test.eq('nor any other way to touch one', (select count(*) from app.agent_tool where name = 'review_set'), 0::bigint);
select test.eq('it hands the review back with its advice', pg_temp.done('support', 'hand_back', 'A real opinion. Publish it.'), 'handed_back');
select app._review_set(test.id('staff:ra_sup'), jsonb_build_object('id', test.id('ra:rev'), 'status', 'published'));
select test.eq('a person publishes it, and its To do is done', (select v.status || ':' || (t.done_at is not null) from pb.review v, pb.todo t where v.id = test.id('ra:rev') and t.id = test.id('ra:t1')), 'published:true');

-- ---------------------------------------------------------------- what customers read about who answers
select test.eq('the ' || k || ' text names the team, the automated answer and the person', (select value #>> '{}' ilike '%our team%' and value #>> '{}' ilike '%automated answer first, and you can ask for a person at any time.' from pb.setting where key = k), true) from unnest(array['bot_welcome', 'chat_greeting']) k;
select test.eq('no setting or function still says that a person will answer in the bot or the chat', (select count(*) from pb.setting where value #>> '{}' ~* 'person (from our team )?(will )?(answer|repl)') + (select count(*) from pg_proc where pronamespace = 'app'::regnamespace and prosrc ~ '(need and a person will reply|here and a person replies|person from our team will answer)'), 0::bigint);

-- ---------------------------------------------------------------- admin prepares a social answer; it cannot send it
select test.eq('admin takes the social message', pg_temp.run('admin'), 'Instagram: a comment waits for an answer');
select test.eq('it reads it', pg_temp.tool('admin', 'social_message', jsonb_build_object('id', test.id('ra:soc'))) #>> '{result,body}', 'Is there a fee?');
select pg_temp.tool('admin', 'site_facts', '{}');
select test.ok('it previews the answer', pg_temp.tool('admin', 'social_reply', jsonb_build_object('id', test.id('ra:soc'), 'body', 'The top-up fee is on our fees page.')) ? 'preview');
select test.eq('and cannot confirm it', pg_temp.tool('admin', 'social_reply', jsonb_build_object('id', test.id('ra:soc'), 'body', 'The top-up fee is on our fees page.'), true) ->> 'message', 'This agent can only preview. Hand back with the preview, so a person does it.');
select test.eq('the message still waits', (select status from pb.social_inbox where id = test.id('ra:soc')), 'open');
update pb.todo set done_at = now() where dedupe like 'socinbox:%' and done_at is null;
select test.eq('it hands back', pg_temp.done('admin', 'hand_back', 'Send: The top-up fee is on our fees page.'), 'handed_back');
select test.eq('a person gets one To do for the social inbox', (select count(*) from pb.todo where dedupe = 'agent:social' and done_at is null and url = '/admin/social?view=inbox'), 1::bigint);

-- ---------------------------------------------------------------- super_admin gets the round only when something waits
insert into pb.card_approval (id, kind, payload, summary, requested_by) values (test.id('ra:appr'), 'adjust', '{}', 'A correction for the test', test.id('staff:ra_admin'));
select test.eq('the owner''s round is for super_admin', pg_temp.who('owner_round@%'), 'super_admin');
select pg_temp.sweep();
select test.ok('super_admin takes it', pg_temp.run('super_admin') like 'Owner''s round:%');
select test.ok('it sees the approval that waits', pg_temp.tool('super_admin', 'second_approvals', '{}') -> 'result' @> jsonb_build_array(jsonb_build_object('id', test.id('ra:appr'))));
select test.ok('it has no way to decide it', pg_temp.tool('super_admin', 'card_approval_decide', jsonb_build_object('id', test.id('ra:appr'), 'approve', true)) ? 'refused' and (select decided_at is null from pb.card_approval where id = test.id('ra:appr')));
select test.eq('it hands back the list', pg_temp.done('super_admin', 'hand_back', 'One second approval waits.'), 'handed_back');
select test.eq('one To do for the round', (select count(*) from pb.todo where dedupe = 'agent:super_admin:owner_round' and done_at is null and url = '/admin/agents'), 1::bigint);
update pb.card_approval set decided_at = now(), approved = false, decided_by = test.id('staff:ra_admin') where decided_at is null;

-- ---------------------------------------------------------------- the Agents page
select test.eq('an Admin sees every agent', jsonb_array_length(app.door(test.id('sid:ra_admin'), 'staff_read', 'agents') -> 'roles'), 4);
select test.eq('support sees the support agent only', (select string_agg(x ->> 'role', ',') from jsonb_array_elements(app.door(test.id('sid:ra_sup'), 'staff_read', 'agents') -> 'roles') x), 'support');
select test.ok('and what that agent gave back, with its reason', (select x ->> 'outcome' like 'Urgent. A top-up%' from jsonb_array_elements(app.door(test.id('sid:ra_sup'), 'staff_read', 'agents') -> 'items') x where x ->> 'title' = 'Telegram: @max_t waits for an answer'));
select test.ok('but not the work of another role', not exists (select 1 from jsonb_array_elements(app.door(test.id('sid:ra_sup'), 'staff_read', 'agents') -> 'items') x where x ->> 'role' <> 'support'));
select test.eq('support asks its own agent', pg_temp.desk('ra_sup', 'ask', '{"role":"support","title":"Look at the oldest lead"}'), 'ok');
select test.eq('and not another', pg_temp.desk('ra_sup', 'ask', '{"role":"admin","title":"Look at the oldest lead"}'), 'You can ask the agent of your own role.');
select test.throws('an agent cannot run the agents', format($$select app.agent_desk_do(%L, 'ask', '{"role":"admin","title":"Do it"}')$$, pg_temp.agent('admin')), 'An agent cannot run the agents');
select pg_temp.op('admin', 'spend', '{"level":"warn","period":"2026-12-01"}'); select pg_temp.op('admin', 'spend', '{"level":"warn","period":"2026-12-01"}');
select test.eq('the month''s budget warns once', (select count(*) from pb.audit_log where action = 'agent_spend') || ':' || (select count(*) from pb.todo where dedupe like 'agent:admin:agent_spend:warn:%'), '1:1');
select test.eq('after every call no agent has a session that works', (select count(*) from pb.session s join app.agent_role r on r.staff_id = s.staff_id where s.revoked_at is null), 0::bigint);
update app.agent_role set enabled = false;
