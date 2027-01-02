-- 0157: a document that waits for a signature reminds the person by itself, then asks the team to call
select test.suite('sign_chase');
select test.mk_staff('sd-chase', 'support');
create function pg_temp.no(p_sql text) returns text language plpgsql as $$ begin execute p_sql; return 'it worked'; exception when others then return sqlerrm; end $$;
create function pg_temp.d(p_who text, p_call text, p_name text, p jsonb default '{}') returns jsonb language sql as $$ select app.door(test.id('sid:sd-' || p_who), p_call, p_name, p) $$;
create function pg_temp.up(p_who text, p jsonb default '{}') returns text language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_new', jsonb_build_object('title', 'Service agreement', 'file_key', 'sign/2027/01/' || gen_random_uuid() || '.pdf', 'file_sha256', repeat('a', 64), 'bytes', 1000, 'pages', 2,
  'signers', '[{"name":"Una First","email":"Una-ch@example.test"},{"name":"Duo Second","email":"duo-ch@example.test"}]'::jsonb) || p) ->> 'id' $$;
create function pg_temp.f(p_id text, p_kind text, p_n integer, p_more jsonb default '{}') returns jsonb language sql as $$ select jsonb_build_object('id', p_id, 'kind', p_kind, 'who', 'signer', 'n', p_n, 'page', 1, 'x', 0.1, 'y', 0.5, 'w', 0.3, 'h', 0.05) || p_more $$;
create function pg_temp.save(p_who text, p_id text, p jsonb) returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_save', jsonb_build_object('id', p_id) || p) $$;
create function pg_temp.send(p_who text, p_id text) returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_send', jsonb_build_object('id', p_id, 'updated_at', (select updated_at from app.sign_doc where id = p_id::uuid), 'sent_key', 'sign/2027/01/' || gen_random_uuid() || '.pdf', 'sent_sha256', repeat('b', 64))) $$;
create function pg_temp.act(p_who text, p_id text, p_what text, p jsonb default '{}') returns jsonb language sql as $$ select pg_temp.d(p_who, 'staff_do', 'sign_doc_act', jsonb_build_object('id', p_id, 'what', p_what) || p) $$;
create function pg_temp.ready(p_who text, p jsonb default '{}') returns text language plpgsql as $$ declare v text := pg_temp.up(p_who, p); begin
  perform pg_temp.save(p_who, v, jsonb_build_object('fields', (select jsonb_agg(pg_temp.f('s' || place, 'signature', place)) from app.sign_doc_signer where doc_id = v::uuid))); return v; end $$;
create temp table sd (k text primary key, v text);
create function pg_temp.v(p text) returns text language sql as $$ select v from sd where k = p $$;
create function pg_temp.tell(p_doc text) returns text language sql as $$ select coalesce(string_agg(m ->> 'code' || ' ' || (m ->> 'to'), ', ' order by m ->> 'to'), 'nothing') from jsonb_array_elements(app.sign_notices_take(50)) m where m #>> '{vars,number}' = (select number from app.sign_doc where id = p_doc::uuid) $$;
create function pg_temp.noon(p_days integer) returns timestamptz language sql as $$ select ((now() at time zone 'America/Toronto')::date + p_days + time '12:00') at time zone 'America/Toronto' $$;
insert into sd values ('doc', pg_temp.ready('chase'));
select pg_temp.send('chase', pg_temp.v('doc')) \g /dev/null
select app._sign_chase(pg_temp.noon(2)); select test.eq('after two days nobody is reminded', pg_temp.tell(pg_temp.v('doc')), 'nothing');
select app._sign_chase(pg_temp.noon(4) + interval '8 hours'); select test.eq('nor in the evening', pg_temp.tell(pg_temp.v('doc')), 'nothing');
select app._sign_chase(pg_temp.noon(4)), app._sign_chase(pg_temp.noon(4)) \g /dev/null
select test.ok('the link works for longer than the wait for the next one', (select bool_and(link_until >= pg_temp.noon(8)) from app.sign_doc_signer where doc_id = pg_temp.v('doc')::uuid));
select test.eq('then each of the two gets one reminder', pg_temp.tell(pg_temp.v('doc')), 'document_reminder duo-ch@example.test, document_reminder una-ch@example.test');
update app.sign_doc_notice set sent_at = now() where sent_at is null;
-- one signs: only the other one hears again
update app.sign_doc_signer set signed_at = now() where doc_id = pg_temp.v('doc')::uuid and email = 'una-ch@example.test';
select app._sign_chase(pg_temp.noon(8)) \g /dev/null
select test.eq('who signed hears nothing more', pg_temp.tell(pg_temp.v('doc')), 'document_reminder duo-ch@example.test');
update app.sign_doc_notice set sent_at = now() where sent_at is null;
select app._sign_chase(pg_temp.noon(12)), app._sign_chase(pg_temp.noon(16)) \g /dev/null
select test.eq('after two reminders no third email', pg_temp.tell(pg_temp.v('doc')), 'nothing');
select test.eq('but one To do for the team', (select string_agg(title, '|') from pb.todo where url = '/staff/documents/' || pg_temp.v('doc') and done_at is null), (select number from app.sign_doc where id = pg_temp.v('doc')::uuid) || ': Duo Second has not signed after the reminders. Call them, or withdraw it.');
update app.sign_doc_signer set signed_at = now() where doc_id = pg_temp.v('doc')::uuid and signed_at is null;
select app._sign_chase(pg_temp.noon(16)) \g /dev/null
select test.ok('the To do closes when they signed', not exists (select 1 from pb.todo where url = '/staff/documents/' || pg_temp.v('doc') and done_at is null and title like '%has not signed%'));
-- an email that did not go out is no reason to forget the person; a link that ended long ago stays ended
insert into sd values ('lost', pg_temp.ready('chase')), ('old', pg_temp.ready('chase')); select pg_temp.send('chase', pg_temp.v('lost')), pg_temp.send('chase', pg_temp.v('old')) \g /dev/null
update app.sign_doc_signer set told_at = null where doc_id = pg_temp.v('lost')::uuid;
update app.sign_doc_signer set told_at = now() - interval '90 days', link_until = now() - interval '76 days' where doc_id = pg_temp.v('old')::uuid;
select app._sign_chase(pg_temp.noon(4)) \g /dev/null
select test.ok('the one whose first email was lost is reminded', pg_temp.tell(pg_temp.v('lost')) like 'document_reminder duo%');
select test.eq('a document of months ago is not', pg_temp.tell(pg_temp.v('old')), 'nothing');
update app.sign_doc set status = 'withdrawn' where id in (pg_temp.v('lost')::uuid, pg_temp.v('old')::uuid);
-- a reminder that waits is dropped when the document is withdrawn
insert into sd values ('gone', pg_temp.ready('chase')); select pg_temp.send('chase', pg_temp.v('gone')) \g /dev/null
select app._sign_chase(pg_temp.noon(4)) \g /dev/null
select pg_temp.act('chase', pg_temp.v('gone'), 'withdraw') \g /dev/null
select test.eq('no reminder for a withdrawn document', pg_temp.tell(pg_temp.v('gone')), 'nothing');
-- an Admin switched it off
update pb.setting set value = '0' where key = 'sign_chase_days';
insert into sd values ('off', pg_temp.ready('chase')); select pg_temp.send('chase', pg_temp.v('off')) \g /dev/null
select test.eq('0 stops it', app._sign_chase(pg_temp.noon(9)), 0);
update pb.setting set value = '3' where key = 'sign_chase_days';
