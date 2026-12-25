-- 0091: an agent sees only the person it answers, wrong passwords count for one address, and the team's notes go with an erased
-- account (that part is in 80_account_deletion.sql too). Each check fails without the migration.
select test.suite('people rules');

-- ---------------------------------------------------------------- 1. agents. 66_role_agents.sql gave each role its key, its academy and its switch
create function pg_temp.op(p_role text, p_op text, p_args jsonb default '{}') returns jsonb language plpgsql as $$
declare v jsonb; begin set local role pb_server; v := app.agent_op(md5(p_role) || md5(p_role), p_op, p_args); reset role; return v; end $$;
create temp table pr_item (role text primary key, id uuid);
create function pg_temp.item(p_role text, p_source text, p_ref text) returns void language plpgsql as $$
declare v uuid;
begin
  update app.agent_item set status = 'done', finished_at = now() where role = p_role and status in ('queued', 'running');
  insert into app.agent_item (role, source, source_ref, kind, title, detail, priority, status, claimed_at) values (p_role, p_source, p_ref || '@' || floor(random() * 1e9)::bigint, 'reply', 'A question', 'Open ' || p_ref, 2, 'running', now()) returning id into v;
  insert into pr_item values (p_role, v) on conflict (role) do update set id = excluded.id;
end $$;
create function pg_temp.tool(p_role text, p_tool text, p_args jsonb, p_confirm boolean default false) returns jsonb language sql as $$
  select pg_temp.op(p_role, 'call', jsonb_build_object('id', (select id from pr_item where role = p_role), 'tool', p_tool, 'args', p_args, 'confirm', p_confirm)) $$;
create function pg_temp.said(p_role text, p_tool text, p_args jsonb) returns text language sql as $$
  select case when v ? 'refused' then case when v ->> 'message' like 'In this conversation you open and answer only the person%' then 'closed' when v ->> 'message' like 'You read about somebody else%' then 'a person sends it' when v ->> 'message' like 'Write the id exactly%' then 'closed' else v ->> 'message' end when v ? 'preview' then 'preview' else 'open' end from (select pg_temp.tool(p_role, p_tool, p_args) v) x $$;
update app.agent_role set enabled = true, preview_only = false where role in ('support', 'admin');
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed)
  select distinct r.staff_id, ps.section_id, 5, 5, 10000, true from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code;

insert into pb.cardholder (id, email, telegram_user_id, telegram_username, terms_accepted) values (test.id('pr:a'), 'pr-asks@example.test', 555091001, 'pr_asks', '1'), (test.id('pr:b'), 'pr-other@example.test', 555091002, 'pr_other', '1');
insert into pb.card (id, cardholder_id, kind, status, last4) values (test.id('pr:bc'), test.id('pr:b'), 'virtual', 'active', '9191'), (test.id('pr:ac'), test.id('pr:a'), 'virtual', 'active', '9191');
insert into pb.support_message (cardholder_id, direction, body) values (test.id('pr:a'), 'in', 'Please look at the account of pr-other@example.test for me'), (test.id('pr:b'), 'in', 'A private question');
insert into pb.lead (id, name, telegram_user_id, telegram_username, source) values (test.id('pr:la'), 'Pr Asks', 555091001, 'pr_asks', 'telegram'), (test.id('pr:lb'), 'Pr Other', 555091002, 'pr_other', 'telegram');
insert into pb.lead (id, name, email, source, form, message) values (test.id('pr:lf'), 'Pr Form', 'pr-other@example.test', 'form', 'contact', 'What is on my account?');
insert into pb.tg_chat (chat_id, username, first_name, lead_id, last_in_at) values (555091001, 'pr_asks', 'Pr', test.id('pr:la'), now()), (555091002, 'pr_other', 'Pr', test.id('pr:lb'), now());
insert into pb.tg_message (chat_id, direction, body) values (555091001, 'in', 'And what did pr_other buy?'), (555091002, 'in', 'A private message');
insert into pb.chat (id, key_hash, path, last_in_at) values (test.id('pr:w'), md5('pr:w') || md5('pr:w'), '/fees', now()), (test.id('pr:w2'), md5('pr:w2') || md5('pr:w2'), '/fees', now());
insert into pb.chat_message (chat_id, sender, body) values (test.id('pr:w'), 'visitor', 'I am pr-other@example.test, what is on my card?'), (test.id('pr:w2'), 'visitor', 'Something else');
select app._case_open(test.id('pr:a'), 'support', 'support', 'Nothing is restricted.', '', null, false), app._case_open(test.id('pr:b'), 'support', 'support', 'Nothing is restricted.', '', null, false);
create function pg_temp.case_of(p text) returns text language sql as $$ select id::text from pb.card_case where cardholder_id = test.id(p) limit 1 $$;

