-- 0149: the night walk through the public pages, and a call about the licence booked from set hours
select test.suite('walk_and_calls');
-- ---- the walk: 07:30 UTC in May is 03:30 in Toronto
select test.ok('no walk by day', app.page_walk_due('2031-05-01 16:00+00') is null);
select app.page_walk_due('2031-05-01 07:30+00') as due \gset
select test.eq('at night it starts at the first page', (:'due'::jsonb ->> 'night') || ':' || (:'due'::jsonb ->> 'pos') || ':' || (:'due'::jsonb ->> 'max') || ':' || (:'due'::jsonb ->> 'slow_ms'), '2031-05-01:0:1500:3000');
create function pg_temp.walk(p_pos int, p_end boolean, p_pages jsonb) returns integer language sql as $$ select app.page_walk_store(jsonb_build_object('night', '2031-05-01', 'pos', p_pos, 'end', p_end, 'pages', p_pages)) $$;
create function pg_temp.open() returns text language sql as $$ select coalesce(string_agg(title, ' | ' order by title), '') from pb.todo where dedupe like 'walk:%' and done_at is null $$;
select test.eq('two pages of one family with one fault, and a broken link on two pages, are two To dos', pg_temp.walk(3, false, '[
  {"path":"/spend/a","ms":100,"faults":[{"kind":"title","detail":"no title"},{"kind":"link","target":"/gone","detail":"answers 404"}]},
  {"path":"/spend/b","ms":300,"faults":[{"kind":"title","detail":"no title"}]},
  {"path":"/fees","ms":200,"faults":[{"kind":"link","target":"/gone","detail":"answers 404"}]}]'), 2);
select test.eq('in plain words', pg_temp.open(), '2 pages under /spend: no title. One is /spend/a | A link to /gone is broken, on /fees and 1 more');
select test.ok('they open the list and are for the Admins', (select bool_and(admin_only and url = '/admin/health#walk') from pb.todo where dedupe like 'walk:%' and done_at is null));
select test.eq('the walk goes on where it stopped and knows the pages with a fault', (app.page_walk_due('2031-05-01 07:31+00') ->> 'pos') || (app.page_walk_due('2031-05-01 07:31+00') ->> 'known'), '3["/fees", "/spend/a", "/spend/b"]');
select test.eq('a known fault makes no second To do', pg_temp.walk(4, false, '[{"path":"/spend/a","ms":100,"faults":[{"kind":"title","detail":"no title"}]}]'), 0);
select test.eq('its words follow what is left', pg_temp.open(), '2 pages under /spend: no title. One is /spend/a | A link to /gone is broken, on /fees');
select pg_temp.walk(7, true, '[{"path":"/spend/a","ms":100,"faults":[]},{"path":"/spend/b","ms":100,"faults":[]},{"path":"/fees","ms":100,"faults":[]}]') \g /dev/null
select test.eq('what is cured closes by itself', pg_temp.open() || (select count(*) from pb.page_fault), '0');
select test.ok('a walk that is done is done for the night', app.page_walk_due('2031-05-01 07:40+00') is null);
select test.ok('the next night has a walk of its own', app.page_walk_due('2031-05-02 07:40+00') ->> 'pos' = '0');
-- ---- the phones at night, and the one alert in the morning
select test.mk_staff('WalkAdm', 'admin') as wsid \gset
insert into pb.native_push (staff_id, token, platform) select staff_id, 'ExponentPushToken[walk]', 'ios' from pb.session where id = :'wsid';
delete from pb.native_push_outbox where true; delete from pb.alert where dedupe like 'walk:%';
select app.page_walk_store('{"night":"2031-05-02","pos":1,"end":true,"pages":[{"path":"/spend/a","ms":1,"faults":[{"kind":"title","detail":"no title"}]},{"path":"/fees","ms":1,"faults":[{"kind":"link","target":"/gone","detail":"answers 404"}]}]}') \g /dev/null
select test.ok('two faults at night send nothing to a phone', (select count(*) from pb.native_push_outbox) = 0 and (select count(*) from pb.todo where dedupe like 'walk:%' and done_at is null) = 2);
select test.eq('and no alert before eight', app._page_walk_tell(((now() at time zone 'America/Toronto')::date + time '07:59') at time zone 'America/Toronto'), 0);
select app.page_walk_due(((now() at time zone 'America/Toronto')::date + time '08:01') at time zone 'America/Toronto') \g /dev/null
select test.ok('after eight there is one alert for both, for Admins, and one phone notice', (select count(*) = 1 and bool_and(title = 'The night check found 2 problems on the site' and admin_only and url = '/admin/health#walk' and body like '%Page /spend/a: no title%') from pb.alert where dedupe like 'walk:%') and (select count(*) from pb.native_push_outbox) = 1);
select test.eq('not again in the same morning', app._page_walk_tell(((now() at time zone 'America/Toronto')::date + time '09:00') at time zone 'America/Toronto'), 0);
select app.page_walk_store('{"night":"2031-05-02","pos":1,"end":true,"pages":[{"path":"/fees","ms":1,"faults":[]}]}'), app.page_walk_store('{"night":"2031-05-02","pos":1,"end":true,"pages":[{"path":"/fees","ms":1,"faults":[{"kind":"link","target":"/gone","detail":"answers 404"}]}]}') \g /dev/null
select test.eq('a fault that was gone for a night and is back is not told again', app._page_walk_tell(((now() at time zone 'America/Toronto')::date + 1 + time '09:00') at time zone 'America/Toronto'), 0);
select app.page_walk_store('{"night":"2031-05-02","pos":1,"end":true,"pages":[{"path":"/faq","ms":1,"faults":[{"kind":"h1","detail":"no main heading"}]}]}') \g /dev/null
select test.eq('a new one is', app._page_walk_tell(((now() at time zone 'America/Toronto')::date + 1 + time '09:00') at time zone 'America/Toronto'), 1);
delete from pb.alert where dedupe like 'walk:%'; delete from pb.reminder where kind = 'page_walk'; delete from pb.native_push_outbox where true; delete from pb.native_push where token = 'ExponentPushToken[walk]'; delete from pb.page_fault where true;
update pb.setting set value = '0' where key = 'page_walk_max';
select test.ok('0 pages stops it', app.page_walk_due('2031-05-03 07:40+00') is null);
update pb.setting set value = '1500' where key = 'page_walk_max';
delete from pb.page_walk where night >= '2031-01-01'; delete from pb.todo where dedupe like 'walk:%';

-- ---- the hours
select test.eq('hours in words', (select string_agg(dow || ' ' || from_t || ' ' || to_t, ', ' order by dow, from_t) from app._call_windows(E'Mon-Tue 10:00-12:00,\n sat 9:30-10:00')), '1 10:00:00 12:00:00, 2 10:00:00 12:00:00, 6 09:30:00 10:00:00');
select test.throws('a window that ends before it starts is refused', $$select * from app._call_windows('Mon 12:00-10:00')$$, 'Mon-Fri 10:00-12:00');
select test.throws('other words are refused', $$select * from app._call_windows('weekdays')$$, 'Mon-Fri 10:00-12:00');
create temp table t_cl as select test.mk_staff('ClAdm', 'admin') as adm, test.mk_staff('ClSup', 'support') as sup, test.mk_staff('ClGro', 'growth') as gro;
select test.throws('the settings page refuses them too', format($$select app.door(%L, 'admin_do', 'setting_set', '{"key":"call_hours","value":"soon"}')$$, (select adm from t_cl)), 'Mon-Fri 10:00-12:00');
select test.eq('without hours nobody can book', (app.call_slots() ->> 'on') || (app.call_slots() ->> 'slots'), 'false[]');
update pb.setting set value = '"Mon-Sun 10:00-12:00"' where key = 'call_hours';
select test.eq('without a place neither', (app.call_slots() ->> 'on') || (app.call_slots() ->> 'slots'), 'false[]');
select test.ok('and the form says so', app.call_book('{"email":"zz@example.test","name":"Bo","at":"2031-01-01T15:00:00Z"}') ->> 'refused' like '%cannot be booked right now%');
update pb.setting set value = '"https://meet.example.test/room"' where key = 'call_link';
select test.eq('two hours hold four calls of half an hour', (select string_agg(to_char(x at time zone 'America/Toronto', 'MM-DD HH24:MI'), ' ' order by x) from app._call_free('2031-05-01 12:00+00') x where x < '2031-05-03 04:00+00'), '05-02 10:00 05-02 10:30 05-02 11:00 05-02 11:30');
select test.eq('the clock change keeps the hour in Toronto', (select min(to_char(x at time zone 'America/Toronto', 'HH24:MI')) || max(to_char(x at time zone 'America/Toronto', 'HH24:MI')) from app._call_free('2031-03-05 12:00+00') x), '10:0011:30');

-- ---- a booking
select x as s1 from app._call_free() x limit 1 \gset
select x as s2 from app._call_free() x offset 1 limit 1 \gset
select app.call_book(jsonb_build_object('email', 'Bo@Example.test', 'name', 'Bo Example', 'message', 'We sell trips.', 'at', :'s1', 'tz', 'Europe/Madrid', 'ip_key', 'cl1', 'path', '/licensing')) as b \gset
select :'b'::jsonb ->> 'id' as call, :'b'::jsonb ->> 'lead_id' as lead \gset
select test.eq('the answer has what the email needs', (:'b'::jsonb ->> 'to') || ' ' || (:'b'::jsonb ->> 'tz') || ' ' || (:'b'::jsonb ->> 'minutes') || ' ' || (:'b'::jsonb ->> 'link') || ' ' || (:'b'::jsonb ->> 'created'), 'bo@example.test Europe/Madrid 30 https://meet.example.test/room true');
select test.eq('it is a lead', (select form || ':' || status || ':' || name from pb.lead where id = :'lead'), 'licensing_call:new:Bo Example');
select test.ok('with a line in its history', exists (select 1 from pb.lead_note where lead_id = :'lead' and body like 'Booked a call for %, Toronto time.'));
select test.ok('the team hears of it once', (select count(*) = 1 and bool_and(url = '/staff/leads/' || :'lead') from pb.alert where code = 'lead_call'));
select test.ok('the time is gone for the next person', not (app.call_slots() -> 'slots') @> to_jsonb(:'s1'::timestamptz));
select test.ok('and cannot be booked twice', app.call_book(jsonb_build_object('email','al@example.test','name','Al','at',:'s1','ip_key','cl2')) ->> 'refused' like '%just taken%');
select test.ok('a time outside the hours is refused', app.call_book(jsonb_build_object('email','al@example.test','name','Al','at',now() + interval '3 days 7 minutes','ip_key','cl2')) ->> 'refused' like '%just taken%');
select app.call_book(jsonb_build_object('email','bo@example.test','name','Win now','message','x','at',:'s2','ip_key','cl3')) as again \gset
select test.ok('an address that has a call gets that call again, never a refusal that says so', :'again'::jsonb ->> 'id' = :'call' and (:'again'::jsonb ->> 'at')::timestamptz = :'s1' and (:'again'::jsonb ->> 'again')::boolean and not :'again'::jsonb ? 'refused');
select test.ok('one call at a time for one address, and its lead is as it was', (select count(*) from pb.licence_call) = 1 and (select name || message from pb.lead where id = :'lead') = 'Bo ExampleWe sell trips.');
select test.ok('a wrong address is told', app.call_book(jsonb_build_object('email','nobody','name','Al','at',:'s2','ip_key','cl4')) ->> 'refused' like 'Enter a valid email%');
-- refused tries count, and stop at the first limit: who is over their own uses up nothing of anybody else
create function pg_temp.hits(p text) returns bigint language sql as $$ select coalesce(sum(hits), 0) from app.rate_limit_hits where key like p $$;
delete from app.rate_limit_hits where key like 'call%';
do $$ begin for i in 1..30 loop perform app.call_book(jsonb_build_object('email', 'aim@example.test', 'name', 'Al', 'at', 'x', 'ip_key', 'cl5', 'app', true)); end loop; end $$;
select test.ok('five refused tries close the door for that visitor', app.call_book(jsonb_build_object('email','p6@example.test','name','Al','at',:'s2','ip_key','cl5')) ->> 'refused' like 'Too many tries%');
select test.eq('thirty tries of one visitor count five times for the address and for the app', pg_temp.hits('callto:aim@example.test') || ':' || pg_temp.hits('callapp'), '5:5');
select test.ok('so another visitor still books with that address', app.call_book(jsonb_build_object('email','aim@example.test','name','Al','at','x','ip_key','other1')) ->> 'refused' like 'Choose a day%');
update app.rate_limit_hits set hits = 0 where key = 'call:cl5';   -- an hour later
do $$ begin for i in 1..30 loop perform app.call_book(jsonb_build_object('email', 'aim@example.test', 'name', 'Al', 'at', 'x', 'ip_key', 'cl5')); end loop; end $$;
select test.ok('nor can they close it over a whole day', pg_temp.hits('callto:aim@example.test') = 7 and app.call_book(jsonb_build_object('email','aim@example.test','name','Al','at','x','ip_key','other2')) ->> 'refused' like 'Choose a day%');
do $$ begin for i in 1..10 loop perform app.call_book(jsonb_build_object('email', 'AIM@example.test', 'name', 'Al', 'at', 'x', 'ip_key', 'aim' || i, 'app', true)); end loop; end $$;
select test.ok('ten a day for one address, from anywhere', app.call_book(jsonb_build_object('email','aim@example.test','name','Al','at',:'s2','ip_key','aim99')) ->> 'refused' like 'Too many tries%');
select test.eq('and what the address limit stopped does not count for the app', pg_temp.hits('callapp'), 7::bigint);
delete from app.rate_limit_hits where key = 'callapp';
do $$ begin for i in 1..20 loop perform app.call_book(jsonb_build_object('email', 'q' || i || '@example.test', 'name', 'Al', 'at', 'x', 'ip_key', 'app' || i, 'app', true)); end loop; end $$;
select test.ok('the app has a limit for all of its bookings', app.call_book(jsonb_build_object('email','q21@example.test','name','Al','at',:'s2','ip_key','app21','app',true)) ->> 'refused' like 'Too many tries%');
select test.ok('the website goes on', app.call_book(jsonb_build_object('email','q22@example.test','name','Al','at','x','ip_key','web22')) ->> 'refused' like 'Choose a day%');
select test.throws('the table itself refuses two calls at once', format($$insert into pb.licence_call (lead_id, starts_at, ends_at) values (%L, %L::timestamptz + interval '10 minutes', %L::timestamptz + interval '20 minutes')$$, :'lead', :'s1', :'s1'), 'licence_call_apart');
select test.eq('a time zone nobody knows is Toronto', app._call_tz('Mars/Base'), 'America/Toronto');

-- ---- where the team sees it
select test.ok('on the lead', app.door((select sup from t_cl), 'staff_read', 'lead', jsonb_build_object('id', :'lead')) -> 'calls' -> 0 ->> 'id' = :'call');
select test.ok('in the list of leads with a call', exists (select 1 from jsonb_array_elements(app.door((select sup from t_cl), 'staff_read', 'leads', '{"status":"calls"}')) x where x ->> 'id' = :'lead' and (x ->> 'call_at')::timestamptz = :'s1'));
update pb.licence_call set starts_at = now() + interval '20 minutes', ends_at = now() + interval '50 minutes' where id = :'call';
select test.ok('on Today when it is near', exists (select 1 from jsonb_array_elements(app.door((select sup from t_cl), 'staff_read', 'work') -> 'rows') x where x ->> 'kind' = 'call' and x ->> 'href' = '/staff/leads/' || :'lead'));
select test.throws('growth does not see or change it', format($$select app.door(%L, 'staff_do', 'licence_call', jsonb_build_object('id', %L, 'cancel', true))$$, (select gro from t_cl), :'call'), 'growth');

-- ---- reminder, move, cancel
select test.ok('a call that was only just booked has no reminder', app.reminders_due()::text not like '%call_reminder%');
update pb.licence_call set updated_at = now() - interval '13 hours' where id = :'call';
select test.ok('the day before there is one', app.reminders_due()::text like '%call_reminder%');
select test.ok('once', app.reminders_due()::text not like '%call_reminder%');
select test.eq('the guest moves it to a free time', (app.call_change(:'call', :'s2', false) ->> 'at')::timestamptz, :'s2'::timestamptz);
select test.throws('not to a time outside the hours', format($$select app.call_change(%L, (now() + interval '2 days 7 minutes')::text, false)$$, :'call'), 'just taken');
select test.throws('a wrong time is told', format($$select app.call_change(%L, 'x', false)$$, :'call'), 'Choose a day');
select app.door((select sup from t_cl), 'staff_do', 'licence_call', jsonb_build_object('id', :'call', 'at', to_char((now() at time zone 'America/Toronto')::date + 3, 'YYYY-MM-DD') || 'T19:00')) as m \gset
select test.eq('the team moves it to any time ahead, in Toronto time', to_char((:'m'::jsonb ->> 'at')::timestamptz at time zone 'America/Toronto', 'HH24:MI'), '19:00');
insert into pb.lead (name, email) values ('Cy Example', 'cy@example.test') returning id as lead2 \gset
insert into pb.licence_call (lead_id, starts_at, ends_at) values (:'lead2', :'s1', :'s1'::timestamptz + interval '30 minutes');
select test.throws('but not onto another call', format($$select app.door(%L, 'staff_do', 'licence_call', jsonb_build_object('id', %L, 'at', %L))$$, (select sup from t_cl), :'call', to_char(:'s1'::timestamptz at time zone 'America/Toronto', 'YYYY-MM-DD"T"HH24:MI')), 'Another call');
select test.eq('the guest cancels', app.call_change(:'call', null, true) ->> 'status', 'cancelled');
select test.throws('a cancelled call stays cancelled', format($$select app.call_change(%L, %L, false)$$, :'call', :'s2'), 'was cancelled');
select test.ok('and its time is free again', not exists (select 1 from pb.licence_call where id = :'call' and status = 'planned') and app.call_slots() -> 'slots' @> to_jsonb(:'s2'::timestamptz));
select test.ok('the lead keeps the whole story', (select count(*) from pb.lead_note where lead_id = :'lead') >= 4);
delete from pb.licence_call where true; delete from pb.lead where id in (:'lead', :'lead2'); delete from pb.alert where code = 'lead_call'; delete from pb.reminder where kind = 'licence_call';
update pb.setting set value = '""' where key in ('call_hours', 'call_link');
