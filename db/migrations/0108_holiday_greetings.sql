-- 0108 (REQ-088): a greeting on every holiday, with a small gift of points.
-- From the kit's holiday-greetings.sql.tmpl (kit 0.85.0), written for this database: tables in pb, the outbox behind app.email_queue,
-- consent in pb.lead and pb.consent, switches in pb.setting, reads and saves through the door. The holidays, their words and days are the kit's.
--   * On the day, 10:00 to 18:00 Toronto, one email a person and holiday, never late. A day of remembrance has the words only.
--   * To cardholders who ticked the news box, whose newest answer is still yes, and who never unsubscribed, bounced or complained. Not to a
--     test account, a person of the team, an account being closed or restricted, one below zero, or one with an open case or dispute.
--   * Nothing goes while greeting_on is off (it is), while the postal address is empty, or while campaign emails are set to 0.
--     Off for now: the promotion rules for readers in the UK, the EU and Australia are an open question, and no country is stored to leave them out.
--   * Greetings use at most half of the day's emails, and never on a day a campaign goes: one news email a day.
--   * No promo code: pb.promo_code holds a percent, but no limit in dollars and no limit of one use for each person.
--   * The points go in pb.points_lot (source promo) once a person and holiday, and only to someone who used the card in the time points stay.
--     Tiers and the life of points follow card payments, so a gift changes neither. The number waits for a second Admin like other money settings.
-- Test: db/tests/99_holiday_greetings.sql.

-- from the kit's patch-fn.sql.tmpl: stops the migration when the text to change is not found
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- ================================================================ 1. a news email leaves once, and never holds up a sign-in link
-- Every email goes by Amazon SES (0013 still refused to record that for marketing: the row stayed queued after it was sent and went again each minute).
alter table pb.notification_outbox drop constraint notification_outbox_marketing_not_ses;
select pg_temp.patch_fn('app.email_due(integer)', $o$order by send_after limit$o$, $n$order by (category = 'marketing'), send_after limit$n$);

-- ================================================================ 2. tables and settings
insert into pb.setting (key, value, label, grp, kind, is_public, lo, hi, whole, money) values
  ('greeting_on', 'false', 'Send a greeting by email on each holiday', 'greetings', 'switch', false, null, null, false, false),
  ('greeting_points', '100', 'Points in a holiday greeting (0: words only)', 'greetings', 'number', false, 0, 1000, true, true);

create table pb.greeting_holiday (
  code       text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  greeting   text not null check (char_length(btrim(greeting)) between 3 and 80),
  message    text not null check (char_length(btrim(message)) between 10 and 400),
  is_solemn  boolean not null default false,
  enabled    boolean not null default true,
  sort       integer not null
);
create table pb.greeting_date (
  code    text not null references pb.greeting_holiday (code) on delete cascade,
  on_date date not null,
  primary key (code, on_date)
);
create index greeting_date_day on pb.greeting_date (on_date);
create table pb.greeting_run (
  id         uuid primary key default gen_random_uuid(),
  code       text not null references pb.greeting_holiday (code),
  on_date    date not null unique,
  created_at timestamptz not null default now(),
  unique (code, on_date)
);
create table pb.greeting_send (
  run_id  uuid not null references pb.greeting_run (id) on delete cascade,
  email   citext not null,
  name    text,
  status  text not null default 'waiting' check (status in ('waiting', 'queued', 'skipped')),
  reason  text,
  points  integer,
  tries   integer not null default 0,
  at      timestamptz,
  primary key (run_id, email)
);
create index greeting_send_waiting on pb.greeting_send (run_id) where status = 'waiting';
create index greeting_send_email on pb.greeting_send (email);
create index lead_email on pb.lead (email);
-- a gift is given once for each person and holiday
alter table pb.points_lot add column gift_key text check (length(gift_key) <= 80);
create unique index points_lot_one_gift on pb.points_lot (cardholder_id, gift_key) where gift_key is not null;

