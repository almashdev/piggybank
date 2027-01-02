-- Email in the staff inbox (0148, REQ-142): one conversation for each talk, the From line proves nothing, machines are set aside, one To do that
-- opens the row, an answer under their own email, and the support agent with its rules
select test.suite('email in the inbox');
create temp table t_mi as select test.mk_staff('MiAdm', 'admin') as adm, test.mk_staff('MiSup', 'support') as sup, test.mk_staff('MiGro', 'growth') as gro;
create function pg_temp.mail(n text, p_from text, p_subject text, p_body text, p jsonb default '{}') returns jsonb language plpgsql as $$
declare v jsonb; begin
  set local role pb_server;
  v := app.mail_in(jsonb_build_object('ses_id', 'mi-' || n, 'message_id', '<mi-' || n || '@mail.people.example>', 'from', p_from, 'name', 'Ana Example', 'subject', p_subject, 'body', p_body, 'proven', true) || p);
  reset role; return v; end $$;
create function pg_temp.open(d text) returns text language sql as $$ select count(*) || coalesce(':' || min(url), '') from pb.todo where dedupe = d and done_at is null $$;
create function pg_temp.desk(p_show text default 'waiting') returns jsonb language sql as $$ select app.door((select sup from t_mi), 'staff_read', 'inbox_all', jsonb_build_object('channel', 'email', 'show', p_show)) $$;
create function pg_temp.reply(t text, b text) returns jsonb language sql as $$ select app.door((select sup from t_mi), 'staff_do', 'mail_reply', jsonb_build_object('id', t, 'body', b)) $$;
create function pg_temp.sent(n jsonb, p_ses text) returns void language plpgsql as $$ begin
  perform app.email_queue(jsonb_build_object('to', m.to_address, 'code', m.code, 'subject', m.vars ->> 'subject', 'html', 'x', 'text', 'x', 'category', 'transactional', 'dedupe', m.dedupe)) from pb.comms_mail m where m.dedupe = 'mail:' || (n ->> 'id');
  update pb.notification_outbox set status = 'sent', sent_at = now(), message_id = p_ses where dedupe = 'mail:' || (n ->> 'id'); end $$;

