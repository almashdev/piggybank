-- The account inside Telegram and the group guard (0070, REQ-079).
select test.suite('telegram mini app and groups');
update pb.setting set value = '"fake"' where key = 'issuer_mode';
create temp table ma (k text primary key, v jsonb);
create function pg_temp.login(p_key text, p_hash text, p_age interval default '10 seconds') returns jsonb language plpgsql as $$
declare v jsonb := app.tg_app_login(jsonb_build_object('tg', 970001, 'hash', repeat(p_hash, 64), 'auth_at', extract(epoch from now() - p_age)::bigint, 'username', 'mini_pat', 'first_name', 'Pat'));
begin insert into ma values (p_key, v) on conflict (k) do update set v = excluded.v; return v; end $$;
select test.ok('fresh launch data signs in', pg_temp.login('s', 'a') ->> 'sid' is not null);
select test.eq('the session is that person''s', (select c.telegram_user_id from pb.cardholder_session s join pb.cardholder c on c.id = s.cardholder_id where s.id = (select (v ->> 'sid')::uuid from ma where k = 's')), 970001::bigint);
select test.eq('the same launch data again signs nobody in', pg_temp.login('again', 'a'), '{"used": true}'::jsonb);
select test.ok('a reloaded page keeps its own session', app.tg_app_same((select (v ->> 'sid')::uuid from ma where k = 's'), 970001));
select test.ok('which is nobody else''s', not app.tg_app_same((select (v ->> 'sid')::uuid from ma where k = 's'), 970002));
select test.throws('launch data older than an hour is refused', $$select pg_temp.login('old', 'b', '61 minutes')$$, 'run out');
select test.throws('and from the future too', $$select pg_temp.login('early', 'c', '-5 minutes')$$, 'run out');
select test.ok('a tab of its own gets a one-time link', app.tg_app_link((select (v ->> 'sid')::uuid from ma where k = 's'), '/account') ~ '^[0-9a-f]{48}$');
insert into pb.cardholder_session (id, cardholder_id, expires_at) select test.id('plain'), id, now() + interval '1 hour' from pb.cardholder where telegram_user_id = 970001;
select test.throws('a session made on the web does not', $$select app.tg_app_link(test.id('plain'), '/account')$$, 'from the bot');
-- five minutes for money
do $$ begin perform set_config('app.via', 'web', false); perform set_config('app.holder_sid', (select v ->> 'sid' from ma where k = 's'), false); end $$;
select test.ok('money is free of the PIN rule in the first five minutes', not app._tg_app_stale());
update pb.cardholder_session set tg_app_at = now() - interval '6 minutes' where id = (select (v ->> 'sid')::uuid from ma where k = 's');
select test.ok('after five minutes the PIN is asked', app._tg_app_stale());
select set_config('app.holder_sid', test.id('plain')::text, false);
select test.ok('a web session is not touched', not app._tg_app_stale());
select set_config('app.via', '', false), set_config('app.holder_sid', '', false);
update pb.cardholder set status = 'closed' where telegram_user_id = 970001;
select test.throws('a closed account does not open', $$select pg_temp.login('closed', 'd')$$, 'closed');

