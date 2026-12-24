select test.suite('team desk');
-- people: an owner (super admin), a support person, a second admin; the door sets the role, so the tests call it the same way
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-000000007101', 'desk-owner@example.test', 'Desk Owner', 'super_admin', 'scrypt$x', 'active'),
  ('00000000-0000-4000-8000-000000007102', 'desk-support@example.test', 'Desk Support', 'support', 'scrypt$x', 'active') on conflict do nothing;
create temp table t71 as select '00000000-0000-4000-8000-000000007101'::uuid as own, '00000000-0000-4000-8000-000000007102'::uuid as sup;
select set_config('app.staff_role', 'super_admin', false);

-- heat cools: the same signals are worth half after the half-life, and the reason is in words
insert into pb.visitor (id) values ('vis_desk_hot1'), ('vis_desk_old1');
insert into pb.visitor_signal (visitor, kind, path, at) values ('vis_desk_hot1', 'telegram_click', '/', now()), ('vis_desk_hot1', 'telegram_click', '/', now()), ('vis_desk_hot1', 'bot_start', '/', now()),
  ('vis_desk_old1', 'telegram_click', '/', now() - interval '48 hours'), ('vis_desk_old1', 'telegram_click', '/', now() - interval '48 hours'), ('vis_desk_old1', 'bot_start', '/', now() - interval '48 hours');
select test.eq('fresh signals count in full', (select score from app._lead_heat('vis_desk_hot1')), 80);
select test.eq('two days later they count half', (select score from app._lead_heat('vis_desk_old1')), 40);
select test.eq('the reason is in words', (select why from app._lead_heat('vis_desk_hot1')), 'Clicked Open the bot (2 times), Started the bot');
insert into pb.lead (id, name, email, source, visitor, status, score, level) values
  ('00000000-0000-4000-8000-000000007111', 'Hot Lead', 'hot71@example.test', 'form', 'vis_desk_hot1', 'new', 0, 'cold'),
  ('00000000-0000-4000-8000-000000007112', 'Old Lead', 'old71@example.test', 'form', 'vis_desk_old1', 'new', 80, 'hot');
select app._lead_rescore('00000000-0000-4000-8000-000000007111');
select app._leads_cool();
select test.eq('a quiet lead cools without a new signal', (select level from pb.lead where id = '00000000-0000-4000-8000-000000007112'), 'warm');
select test.eq('the hot tab lists hot leads only', (select string_agg(x ->> 'name', ',') from jsonb_array_elements(app._leads_list((select own from t71), '{"status":"hot"}')) x where x ->> 'name' in ('Hot Lead', 'Old Lead')), 'Hot Lead');
select test.ok('a lead carries its reason', (select x ->> 'why' from jsonb_array_elements(app._leads_list((select own from t71), '{"status":"hot"}')) x where x ->> 'name' = 'Hot Lead') like 'Clicked Open the bot%');

-- who waits: every channel, by name, with a link to the item
insert into pb.tg_chat (chat_id, username, status, last_in_at) values (710001, 'waits71', 'open', now() - interval '3 hours'), (710002, 'done71', 'open', now() - interval '3 hours');
insert into pb.tg_message (chat_id, direction, body, auto, at) values (710001, 'in', 'Where is my card?', false, now() - interval '3 hours'), (710001, 'out', 'We got your message', true, now() - interval '3 hours' + interval '1 second'),
  (710002, 'in', 'Hello', false, now() - interval '3 hours');
insert into pb.tg_message (chat_id, direction, body, auto, staff_id, at) values (710002, 'out', 'Hello back', false, (select sup from t71), now() - interval '2 hours');
insert into pb.cardholder (id, email, telegram_username) values ('00000000-0000-4000-8000-000000007121', 'waits-support@example.test', 'hold71');
insert into pb.support_message (cardholder_id, direction, body, at) values ('00000000-0000-4000-8000-000000007121', 'in', 'My top-up is missing', now() - interval '1 hour');
insert into pb.card_case (id, number, cardholder_id, type, reason, restricted, needs, priority, status, first_reply_due, decision_due) overriding system value values
  ('00000000-0000-4000-8000-000000007131', 710071, '00000000-0000-4000-8000-000000007121', 'freeze', 'unusual_activity', 'All cards', 'Nothing yet', 'p1', 'open', now() - interval '1 hour', now() + interval '3 days');
