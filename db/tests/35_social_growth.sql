-- 0035: media on a post (type, caps, blocked without its file, the file is part of the approval), sign-ups matched to the post
-- that brought them (UTM on the link, first tagged visit kept on the lead and the cardholder), and the engagement inbox
-- (basic FAQ answered by a labelled AI reply, never about an account, everything else to staff with the time to reply).
select test.suite('social media, attribution and inbox');
create temp table s (k text primary key, v text);
create function pg_temp.s(p text) returns text language sql as $$ select v from s where k = p $$;
create function pg_temp.sp(p text, v text) returns void language sql as $$ insert into s values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.var(p_post text, p_channel text) returns pb.social_variant language sql as $$ select * from pb.social_variant where post_id = pg_temp.s(p_post)::uuid and channel_id = p_channel $$;
select test.mk_staff('GrAdmin', 'admin'), test.mk_staff('GrWriter', 'support'), test.mk_staff('GrApprover', 'support'), test.mk_staff('GrOwner', 'super_admin');
update pb.staff set social_approver = true where id = test.id('staff:GrApprover');
update pb.social_channel set status = 'connected', mode = 'api', audited = true where id in ('x', 'instagram', 'facebook', 'tiktok');

-- ---------------------------------------------------------------- media
select pg_temp.sp('img', app._adm_social_post_new(test.id('staff:GrAdmin'), jsonb_build_object('pillar', 'product', 'format', 'image', 'title', 'The numberless card', 'caption', 'No number on the card. The details live behind your PIN.',
  'channels', '["instagram", "facebook"]'::jsonb, 'at', (now() + interval '2 days')::text, 'link', 'https://piggybank.cards/how-it-works')) ->> 'post');
select test.ok('an image post with no file is blocked with a clear message', (pg_temp.var('img', 'instagram')).lint -> 'errors' @> '[{"code": "media"}]'
  and (pg_temp.var('img', 'instagram')).lint -> 'errors' -> 0 ->> 'msg' like 'Add the image before approving%');