insert into pb.greeting_holiday (code, name, greeting, message, is_solemn, sort) values
  ('new_year', 'New Year''s Day', 'Happy New Year', 'thank you for being part of our year. We wish you a safe, healthy and happy new one.', false, 1),
  ('christmas', 'Christmas Day', 'Merry Christmas', 'from all of us, we wish you a warm and peaceful Christmas with the people you love.', false, 2),
  ('boxing_day', 'Boxing Day', 'Merry Christmas and happy Boxing Day', 'from all of us, we hope your holidays are warm, restful and full of good company.', false, 3),
  ('eid_al_fitr', 'Eid al-Fitr', 'Eid Mubarak', 'to you and everyone celebrating Eid al-Fitr, we wish you a joyful day with family, friends and plenty of good food.', false, 4),
  ('eid_al_adha', 'Eid al-Adha', 'Eid Mubarak', 'to you and everyone celebrating Eid al-Adha, we wish you a blessed day with your family and community.', false, 5),
  ('ramadan', 'Ramadan', 'Ramadan Mubarak', 'to you and everyone observing Ramadan, we wish you a peaceful and blessed month.', false, 6),
  ('diwali', 'Diwali', 'Happy Diwali', 'to you and everyone celebrating, we wish you a festival full of light, sweets and family.', false, 7),
  ('lunar_new_year', 'Lunar New Year', 'Happy Lunar New Year', 'to you and everyone celebrating, we wish you health, luck and happiness in the new year.', false, 8),
  ('rosh_hashanah', 'Rosh Hashanah', 'Shana Tova', 'to you and everyone celebrating Rosh Hashanah, we wish you a sweet and happy new year.', false, 9),
  ('passover', 'Passover', 'Happy Passover', 'to you and everyone celebrating, we wish you a happy Passover around a full table.', false, 10),
  ('hanukkah', 'Hanukkah', 'Happy Hanukkah', 'to you and everyone lighting the first candle, we wish you eight bright and happy nights.', false, 11),
  ('easter', 'Easter Sunday', 'Happy Easter', 'to you and everyone celebrating, we wish you a bright and happy Easter with your family.', false, 12),
  ('vaisakhi', 'Vaisakhi', 'Happy Vaisakhi', 'to you and everyone celebrating, we wish you a joyful Vaisakhi with family and community.', false, 13),
  ('nowruz', 'Nowruz', 'Happy Nowruz', 'to you and everyone celebrating, we wish you a fresh start and a spring full of good days.', false, 14),
  ('family_day', 'Family Day', 'Happy Family Day', 'we hope you get to spend today with the people who matter most to you.', false, 15),
  ('victoria_day', 'Victoria Day', 'Happy Victoria Day', 'the long weekend is here. We wish you sunshine and an easy trip wherever you are going.', false, 16),
  ('canada_day', 'Canada Day', 'Happy Canada Day', 'from our team, we wish you a great day of fireworks, food and friends.', false, 17),
  ('civic_holiday', 'Civic Holiday', 'Happy August long weekend', 'we hope you have a restful long weekend and make the most of the summer.', false, 18),
  ('labour_day', 'Labour Day', 'Happy Labour Day', 'thank you for the work you do. We hope today is a day off well spent.', false, 19),
  ('thanksgiving', 'Thanksgiving', 'Happy Thanksgiving', 'we are thankful for you. We wish you a full table and a good long weekend.', false, 20),
  ('valentines_day', 'Valentine''s Day', 'Happy Valentine''s Day', 'we hope today brings you good company, wherever you spend it.', false, 21),
  ('mothers_day', 'Mother''s Day', 'Happy Mother''s Day', 'to every mother, and everyone who cares like one, thank you. We hope today is a special one.', false, 22),
  ('fathers_day', 'Father''s Day', 'Happy Father''s Day', 'to every father, and everyone who cares like one, thank you. We hope today is a good one.', false, 23),
  ('truth_reconciliation', 'National Day for Truth and Reconciliation', 'Today we reflect', 'on the National Day for Truth and Reconciliation we honour the children who never returned home, the survivors of residential schools, their families and their communities.', true, 24),
  ('remembrance_day', 'Remembrance Day', 'Lest we forget', 'today we remember everyone who served and everyone who gave their life for the peace we live in.', true, 25);