create temp table t71i as select app._inbox_all((select own from t71), '{}') as j;
select test.eq('a chat with only an automatic answer still waits', (select x ->> 'who' from t71i, jsonb_array_elements(j) x where x ->> 'ref' = '710001'), '@waits71');
select test.eq('an answered chat does not', (select count(*) from t71i, jsonb_array_elements(j) x where x ->> 'ref' = '710002'), 0::bigint);
select test.eq('a cardholder message carries who wrote', (select x ->> 'who' from t71i, jsonb_array_elements(j) x where x ->> 'channel' = 'support' and x ->> 'ref' = '00000000-0000-4000-8000-000000007121'), 'waits-support@example.test');
select test.ok('a case past its deadline comes first', (select j -> 0 ->> 'due' is not null and (j -> 0 ->> 'due')::timestamptz < now() from t71i));
select test.eq('all shows the answered chat too', (select count(*) from jsonb_array_elements(app._inbox_all((select own from t71), '{"show":"all"}')) x where x ->> 'ref' = '710002'), 1::bigint);
select test.eq('Unanswered links to the item itself', (select x ->> 'href' from jsonb_array_elements(app._d_unanswered((select own from t71), '{}')) x where x ->> 'ref' = '710001'), '/staff/inbox?open=telegram:710001');
update pb.todo set done_at = now() where dedupe = 'tg:710001' and done_at is null;
select test.ok('closing a to-do does not hide a waiting chat from the count', (app._dashboard((select own from t71), '{}') ->> 'unanswered')::int >= 3);
-- social messages are for approvers
insert into pb.social_inbox (channel_id, external_id, kind, author, body, received_at, route, why, status, due_at) select id, 'desk71', 'dm', 'Fan 71', 'Is this real?', now(), 'staff', 'A question', 'open', now() + interval '1 hour' from pb.social_channel order by id limit 1;
select test.eq('an Admin sees a social message', (select count(*) from jsonb_array_elements(app._inbox_all((select own from t71), '{}')) x where x ->> 'who' = 'Fan 71'), 1::bigint);
select test.eq('support does not', (select count(*) from jsonb_array_elements(app._inbox_all((select sup from t71), '{}')) x where x ->> 'who' = 'Fan 71'), 0::bigint);
select test.lives('a writer can read the file limits of the queue', format('select app._adm_social_media_rules(%L, ''{}'')', (select sup from t71)));
select test.eq('whoami says who approves social posts', (app._whoami((select sup from t71), '{}') ->> 'social') || (app._whoami((select own from t71), '{}') ->> 'social'), 'falsetrue');

-- Today: overdue first; Admin work only for Admins
insert into pb.card_approval (kind, payload, summary, requested_by) values ('adjust', '{}', 'Correct a balance 71', (select sup from t71));
insert into pb.todo (title, url, source, dedupe) values ('Admin thing 71', '/admin/health', 'alert', 'x71'), ('Call the printer 71', null, 'manual', null);
create temp table t71w as select app._work_list((select own from t71), '{}') -> 'rows' as j;
select test.eq('the late case leads the list', (select (j -> 0 ->> 'late') from t71w), 'true');
select test.eq('the approval of another person is on it', (select count(*) from t71w, jsonb_array_elements(j) x where x ->> 'line' = 'Correct a balance 71'), 1::bigint);
select test.ok('money comes before a plain message', (select min(n) filter (where (x ->> 'money')::boolean and not (x ->> 'late')::boolean) < min(n) filter (where x ->> 'ref' = '710001') from t71w, jsonb_array_elements(j) with ordinality a (x, n)));
select set_config('app.staff_role', 'support', false);
select test.eq('support sees no approval and no Admin to-do', (select count(*) from jsonb_array_elements(app._work_list((select sup from t71), '{}') -> 'rows') x where x ->> 'kind' = 'approval' or x ->> 'line' = 'Admin thing 71'), 0::bigint);
select test.eq('support sees the plain to-do', (select count(*) from jsonb_array_elements(app._work_list((select sup from t71), '{}') -> 'rows') x where x ->> 'line' = 'Call the printer 71'), 1::bigint);
select test.eq('the menu counts approvals for Admins only', app._menu_counts((select sup from t71), '{}') ->> 'approvals', '0');