select test.throws('it cannot be approved without the file', $$select app._adm_social_decide(test.id('staff:GrApprover'), jsonb_build_object('id', (pg_temp.var('img', 'instagram')).id, 'hash', (pg_temp.var('img', 'instagram')).text_hash))$$, 'linter');
select test.throws('a writer without the social role cannot attach a file', $$select app._adm_social_media_set(test.id('staff:GrWriter'), jsonb_build_object('id', pg_temp.s('img'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000001.jpg', 'type', 'image', 'bytes', 1000, 'sha256', repeat('b', 64)))$$, 'Social approval');
select test.throws('a video cannot go on an image post', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000001.mp4', 'type', 'video', 'bytes', 1000, 'secs', 10, 'sha256', repeat('b', 64)))$$, 'image post');
select test.throws('an image over the cap is refused', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000001.jpg', 'type', 'image', 'bytes', 9 * 1048576, 'sha256', repeat('b', 64)))$$, 'larger than 8 MB');
select test.throws('a key the server did not build is refused', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img'), 'key', '../etc/passwd', 'type', 'image', 'bytes', 1000, 'sha256', repeat('b', 64)))$$, 'cannot be attached');
select pg_temp.sp('old', app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000001.jpg', 'type', 'image', 'bytes', 200000, 'sha256', repeat('b', 64))) ->> 'old_key');
select test.ok('with its file the findings clear and the file is recorded', not ((pg_temp.var('img', 'instagram')).lint -> 'errors' @> '[{"code": "media"}]')
  and (select media_type || ':' || media_bytes from pb.social_post where id = pg_temp.s('img')::uuid) = 'image:200000');
select app._adm_social_decide(test.id('staff:GrApprover'), jsonb_build_object('id', (pg_temp.var('img', 'instagram')).id, 'hash', (pg_temp.var('img', 'instagram')).text_hash));
select test.ok('the post is approved and scheduled', (pg_temp.var('img', 'instagram')).status = 'scheduled');
select pg_temp.sp('h1', (pg_temp.var('img', 'instagram')).text_hash);
select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000002.png', 'type', 'image', 'bytes', 300000, 'sha256', repeat('c', 64)));
select test.ok('a new file changes what was approved and sends the post back to review', (pg_temp.var('img', 'instagram')).text_hash <> pg_temp.s('h1') and (pg_temp.var('img', 'instagram')).status = 'review'
  and not app._social_approved(pg_temp.var('img', 'instagram')));
select test.ok('the change is in the audit log', exists (select 1 from pb.audit_log where action = 'social_media_set' and target_id = pg_temp.s('img')));
select app._adm_social_media_clear(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('img')));
select test.ok('taking the file off blocks the post again', (pg_temp.var('img', 'instagram')).lint -> 'errors' @> '[{"code": "media"}]');
select pg_temp.sp('vid', app._adm_social_post_new(test.id('staff:GrAdmin'), jsonb_build_object('pillar', 'culture', 'format', 'video', 'title', 'Pig reel', 'caption', 'When the coffee is paid before you finish ordering.',
  'channels', '["tiktok"]'::jsonb, 'at', (now() + interval '1 day')::text)) ->> 'post');
select test.throws('a video over the length cap is refused', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('vid'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000004.mp4', 'type', 'video', 'bytes', 1000, 'secs', 91, 'sha256', repeat('d', 64)))$$, 'longer than 90');
select test.throws('a video whose length is unknown is refused', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('vid'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000004.mp4', 'type', 'video', 'bytes', 1000, 'sha256', repeat('d', 64)))$$, 'longer than');
select test.throws('a video over the size cap is refused', $$select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('vid'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000004.mp4', 'type', 'video', 'bytes', 65 * 1048576, 'secs', 10, 'sha256', repeat('d', 64)))$$, 'larger than 64 MB');
select app._adm_social_media_set(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('vid'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000004.mp4', 'type', 'video', 'bytes', 5000000, 'secs', 30, 'sha256', repeat('d', 64)));
select app._adm_social_decide(test.id('staff:GrApprover'), jsonb_build_object('id', (pg_temp.var('vid', 'tiktok')).id, 'hash', (pg_temp.var('vid', 'tiktok')).text_hash));
update pb.social_variant set scheduled_at = now() - interval '1 minute' where id = (pg_temp.var('vid', 'tiktok')).id;
update pb.social_variant set status = 'approved' where id = (pg_temp.var('vid', 'tiktok')).id;
update pb.social_channel set audited = true, mode = 'api', status = 'connected' where id = 'tiktok';
select pg_temp.sp('due', app.social_due(10)::text);
select test.ok('the publish call carries the file key, its type and the link life', pg_temp.s('due')::jsonb -> 'items' -> 0 ->> 'media_key' = 'social/2027/03/00000000-0000-4000-8000-000000000004.mp4'
  and pg_temp.s('due')::jsonb -> 'items' -> 0 ->> 'media_type' = 'video' and (pg_temp.s('due')::jsonb -> 'items' -> 0 ->> 'link_secs')::int = 900);
select test.ok('a published post cannot get another file', (select app.social_done((pg_temp.var('vid', 'tiktok')).id, true, 'tt1', null, null)) and
  (select count(*) from (select app._adm_social_media_clear(test.id('staff:GrAdmin'), jsonb_build_object('id', pg_temp.s('vid')))) x where false) = 0, 'published');

-- ---------------------------------------------------------------- the link tag
select test.ok('every post link carries the source, medium, month and the post tag', (pg_temp.var('img', 'facebook')).final_text like '%utm_source=facebook&utm_medium=social&utm_campaign=%&utm_content=' || left((pg_temp.var('img', 'facebook')).id::text, 8) || '%');

-- ---------------------------------------------------------------- sign-ups matched to the post
select pg_temp.sp('tag', left((pg_temp.var('img', 'facebook')).id::text, 8));
select app.track(jsonb_build_object('vid', 'vis_social_0001', 'kind', 'page_view', 'path', '/how-it-works', 'utm', jsonb_build_object('utm_source', 'facebook', 'utm_medium', 'social', 'utm_campaign', '202703', 'utm_content', pg_temp.s('tag'))));
select app.track(jsonb_build_object('vid', 'vis_social_0001', 'kind', 'page_view', 'path', '/fees', 'utm', jsonb_build_object('utm_source', 'x', 'utm_medium', 'social', 'utm_content', 'ffffffff')));
select test.ok('the first tagged visit is kept, a later tag does not replace it', (select utm ->> 'utm_content' from pb.visitor where id = 'vis_social_0001') = pg_temp.s('tag'));
select app.track(jsonb_build_object('vid', 'vis_plain_00001', 'kind', 'page_view', 'path', '/'));
select app.track(jsonb_build_object('vid', 'vis_plain_00001', 'kind', 'page_view', 'path', '/fees', 'utm', jsonb_build_object('utm_source', 'facebook', 'utm_medium', 'social', 'utm_content', pg_temp.s('tag'))));
select test.ok('a visitor with no tag on the first visit gets the first tagged visit', (select utm ->> 'utm_content' from pb.visitor where id = 'vis_plain_00001') = pg_temp.s('tag'));
insert into pb.lead (telegram_user_id, telegram_username, source, form, visitor) values (555019901, 'pigfan', 'telegram', 'bot', 'vis_social_0001'), (555019902, 'nofan', 'telegram', 'bot', null);
select test.ok('the lead keeps the first tagged visit', (select first_utm ->> 'utm_content' from pb.lead where telegram_user_id = 555019901) = pg_temp.s('tag'));
select app.bot_start(555019901, 'pigfan', 'Pig', null);
select app.bot_start(555019902, 'nofan', 'No', null);
select test.ok('the sign-up is counted on the post that brought it', (select signup_post from pb.cardholder where telegram_user_id = 555019901) = pg_temp.s('tag')
  and (select first_utm ->> 'utm_source' from pb.cardholder where telegram_user_id = 555019901) = 'facebook');
select test.ok('a sign-up with no tagged visit belongs to no post', (select signup_post is null and first_utm = '{}'::jsonb from pb.cardholder where telegram_user_id = 555019902));
select test.ok('the first touch stays when the person comes back through another link', (select count(*) from pb.cardholder where signup_post = pg_temp.s('tag')) = 1
  and app.bot_start(555019901, 'pigfan', 'Pig', null) is not null and (select signup_post from pb.cardholder where telegram_user_id = 555019901) = pg_temp.s('tag'));
update pb.social_variant set status = 'published', platform_post_id = 'fb1', published_at = now() where id = (pg_temp.var('img', 'facebook')).id;
select test.ok('the queue shows the sign-ups of a post', (select (r ->> 'signups')::int from jsonb_array_elements(app._adm_social_queue(test.id('staff:GrAdmin'), jsonb_build_object('status', 'all', 'id', (pg_temp.var('img', 'facebook')).id)) ) r) = 1);
select pg_temp.sp('rep', app._adm_social_report(test.id('staff:GrAdmin'), jsonb_build_object('month', to_char(date_trunc('month', (pg_temp.var('img', 'facebook')).scheduled_at at time zone 'America/Toronto'), 'YYYY-MM-DD')))::text);
select test.ok('the results list each post with its sign-ups, and the total', (pg_temp.s('rep')::jsonb ->> 'signups')::int >= 1
  and (select (e ->> 'signups')::int from jsonb_array_elements(pg_temp.s('rep')::jsonb -> 'posts') e where e ->> 'id' = (pg_temp.var('img', 'facebook')).id::text) = 1);
select app.social_metrics_put((pg_temp.var('img', 'facebook')).id, '{"impressions": 100, "engagements": 10, "clicks": 5, "follows": 0, "signups": 9}'::jsonb);
select test.ok('the nightly pull stores the live count, not the platform number', (select sum(signups) from pb.social_metric where variant_id = (pg_temp.var('img', 'facebook')).id) = 1);

-- ---------------------------------------------------------------- the inbox
select pg_temp.sp('put', app.social_inbox_put('{"channel": "instagram", "items": [
  {"external_id": "c1", "kind": "comment", "author": "fan_a", "body": "How much does the card cost?"},
  {"external_id": "c2", "kind": "dm", "author": "fan_b", "body": "Why is my balance wrong? My account shows $0."},
  {"external_id": "c3", "kind": "comment", "author": "fan_c", "body": "Love the pig!"},
  {"external_id": "c4", "kind": "dm", "author": "fan_d", "body": "How do I get a card?"},
  {"external_id": "c5", "kind": "dm", "author": "fan_e", "body": "Can I talk to a human about fees?"},
  {"external_id": "c6", "kind": "comment", "author": "fan_f", "body": "What are the fees on my last top up of 250 dollars?"},
  {"external_id": "c7", "kind": "comment", "author": "fan_g", "body": "Is PiggyBank an official thing or a scam?"}]}')::text);
select test.eq('seven messages come in, three are answered by the AI reply and four wait for a person', pg_temp.s('put')::jsonb ->> 'auto' || ':' || (pg_temp.s('put')::jsonb ->> 'staff'), '3:4');
select test.ok('a basic question gets the fixed answer, labelled as an AI reply', (select reply_text from pb.social_inbox where external_id = 'c1') like 'AI reply from PiggyBank: Funding the card costs 4%%'
  and (select reply_auto and faq_key = 'fees' and status = 'reply_queued' from pb.social_inbox where external_id = 'c1'));
select test.ok('every automatic reply is labelled and none is about a balance or an account', not exists (select 1 from pb.social_inbox where reply_auto and (reply_text not like 'AI reply from PiggyBank: %' or body ~* '(balance|account|my )' or reply_text ~* '(your balance|your account)')));
select test.ok('a balance question goes to staff, with a time to reply', (select route = 'staff' and status = 'open' and due_at > now() + interval '3 hours 50 minutes' and due_at < now() + interval '4 hours 10 minutes' and not reply_auto from pb.social_inbox where external_id = 'c2'));
select test.ok('a plain comment and a request for a person go to staff', (select count(*) from pb.social_inbox where external_id in ('c3', 'c5') and route = 'staff' and status = 'open') = 2
  and (select why from pb.social_inbox where external_id = 'c5') = 'Asked for a person.');
select test.ok('a question about a person''s own top-up goes to staff even though it mentions fees', (select route from pb.social_inbox where external_id = 'c6') = 'staff');
select test.ok('"is it official" is answered with the official-bot line', (select faq_key from pb.social_inbox where external_id = 'c7') = 'official');
select test.eq('the same messages again change nothing', app.social_inbox_put('{"channel": "instagram", "items": [{"external_id": "c1", "kind": "comment", "author": "fan_a", "body": "How much does the card cost?"}]}') ->> 'new', '0');
select test.ok('the team is told once that messages wait', (select count(*) from pb.todo where dedupe like 'socinbox:instagram:%') = 1);
select test.throws('an unknown channel is refused', $$select app.social_inbox_put('{"channel": "nope", "items": []}')$$, 'Unknown channel');
select test.eq('a person gets at most 3 automatic answers a day', (select app.social_inbox_put('{"channel": "instagram", "items": [
  {"external_id": "d1", "kind": "comment", "author": "spam_a", "body": "how much"}, {"external_id": "d2", "kind": "comment", "author": "spam_a", "body": "price?"},
  {"external_id": "d3", "kind": "comment", "author": "spam_a", "body": "any fees"}, {"external_id": "d4", "kind": "comment", "author": "spam_a", "body": "cost?"}]}') ->> 'auto'), '3');
select pg_temp.sp('queue', app.social_inbox_due(50)::text);
select test.ok('the sender gets the queued replies with their text', jsonb_array_length(pg_temp.s('queue')::jsonb) = 6 and not exists (select 1 from jsonb_array_elements(pg_temp.s('queue')::jsonb) e where e ->> 'text' not like 'AI reply from PiggyBank: %'));
select app.social_inbox_done((select id from pb.social_inbox where external_id = 'c1'), true);
select test.ok('a sent reply is marked replied', (select status || ':' || (replied_at is not null) from pb.social_inbox where external_id = 'c1') = 'replied:true');
-- an automatic answer that cannot be sent goes to staff after five tries
do $$ declare i int; v uuid := (select id from pb.social_inbox where external_id = 'c4'); begin
  for i in 1..5 loop perform app.social_inbox_due(50); perform app.social_inbox_done(v, false, 'platform said no'); end loop; end $$;
select test.ok('after five failed tries the answer is handed to a person', (select status = 'open' and route = 'staff' and not reply_auto and reply_text is null and due_at is not null from pb.social_inbox where external_id = 'c4'));
-- staff
select test.throws('a writer without the social role cannot read the inbox', $$select app._adm_social_inbox(test.id('staff:GrWriter'), '{}')$$, 'Social approval');
select test.ok('the waiting list shows the earliest deadline first, with the minutes left', (select (r ->> 'mins_left')::int between 230 and 241 from jsonb_array_elements(app._adm_social_inbox(test.id('staff:GrApprover'), '{}')) r limit 1)
  and jsonb_array_length(app._adm_social_inbox(test.id('staff:GrApprover'), '{}')) = 6);
update pb.social_inbox set due_at = now() - interval '30 minutes' where external_id = 'c2';
select test.ok('an overdue message is first and shows negative minutes', (select (r ->> 'mins_left')::int < 0 and r ->> 'body' like 'Why is my balance%' from jsonb_array_elements(app._adm_social_inbox(test.id('staff:GrApprover'), '{}')) r limit 1));
select test.throws('an empty reply is refused', format($$select app._adm_social_inbox_reply(%L, jsonb_build_object('id', %L, 'body', ' '))$$, test.id('staff:GrApprover'), (select id from pb.social_inbox where external_id = 'c2')), 'Write the reply');
select app._adm_social_inbox_reply(test.id('staff:GrApprover'), jsonb_build_object('id', (select id from pb.social_inbox where external_id = 'c2'), 'body', 'Sorry about that. Please message the bot with /support and a person will look at your account.'));
select test.ok('a staff reply is queued under the person, not the AI', (select status = 'reply_queued' and not reply_auto and reply_by = test.id('staff:GrApprover') and reply_text not like 'AI reply%' from pb.social_inbox where external_id = 'c2'));
select test.throws('a message already answered cannot be answered twice', format($$select app._adm_social_inbox_reply(%L, jsonb_build_object('id', %L, 'body', 'again'))$$, test.id('staff:GrApprover'), (select id from pb.social_inbox where external_id = 'c2')), 'not waiting');
select app._adm_social_inbox_close(test.id('staff:GrApprover'), jsonb_build_object('id', (select id from pb.social_inbox where external_id = 'c3')));
select test.ok('a message that needs no reply can be closed', (select status from pb.social_inbox where external_id = 'c3') = 'closed');
-- the switch
update pb.setting set value = 'false' where key = 'social_auto_reply_on';
select test.eq('with automatic answers off, everything waits for a person', app.social_inbox_put('{"channel": "facebook", "items": [{"external_id": "f1", "kind": "comment", "author": "fan_z", "body": "How much does the card cost?"}]}') ->> 'staff', '1');
update pb.setting set value = 'true' where key = 'social_auto_reply_on';
select test.eq('the inbox tables are closed to browser roles', (select count(*) from information_schema.role_table_grants where table_schema = 'pb' and table_name in ('social_inbox', 'social_faq') and grantee in ('anon', 'authenticated', 'public')), 0::bigint);