insert into pb.greeting_date (code, on_date)
select v.code, d from (values
  ('new_year', '{2027-01-01,2028-01-01,2029-01-01,2030-01-01,2031-01-01,2032-01-01,2033-01-01,2034-01-01,2035-01-01,2036-01-01}'::date[]),
  ('lunar_new_year', '{2027-02-06,2028-01-26,2029-02-13,2030-02-03,2031-01-23,2032-02-11,2033-01-31,2034-02-19,2035-02-08,2036-01-28}'::date[]),
  ('valentines_day', '{2027-02-14,2028-02-14,2029-02-14,2030-02-14,2031-02-14,2032-02-14,2033-02-14,2034-02-14,2035-02-14,2036-02-14}'::date[]),
  ('family_day', '{2027-02-15,2028-02-21,2029-02-19,2030-02-18,2031-02-17,2032-02-16,2033-02-21,2034-02-20,2035-02-19,2036-02-18}'::date[]),
  ('ramadan', '{2027-02-08,2028-01-28,2029-01-16,2030-01-05,2030-12-26,2031-12-16,2032-12-04,2033-11-23,2034-11-12,2035-11-01,2036-10-21}'::date[]),
  ('eid_al_fitr', '{2027-03-09,2028-02-26,2029-02-14,2030-02-04,2031-01-24,2032-01-14,2033-01-03,2033-12-23,2034-12-12,2035-12-01,2036-11-19}'::date[]),
  ('nowruz', '{2027-03-20,2028-03-20,2029-03-20,2030-03-20,2031-03-20,2032-03-20,2033-03-20,2034-03-20,2035-03-20,2036-03-20}'::date[]),
  ('easter', '{2027-03-28,2028-04-16,2029-04-01,2030-04-21,2031-04-13,2032-03-28,2033-04-17,2034-04-09,2035-03-25,2036-04-13}'::date[]),
  ('vaisakhi', '{2027-04-14,2028-04-14,2029-04-14,2030-04-14,2031-04-14,2032-04-14,2033-04-14,2034-04-14,2035-04-14,2036-04-14}'::date[]),
  ('passover', '{2027-04-21,2028-04-10,2029-03-30,2030-04-17,2031-04-07,2032-03-26,2033-04-13,2034-04-03,2035-04-23,2036-04-11}'::date[]),
  ('mothers_day', '{2027-05-09,2028-05-14,2029-05-13,2030-05-12,2031-05-11,2032-05-09,2033-05-08,2034-05-14,2035-05-13,2036-05-11}'::date[]),
  ('victoria_day', '{2027-05-24,2028-05-22,2029-05-21,2030-05-20,2031-05-19,2032-05-24,2033-05-23,2034-05-22,2035-05-21,2036-05-19}'::date[]),
  ('eid_al_adha', '{2027-05-16,2028-05-05,2029-04-24,2030-04-13,2031-04-02,2032-03-22,2033-03-12,2034-03-01,2035-02-19,2036-02-08}'::date[]),
  ('fathers_day', '{2027-06-20,2028-06-18,2029-06-17,2030-06-16,2031-06-15,2032-06-20,2033-06-19,2034-06-18,2035-06-17,2036-06-15}'::date[]),
  ('canada_day', '{2027-07-01,2028-07-01,2029-07-01,2030-07-01,2031-07-01,2032-07-01,2033-07-01,2034-07-01,2035-07-01,2036-07-01}'::date[]),
  ('civic_holiday', '{2027-08-02,2028-08-07,2029-08-06,2030-08-05,2031-08-04,2032-08-02,2033-08-01,2034-08-07,2035-08-06,2036-08-04}'::date[]),
  ('labour_day', '{2027-09-06,2028-09-04,2029-09-03,2030-09-02,2031-09-01,2032-09-06,2033-09-05,2034-09-04,2035-09-03,2036-09-01}'::date[]),
  ('rosh_hashanah', '{2027-10-01,2028-09-20,2029-09-09,2030-09-27,2031-09-17,2032-09-05,2033-09-23,2034-09-13,2035-10-03,2036-09-21}'::date[]),
  ('truth_reconciliation', '{2027-09-30,2028-09-30,2029-09-30,2030-09-30,2031-09-30,2032-09-30,2033-09-30,2034-09-30,2035-09-30,2036-09-30}'::date[]),
  ('thanksgiving', '{2027-10-11,2028-10-09,2029-10-08,2030-10-14,2031-10-13,2032-10-11,2033-10-10,2034-10-09,2035-10-08,2036-10-13}'::date[]),
  ('diwali', '{2027-10-29,2028-10-17,2029-11-05,2030-10-26,2031-11-14,2032-11-02,2033-10-22,2034-11-10,2035-10-30,2036-10-19}'::date[]),
  ('remembrance_day', '{2027-11-11,2028-11-11,2029-11-11,2030-11-11,2031-11-11,2032-11-11,2033-11-11,2034-11-11,2035-11-11,2036-11-11}'::date[]),
  ('hanukkah', '{2027-12-24,2028-12-12,2029-12-01,2030-12-20,2031-12-09,2032-11-27,2033-12-16,2034-12-06,2035-12-25,2036-12-13}'::date[]),
  ('christmas', '{2027-12-25,2028-12-25,2029-12-25,2030-12-25,2031-12-25,2032-12-25,2033-12-25,2034-12-25,2035-12-25,2036-12-25}'::date[]),
  ('boxing_day', '{2026-12-26,2027-12-26,2028-12-26,2029-12-26,2030-12-26,2031-12-26,2032-12-26,2033-12-26,2034-12-26,2035-12-26,2036-12-26}'::date[])
) v(code, days), unnest(v.days) d;

