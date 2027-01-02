-- 0142: PDFs to sign, through the door with each role's own session: who sees what, the links, two signers, the limits, records nobody can change.
select test.suite('PDFs to sign');
select test.mk_staff('sd-sup', 'support'), test.mk_staff('sd-gro', 'growth'), test.mk_staff('sd-adm', 'admin'), test.mk_staff('sd-off', 'support');
create function pg_temp.no(p_sql text) returns text language plpgsql as $$ begin execute p_sql; return 'it worked'; exception when others then return sqlerrm; end $$;
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language sql as $$ select app.door(test.id('sid:sd-' || p_who), p_call, p_name, p) $$;
create function pg_temp.up(p_who text, p jsonb default '{}') returns text language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_new', jsonb_build_object('title', 'Service agreement', 'file_key', 'sign/2027/01/' || gen_random_uuid() || '.pdf', 'file_sha256', repeat('a', 64), 'bytes', 1000, 'pages', 2,
  'signers', '[{"name":"Una First","email":"Una-sd@example.test"},{"name":"Duo Second","email":"duo-sd@example.test"}]'::jsonb) || p) ->> 'id' $$;
create function pg_temp.f(p_id text, p_kind text, p_n integer, p_more jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('id', p_id, 'kind', p_kind, 'who', 'signer', 'n', p_n, 'page', 1, 'x', 0.1, 'y', 0.5, 'w', 0.3, 'h', 0.05) || p_more $$;
create function pg_temp.save(p_who text, p_id text, p jsonb) returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_save', jsonb_build_object('id', p_id) || p) $$;
create function pg_temp.send(p_who text, p_id text) returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_send', jsonb_build_object('id', p_id, 'updated_at', (select updated_at from app.sign_doc where id = p_id::uuid), 'sent_key', 'sign/2027/01/' || gen_random_uuid() || '.pdf', 'sent_sha256', repeat('b', 64))) $$;
create function pg_temp.act(p_who text, p_id text, p_what text, p jsonb default '{}') returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_act', jsonb_build_object('id', p_id, 'what', p_what) || p) $$;
create function pg_temp.sign(p_token text, p_name text, p jsonb default '{}') returns jsonb language plpgsql as $$ declare v jsonb; begin
  set local role pb_server;
  v := app.sign_sign(p_token, jsonb_build_object('method', 'typed', 'signed_name', p_name, 'consent', true, 'consent_text', 'I agree to sign.', 'file_sha256', repeat('b', 64), 'values', '{}'::jsonb, 'ip', '203.0.113.9', 'user_agent', 'test') || p);
  reset role; return v; end $$;
create function pg_temp.ready(p_who text, p jsonb default '{}') returns text language plpgsql as $$ declare v text := pg_temp.up(p_who, p); begin
  perform pg_temp.save(p_who, v, jsonb_build_object('fields', (select jsonb_agg(pg_temp.f('s' || place, 'signature', place)) from app.sign_doc_signer where doc_id = v::uuid))); return v; end $$;
create temp table sd (k text primary key, v text);
create function pg_temp.v(p text) returns text language sql as $$ select v from sd where k = p $$;
insert into pb.lead (id, name, email, source, status) values (test.id('sd:lead'), 'Lena Lead', 'lena-sd@example.test', 'form', 'new');

-- who sees and sends what
insert into sd values ('sup', pg_temp.up('sup')), ('gro', pg_temp.up('gro')), ('adm', pg_temp.up('adm'));
create function pg_temp.sees(p_who text) returns text language sql as $$ select coalesce(string_agg(sd.k, ',' order by sd.k), '') from jsonb_array_elements(pg_temp.d(p_who, 'staff_read', 'sign_docs')) x join sd on sd.v = x ->> 'id' $$;
select test.eq('Support sees its own desk', pg_temp.sees('sup'), 'sup');
select test.eq('Growth sees its own desk', pg_temp.sees('gro'), 'gro');
select test.eq('an Admin sees every desk', pg_temp.sees('adm'), 'adm,gro,sup');
select test.eq('a document of another desk is not found', pg_temp.no($q$ select pg_temp.d('gro', 'staff_read', 'sign_doc', jsonb_build_object('id', pg_temp.v('sup'))) $q$), 'That document was not found.');
select test.eq('its file neither', pg_temp.no($q$ select pg_temp.d('gro', 'staff_read', 'sign_doc_file', jsonb_build_object('id', pg_temp.v('sup'))) $q$), 'That document was not found.');
select test.eq('nor any change to it', pg_temp.no($q$ select pg_temp.act('sup', pg_temp.v('adm'), 'withdraw') $q$), 'That document was not found.');
select test.eq('Support finds a lead', pg_temp.d('sup', 'staff_read', 'sign_people', '{"q":"lena-sd"}') #>> '{0,kind}', 'lead');
select test.eq('Growth does not: it sees no person', pg_temp.d('gro', 'staff_read', 'sign_people', '{"q":"lena-sd"}'), '[]'::jsonb);
select test.throws('and cannot pick one by id', format($q$ select pg_temp.up('gro', '{"signers":[{"name":"Lena Lead","email":"lena-sd@example.test","party_kind":"lead","party_id":"%s"}]}') $q$, test.id('sd:lead')), 'You cannot send a document to Lena Lead');
update pb.staff set status = 'suspended' where id = test.id('staff:sd-off');
select test.ok('a suspended person gets nothing', pg_temp.no($q$ select pg_temp.d('off', 'staff_read', 'sign_docs') $q$) <> 'it worked');
select test.throws('the server cannot read the table', 'set local role pb_server; select * from app.sign_doc', 'permission denied');

-- the draft
select test.throws('the same person twice is refused', $q$ select pg_temp.up('sup', '{"signers":[{"name":"Una First","email":"una-sd@example.test"},{"name":"una first","email":"UNA-sd@example.test"}]}') $q$, 'twice');
select test.throws('a place outside its page is refused', $q$ select pg_temp.save('sup', pg_temp.v('sup'), jsonb_build_object('fields', jsonb_build_array(pg_temp.f('s0', 'signature', 0, '{"x":0.9}')))) $q$, 'outside its page');
select test.throws('we cannot sign for somebody', $q$ select pg_temp.save('sup', pg_temp.v('sup'), jsonb_build_object('fields', jsonb_build_array(pg_temp.f('s0', 'signature', 0, '{"who":"us"}')))) $q$, 'not complete');
select pg_temp.save('sup', pg_temp.v('sup'), jsonb_build_object('after_note', 'Set up the account', 'fields', jsonb_build_array(pg_temp.f('s0', 'signature', 0), pg_temp.f('a0', 'text', 0, '{"label":"Address","required":true}'))));
select test.eq('everyone needs a place to sign', pg_temp.no($q$ select pg_temp.send('sup', pg_temp.v('sup')) $q$), 'Add a place for the signature of Duo Second.');
select pg_temp.save('sup', pg_temp.v('sup'), jsonb_build_object('fields', (select fields || jsonb_build_array(pg_temp.f('s1', 'signature', 1)) from app.sign_doc where id = pg_temp.v('sup')::uuid)));

-- sent: each their own link, no link kept, one reminder a day
create temp table sent as select pg_temp.send('sup', pg_temp.v('sup')) r;
insert into sd select 'una', split_part(r #>> '{mail,0,vars,path}', '/', 4) from sent union all select 'duo', split_part(r #>> '{mail,1,vars,path}', '/', 4) from sent;
select test.ok('each signer gets their own link on the signing page', (select r #>> '{mail,0,vars,path}' ~ '^/sign/pdf/[0-9a-f]{64}$' and pg_temp.v('una') <> pg_temp.v('duo') from sent));
select test.eq('no link is stored', (select count(*) from app.sign_doc d join app.sign_doc_signer s on s.doc_id = d.id where to_jsonb(d)::text || to_jsonb(s)::text like '%' || pg_temp.v('una') || '%'), 0::bigint);
select test.eq('a document that was sent does not change', pg_temp.no($q$ update app.sign_doc set title = 'Other words' where id = pg_temp.v('sup')::uuid $q$), 'A document that was sent cannot be changed.');
select test.throws('no second email on the same day', $q$ select pg_temp.act('sup', pg_temp.v('sup'), 'remind') $q$, 'They got an email about this today');
select test.eq('a wrong link gives nothing', app.sign_page(repeat('0', 64)), null::jsonb);
select test.ok('a signer does not see the other one', app.sign_page(pg_temp.v('una'))::text !~* 'duo');
update pb.setting set value = '1' where key = 'sign_daily_emails';
insert into sd values ('much', pg_temp.ready('sup'));
select test.throws('the daily limit holds for Support', $q$ select pg_temp.send('sup', pg_temp.v('much')) $q$, 'today''s limit');
select test.lives('and not for an Admin', $q$ select pg_temp.send('adm', pg_temp.v('much')) $q$);
update pb.setting set value = '60' where key = 'sign_daily_emails';

-- signed by both
select test.throws('another file is refused', $q$ select pg_temp.sign(pg_temp.v('una'), 'Una First', jsonb_build_object('file_sha256', repeat('c', 64))) $q$, 'This document has changed');
select test.throws('no consent, no signature', $q$ select pg_temp.sign(pg_temp.v('una'), 'Una First', '{"consent":false}') $q$, 'Tick the box');
select test.throws('another name is refused', $q$ select pg_temp.sign(pg_temp.v('una'), 'Duo Second') $q$, 'Type your full name');
select test.eq('a needed place is asked for', pg_temp.no($q$ select pg_temp.sign(pg_temp.v('una'), 'Una First') $q$), 'Fill in Address.');
select test.eq('the first signs', pg_temp.sign(pg_temp.v('una'), 'Una First', '{"values":{"a0":"12 King St"}}') ->> 'done', 'false');
select test.eq('it waits for the second', pg_temp.d('sup', 'staff_read', 'sign_doc', jsonb_build_object('id', pg_temp.v('sup'))) ->> 'state', 'part');
select test.eq('signing twice changes nothing', pg_temp.sign(pg_temp.v('una'), 'Una First') ->> 'repeat', 'true');
select test.eq('the second signs: everyone has', pg_temp.sign(pg_temp.v('duo'), 'Duo Second') ->> 'done', 'true');
select test.eq('Support gets its To do, with a link to the document', (select count(*) from pb.todo where url = '/staff/documents/' || pg_temp.v('sup') and not admin_only and title like '%Set up the account%'), 1::bigint);
select test.ok('a signature cannot change', pg_temp.no($q$ update app.sign_doc_signature set signed_at = now() - interval '9 days' $q$) like 'A signature cannot%' and pg_temp.no($q$ delete from app.sign_doc_signature $q$) like 'A signature cannot%');
select test.eq('the chain of signatures holds', app.sign_docs_chain_check(), null::bigint);
select test.ok('sending and signing are in the audit log, without the name of who signed', exists (select 1 from pb.audit_log where action like 'sign_doc%') and not exists (select 1 from pb.audit_log where action like 'sign_doc%' and audit_log::text ~* 'una|duo second'));

-- the signed copy: made once, both signers and the sender hear of it, opening it is on record
select test.eq('the tick takes it once', (select jsonb_array_length(app.sign_copies_take(5)) || ' ' || jsonb_array_length(app.sign_copies_take(5))), '1 0');
select test.ok('the copy is filed once', app.sign_copy_filed(pg_temp.v('sup')::uuid, 'sign/signed/x.pdf', repeat('d', 64)) and not app.sign_copy_filed(pg_temp.v('sup')::uuid, 'sign/signed/y.pdf', repeat('e', 64)));
select test.eq('both signers and the sender hear of it', (select string_agg(m ->> 'to', ',' order by m ->> 'to') from jsonb_array_elements(app.sign_notices_take(20)) m), 'duo-sd@example.test,sd-sup@example.test,una-sd@example.test');
select pg_temp.d('sup', 'staff_read', 'sign_doc_file', jsonb_build_object('id', pg_temp.v('sup'), 'what', 'signed'));
select test.eq('opening the signed copy is in the audit log', (select count(*) from pb.audit_log where action = 'sign_doc_file_open' and target_id = pg_temp.v('sup')), 1::bigint);
select test.eq('the link of the signer opens the signed copy', app.sign_page_file(pg_temp.v('una')) ->> 'key', 'sign/signed/x.pdf');

-- Growth has no To do list: its task stands on the Growth desk
insert into sd values ('gone', pg_temp.ready('gro', '{"signers":[{"name":"Greta Partner","email":"greta-sd@example.test"}]}'));
select pg_temp.save('gro', pg_temp.v('gone'), '{"after_note":"Start the campaign"}');
insert into sd select 'greta', split_part(pg_temp.send('gro', pg_temp.v('gone')) #>> '{mail,0,vars,path}', '/', 4);
select pg_temp.sign(pg_temp.v('greta'), 'Greta Partner');
select test.ok('Growth gets its task on the desk, and nobody a To do', exists (select 1 from pb.growth_job where url = '/staff/documents/' || pg_temp.v('gone')) and not exists (select 1 from pb.todo where url = '/staff/documents/' || pg_temp.v('gone')));

-- withdrawn: the link shows nothing. An ended link starts again with a reminder
insert into sd values ('w', pg_temp.ready('sup', '{"signers":[{"name":"Wim Waits","email":"wim-sd@example.test"}]}'));
insert into sd select 'wim', split_part(pg_temp.send('sup', pg_temp.v('w')) #>> '{mail,0,vars,path}', '/', 4);
update app.sign_doc_signer set link_until = now() - interval '1 minute' where doc_id = pg_temp.v('w')::uuid;
select test.eq('an ended link says only that', app.sign_page(pg_temp.v('wim')), '{"status":"expired"}'::jsonb);
select pg_temp.act('sup', pg_temp.v('w'), 'withdraw');
select test.eq('a withdrawn one shows nothing', app.sign_page(pg_temp.v('wim')), null::jsonb);

-- the email with the link leaves the outbox once it is sent
insert into pb.notification_outbox (code, category, to_address, subject, html, body_text, status) values ('document_to_sign', 'transactional', 'wim-sd@example.test', 'Please sign', '<a href="/sign/pdf/x">x</a>', '/sign/pdf/x', 'queued');
update pb.notification_outbox set status = 'sent' where to_address = 'wim-sd@example.test';
select test.eq('the link does not stay in the outbox', (select html || body_text from pb.notification_outbox where to_address = 'wim-sd@example.test'), '');