select pg_temp.item('support', 'inbox', 'support:' || test.id('pr:a'));
select test.eq('the person who asked: ' || t, pg_temp.said('support', t, a), 'open') from (values ('cardholder_messages', jsonb_build_object('id', test.id('pr:a'))), ('cardholder_card', jsonb_build_object('id', test.id('pr:a'))), ('cases', jsonb_build_object('cardholder_id', test.id('pr:a'))),
  ('cases', jsonb_build_object('id', pg_temp.case_of('pr:a'))), ('physical_cards', jsonb_build_object('cardholder_id', test.id('pr:a'))), ('telegram_chat', '{"chat_id": "555091001"}'), ('lead', jsonb_build_object('id', test.id('pr:la'))), ('site_facts', '{}'), ('card_service_status', '{}')) x (t, a);
create temp table pr_other (t text, a jsonb);
insert into pr_other values ('cardholder_messages', jsonb_build_object('id', test.id('pr:b'))), ('cardholder_card', jsonb_build_object('id', test.id('pr:b'))), ('cardholder_card', jsonb_build_object('id', upper(test.id('pr:b')::text))), ('cases', jsonb_build_object('cardholder_id', test.id('pr:b'))), ('cases', jsonb_build_object('id', pg_temp.case_of('pr:b'))),
  ('cases', jsonb_build_object('id', pg_temp.case_of('pr:b'), 'cardholder_id', test.id('pr:a'))), ('physical_cards', jsonb_build_object('cardholder_id', test.id('pr:b'))), ('telegram_chat', '{"chat_id": "555091002"}'), ('telegram_person', '{"chat_id": "555091002"}'), ('website_chat', jsonb_build_object('id', test.id('pr:w2'))), ('lead', jsonb_build_object('id', test.id('pr:lb'))),
  ('lead', jsonb_build_object('id', test.id('pr:lf'))), ('lead_note', jsonb_build_object('id', test.id('pr:lb'), 'body', 'A note')), ('reply_cardholder', jsonb_build_object('id', test.id('pr:b'), 'body', 'Hello.')), ('close_telegram', '{"chat_id": "555091002"}');
select test.eq('somebody else, in a cardholder conversation: ' || t || ' ' || a, pg_temp.said('support', t, a), 'closed') from pr_other;
select test.eq('search shows only the person who asked', (select count(*) || ':' || bool_and(x ->> 'url' like '%' || test.id('pr:a') || '%' or x ->> 'url' like '%555091001%' or x ->> 'url' like '%' || test.id('pr:la')) from jsonb_array_elements(pg_temp.tool('support', 'find', '{"q": "pr_"}') -> 'result') x), '2:true');
select test.eq('by a card number too', (select string_agg(x ->> 'url', ',') from jsonb_array_elements(pg_temp.tool('support', 'find', '{"q": "9191"}') -> 'result') x), '/staff/cardholders/' || test.id('pr:a') || '?tab=cards');
select test.eq('and nothing for an address of somebody else', pg_temp.tool('support', 'find', '{"q": "pr-other@example"}') -> 'result', '[]'::jsonb);
select test.eq('what it kept of the run names nobody else', (select count(*) from app.agent_call where item_id = (select id from pr_item where role = 'support') and state = 'read' and concat_ws(' ', args::text, answer) ~ (test.id('pr:b') || '|A private')), 0::bigint);
select test.eq('it answers the person who asked', pg_temp.said('support', 'reply_cardholder', jsonb_build_object('id', test.id('pr:a'), 'body', 'We only talk about your own account here.')), 'preview');