insert into app.audit_tables values ('greeting_holiday'), ('greeting_date');
select app._lock_tables();
select app.attach_audit();

-- ================================================================ 3. who, and the gift
-- the news box was ticked, the newest answer is yes, and the address never unsubscribed, bounced or complained
create function app._greeting_may(p_email citext) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.lead l where l.email = p_email and l.consent_marketing and l.status <> 'spam') and app.email_may_send(p_email::text, 'marketing')
     and coalesce((select c.status = 'granted' from pb.consent c where c.subject = lower(p_email::text) and c.channel = 'email' order by c.at desc, c.id desc limit 1), false)
$$;
create function app._greeting_people(p_email citext default null) returns table (id uuid, email citext, name text) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select c.id, c.email, (select l.name from pb.lead l where l.email = c.email and btrim(coalesce(l.name, '')) <> '' order by l.created_at desc limit 1)
    from pb.cardholder c
   where c.email is not null and (p_email is null or c.email = p_email) and c.status = 'active' and not c.is_test and c.last_sign_in_at is not null and c.delete_due_at is null and c.restricted_case is null and app._bal(c.id) >= 0
     and not exists (select 1 from pb.card_case k where k.cardholder_id = c.id and k.status in ('open', 'waiting_on_you'))
     and not exists (select 1 from pb.dispute d where d.cardholder_id = c.id and d.status in ('submitted', 'sent', 'merchant_response'))
     and not exists (select 1 from pb.staff s where s.email = c.email)
$$;
-- Adds the points once a key and answers how many were added. Only for someone who used the card so recently that the points stay for more than
-- the 30 days of the first expiry notice, and whose points are not on review.
create function app._greeting_points(p_email citext, p_points int, p_key text, p_note text) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v int;
begin
  insert into pb.points_lot (cardholder_id, source, pts, state, available_at, note, gift_key)
  select c.id, 'promo', least(p_points, 1000), 'available', now(), left(p_note, 200), p_key from app._greeting_people(p_email) g join pb.cardholder c on c.id = g.id
   where p_points > 0 and c.points_hold_reason is null
     and c.last_spend_at > now() - make_interval(months => app._setting_num('card_points_expiry_months', 12)::int) + interval '30 days'
  on conflict (cardholder_id, gift_key) where gift_key is not null do nothing returning pts into v;
  return coalesce(v, 0);
end $$;
-- points that could not be added never stop the greeting: the email then does not name them
create function app._greeting_gift(p_email citext, p_points int, p_key text, p_note text) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  return app._greeting_points(p_email, p_points, p_key, p_note);
exception when others then
  raise warning 'greeting points: %', sqlerrm;
  return 0;