-- bulk: each row stands alone, a refused one says why, and only listed actions run
create temp table t71b as select app._bulk((select sup from t71), jsonb_build_object('act', 'lead_claim', 'items', jsonb_build_array(jsonb_build_object('id', '00000000-0000-4000-8000-000000007111'), jsonb_build_object('id', gen_random_uuid())))) as r;
select test.eq('one is done, one is refused with the reason', (select (r ->> 'done') || ':' || (r -> 'refused' -> 0 ->> 'why') from t71b), '1:No such lead.');
select test.throws('an action that is not listed is refused', format($$select app._bulk(%L, '{"act":"cardholder_close","items":[{"id":"x"}]}')$$, (select sup from t71)), 'many at once');
select test.eq('support cannot close an Admin to-do in bulk', app._bulk((select sup from t71), jsonb_build_object('act', 'todo_done', 'items', (select jsonb_agg(jsonb_build_object('id', id)) from pb.todo where title = 'Admin thing 71'))) ->> 'done', '0');
select test.throws('a to-do cannot be due in the past', format($$select app._todo_add(%L, '{"title":"Old","due":"2020-01-01"}')$$, (select sup from t71)), 'later date');

-- search: case number, card digits
select test.eq('search finds a case by its number', (select x ->> 'url' from jsonb_array_elements(app._staff_search((select sup from t71), '{"q":"PB-710071"}')) x where x ->> 'kind' = 'Case'), '/staff/cases?id=00000000-0000-4000-8000-000000007131');
select test.eq('search finds a Telegram chat by its name', (select x ->> 'url' from jsonb_array_elements(app._staff_search((select sup from t71), '{"q":"@waits71"}')) x where x ->> 'kind' = 'Telegram'), '/staff/inbox?open=telegram:710001');

-- settings: all or nothing, with the name of the setting that was refused
select test.throws('one refused setting is named', format($$select app._settings_save(%L, '{"changes":{"lead_half_life_hours":"lots"}}')$$, (select own from t71)), 'counts half: Enter a number');
select test.eq('two changes are saved at once', app._settings_save((select own from t71), '{"changes":{"lead_half_life_hours":48,"lead_unassigned_minutes":10}}') ->> 'saved', '2');
select test.eq('the health strip has seven lights', jsonb_array_length(app._health_strip((select own from t71), '{}')), 7);

-- saved replies and views, notes
select test.throws('a saved reply needs a text', format($$select app._saved_reply_save(%L, '{"topic":"Empty","body":""}')$$, (select own from t71)), 'topic and a text');
select app._view_save((select sup from t71), '{"list":"leads","name":"My hot ones","query":"status=hot"}');
select test.eq('a saved view is private to its person', jsonb_array_length(app._views((select own from t71), '{"list":"leads"}')) || ':' || jsonb_array_length(app._views((select sup from t71), '{"list":"leads"}')), '0:1');
select app._holder_note((select sup from t71), '{"id":"00000000-0000-4000-8000-000000007121","body":"Called back."}');
select test.eq('a note on a cardholder names its writer', app._holder_notes((select own from t71), '{"id":"00000000-0000-4000-8000-000000007121"}') -> 0 ->> 'by', 'Desk Support');