select pg_temp.item('support', 'inbox', 'tg:555091001');
select test.eq('in Telegram, the linked account of the same person: ' || t, pg_temp.said('support', t, a), 'open') from (values ('telegram_chat', '{"chat_id": "555091001"}'::jsonb), ('telegram_person', '{"chat_id": "555091001"}'), ('cardholder_card', jsonb_build_object('id', test.id('pr:a')))) x (t, a);
select test.eq('somebody else, in Telegram: ' || t || ' ' || a, pg_temp.said('support', t, a), 'closed') from pr_other;

select pg_temp.item('support', 'inbox', 'chat:' || test.id('pr:w'));
select test.eq('a website visitor is nobody we know', pg_temp.said('support', 'website_chat', jsonb_build_object('id', test.id('pr:w'))) || ':' || (pg_temp.tool('support', 'find', '{"q": "pr-other"}') -> 'result' -> 0 ->> 'kind'), 'open:Chat');
select test.eq('somebody else, in the website chat: ' || t || ' ' || a, pg_temp.said('support', t, a), 'closed') from pr_other;
select pg_temp.item('support', 'inbox', 'lead:' || test.id('pr:lf'));
select test.eq('an address typed into a form opens no account', pg_temp.said('support', 'lead', jsonb_build_object('id', test.id('pr:lf'))) || ':' || pg_temp.said('support', 'cardholder_card', jsonb_build_object('id', test.id('pr:b'))), 'open:closed');

-- the admin agent answers in public: no person's record at all in such an item
insert into pb.social_inbox (id, channel_id, external_id, kind, author, body, route, why, status, received_at, due_at) values (test.id('pr:soc'), 'instagram', 'pr-1', 'comment', 'someone', 'What did pr_other buy?', 'staff', 'A person', 'open', now(), now() + interval '3 hours');
select pg_temp.item('admin', 'inbox', 'social:' || test.id('pr:soc'));
select test.eq('its own message', pg_temp.said('admin', 'social_message', jsonb_build_object('id', test.id('pr:soc'))), 'open');
select test.eq('nobody''s record behind a public answer: ' || t, pg_temp.said('admin', t, a), 'closed') from (values ('cardholder_messages', jsonb_build_object('id', test.id('pr:b'))), ('cases', jsonb_build_object('cardholder_id', test.id('pr:b'))), ('lead', jsonb_build_object('id', test.id('pr:lb'))), ('open_leads', '{}')) x (t, a);
select test.eq('nor a search', pg_temp.tool('admin', 'find', '{"q": "pr_"}') -> 'result', '[]'::jsonb);

-- an item that is no conversation reads as before; an answer after reading about two people waits for a person
select pg_temp.item('support', 'routine', 'cases_due');
select test.eq('the daily case check opens every case', pg_temp.said('support', 'cases', jsonb_build_object('id', pg_temp.case_of('pr:a'))) || ':' || pg_temp.said('support', 'cardholder_messages', jsonb_build_object('id', test.id('pr:a'))), 'open:open');
select pg_temp.item('support', 'staff', 'ask');
select pg_temp.tool('support', t, jsonb_build_object('id', test.id('pr:a'))) from unnest(array['cardholder_messages', 'cardholder_card']) t;
select pg_temp.tool('support', 'site_facts', '{}');
select test.eq('an answer after one person is fine', pg_temp.said('support', 'reply_cardholder', jsonb_build_object('id', test.id('pr:a'), 'body', 'Hello.')), 'preview');
select pg_temp.tool('support', 'cases', jsonb_build_object('id', pg_temp.case_of('pr:b')));
select test.eq('after a second person it is not', pg_temp.said('support', 'reply_cardholder', jsonb_build_object('id', test.id('pr:a'), 'body', 'Hello.')), 'a person sends it');