end $$;
-- the holiday is the name of the line on the points page
select pg_temp.patch_fn('app._op_rewards(pb.cardholder, jsonb)', $o$'merchant', (select merchant_name from pb.card_tx where id = l.tx_id))$o$,
  $n$'merchant', case when l.gift_key is not null then l.note else (select merchant_name from pb.card_tx where id = l.tx_id) end)$n$);

-- ================================================================ 4. the job
-- Why no greeting may go now, or null. An email needs the postal address by law.
create function app._greeting_off() returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when not app._setting_on('greeting_on') then 'switched off' when btrim(app._setting_text('postal_address', '')) = '' then 'no postal address'
              when app._setting_num('usage_campaign_daily_max', 0) < 1 then 'campaign emails are off' end
$$;
-- How many more greetings fit today: half of the day's emails at most, and what campaigns left of their own number.
create function app._greeting_room(p_day date) returns int language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with m as (select app._setting_num('usage_campaign_daily_max', 0) as camp, app._setting_num('usage_email_daily_max', 0) as mail)
  select greatest(0, least(floor(least(m.camp, m.mail) / 2) - (select count(*) from pb.greeting_send s join pb.greeting_run r on r.id = s.run_id where r.on_date = p_day and s.status = 'queued'),
                           m.camp - coalesce((select u.units from pb.usage_day u where u.day = (now() at time zone 'UTC')::date and u.meter = 'campaign'), 0)))::int from m
$$;

-- what is off is off at once: nobody still waiting is greeted
create function app.greeting_open(p_now timestamptz default now()) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_off text := app._greeting_off();
  v_day date := (p_now at time zone 'America/Toronto')::date;
  v_hour int := extract(hour from p_now at time zone 'America/Toronto');
  h pb.greeting_holiday;
  v_run uuid; n int;
begin
  perform pg_advisory_xact_lock(hashtext('app.greeting_open'));
  update pb.greeting_send w set status = 'skipped', at = p_now, reason = case when r.on_date < v_day or v_hour >= 18 then 'the holiday was over' else coalesce(v_off, 'switched off') end
    from pb.greeting_run r join pb.greeting_holiday x on x.code = r.code
   where r.id = w.run_id and w.status = 'waiting' and (r.on_date < v_day or v_hour >= 18 or v_off is not null or not x.enabled);
  -- an email held back never leaves after its day
  update pb.notification_outbox o set status = 'suppressed', last_error = 'the holiday was over'
   where o.code = 'holiday_greeting' and o.status = 'queued' and (o.created_at at time zone 'America/Toronto')::date < v_day;
  if v_off is not null then return v_off; end if;
  if v_hour < 10 or v_hour >= 18 then return 'outside the hours'; end if;
  select x.* into h from pb.greeting_date d join pb.greeting_holiday x on x.code = d.code
   where d.on_date = v_day and x.enabled order by x.is_solemn desc, x.sort limit 1; -- a day of remembrance always wins
  if h.code is null then return 'no holiday'; end if;
  -- one a day, and one a holiday: a day moved after its email went does not send it again
  if exists (select 1 from pb.greeting_run r where r.on_date = v_day or (r.code = h.code and r.on_date > v_day - 20)) then return 'open'; end if;
  if exists (select 1 from pb.campaign c where c.status in ('scheduled', 'sending', 'sent') and coalesce((c.started_at at time zone 'America/Toronto')::date, c.send_on) = v_day) then return 'a campaign goes today'; end if;
  insert into pb.greeting_run (code, on_date, created_at) values (h.code, v_day, p_now) returning id into v_run;
  insert into pb.greeting_send (run_id, email, name) select v_run, p.email, nullif(left(split_part(btrim(coalesce(p.name, '')), ' ', 1), 60), '') from app._greeting_people() p where app._greeting_may(p.email);
  get diagnostics n = row_count;
  return h.code || ': ' || n;
end $$;