-- interviews and townhalls
insert into pb.job_posting (id, slug, title, summary, body, status) values ('00000000-0000-4000-8000-000000007141', 'desk-71', 'Support 71', 'A support role for the evening team, answering chats.', 'The work: answer people in Telegram and on the website, and solve their cases with care every day.', 'open') on conflict do nothing;
insert into pb.job_application (id, posting_id, name, email, status) values ('00000000-0000-4000-8000-000000007142', '00000000-0000-4000-8000-000000007141', 'App Licant', 'app71@example.test', 'new');
select test.throws('an interview is in the future', format($$select app._interview_save(%L, '{"application":"00000000-0000-4000-8000-000000007142","at":"2020-01-01T10:00","place":"Video"}')$$, (select own from t71)), 'still ahead');
create temp table t71v as select app._interview_save((select own from t71), jsonb_build_object('application', '00000000-0000-4000-8000-000000007142', 'at', to_char(now() + interval '3 days', 'YYYY-MM-DD"T"HH24:MI'), 'place', 'https://meet.example.test/x')) as r;
select test.eq('the invitation knows who to write to, and the application moves on', (select (r ->> 'to') || ':' || (select status from pb.job_application where id = '00000000-0000-4000-8000-000000007142') from t71v), 'app71@example.test:interview');
select test.throws('a result is yes, maybe or no', format($$select app._interview_result(%L, %L)$$, (select own from t71), (select jsonb_build_object('id', r ->> 'id', 'result', 'great') from t71v)), 'yes, maybe or no');
select app._interview_result((select own from t71), (select jsonb_build_object('id', r ->> 'id', 'result', 'yes', 'notes', 'Clear and kind') from t71v));
select test.eq('the result is kept', (select status || ':' || result from pb.interview where application_id = '00000000-0000-4000-8000-000000007142'), 'done:yes');
select app._townhall_save((select own from t71), jsonb_build_object('title', 'December townhall', 'at', to_char(now() + interval '5 days', 'YYYY-MM-DD"T"HH24:MI'), 'link', 'https://meet.example.test/hall', 'agenda', 'News'));
select test.eq('a new townhall raises one alert for the team', (select count(*) from pb.alert where code = 'townhall'), 1::bigint);
select test.throws('a video link is an https address', format($$select app._townhall_save(%L, jsonb_build_object('title', 'Bad link', 'at', to_char(now() + interval '5 days', 'YYYY-MM-DD"T"HH24:MI'), 'link', 'javascript:1'))$$, (select own from t71)), 'https');

-- signing: the exact text, the signer's own name, once; staff who are not Admins cannot ask
select test.throws('support cannot publish a document', format($$select app._esign_publish(%L, '{"title":"NDA","body":"Text"}')$$, (select sup from t71)), 'administrators');
select app._esign_publish((select own from t71), '{"title":"Test agreement","body":"# Test\n\nI, {{name}}, agree."}');
select test.throws('support cannot ask for a signature', format($$select app.sign_request_create(%L, '{"kind":"test_agreement","token_sha256":"%s","subject":"Test","signer_name":"Sam Signer","content_sha256":"%s"}')$$, (select sup from t71), repeat('a', 64), repeat('b', 64)), 'access');
select app.sign_request_create((select own from t71), jsonb_build_object('kind', 'test_agreement', 'token_sha256', repeat('a', 64), 'subject', 'Test', 'signer_name', 'Sam Signer', 'content_sha256', repeat('b', 64)));
select test.throws('a changed text cannot be signed', format($$select app.sign_complete('%s', '{"method":"typed","signed_name":"Sam Signer","consent":true,"consent_text":"I agree to sign","content_sha256":"%s"}')$$, repeat('a', 64), repeat('c', 64)), 'has changed');
select test.throws('another name cannot sign', format($$select app.sign_complete('%s', '{"method":"typed","signed_name":"Someone Else","consent":true,"consent_text":"I agree to sign","content_sha256":"%s"}')$$, repeat('a', 64), repeat('b', 64)), 'full name');
select app.sign_complete(repeat('a', 64), jsonb_build_object('method', 'typed', 'signed_name', 'sam signer', 'consent', true, 'consent_text', 'I agree to sign', 'content_sha256', repeat('b', 64)));
select test.eq('the signature queues its signed copy', (select count(*) from app.pdf_job where kind = 'signed_copy'), 1::bigint);
select test.throws('a signature cannot be changed', $$update app.signature set signed_name = 'x'$$, 'cannot be changed');
select test.ok('the signature chain holds', app.signature_chain_check() is null);
select test.eq('no account or owner step names a card processor or a second email provider', (select count(*) from app.ledger_account where name ilike '%stripe%') + (select count(*) from pb.owner_step where title ilike '%fallback%'), 0::bigint);
select test.throws('a referral payout is never marked paid without its transfer', format($$select app._referral_commission_paid(%L, '{"id": 1}')$$, (select id from pb.staff limit 1)), 'reference of the transfer');
select set_config('app.staff_role', '', false);