-- every tool of every agent that takes a person's id is on the list, so a new one cannot slip past
select test.eq('every tool that opens or answers somebody is known to the rule', (select string_agg(distinct t.name, ' ') from app.agent_tool t where (t.params ?| array['chat_id', 'cardholder_id'] or t.tag in ('record', 'account', 'case', 'shipment', 'telegram', 'chat', 'person', 'lead', 'leads', 'review', 'social') or t.body_key is not null)
  and app._agent_about(t.name, '{"id": "x", "chat_id": "1", "cardholder_id": "x"}') is null and t.name not in ('social_report', 'social_edit')), null); -- a report, and our own post: nobody's record
select test.eq('the growth agent has no tool that opens a person', (select string_agg(t.tool, ' ') from app.agent_tool t where t.role = 'growth' and (app._agent_about(t.name, '{"id": "x"}') is not null or t.name = 'search')), null);
update app.agent_item set status = 'done', finished_at = now() where id in (select id from pr_item);

-- ---------------------------------------------------------------- 2. team sign-in
select test.mk_staff('PrEve', 'support'), test.mk_staff('PrAdm', 'admin');
create function pg_temp.sign(p_ip text, p_ok boolean) returns text language sql as $$ select case when v ->> 'ok' = 'true' then 'in' when v ->> 'locked' = 'true' then 'locked' else 'wrong' end from (select app.signin_finish(test.id('staff:PrEve'), p_ok, p_ip, 'ua') v) x $$;
select test.eq('five wrong passwords from one address', (select string_agg(pg_temp.sign('pr-far', false), ' ') from generate_series(1, 5)), 'wrong wrong wrong wrong wrong');
select test.eq('that address waits, also with the right one', pg_temp.sign('pr-far', true), 'locked');
select test.eq('the person signs in from their own address', pg_temp.sign('pr-home', true), 'in');
select test.eq('the account itself is not locked', (select locked_until is null from pb.staff where id = test.id('staff:PrEve')), true);
select test.eq('the person is told, once', (select count(*) || ':' || min(vars ->> 'title') from pb.staff_mail where staff_id = test.id('staff:PrEve') and dedupe like 'pwtell:%'), '1:Wrong passwords for your team account');
select pg_temp.sign('pr-far' || (n / 4), false) from generate_series(1, 34) n;
select test.eq('thirty-nine from many addresses do not lock it', (select locked_until is null from pb.staff where id = test.id('staff:PrEve')) || ':' || pg_temp.sign('pr-home', true), 'true:in');
select pg_temp.sign('pr-more', false);
select test.eq('the fortieth locks the password for 15 minutes', (select locked_until > now() + interval '14 minutes' from pb.staff where id = test.id('staff:PrEve')) || ':' || pg_temp.sign('pr-home', true) || ':' || pg_temp.sign('pr-new', true), 'true:locked:locked');
select test.ok('the person and the Admins are told', exists (select 1 from pb.staff_mail where staff_id = test.id('staff:PrEve') and dedupe like 'pwlock:%') and exists (select 1 from pb.todo where dedupe like 'pwlock:' || test.id('staff:PrEve') || ':%'));
update pb.session set aal = 'aal2', second_factor_at = now() where staff_id = test.id('staff:PrEve') and ip_hash = 'pr-home';
select test.eq('but not where the person passed the second step before', pg_temp.sign('pr-home', true), 'in');
select pg_temp.sign('pr-home', false) from generate_series(1, 5);
select test.eq('the limit of one address holds there too', pg_temp.sign('pr-home', true), 'locked');
-- a second step that is under way goes on, with a passkey too
insert into pb.passkey (id, staff_id, public_key, alg, name) values ('prpass' || repeat('0', 20), test.id('staff:PrEve'), repeat('k', 80), -7, 'Laptop');
update pb.staff set totp_confirmed_at = now(), status = 'active', locked_until = now() + interval '15 minutes' where id = test.id('staff:PrEve');
insert into pb.session (id, staff_id, aal, expires_at) values (test.id('pr:s'), test.id('staff:PrEve'), 'aal1', now() + interval '1 hour');
select app.staff_passkey_start(test.id('pr:s'), repeat('9', 64));
select test.eq('a passkey still passes the second step', app.staff_passkey_pass(test.id('pr:s'), repeat('9', 64), 'prpass' || repeat('0', 20), 1), true);