-- the next people of today's greeting, each with their points added and all the email says. The site writes each email and hands
-- it to greeting_queue. A run that stops in between is taken up again.
create function app.greeting_next(p_limit int default 15, p_now timestamptz default now()) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_day date := (p_now at time zone 'America/Toronto')::date;
  v_points int := app._setting_num('greeting_points', 0)::int;
  w record; v_out jsonb := '[]';
begin
  if app._greeting_off() is not null then return v_out; end if;
  for w in select q.run_id, q.email, q.name, q.points, r.code, r.on_date, h.name as holiday, h.greeting, h.message, h.is_solemn
             from pb.greeting_send q join pb.greeting_run r on r.id = q.run_id join pb.greeting_holiday h on h.code = r.code
            where q.status = 'waiting' and r.on_date = v_day and h.enabled
            order by q.tries, q.email limit least(greatest(p_limit, 1), 200, app._greeting_room(v_day)) for update of q skip locked loop
    if not app._greeting_may(w.email) or not exists (select 1 from app._greeting_people(w.email)) then
      update pb.greeting_send set status = 'skipped', reason = 'unsubscribed or not to be emailed', at = p_now where run_id = w.run_id and email = w.email;
      continue;
    end if;
    if w.points is null then
      w.points := case when w.is_solemn or v_points = 0 then 0 else app._greeting_gift(w.email, v_points, 'greeting:' || w.code || ':' || w.on_date, w.holiday || ' gift') end;
      update pb.greeting_send set points = w.points where run_id = w.run_id and email = w.email;
    end if;
    -- one whose email keeps failing goes behind the others
    update pb.greeting_send set tries = tries + 1 where run_id = w.run_id and email = w.email;
    v_out := v_out || jsonb_build_object('run_id', w.run_id, 'email', w.email, 'name', w.name,
      'holiday', w.holiday, 'greeting', w.greeting, 'message', w.message, 'solemn', w.is_solemn, 'points', w.points, 'offer', '{}'::jsonb);
  end loop;
  return v_out;
end $$;

-- the email goes in the outbox and the person is marked in one step, so nobody gets two. False: already greeted, too late, or no room today.
create function app.greeting_queue(p_run uuid, p_email text, p_subject text, p_html text, p_text text, p_unsubscribe text, p_now timestamptz default now()) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (p_now at time zone 'America/Toronto')::date; v_status text;
begin
  perform 1 from pb.greeting_send s join pb.greeting_run r on r.id = s.run_id where s.run_id = p_run and s.email = p_email::citext and s.status = 'waiting' and r.on_date = v_day for update of s;
  if not found or app._greeting_off() is not null or app._greeting_room(v_day) < 1 or not app._usage_allow('campaign') then return false; end if;
  v_status := app.email_queue(jsonb_build_object('to', p_email, 'code', 'holiday_greeting', 'subject', p_subject, 'html', p_html, 'text', p_text, 'category', 'marketing',
    'unsubscribe_url', p_unsubscribe, 'dedupe', 'greeting:' || p_run || ':' || lower(p_email))) ->> 'status';
  update pb.greeting_send set status = case when v_status = 'suppressed' then 'skipped' else 'queued' end, reason = case when v_status = 'suppressed' then 'unsubscribed or not to be emailed' end, at = p_now
   where run_id = p_run and email = p_email::citext;
  return v_status = 'queued';
end $$;

