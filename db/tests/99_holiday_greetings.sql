-- 0108 (REQ-088): the holiday greetings. Money (the points), consent, the postal address, the day's limit.
select test.suite('holiday greetings');
create temp table t_h as select test.mk_staff('HgAdm', 'admin') as adm, test.mk_staff('HgAdm2', 'admin') as adm2, test.mk_staff('HgGro', 'growth') as gro, test.mk_staff('HgSup', 'support') as sup;
create temp table t_was as select key, value from pb.setting where key in ('postal_address', 'usage_campaign_daily_max', 'usage_email_daily_max', 'greeting_on', 'greeting_points', 'greeting_points_countries');
create function pg_temp.set(k text, v text) returns void language sql as $$ update pb.setting set value = v::jsonb where key = k $$;
create function pg_temp.h(p text) returns uuid language sql as $$ select id from pb.cardholder where email = 'hg-' || p || '@example.test' $$;
create function pg_temp.at(p text) returns timestamptz language sql as $$ select p::timestamp at time zone 'America/Toronto' $$;
create function pg_temp.q(p text, p_at text) returns boolean language sql as $$
  select app.greeting_queue((select id from pb.greeting_run where on_date = p_at::timestamp::date), 'hg-' || p || '@example.test', 'Merry Christmas', '<p>x</p>', 'x', 'https://x.test/unsubscribe?t=1', pg_temp.at(p_at)) $$;
-- a: consented and uses the card. b: consented, never used it. c: no consent. d: said no later. e: an open case. f: a test account. g: owes money. h: points about to expire. i: never signed in. j: a member of the team
insert into pb.cardholder (email, is_test, last_sign_in_at, last_spend_at)
select 'hg-' || x || '@example.test', x = 'f', case when x <> 'i' then now() end, case x when 'b' then null when 'h' then now() - interval '350 days' else now() - interval '3 days' end from unnest('{a,b,c,d,e,f,g,h,i,j}'::text[]) x;
insert into pb.lead (name, email, consent_marketing) select initcap(x) || 'nna Example', 'hg-' || x || '@example.test', true from unnest('{a,b,d,e,f,g,h,i,j}'::text[]) x;
insert into pb.consent (subject, channel, status) select 'hg-' || x || '@example.test', 'email', 'granted' from unnest('{a,b,d,e,f,g,h,i,j}'::text[]) x;
insert into pb.consent (subject, channel, status) values ('hg-d@example.test', 'email', 'withdrawn');
select app._case_open(pg_temp.h('e'), 'support', 'support', 'Nothing is restricted.', '', null, false);
select app._post('hgpost:1', 'adjust', pg_temp.h('g'), 'test', '1', 'Test money', jsonb_build_array(jsonb_build_object('k', 'holder', 'h', pg_temp.h('g'), 'c', -500), jsonb_build_object('k', 'adjust', 'c', 500)));
insert into pb.staff (email, name, role, password_hash, status) values ('hg-j@example.test', 'HgStaff', 'support', 'scrypt$test', 'active');

-- where they are (0141). a, h: signed in from Canada. b: too. k: a card sent to Canada, no sign-in kept. l: the UK. m: nothing known.
-- n: a card sent to Canada, and a sign-in from France. o: Canada, and a sign-in whose place is not known. p: France a year ago, Canada now.
insert into pb.cardholder (email, last_sign_in_at, last_spend_at) select 'hg-' || x || '@example.test', now(), now() - interval '3 days' from unnest('{k,l,m,n,o,p}'::text[]) x;
insert into pb.lead (name, email, consent_marketing) select initcap(x) || 'nna Example', 'hg-' || x || '@example.test', true from unnest('{k,l,m,n,o,p}'::text[]) x;
insert into pb.consent (subject, channel, status) select 'hg-' || x || '@example.test', 'email', 'granted' from unnest('{k,l,m,n,o,p}'::text[]) x;
insert into pb.cardholder_session (cardholder_id, expires_at, place, last_seen_at) select pg_temp.h(x), now() + interval '1 day', v, now() - ago from (values
  ('a', 'Canada', interval '1 day'), ('b', 'Canada', '1 day'), ('h', 'Canada', '1 day'), ('l', 'United Kingdom', '1 day'), ('n', 'France', '20 days'),
  ('o', 'Canada', '1 day'), ('o', null, '2 days'), ('p', 'France', '400 days'), ('p', 'Canada', '1 day')) q(x, v, ago);