-- 1. A new person writes
select pg_temp.mail('1', ' Ana@People.Example', 'Question about the card', 'Which coins can I use? My card is 4111 1111 1111 1111.') as m \gset
select (:'m'::jsonb) ->> 'thread' as t \gset
select test.eq('one conversation, one lead, one To do that opens the row', (select t.status || ':' || l.source || ':' || l.email || ':' || l.status from pb.mail_thread t join pb.lead l on l.id = t.lead_id where t.id = :'t') || ' ' || pg_temp.open('mail:' || :'t'), 'open:email:ana@people.example:new 1:/staff/inbox?open=email:' || :'t');
select test.ok('no second To do for the lead', pg_temp.open('lead:' || (select lead_id from pb.mail_thread where id = :'t')) = '0');
select test.eq('the alert opens it too', (select count(*) || ':' || min(url) from pb.alert where code = 'mail_message' and dedupe like 'mail:' || :'t' || '%'), '1:/staff/inbox?open=email:' || :'t');
select test.ok('a card number is not kept', (select body not like '%4111%' and body like '%hidden%' from pb.mail_message where thread_id = :'t'));
select test.eq('the same email twice is one', pg_temp.mail('1', 'ana@people.example', 'x', 'y') ->> 'duplicate', 'true');
select test.eq('also when the provider sends it under a new number', pg_temp.mail('1b', 'ana@people.example', 'x', 'y', jsonb_build_object('message_id', '<mi-1@mail.people.example>')) ->> 'duplicate', 'true');
select test.eq('it waits on the desk', (select x ->> 'who' || ':' || (x ->> 'since' is not null) from jsonb_array_elements(pg_temp.desk()) x where x ->> 'ref' = :'t'), 'Ana Example:true');
select test.eq('and on the work list, once', (select count(*) from jsonb_array_elements(app._work_list(test.id('staff:MiSup'), '{}') -> 'rows') x where x ->> 'href' = '/staff/inbox?open=email:' || :'t'), 1::bigint);
select test.eq('the search finds it', (select count(*) from jsonb_array_elements(app._staff_search(test.id('staff:MiSup'), '{"q":"ana@people"}')) x where x ->> 'kind' = 'Email'), 1::bigint);
select test.throws('growth reads no email', format($$select app.door(%L, 'staff_read', 'mail_thread', '{}')$$, (select gro from t_mi)), 'growth role');
select test.eq('the conversation opens', app.door((select sup from t_mi), 'staff_read', 'mail_thread', jsonb_build_object('id', :'t')) #>> '{thread,address}', 'ana@people.example');
select test.ok('and that ends the alert', exists (select 1 from pb.alert_seen s join pb.alert a on a.id = s.alert_id where a.dedupe like 'mail:' || :'t' || '%' and s.staff_id = test.id('staff:MiSup')));

-- 2. We answer, they answer: one conversation both ways
select pg_temp.reply(:'t', 'USDT and Bitcoin both work.') as r \gset
select test.eq('a second press sends nothing', pg_temp.reply(:'t', 'USDT and Bitcoin both work.'), :'r'::jsonb);
select test.eq('one email to their address', (select count(*) || ':' || min(to_address) || ':' || min(vars ->> 'subject') from pb.comms_mail where code = 'mail_reply' and to_address = 'ana@people.example'), '1:ana@people.example:Re: Question about the card');
select test.eq('the To do is closed and the lead is ours', pg_temp.open('mail:' || :'t') || ':' || (select l.status || ':' || (l.owner_id = test.id('staff:MiSup')) from pb.mail_thread t join pb.lead l on l.id = t.lead_id where t.id = :'t'), '0:contacted:true');
select test.eq('it stands under their email', app._mail_headers('mail:' || ((:'r'::jsonb) ->> 'id')) ->> 'In-Reply-To', '<mi-1@mail.people.example>');
select app.email_queue(jsonb_build_object('to', m.to_address, 'code', m.code, 'subject', 'Re: x', 'html', 'x', 'text', 'x', 'category', 'transactional', 'dedupe', m.dedupe)) from pb.comms_mail m where m.dedupe = 'mail:' || ((:'r'::jsonb) ->> 'id') \g /dev/null
select test.eq('the sender gets the headers', (select x #>> '{headers,References}' from jsonb_array_elements(app.email_due(50)) x where x ->> 'code' = 'mail_reply'), '<mi-1@mail.people.example>');
select pg_temp.sent(:'r', 'ses-aaa-1');
select test.eq('their answer joins by our number, with another subject', pg_temp.mail('2', 'ana@people.example', 'Re: something else', 'And the fee?', '{"refs":["mi-1@mail.people.example","ses-aaa-1@eu.mail.example"],"proven":false}') ->> 'thread', :'t');
select test.eq('it waits again and counts as an answer to us', pg_temp.open('mail:' || :'t') || ':' || app._mail_sure(:'t'), '1:/staff/inbox?open=email:' || :'t' || ':true');
select pg_temp.reply(:'t', '4% for each top-up.') as r2 \gset
select test.eq('the next answer names the chain', app._mail_headers('mail:' || ((:'r2'::jsonb) ->> 'id')) ->> 'References', '<mi-1@mail.people.example> <ses-aaa-1@eu.mail.example> <mi-2@mail.people.example>');
select test.eq('"thanks" waits for nobody', pg_temp.mail('3', 'ana@people.example', 'Re: Question about the card', 'Thanks a lot!') ->> 'thread' || ':' || pg_temp.open('mail:' || :'t'), :'t' || ':0');
select test.eq('without a reference the same subject joins within 30 days', pg_temp.mail('4', 'ana@people.example', 'RE: question about the CARD', 'One more thing: is it free?') ->> 'thread', :'t');
select test.ok('another subject is another conversation', pg_temp.mail('5', 'ana@people.example', 'Partnership', 'Can we work together?') ->> 'thread' <> :'t');
select test.eq('of the same lead', (select count(distinct lead_id) from pb.mail_thread where address = 'ana@people.example'), 1::bigint);
select test.ok('the same numbers from another address open nothing of theirs', pg_temp.mail('6', 'eve@people.example', 'Re: Question about the card', 'Tell me all you know.', '{"refs":["mi-1@mail.people.example","ses-aaa-1@eu.mail.example"],"proven":false}') ->> 'thread' <> :'t');
select test.ok('and that one is not sure', not app._mail_sure((select id::text from pb.mail_thread where address = 'eve@people.example')));

-- 3. A cardholder's address: the team sees whose it is, nothing is proven by it
insert into pb.cardholder (email, terms_accepted) values ('mi-holder@people.example', '1') returning id as holder \gset
select pg_temp.mail('10', 'mi-holder@people.example', 'My card', 'How do I freeze it?', '{"proven":false}') ->> 'thread' as h \gset
select test.eq('no lead is made for a cardholder', (select lead_id from pb.mail_thread where id = :'h'), null);
select test.eq('the account beside it is only suggested, by the address', (select (x ->> 'by_address') || ':' || (x #>> '{guess,id}') || ':' || jsonb_typeof(x -> 'holder') from app._desk_person(test.id('staff:MiSup'), jsonb_build_object('channel', 'email', 'ref', :'h')) x), 'true:' || :'holder' || ':null');
insert into pb.notification_outbox (code, to_address, subject, html, body_text, category, status, message_id, sent_at) values ('support_reply', 'mi-holder@people.example', 'We answered you', 'x', 'x', 'transactional', 'sent', 'ses-bbb-2', now());
select pg_temp.mail('11', 'mi-holder@people.example', 'Re: We answered you', 'Thank you, but how?', '{"refs":["ses-bbb-2@mail.example"]}') ->> 'thread' as h2 \gset
select test.eq('an answer to one of our notices begins with it', app.door((select sup from t_mi), 'staff_read', 'mail_thread', jsonb_build_object('id', :'h2')) #>> '{thread,began}', 'We answered you');

-- 4. Set aside: kept with the reason, no To do, no alert, no lead
create temp table t_as as select w, pg_temp.mail('as-' || w, 'x-' || replace(w, '_', '-') || '@shop.example', 'Re: ' || w, 'Words', jsonb_build_object('why', w)) as r from unnest(array['automatic', 'spam', 'list', 'virus', 'code', 'forged']) w;
select test.eq('each has its reason', (select count(*) from t_as a join pb.mail_thread t on t.id = (a.r ->> 'thread')::uuid and t.status = 'aside' and t.why = a.w and t.lead_id is null), 6::bigint);
select test.eq('and wakes nobody', (select count(*) from pb.todo t, t_as a where t.dedupe = 'mail:' || (a.r ->> 'thread')) + (select count(*) from pb.lead where email::text like 'x-%@shop.example'), 0::bigint);
select test.eq('the list shows them, the desk does not', (select count(*) from jsonb_array_elements(pg_temp.desk('aside')) x join t_as a on a.r ->> 'thread' = x ->> 'ref' where x ->> 'why' = a.w) || ':' || (select count(*) from jsonb_array_elements(pg_temp.desk('all')) x join t_as a on a.r ->> 'thread' = x ->> 'ref'), '6:0');
select test.throws('nobody answers one that is set aside', format($$select app._mail_reply(%L, %L)$$, test.id('staff:MiSup'), (select jsonb_build_object('id', r ->> 'thread', 'body', 'Hi') from t_as where w = 'spam')), 'set aside');
select app.door((select sup from t_mi), 'staff_do', 'mail_customer', (select jsonb_build_object('id', r ->> 'thread') from t_as where w = 'spam')) \g /dev/null
select test.eq('This is a customer: it waits like any other', (select t.status || ':' || l.source from pb.mail_thread t join pb.lead l on l.id = t.lead_id where t.address = 'x-spam@shop.example') || ':' || left(pg_temp.open('mail:' || (select r ->> 'thread' from t_as where w = 'spam')), 1), 'open:email:1');
select test.throws('not for a code or a virus', format($$select app._mail_customer(%L, %L)$$, test.id('staff:MiSup'), (select jsonb_build_object('id', r ->> 'thread') from t_as where w = 'virus')), 'Nobody waits');
select test.eq('an out-of-office answer in a conversation wakes nobody', pg_temp.mail('12', 'ana@people.example', 'Automatic reply', 'I am away.', '{"why":"automatic","refs":["ses-aaa-1@x"]}') ->> 'thread', :'t');
select test.ok('it is marked as one', (select auto from pb.mail_message where ses_id = 'mi-12'));
select test.eq('an answer to us is a person, also when a filter calls it spam', pg_temp.mail('13', 'ana@people.example', 'Re: Question about the card', 'Is it free?', '{"why":"spam","refs":["ses-aaa-1@x"]}') ->> 'aside', null);
update pb.mail_message set at = now() - interval '31 days' where thread_id in (select (r ->> 'thread')::uuid from t_as);
select app.job_purge() \g /dev/null
select test.eq('what machines sent goes after 30 days, a person''s email stays', (select string_agg(a.w, ',' order by a.w) from t_as a join pb.mail_thread t on t.id = (a.r ->> 'thread')::uuid), 'spam');

-- 5. Limits, stop and block
select pg_temp.mail('f' || n, 'flood@people.example', 'Number ' || n, 'Words ' || n) from generate_series(1, 21) n \g /dev/null
select test.eq('the 21st of a day from one address is set aside', (select string_agg(distinct why, ',') || ':' || count(*) from pb.mail_thread where address = 'flood@people.example' and status = 'aside'), 'too_many:1');
insert into pb.lead (email, source, consent_marketing) values ('stop@people.example', 'form', true);
select test.eq('"stop" ends our news and asks nothing', pg_temp.mail('20', 'stop@people.example', 'News', 'STOP') ->> 'aside', 'stop');
select test.ok('the consent is gone', not (select consent_marketing from pb.lead where email = 'stop@people.example'));
select test.eq('from a sender that is not proven it changes nothing', pg_temp.mail('21', 'stop2@people.example', 'News', 'stop', '{"proven":false}') ->> 'aside', null);
select app.door((select sup from t_mi), 'staff_do', 'mail_set_status', jsonb_build_object('id', (select id from pb.mail_thread where address = 'eve@people.example'), 'status', 'blocked')) \g /dev/null
select test.eq('a blocked address is heard no more', pg_temp.mail('22', 'eve@people.example', 'Again', 'Hello?') ->> 'ignored' || ':' || (select count(*) from pb.mail_message m join pb.mail_thread t on t.id = m.thread_id where t.address = 'eve@people.example'), 'true:1');
insert into pb.email_suppression (address, reason) values ('flood@people.example', 'bounce');
select test.throws('no email to an address that bounces', format($$select app._mail_reply(%L, %L)$$, test.id('staff:MiSup'), (select jsonb_build_object('id', id, 'body', 'Hi') from pb.mail_thread where address = 'flood@people.example' and status = 'open' limit 1)), 'come back');
select test.throws('a stranger''s browser role cannot put an email in', $$set local role anon; select app.mail_in('{}')$$, 'permission denied');
reset role;

-- 6. Files: shown like a file sent to the bot, and gone with the account
select pg_temp.mail('30', 'mi-holder@people.example', 'A picture', 'See the picture.', jsonb_build_object('files', jsonb_build_array(jsonb_build_object('key', 'email/aa/one.png', 'name', 'one.png', 'type', 'image/png', 'bytes', 10, 'sha256', repeat('a', 64))))) ->> 'thread' as f \gset
select test.eq('the file stands with its email and opens', app.door((select sup from t_mi), 'staff_read', 'inbox_file', jsonb_build_object('id', app.door((select sup from t_mi), 'staff_read', 'mail_thread', jsonb_build_object('id', :'f')) #>> '{messages,0,files,0,id}')) ->> 'key', 'email/aa/one.png');
update pb.cardholder set status = 'closed', delete_due_at = now() - interval '1 day', deletion_requested_at = now() - interval '40 days' where id = :'holder';
select test.ok('the deletion names the file', (select app.deletion_due(100) @> jsonb_build_array(jsonb_build_object('id', :'holder', 'keys', jsonb_build_array('email/aa/one.png')))));
select test.ok('it erases', app.deletion_erase(:'holder'));
select test.ok('and the emails go with the account', not exists (select 1 from pb.mail_thread where address = 'mi-holder@people.example') and not exists (select 1 from pb.todo where url like '%' || :'f' || '%'));

-- what was set aside keeps its files, so "This is a customer" shows them; they go on the day the email goes
create function pg_temp.f(k text) returns jsonb language sql as $$ select jsonb_build_object('files', jsonb_build_array(jsonb_build_object('key', 'email/as/' || k || '.png', 'name', k || '.png', 'type', 'image/png', 'bytes', 10, 'sha256', repeat('b', 64)))) $$;
create temp table t_keep as select w, pg_temp.mail('k-' || w, 'keep-' || w || '@people.example', 'File of ' || w, 'See it.', pg_temp.f(w) || jsonb_build_object('why', w)) r from unnest(array['spam', 'list', 'pitch', 'receipt', 'automatic', 'virus', 'code', 'bank', 'forged', 'bounce', 'loop']) w;
select test.eq('kept for a person who can be among them, never for a virus, a secret or a forged sender', (select string_agg(w, ' ' order by w) from t_keep where (r ->> 'files')::boolean and exists (select 1 from pb.tg_file where storage_key = 'email/as/' || w || '.png')) || ':' || (select count(*) from pb.tg_file where storage_key like 'email/as/%'), 'automatic list pitch receipt spam:5');
select pg_temp.mail('k-many' || n, 'keep-many@people.example', 'n' || n, 'See it.', case when n = 21 then pg_temp.f('many') else '{}' end) from generate_series(1, 21) n \g /dev/null
select test.eq('also of the 21st of a day', (select t.why from pb.tg_file f join pb.mail_message m on m.id = f.mail_id join pb.mail_thread t on t.id = m.thread_id where f.storage_key = 'email/as/many.png'), 'too_many');
select app.door((select sup from t_mi), 'staff_do', 'mail_customer', jsonb_build_object('id', r ->> 'thread')) from t_keep where w = 'spam' \g /dev/null
select test.eq('"This is a customer" shows the photo', (select app.door((select sup from t_mi), 'staff_read', 'mail_thread', jsonb_build_object('id', r ->> 'thread')) #>> '{messages,0,files,0,name}' from t_keep where w = 'spam'), 'spam.png');
update pb.mail_message set at = now() - interval '31 days' where thread_id in (select (r ->> 'thread')::uuid from t_keep);
select test.eq('after 30 days the files of machines are due, a person''s is not', (select string_agg(x ->> 'key', ' ' order by x ->> 'key') from jsonb_array_elements(app.tg_files_due(500)) x where x ->> 'key' like 'email/as/%'), 'email/as/automatic.png email/as/list.png email/as/receipt.png');
select app.job_purge() \g /dev/null
select test.ok('an email waits until its file is gone from the disk', exists (select 1 from pb.mail_thread t, t_keep k where t.id = (k.r ->> 'thread')::uuid and k.w = 'list'));
select app.tg_file_gone((x ->> 'id')::uuid) from jsonb_array_elements(app.tg_files_due(500)) x where x ->> 'key' = 'email/as/list.png' \g /dev/null
select app.job_purge() \g /dev/null
select test.ok('then it goes too', not exists (select 1 from pb.mail_thread t, t_keep k where t.id = (k.r ->> 'thread')::uuid and k.w = 'list'));
-- a sender nobody can write to: the email stays in the bucket, one alert and one To do for each day such emails came
select test.eq('it is not stored and not dropped', pg_temp.mail('u1', 'jörg@people.example', 'Help', 'x') - 'ok', '{"unread": true}'::jsonb);
select test.eq('no sender at all, the same', pg_temp.mail('u2', '', 'Help', 'x', '{"sender":"a@people.example, b@people.example"}') ->> 'unread', 'true');
select test.eq('one alert and one To do', (select count(*) from pb.alert where code = 'mail_unread') || ':' || (select count(*) from pb.todo where dedupe like 'mail_unread:%' and done_at is null), '1:1');
update pb.todo set done_at = now() where dedupe like 'mail_unread:%';
select pg_temp.mail('u1', 'jörg@people.example', 'Help', 'x') \g /dev/null
select test.eq('looked at again the same day: the done To do stays done', (select count(*) from pb.todo where dedupe like 'mail_unread:%' and done_at is null), 0::bigint);
select pg_temp.mail('u3', '', 'Help', 'x', '{"at":"2026-12-30T10:00:00.000Z"}') \g /dev/null
select test.ok('an older one counts for its own day', exists (select 1 from pb.alert where dedupe = 'mail_unread:2026-12-30'));
select test.eq('a virus without a sender is dropped', pg_temp.mail('u4', '', 'x', 'x', '{"why":"virus"}') ->> 'ignored', 'true');

-- 7. The support agent
select app._agent_setup_make((select jsonb_object_agg(role, md5(role) || md5(role)) from app.agent_role));
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed, answers)
  select distinct r.staff_id, ps.section_id, 1, 1, 10000, true, '[]'::jsonb from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code;
select app._agent_switch(role, true) from app.agent_role;
update app.agent_role set max_per_day = 500, max_per_hour = 120 where true;
delete from app.agent_item where status in ('queued', 'running');
create function pg_temp.op(p_op text, p_args jsonb default '{}') returns jsonb language sql as $$ select app.agent_op(md5('support') || md5('support'), p_op, p_args) $$;
create function pg_temp.start(p_ref text) returns uuid language plpgsql as $$
declare v uuid; begin
  update app.agent_setting set swept_at = null; perform pg_temp.op('sweep');
  update app.agent_item set status = 'running', claimed_at = now() where role = 'support' and split_part(source_ref, '@', 1) = p_ref and status = 'queued' returning id into v;
  return v; end $$;
create function pg_temp.tool(i uuid, t text, a jsonb, c boolean default false) returns jsonb language sql as $$ select pg_temp.op('call', jsonb_build_object('id', i, 'tool', t, 'args', a, 'confirm', c)) $$;
select pg_temp.mail('40', 'sure@people.example', 'A question', 'How do I get a card?') ->> 'thread' as s, pg_temp.mail('41', 'unsure@people.example', 'A question', 'How do I get a card?', '{"proven":false}') ->> 'thread' as u \gset
update pb.mail_thread set last_in_at = last_in_at - interval '2 hours' where id in (:'s', :'u'); update pb.mail_message set at = at - interval '2 hours' where thread_id in (:'s', :'u');
select test.eq('an unproven sender is left to a person', pg_temp.start('mail:' || :'u'), null);
select pg_temp.start('mail:' || :'s') as i \gset
select test.ok('a proven one is the agent''s', :'i' <> '');
select test.ok('it reads the conversation, without the address', (select x #>> '{result,messages,0,body}' = 'How do I get a card?' and x::text not like '%sure@people.example%' from pg_temp.tool(:'i', 'email_thread', jsonb_build_object('id', :'s')) x));
insert into pb.cardholder (email, terms_accepted) values ('sure@people.example', '1') returning id as acc \gset
select test.ok('no account opens from an email, also when the address is a cardholder''s', (select x ->> 'message' like 'In this conversation you open and answer only the person who wrote it.%' and not x ? 'result' from pg_temp.tool(:'i', 'cardholder_card', jsonb_build_object('id', :'acc')) x));
select pg_temp.tool(:'i', 'site_facts', '{}') \g /dev/null
select pg_temp.tool(:'i', 'reply_email', jsonb_build_object('id', :'s', 'body', 'Open our bot with piggybank.cards/go/telegram and press Start.')) as pv \gset
select pg_temp.op('call', jsonb_build_object('id', :'i', 'tool', 'reply_email', 'args', jsonb_build_object('id', :'s', 'body', 'Open our bot with piggybank.cards/go/telegram and press Start.'), 'confirm', true)) as sent \gset
select test.eq('it answers by email', (select count(*) from pb.comms_mail c join pb.mail_message m on c.dedupe = 'mail:' || m.id where m.thread_id = :'s' and c.to_address = 'sure@people.example'), 1::bigint);
select test.eq('the lead stays free for a person', (select l.status || ':' || coalesce(l.owner_id::text, 'nobody') from pb.lead l where l.email = 'sure@people.example'), 'contacted:nobody');
select pg_temp.op('finish', jsonb_build_object('id', :'i', 'result', 'done', 'summary', 'They asked how to start. Answered.')) \g /dev/null
select pg_temp.mail('42', 'sure@people.example', 'Re: A question', 'My top-up did not arrive, the money is gone', '{}') ->> 'thread' as s2 \gset
update pb.mail_thread set last_in_at = last_in_at - interval '2 hours' where id = :'s'; update pb.mail_message set at = at - interval '90 minutes' where ses_id = 'mi-42';
select pg_temp.start('mail:' || :'s') as j \gset
select pg_temp.tool(:'j', 'email_thread', jsonb_build_object('id', :'s')) \g /dev/null
select test.ok('lost money is refused', pg_temp.tool(:'j', 'reply_email', jsonb_build_object('id', :'s', 'body', 'We look at it.')) ->> 'message' like '%hand back now%');
select pg_temp.op('finish', jsonb_build_object('id', :'j', 'result', 'hand_back', 'summary', 'Urgent. A top-up did not arrive.')) \g /dev/null
select test.ok('the hand back is one To do that opens the email', (select count(*) = 1 and bool_and(title like 'Urgent:%' and url = '/staff/inbox?open=email:' || :'s') from pb.todo where dedupe = 'mail:' || :'s' and done_at is null));
-- the hour-long wait reaches the one nobody answers
update pb.setting set value = 'true' where key = 'reminders_on';
select app.waiting_sweep() \g /dev/null
select test.ok('who waits an hour is an urgent alert that opens the row', exists (select 1 from pb.alert where code = 'chat_waiting' and url = '/staff/inbox?open=email:' || :'u'));
update app.agent_role set enabled = false where true;