-- ================================================================ 5. the list (Admin and the growth desk) and the Admin's save
-- No promo codes here, so the discount figures of the shared list are zero.
create function app._greetings(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._growth_need();
  return jsonb_build_object('off', app._greeting_off(),
    'waiting', (select a.payload -> 'value' from pb.card_approval a where a.kind = 'setting' and a.decided_at is null and a.payload ->> 'key' = 'greeting_points' limit 1),
    'settings', jsonb_build_object('enabled', app._setting_on('greeting_on'), 'points', app._setting_num('greeting_points', 0), 'discount_bps', 0, 'max_discount_cents', 0, 'valid_days', 0),
    'rows', (select jsonb_agg(jsonb_build_object('code', h.code, 'name', h.name, 'greeting', h.greeting, 'message', h.message, 'solemn', h.is_solemn, 'enabled', h.enabled,
                      'next_on', n.d, 'last', (select jsonb_build_object('on', r.on_date, 'people', count(w.*), 'queued', count(w.*) filter (where w.status = 'queued'))
                                                 from pb.greeting_run r left join pb.greeting_send w on w.run_id = r.id where r.code = h.code group by r.id order by r.on_date desc limit 1))
                    order by n.d nulls last, h.sort)
               from pb.greeting_holiday h left join lateral (select min(d.on_date) as d from pb.greeting_date d where d.code = h.code and d.on_date >= app._today()) n on true));
end $$;

create function app._greeting_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_code text := p ->> 'code';
  v_next date; v_new date := nullif(p ->> 'next_on', '')::date; r jsonb;
begin
  if v_code is null then
    if (p ->> 'enabled')::boolean and btrim(app._setting_text('postal_address', '')) = '' then raise exception 'Enter the postal address in Settings, Brand first: every news email must show it.' using errcode = '22023'; end if;
    if p ? 'enabled' and (p ->> 'enabled')::boolean is distinct from app._setting_on('greeting_on') then
      perform app._setting_set(p_staff, jsonb_build_object('key', 'greeting_on', 'value', (p ->> 'enabled')::boolean));
    end if;
    if p ? 'points' and (p ->> 'points')::numeric is distinct from app._setting_num('greeting_points', 0) then
      r := app._setting_set(p_staff, jsonb_build_object('key', 'greeting_points', 'value', (p ->> 'points')::numeric));
      return r || jsonb_build_object('say', 'Saved. The points wait for a second Admin.');
    end if;
    return jsonb_build_object('ok', true, 'say', 'Saved.');
  end if;
  if not exists (select 1 from pb.greeting_holiday where code = v_code) then raise exception 'Holiday not found.' using errcode = 'P0002'; end if;
  if not app._copy_ok(concat_ws(' ', p ->> 'greeting', p ->> 'message')) then raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023'; end if;
  if not app._plain(concat_ws(' ', p ->> 'greeting', p ->> 'message')) then raise exception 'Use a comma or a full stop, not a long dash.' using errcode = '22023'; end if;
  select min(on_date) into v_next from pb.greeting_date where code = v_code and on_date >= app._today();
  if v_new is not null and v_new is distinct from v_next then
    if v_next is null or abs(v_new - v_next) > 7 or v_new < app._today() then raise exception 'Move the day by 7 days at most, not into the past.' using errcode = '22023'; end if;
    update pb.greeting_date set on_date = v_new where code = v_code and on_date = v_next;
  end if;
  update pb.greeting_holiday set enabled = coalesce((p ->> 'enabled')::boolean, enabled), greeting = coalesce(nullif(btrim(p ->> 'greeting'), ''), greeting),
    message = coalesce(nullif(btrim(p ->> 'message'), ''), message) where code = v_code;
  return jsonb_build_object('ok', true, 'say', 'Saved.');
end $$;
insert into app.door_entry (call, name, fn) values ('admin_do', 'greeting_save', '_greeting_save'), ('staff_read', 'growth_greetings', '_greetings');
insert into app.role_door (role, call, name) values ('growth', 'staff_read', 'growth_greetings');

-- an erased account leaves no greeting behind
select pg_temp.patch_fn('app.deletion_erase(uuid)', $o$  delete from pb.campaign_send where email = c.email;$o$, $n$  delete from pb.campaign_send where email = c.email;
  delete from pb.greeting_send where email = c.email;$n$);

revoke all on function app._greeting_may(citext), app._greeting_people(citext), app._greeting_points(citext, int, text, text), app._greeting_gift(citext, int, text, text), app._greeting_off(), app._greeting_room(date),
  app._greetings(uuid, jsonb), app._greeting_save(uuid, jsonb), app.greeting_open(timestamptz), app.greeting_next(int, timestamptz), app.greeting_queue(uuid, text, text, text, text, text, timestamptz)
  from public, anon, authenticated, service_role;
grant execute on function app.greeting_open(timestamptz), app.greeting_next(int, timestamptz), app.greeting_queue(uuid, text, text, text, text, text, timestamptz) to service_role;

update app.schema_marker set version = 108, applied_at = now();