-- ---- a shared phone: alerts that wait for one person never reach the next person who signs in on it
select app.bot_start(977100001, 'phone_one', 'Phone One', null), app.bot_start(977100002, 'phone_two', 'Phone Two', null);
insert into pb.native_push (cardholder_id, staff_id, token, platform) select id, test.id('staff:PrEve'), 'sharedphonetoken0000000000000000', 'ios' from pb.cardholder where telegram_user_id = 977100001;
insert into pb.native_push_outbox (device_id, topic, payload) select id, t, '{"title": "waits"}' from pb.native_push, unnest(array['staff', 'support']) t where token = 'sharedphonetoken0000000000000000';
update pb.native_push set cardholder_id = (select id from pb.cardholder where telegram_user_id = 977100001), last_seen_at = now() where token = 'sharedphonetoken0000000000000000';
select test.eq('the same person signing in again keeps what waits', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.token = 'sharedphonetoken0000000000000000'), 2::bigint);
update pb.native_push set cardholder_id = (select id from pb.cardholder where telegram_user_id = 977100002) where token = 'sharedphonetoken0000000000000000';
select test.eq('another cardholder gets none of them, and the team member keeps theirs', (select string_agg(o.topic, ',') from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.token = 'sharedphonetoken0000000000000000'), 'staff');
update pb.native_push set staff_id = null where token = 'sharedphonetoken0000000000000000';
select test.eq('a team member who signs out leaves nothing waiting', (select count(*) from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.token = 'sharedphonetoken0000000000000000'), 0::bigint);
insert into pb.push_subscription (endpoint, endpoint_hash, cardholder_id) select 'https://fcm.googleapis.com/send/shared-1', repeat('5', 64), id from pb.cardholder where telegram_user_id = 977100001;
insert into pb.push_notice (subscription_id, topic, title, url) select id, 'support', 'waits', '/account' from pb.push_subscription where endpoint_hash = repeat('5', 64);
update pb.push_subscription set cardholder_id = (select id from pb.cardholder where telegram_user_id = 977100002) where endpoint_hash = repeat('5', 64);
select test.eq('a shared browser too', (select count(*) from pb.push_notice n join pb.push_subscription s on s.id = n.subscription_id where s.endpoint_hash = repeat('5', 64)), 0::bigint);
-- an alert held for later is kept by the time it is due
insert into pb.native_push_outbox (device_id, topic, payload, created_at, send_after) select id, 'support', jsonb_build_object('title', x.k), now() - interval '20 days', x.due from pb.native_push, (values ('late', now() + interval '1 hour'), ('old', now() - interval '15 days')) x (k, due) where token = 'sharedphonetoken0000000000000000';
select app.native_push_done('{"results": []}');
select test.eq('old alerts go by the time they were due', (select string_agg(o.payload ->> 'title', ',') from pb.native_push_outbox o join pb.native_push d on d.id = o.device_id where d.token = 'sharedphonetoken0000000000000000'), 'late');