insert into pb.card_shipment (card_id, country) select (app._new_card(c, 'physical', 'Physical', null)).id, 'CA' from pb.cardholder c where c.id in (pg_temp.h('k'), pg_temp.h('n'));

-- the switches
select test.eq('shipped switched off', (select value #>> '{}' from t_was where key = 'greeting_on'), 'false');
select pg_temp.set('postal_address', '""');
select test.eq('off until an Admin switches it on', app.greeting_open(pg_temp.at('2030-12-25 12:00')), 'switched off');
select test.throws('no postal address, no switching on', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"enabled": true, "points": 100}')$$, (select adm from t_h)), 'postal address');
select pg_temp.set('greeting_on', 'true');
select test.eq('without the postal address nothing goes and no run is opened', app.greeting_open(pg_temp.at('2030-12-25 12:00')) || ':' || (select count(*) from pb.greeting_run where on_date = '2030-12-25'), 'no postal address:0');
select pg_temp.set('postal_address', '"1 Example Street"');
select pg_temp.set('usage_campaign_daily_max', '0');
select test.eq('with campaign emails at 0 nothing goes', app.greeting_open(pg_temp.at('2030-12-25 12:00')), 'campaign emails are off');
select pg_temp.set('usage_campaign_daily_max', '100000'), pg_temp.set('usage_email_daily_max', '100000');
select test.eq('never outside the hours, nor on a plain day', app.greeting_open(pg_temp.at('2030-12-25 09:59')) || ',' || app.greeting_open(pg_temp.at('2030-12-25 18:00')) || ',' || app.greeting_open(pg_temp.at('2030-12-24 12:00')), 'outside the hours,outside the hours,no holiday');

-- who
select test.eq('shipped with Canada only', (select value #>> '{}' from t_was where key = 'greeting_points_countries'), 'CA');
create temp table t_who as select app.door(adm, 'staff_read', 'growth_greetings') as d from t_h;
select app.greeting_open(pg_temp.at('2030-12-25 12:00'));
select test.eq('only customers who agreed, in good standing', (select string_agg(email::text, ',' order by email) from pb.greeting_send s join pb.greeting_run r on r.id = s.run_id where on_date = '2030-12-25' and email like 'hg-%'), 'hg-a@example.test,hg-b@example.test,hg-h@example.test,hg-k@example.test,hg-l@example.test,hg-m@example.test,hg-n@example.test,hg-o@example.test,hg-p@example.test');
select test.eq('one run a day', app.greeting_open(pg_temp.at('2030-12-25 12:05')), 'open');

-- the points: once, only with a card in use, and nothing else changes
create temp table t_was_a as select tier, last_spend_at, app._pts_available(id) as pts from pb.cardholder where id = pg_temp.h('a');
create temp table t_n as select x from jsonb_array_elements(app.greeting_next(200, pg_temp.at('2030-12-25 12:00'))) x;
select test.eq('points only for a card in use whose points stay', (select string_agg((x ->> 'email') || '=' || (x ->> 'points'), ',' order by x ->> 'email') from t_n where x ->> 'email' like 'hg-%'), 'hg-a@example.test=100,hg-b@example.test=0,hg-h@example.test=0,hg-k@example.test=100,hg-l@example.test=0,hg-m@example.test=0,hg-n@example.test=0,hg-o@example.test=0,hg-p@example.test=100');
select test.eq('the first name only', (select x ->> 'name' from t_n where x ->> 'email' = 'hg-a@example.test'), 'Anna');
select app.greeting_next(200, pg_temp.at('2030-12-25 12:01'));
select test.eq('points only in a place on the list: outside or not known has none in the account', (select string_agg(x || '=' || app._pts_available(pg_temp.h(x)), ',' order by x) from unnest('{k,l,m,n,o,p}'::text[]) x), 'k=100,l=0,m=0,n=0,o=0,p=100');
select test.eq('why each of them gets none', (select string_agg(x || '=' || coalesce(app._greeting_no_points(c), 'points'), ',' order by x) from unnest('{a,b,h,k,l,m,n,o,p}'::text[]) x join pb.cardholder c on c.id = pg_temp.h(x)), 'a=points,b=unused,h=unused,k=points,l=outside,m=unknown,n=outside,o=unknown,p=points');
select test.eq('the page counts everybody once, points or words only', (select (d #>> '{who,0,n}')::int - (d #>> '{who,1,n}')::int - (d #>> '{who,2,n}')::int - (d #>> '{who,3,n}')::int - (d #>> '{who,4,n}')::int from t_who), 0);
select test.ok('and its numbers hold these people', (select (d #>> '{who,1,n}')::int >= 3 and (d #>> '{who,2,n}')::int >= 2 and (d #>> '{who,3,n}')::int >= 2 and (d #>> '{who,4,n}')::int >= 2 and d ->> 'places' = 'Canada' from t_who));
select test.eq('the numbers are what the job did', (select (d #>> '{who,0,n}') || ':' || (d #>> '{who,1,n}') from t_who), (select count(*) || ':' || count(*) filter (where (x ->> 'points')::int > 0) from t_n));
select pg_temp.set('greeting_points_countries', '"GB"');
select test.eq('an email tried again names no points once the country left the list', (select x ->> 'points' from jsonb_array_elements(app.greeting_next(200, pg_temp.at('2030-12-25 12:02'))) x where x ->> 'email' = 'hg-a@example.test'), '0');
select pg_temp.set('greeting_points_countries', '""');
select test.eq('an empty list gives nobody points', (select count(*) from pb.cardholder c where app._greeting_no_points(c) is null), 0::bigint);
select pg_temp.set('greeting_points_countries', '"CA"');
select test.eq('the same gift is never added twice', app._greeting_points('hg-a@example.test', 100, 'greeting:christmas:2030-12-25', 'x') || ':' || app._pts_available(pg_temp.h('a')), '0:100');
select test.eq('a gift changes no tier and does not keep points longer', (select tier || last_spend_at from pb.cardholder where id = pg_temp.h('a')), (select tier || last_spend_at from t_was_a));
select test.eq('the points page names the holiday', (select app._op_rewards(c, '{}') #>> '{lots,0,merchant}' from pb.cardholder c where id = pg_temp.h('a')), 'Christmas Day gift');

-- the email: once, as marketing, with its unsubscribe link, behind the account's own emails
select test.eq('the second try queues nothing', pg_temp.q('a', '2030-12-25 12:00') || ',' || pg_temp.q('a', '2030-12-25 12:00'), 'true,false');
select test.eq('one marketing email with its unsubscribe link', (select count(*) from pb.notification_outbox where code = 'holiday_greeting' and to_address = 'hg-a@example.test' and category = 'marketing' and unsubscribe_url is not null), 1::bigint);
select app.email_suppress('hg-b@example.test', 'unsubscribe');
select test.eq('who unsubscribes in between is refused', pg_temp.q('b', '2030-12-25 12:00'), false);
select test.eq('and gets nothing', (select status from pb.greeting_send where email = 'hg-b@example.test') || ':' || (select count(*) from pb.notification_outbox where to_address = 'hg-b@example.test' and status = 'queued'), 'skipped:0');
select test.eq('too late is not sent', app.greeting_queue((select id from pb.greeting_run where on_date = '2030-12-25'), 'hg-h@example.test', 'x', 'x', 'x', 'https://x.test/u', pg_temp.at('2030-12-26 12:00')), false);
update pb.notification_outbox set send_after = now() - interval '2 days' where to_address = 'hg-a@example.test';
select app.email_queue('{"to":"hg-c@example.test","code":"cardholder_magic_link","subject":"Your link","html":"x","text":"x","category":"transactional"}');
select test.ok('a sign-in link goes before news', (select min(n) filter (where e = 'hg-c@example.test') < coalesce(min(n) filter (where e = 'hg-a@example.test'), 99) from (select x ->> 'to_address' as e, n from jsonb_array_elements(app.email_due(50)) with ordinality z(x, n)) q));

-- half of the day's emails, at most
select pg_temp.set('usage_email_daily_max', '3');
select test.eq('greetings stop at half of the day''s emails', app._greeting_room('2030-12-25') || ':' || jsonb_array_length(app.greeting_next(25, pg_temp.at('2030-12-25 12:10'))) || ':' || pg_temp.q('h', '2030-12-25 12:10'), '0:0:false');
select pg_temp.set('usage_email_daily_max', '100000');

-- the day after: nothing late
update pb.notification_outbox set status = 'queued', created_at = pg_temp.at('2030-12-25 12:00') where to_address = 'hg-a@example.test';
select app.greeting_open(pg_temp.at('2030-12-26 00:01'));
select test.eq('what was held back never leaves after its day', (select status from pb.notification_outbox where to_address = 'hg-a@example.test') || ':' || (select status || ', ' || reason from pb.greeting_send where email = 'hg-h@example.test'), 'suppressed:skipped, the holiday was over');

-- a day of remembrance, and a day with a campaign
select app.greeting_open(pg_temp.at('2031-11-11 12:00'));
select test.eq('a day of remembrance carries no points', (select x ->> 'points' from jsonb_array_elements(app.greeting_next(200, pg_temp.at('2031-11-11 12:00'))) x where x ->> 'email' = 'hg-a@example.test'), '0');
insert into pb.campaign (name, subject, heading, body, status, send_on) values ('Hg campaign', 'News of the day', 'News of the day', 'Something to read on this day.', 'scheduled', '2032-07-01');
select test.eq('one news email a day: a campaign wins', app.greeting_open(pg_temp.at('2032-07-01 12:00')), 'a campaign goes today');
delete from pb.campaign where name = 'Hg campaign';

-- the list of countries
select app.door(adm, 'admin_do', 'greeting_save', '{"countries": " us, ca ,CA"}') from t_h;
select test.eq('an Admin writes the list, tidied', app._setting_text('greeting_points_countries', '') || ':' || (select app.door(gro, 'staff_read', 'growth_greetings') ->> 'places' from t_h), 'CA, US:Canada, United States');
select test.throws('a country that does not exist is refused', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"countries": "CA, UK"}')$$, (select adm from t_h)), 'Not a country code: UK');
select test.throws('the growth role does not change the list', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"countries": "GB"}')$$, (select gro from t_h)), 'administrators');
select test.ok('an empty list says what it does', (select app.door(adm, 'admin_do', 'greeting_save', '{"countries": ""}') ->> 'say' like '%Nobody gets points%' from t_h));
select test.eq('saving the list leaves the switch alone', app._setting_on('greeting_on'), true);
select test.throws('the words everybody reads never name points', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"code": "christmas", "message": "We added 100 points to your account today."}')$$, (select adm from t_h)), 'Leave points and rewards out');
select test.eq('no holiday names points', (select count(*) from pb.greeting_holiday where greeting || ' ' || message ~* '\m(points?|rewards?|bonus)\M'), 0::bigint);

-- who may change it
select test.throws('the growth role reads and never saves', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"enabled": false}')$$, (select gro from t_h)), 'administrators');
select test.eq('the growth role reads the 25 holidays', jsonb_array_length(app.door((select gro from t_h), 'staff_read', 'growth_greetings') -> 'rows'), 25);
select test.throws('support does not', format($$select app.door(%L, 'staff_read', 'growth_greetings')$$, (select sup from t_h)), 'growth role and administrators');
select test.eq('more points wait for a second Admin', (app.door((select adm from t_h), 'admin_do', 'greeting_save', '{"enabled": true, "points": 500}') ->> 'waiting') || ':' || app._setting_num('greeting_points', 0), 'true:100');
select test.throws('the wording rules hold', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"code": "christmas", "greeting": "Guaranteed joy"}')$$, (select adm from t_h)), 'not allowed');
select test.throws('a day moves by 7 at most', format($$select app.door(%L, 'admin_do', 'greeting_save', '{"code": "easter", "next_on": "2036-12-01"}')$$, (select adm from t_h)), '7 days at most');
select app.door(adm, 'admin_do', 'greeting_save', '{"code": "easter", "enabled": false}') from t_h;
select test.ok('a change of a holiday is in the audit log', exists (select 1 from pb.audit_log where action = 'row_update' and target_kind = 'greeting_holiday' and target_id = 'easter' and actor_staff is not null));
update pb.greeting_holiday set enabled = true where code = 'easter';
delete from pb.card_approval where kind = 'setting' and decided_at is null and payload ->> 'key' = 'greeting_points';
update pb.setting s set value = w.value from t_was w where w.key = s.key;

-- the team is greeted too, by itself (0156)
begin;
select test.mk_staff('tg_one', 'support'), test.mk_staff('tg_two', 'admin'), test.mk_staff('tg_off', 'support'), test.mk_staff('tg_gone', 'support');
update pb.staff set status = 'ended' where id = test.id('staff:tg_gone');
insert into pb.staff_notify (staff_id, email_on) values (test.id('staff:tg_off'), false) on conflict (staff_id) do update set email_on = false;
create function pg_temp.tg() returns text language sql as $$ select coalesce(string_agg(x || ' ' || (select count(*) from pb.staff_mail m where m.staff_id = test.id('staff:tg_' || x) and m.code = 'staff_holiday_greeting'), ', ' order by x), '') from unnest(array['gone', 'off', 'one', 'two']) x $$;
select app.lead_follow(pg_temp.at('2030-12-25 09:59')), app.lead_follow(pg_temp.at('2030-12-25 18:00')), app.lead_follow(pg_temp.at('2030-12-24 12:00')), app.lead_follow(pg_temp.at('2030-02-14 12:00'));
select pg_temp.tg() as tg_none \gset
update pb.setting set value = 'false' where key = 'greeting_team_on';
select app.lead_follow(pg_temp.at('2030-12-25 12:00')); select pg_temp.tg() as tg_switch \gset
update pb.setting set value = 'true' where key = 'greeting_team_on';
select app.lead_follow(pg_temp.at('2030-12-25 12:00')); select app.lead_follow(pg_temp.at('2030-12-25 12:05'));
select pg_temp.tg() as tg_once \gset
select (select count(*) from pb.staff_mail m where m.code = 'staff_holiday_greeting' and app._agent_is(m.staff_id)) as tg_agents, (select vars ->> 'greeting' from pb.staff_mail where code = 'staff_holiday_greeting' and staff_id = test.id('staff:tg_one')) as tg_words, app._admin_email_locked('staff_holiday_greeting') as tg_now \gset
rollback;
select test.eq('not outside the hours, the day before or on a small day', :'tg_none', 'gone 0, off 0, one 0, two 0');
select test.eq('not while an Admin has it off', :'tg_switch', 'gone 0, off 0, one 0, two 0');
select test.eq('one greeting each, not to someone who left or switched their emails off', :'tg_once', 'gone 0, off 0, one 1, two 1');
select test.eq('not to an agent, in the words of the day, and never held for the daily email', :'tg_agents' || ' ' || :'tg_words' || ' ' || :'tg_now', '0 Merry Christmas t');