-- ---------------------------------------------------------------- groups
create function pg_temp.g(p jsonb) returns jsonb language sql as $$ select app.bot_group(jsonb_build_object('chat_id', -970100, 'title', 'Test group', 'user_id', 970050, 'name', 'Kim', 'links', false) || p) $$;
select test.mk_staff('tg_adm', 'admin'); select test.mk_staff('tg_sup', 'support');
update pb.staff set telegram_user_id = 970010 where id = test.id('staff:tg_adm'); update pb.staff set telegram_user_id = 970011 where id = test.id('staff:tg_sup');
select test.eq('a stranger adds the bot: it does not stay', pg_temp.g('{"kind":"added","user_id":970099}') ->> 'known', 'false');
select test.eq('nor when support adds it', pg_temp.g('{"kind":"added","user_id":970011}') ->> 'known', 'false');
select test.eq('an Admin of the team can', pg_temp.g('{"kind":"added","user_id":970010}') ->> 'known', 'true');
select test.eq('the guard is off by default', pg_temp.g('{"kind":"message","links":true}'), '{"known": true, "guard": false}'::jsonb);
select test.ok('a group admin turns it on', app.bot_group_cmd('{"chat_id":-970100,"cmd":"guard","arg":"on"}') ->> 'say' like 'Guard is on.%');
select app.bot_group_cmd('{"chat_id":-970100,"cmd":"welcome","arg":"Hi {name}, read the pinned message."}');
select test.eq('a new member is greeted by name', pg_temp.g('{"kind":"join"}') ->> 'say', 'Hi Kim, read the pinned message.');
select test.eq('a link on the first day is held back', pg_temp.g('{"kind":"message","links":true}') ->> 'why', 'link');
select test.eq('it goes, with a warning', app.bot_group_act(-970100, 970050, 'Kim', 'link') ->> 'delete', 'true');
update pb.tg_group_member set joined_at = now() - interval '2 days' where tg_user = 970050;
select test.ok('a member of two days may post one', pg_temp.g('{"kind":"message","links":true}') ->> 'why' is null);
select app.bot_group_cmd('{"chat_id":-970100,"cmd":"links","arg":"off"}');
select test.eq('unless links are off', pg_temp.g('{"kind":"message","links":true}') ->> 'why', 'link');
select app.bot_group_cmd('{"chat_id":-970100,"cmd":"flood","arg":"2"}');
select test.eq('the third message in ten seconds is a flood', (select pg_temp.g('{"kind":"message","user_id":970060}') ->> 'why' from (select pg_temp.g('{"kind":"message","user_id":970060}'), pg_temp.g('{"kind":"message","user_id":970060}')) x), 'flood');
select test.eq('two more warnings mute the person', (select (app.bot_group_act(-970100, 970050, 'Kim', 'link') ->> 'mute') is null and (app.bot_group_act(-970100, 970050, 'Kim', 'link') ->> 'mute') = '60'), true);
select test.ok('an answer command without a message says how', app.bot_group_cmd('{"chat_id":-970100,"cmd":"ban"}') ->> 'say' like 'Answer the person%');
select test.eq('ban and mute name the person', app.bot_group_cmd('{"chat_id":-970100,"cmd":"mute","arg":"15","target":970050,"target_name":"Kim"}'), '{"mute": 15, "say": "Kim is muted for 15 minutes."}'::jsonb);
select test.eq('Admin sees the group', app.door(test.id('sid:tg_adm'), 'admin_read', 'tg_groups', '{}') #>> '{groups,0,title}', 'Test group');
select test.throws('support does not', $$select app.door(test.id('sid:tg_sup'), 'admin_read', 'tg_groups', '{}')$$);
select test.throws('Admin limits are checked', $$select app.door(test.id('sid:tg_adm'), 'admin_do', 'tg_group_set', '{"chat_id":"-970100","flood_max":1}')$$, '2 to 50');
select app.door(test.id('sid:tg_adm'), 'admin_do', 'tg_group_set', '{"chat_id":"-970100","guard_on":false,"links":"allow"}');
select test.eq('and saved', (select guard_on || ':' || links from pb.tg_group where chat_id = -970100), 'false:allow');
select pg_temp.g('{"kind":"moved","to":-970200}');
select test.eq('a group that gets a new number keeps its settings and members', (select count(*) from pb.tg_group_member where chat_id = -970200) > 0, true);
select app.bot_group('{"chat_id":-970200,"kind":"removed"}');
select test.eq('after leaving the bot is a stranger there again', app.bot_group('{"chat_id":-970200,"kind":"message","user_id":1}') ->> 'known', 'false');
