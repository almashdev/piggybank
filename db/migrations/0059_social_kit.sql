-- 0059 Social plan from the shared kit (REQ-008, REQ-078: built once). The monthly calendar now uses the kit's plan:
-- each channel's posts for next month, written on the 20th, that staff edit, write again, approve or set aside.
-- PiggyBank keeps every feature of 0033 and 0035: the pillar mix tuned by last month's results, the cadence (X and
-- Threads daily, Instagram, Facebook, TikTok and the Telegram channel four times a week), the posting time per channel,
-- the ideas, the linter with its disclaimers, the approval of each exact text with a second approval, the publishers,
-- paid requests, results and the inbox. A plan post that is approved becomes a post in the approval queue
-- (app.social_plan_post.variant_id), so nothing is published without the approval of its exact text, as before.
-- Every calendar post of 0033 is copied with its id and state; the migration stops if one is missing.
-- The kit's tables and functions are reached only through the door: every grant to service_role is revoked.
-- Next release drops app._social_generate(date, uuid). docs/changes/0059_social_kit.md.

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ------------------------------------------------------------------------------------------------ the kit's plan
-- From the shared kit, sql/social-plan.sql.tmpl (kit 0.43.0), unchanged below this line up to the PiggyBank part. Five
-- hooks are replaced after it: app.social_config(), app.social_compose(seed, channel, month), app.social_actor(),
-- app.social_who(staff) and app.social_after(event, p). Its rules: app.social_generate(p), app.social_plan(p) and
-- app.social_decide(p) (save, regenerate, approve, reject, posted, approve_all). A trigger holds that nothing is marked
-- posted that was not approved first.


create table app.social_topic (
  id       bigint generated always as identity primary key,
  pillar   text not null check (length(pillar) between 3 and 80),
  format   text not null default 'photo' check (format in ('photo', 'carousel', 'video')),
  caption  text not null check (length(caption) between 10 and 2000),
  path     text check (path ~ '^(/[A-Za-z0-9/_?=&.-]*|https://[^ ]+)$' and length(path) <= 300),
  sort     integer not null default 0,
  active   boolean not null default true
);

create table app.social_plan_post (
  id          uuid primary key default gen_random_uuid(),
  month       date not null check (extract(day from month) = 1),
  channel     text not null check (channel ~ '^[a-z]{1,20}$'),
  day         date not null,
  post_time   time not null default '18:00',
  seed        integer not null default 0,
  pillar      text not null check (length(pillar) between 3 and 80),
  format      text not null check (format in ('photo', 'carousel', 'video')),
  caption     text not null check (length(caption) between 10 and 2200),
  path        text check (path ~ '^(/[A-Za-z0-9/_?=&.-]*|https://[^ ]+)$' and length(path) <= 300),
  status      text not null default 'draft' check (status in ('draft', 'approved', 'rejected', 'posted')),
  decided_by  uuid,
  decided_at  timestamptz,
  posted_at   timestamptz,
  posted_url  text check (posted_url ~ '^https://' and length(posted_url) <= 300),
  created_at  timestamptz not null default now(),
  unique (month, channel, day),
  check (date_trunc('month', day)::date = month)
);
create index social_plan_post_status on app.social_plan_post (status, day);
alter table app.social_topic enable row level security;
alter table app.social_plan_post enable row level security;
revoke all on app.social_topic, app.social_plan_post from public, anon, authenticated;
revoke all on sequence app.social_topic_id_seq from public, anon, authenticated;

-- nothing is marked posted that was not approved first, whoever writes the row
create function app.social_plan_guard() returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if new.status = 'posted' and old.status is distinct from 'posted' and old.status is distinct from 'approved' then
    raise exception 'Approve this post before it is marked as posted.' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger social_plan_guard before update on app.social_plan_post for each row execute function app.social_plan_guard();

-- ------------------------------------------------------------------ hooks (the brand replaces these, same signatures)
create function app.social_config() returns jsonb language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('on', true, 'channels', jsonb_build_array('instagram', 'facebook'), 'per_channel', 12, 'plan_day', 20,
    'post_time', '18:00', 'hashtags', '', 'hashtag_channels', jsonb_build_array('instagram', 'tiktok'), 'video_channels', jsonb_build_array('tiktok'),
    'role', 'admin', 'path', '/staff/social') $$;

create function app.social_actor() returns uuid language sql stable set search_path = pg_catalog, pg_temp as $$ select null::uuid $$;
create function app.social_who(p_staff uuid) returns text language sql stable set search_path = pg_catalog, pg_temp as $$ select null::text $$;

-- one post's words from a seed: the default rotates over the brand's topics; {month} and {year} name the plan month
create function app.social_compose(p_seed integer, p_channel text, p_month date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_n integer; t record;
begin
  select count(*) into v_n from app.social_topic where active;
  if v_n = 0 then raise exception 'Add a social topic first.' using errcode = 'P0001'; end if;
  select * into t from app.social_topic where active order by sort, id offset (abs(p_seed) + extract(month from p_month)::integer) % v_n limit 1;
  return jsonb_build_object('pillar', t.pillar, 'format', t.format, 'path', t.path,
    'caption', replace(replace(t.caption, '{month}', to_char(p_month, 'FMMonth')), '{year}', to_char(p_month, 'YYYY')));
end $$;

create function app.social_after(p_event text, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_month date := (p ->> 'month')::date;
begin
  if p_event = 'ready' and not exists (select 1 from app.todo t where t.source = 'social:' || v_month and t.done_at is null) then
    insert into app.todo (title, due, priority, source)
    values ('Approve the social plan for ' || to_char(v_month, 'FMMonth YYYY') || ' (' || (p ->> 'count') || ' posts)', v_month - 3, 2, 'social:' || v_month);
  elsif p_event = 'cleared' then
    update app.todo set done_at = now() where source = 'social:' || v_month and done_at is null;
  end if;
  return '{}'::jsonb;
end $$;

-- ------------------------------------------------------------------ rules (the brand never replaces these)
-- the channel's rules on a composed post: video channels post video, hashtag channels end with the hashtags
create function app.social_dress(x jsonb, p_channel text, c jsonb) returns jsonb language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare v_tags text := btrim(coalesce(c ->> 'hashtags', '')); v_cap text := btrim(x ->> 'caption');
begin
  if coalesce(c -> 'hashtag_channels', '[]'::jsonb) ? p_channel and v_tags <> '' and position(v_tags in v_cap) = 0 then v_cap := v_cap || E'\n\n' || left(v_tags, 300); end if;
  return jsonb_build_object('pillar', left(x ->> 'pillar', 80), 'path', nullif(x ->> 'path', ''), 'caption', left(v_cap, 2200),
    'format', case when coalesce(c -> 'video_channels', '[]'::jsonb) ? p_channel then 'video' else coalesce(x ->> 'format', 'photo') end);
end $$;

-- Writes one month's drafts for every channel that has none, spread evenly over the month. Without p.month it writes
-- next month, and only on or after the plan day.
create function app.social_generate(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare c jsonb := app.social_config(); v_today date := (now() at time zone 'America/Toronto')::date; v_month date;
  v_n integer := least(greatest(coalesce((c ->> 'per_channel')::integer, 12), 1), 31); v_days integer; v_time time; ch text; i integer; v_made integer := 0; x jsonb;
begin
  begin v_month := date_trunc('month', nullif(p ->> 'month', '')::date)::date;
  exception when others then raise exception 'Choose a month.' using errcode = 'P0001'; end;
  if v_month is null then
    if extract(day from v_today) < least(greatest(coalesce((c ->> 'plan_day')::integer, 20), 1), 28) then return jsonb_build_object('created', 0); end if;
    v_month := (date_trunc('month', v_today) + interval '1 month')::date;
  end if;
  if not coalesce((c ->> 'on')::boolean, true) then return jsonb_build_object('created', 0, 'month', v_month); end if;
  begin v_time := coalesce(c ->> 'post_time', '18:00')::time; exception when others then v_time := '18:00'; end;
  v_days := extract(day from (v_month + interval '1 month - 1 day'))::integer;
  for ch in select distinct btrim(lower(e)) from jsonb_array_elements_text(coalesce(c -> 'channels', '[]'::jsonb)) e where btrim(lower(e)) ~ '^[a-z]{1,20}$' loop
    continue when exists (select 1 from app.social_plan_post s where s.month = v_month and s.channel = ch);
    for i in 0 .. v_n - 1 loop
      x := app.social_dress(app.social_compose(i, ch, v_month), ch, c);
      insert into app.social_plan_post (month, channel, day, post_time, seed, pillar, format, caption, path)
      values (v_month, ch, v_month + least((i * v_days) / v_n, v_days - 1), v_time, i, x ->> 'pillar', x ->> 'format', x ->> 'caption', x ->> 'path')
      on conflict do nothing;
      if found then v_made := v_made + 1; end if;
    end loop;
  end loop;
  if v_made > 0 then
    return jsonb_build_object('created', v_made, 'month', v_month) || coalesce(app.social_after('ready', jsonb_build_object('month', v_month, 'count', v_made)), '{}'::jsonb);
  end if;
  return jsonb_build_object('created', 0, 'month', v_month);
end $$;

create function app.social_plan_job() returns jsonb language sql security definer set search_path = pg_catalog, pg_temp as $$ select app.social_generate('{}'::jsonb) $$;

-- the staff page: one month (asked, else the first with drafts, else the latest), its counts and format mix, its posts
create function app.social_plan(p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare v_month date; v_now date := date_trunc('month', now() at time zone 'America/Toronto')::date;
begin
  begin v_month := date_trunc('month', nullif(p ->> 'month', '')::date)::date; exception when others then v_month := null; end;
  v_month := coalesce(v_month, (select min(s.month) from app.social_plan_post s where s.month >= v_now and s.status = 'draft'),
    (select max(s.month) from app.social_plan_post s), v_now);
  return jsonb_build_object('month', v_month,
    'months', (select coalesce(jsonb_agg(m order by m desc), '[]'::jsonb) from (select distinct s.month m from app.social_plan_post s) z),
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select s.status, count(*) n from app.social_plan_post s where s.month = v_month group by 1) z),
    'formats', (select coalesce(jsonb_object_agg(format, n), '{}'::jsonb) from (select s.format, count(*) n from app.social_plan_post s where s.month = v_month group by 1) z),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'channel', s.channel, 'day', s.day, 'time', to_char(s.post_time, 'HH24:MI'), 'pillar', s.pillar,
        'theme', s.pillar, 'format', s.format, 'caption', s.caption, 'path', s.path, 'status', s.status, 'by', app.social_who(s.decided_by), 'decided_at', s.decided_at,
        'posted_at', s.posted_at, 'posted_url', s.posted_url) order by s.day, s.channel), '[]'::jsonb) from app.social_plan_post s where s.month = v_month));
end $$;

create function app.social_decide(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare s app.social_plan_post; v_do text := coalesce(p ->> 'do', ''); x jsonb; v_seed integer; v_url text := nullif(btrim(coalesce(p ->> 'url', '')), ''); c jsonb;
begin
  begin select * into s from app.social_plan_post where id = (p ->> 'id')::uuid for update; exception when invalid_text_representation then s := null; end;
  if s.id is null then raise exception 'That post was not found.' using errcode = 'P0001'; end if;
  if v_do = 'save' then
    if s.status = 'posted' then raise exception 'This post is already out.' using errcode = 'P0001'; end if;
    if length(btrim(coalesce(p ->> 'caption', ''))) < 10 then raise exception 'Write the caption (at least a sentence).' using errcode = 'P0001'; end if;
    update app.social_plan_post set caption = left(btrim(p ->> 'caption'), 2200), status = 'draft', decided_by = null, decided_at = null where id = s.id;
  elsif v_do = 'regenerate' then
    if s.status not in ('draft', 'rejected') then raise exception 'Only a draft or a post set aside can be written again.' using errcode = 'P0001'; end if;
    c := app.social_config();
    -- the next seed whose words differ, so writing again always changes the post and keeps its day and channel
    for i in 1 .. 50 loop
      v_seed := s.seed + i;
      x := app.social_dress(app.social_compose(v_seed, s.channel, s.month), s.channel, c);
      exit when x ->> 'caption' is distinct from s.caption;
    end loop;
    update app.social_plan_post set seed = v_seed, pillar = x ->> 'pillar', format = x ->> 'format', caption = x ->> 'caption', path = x ->> 'path',
      status = 'draft', decided_by = null, decided_at = null where id = s.id;
  elsif v_do in ('approve', 'reject') then
    if s.status = 'posted' then raise exception 'This post is already out.' using errcode = 'P0001'; end if;
    update app.social_plan_post set status = case v_do when 'approve' then 'approved' else 'rejected' end, decided_by = app.social_actor(), decided_at = now() where id = s.id;
  elsif v_do = 'posted' then
    if s.status = 'posted' then raise exception 'This post is already marked as posted.' using errcode = 'P0001'; end if;
    if v_url is not null and (v_url !~ '^https://' or length(v_url) > 300) then raise exception 'Paste the full post address, starting with https://.' using errcode = 'P0001'; end if;
    update app.social_plan_post set status = 'posted', posted_at = now(), posted_url = v_url where id = s.id;
  elsif v_do = 'approve_all' then
    update app.social_plan_post set status = 'approved', decided_by = app.social_actor(), decided_at = now() where month = s.month and status = 'draft';
  else raise exception 'That action is not available.' using errcode = 'P0001';
  end if;
  perform app.social_after('decided', jsonb_build_object('id', s.id, 'do', v_do, 'month', s.month, 'channel', s.channel, 'day', s.day));
  if not exists (select 1 from app.social_plan_post x2 where x2.month = s.month and x2.status = 'draft') then
    perform app.social_after('cleared', jsonb_build_object('month', s.month));
  end if;
  return jsonb_build_object('id', s.id, 'do', v_do);
end $$;

-- the drafts as items of an approvals feed (not used here: revoked below with the rest)
create function app.social_approvals() returns jsonb language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(x order by x ->> 'raised_at' desc), '[]'::jsonb) from (
    select jsonb_build_object('id', 'social_post:' || s.id, 'kind', 'social_post', 'title', initcap(s.channel) || ' post for ' || to_char(s.day, 'FMMon FMDD'),
             'detail', left(s.caption, 280), 'amount_cents', null, 'currency', null, 'money', false, 'decide', 'hub',
             'role', coalesce(app.social_config() ->> 'role', 'admin'), 'requested_by', 'Social plan',
             'url', coalesce(app.social_config() ->> 'path', '/staff/social') || '?month=' || s.month,
             'raised_at', s.created_at, 'due_at', (s.day + s.post_time) at time zone 'America/Toronto') x
      from app.social_plan_post s where s.status = 'draft' order by s.day limit 100) q $$;

revoke all on function app.social_plan_guard(), app.social_config(), app.social_actor(), app.social_who(uuid), app.social_compose(integer, text, date),
  app.social_after(text, jsonb), app.social_dress(jsonb, text, jsonb), app.social_generate(jsonb), app.social_plan_job(), app.social_plan(jsonb),
  app.social_decide(jsonb), app.social_approvals() from public, anon, authenticated;
grant select, insert, update on app.social_topic, app.social_plan_post to service_role;
grant usage on sequence app.social_topic_id_seq to service_role;
grant execute on function app.social_config(), app.social_actor(), app.social_who(uuid), app.social_compose(integer, text, date), app.social_after(text, jsonb), app.social_dress(jsonb, text, jsonb),
  app.social_generate(jsonb), app.social_plan_job(), app.social_plan(jsonb), app.social_decide(jsonb), app.social_approvals() to service_role;

-- ------------------------------------------------------------------------------------------------ the PiggyBank part
-- An approved plan post is linked to its post in the approval queue.
alter table app.social_plan_post add column variant_id uuid unique references pb.social_variant on delete set null;

-- The plan's channel names have no underscore: the Telegram channel is 'telegram' in the plan.
create function app._social_pb_channel(p_channel text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_channel = 'telegram' then 'telegram_channel' else p_channel end $$;

-- The cadence: X and Threads every day of the month, the other four channels four days a week. The plan of a month is
-- written in two passes (pb.social_group 'daily', then 'weekly'), each with its own count per channel.
create function app._social_count(p_channel text, p_month date) returns integer language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when p_channel in ('x', 'threads') then extract(day from (p_month + interval '1 month - 1 day'))::integer
              else round(extract(day from (p_month + interval '1 month - 1 day')) * 4 / 7.0)::integer end $$;

create or replace function app.social_config() returns jsonb language sql stable set search_path = pg_catalog, pg_temp as $$
  with g as (select coalesce(current_setting('pb.social_group', true), '') grp,
                    coalesce(nullif(current_setting('pb.social_month', true), '')::date, (date_trunc('month', now() at time zone 'America/Toronto') + interval '1 month')::date) m)
  select jsonb_build_object('on', true,
    'channels', case g.grp when 'daily' then '["x", "threads"]'::jsonb when 'weekly' then '["instagram", "facebook", "tiktok", "telegram"]'::jsonb
                  else '["x", "threads", "instagram", "facebook", "tiktok", "telegram"]'::jsonb end,
    'per_channel', app._social_count(case g.grp when 'daily' then 'x' else 'instagram' end, g.m), 'plan_day', 20, 'post_time', '12:00',
    'hashtags', '', 'hashtag_channels', '[]'::jsonb, 'video_channels', '["instagram", "facebook", "tiktok"]'::jsonb, 'role', 'admin', 'path', '/admin/social?view=plan')
  from g $$;

create or replace function app.social_actor() returns uuid language sql stable set search_path = pg_catalog, pg_temp as $$
  select nullif(current_setting('pb.social_actor', true), '')::uuid $$;
create or replace function app.social_who(p_staff uuid) returns text language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select name from pb.staff where id = p_staff $$;

-- One post's words: the month's pillars in proportion to the mix (largest remainder, as 0033 spread them), the seed's
-- pillar, then an idea of that pillar in the channel's format. The seed picks the same idea on the channels of one pass
-- (X and Threads, or Instagram, Facebook and TikTok), so they share one post in the approval queue.
create or replace function app.social_compose(p_seed integer, p_channel text, p_month date) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_n integer := app._social_count(p_channel, p_month); m jsonb := app._social_mix(p_month) -> 'mix'; v_pillars text[] := '{}'; v_rem jsonb := '{}'; k record; c text;
  v_pillar text; i pb.social_idea;
  v_fmts text[] := case when p_channel in ('instagram', 'facebook', 'tiktok') then array['video'] when p_channel = 'telegram' then array['telegram'] else array['text', 'image'] end;
begin
  for k in select key, coalesce((m ->> key)::numeric, share) share from pb.social_pillar order by sort loop
    v_pillars := v_pillars || array_fill(k.key, array[floor(k.share * v_n / 100)::int]);
    v_rem := v_rem || jsonb_build_object(k.key, k.share * v_n / 100 - floor(k.share * v_n / 100));
  end loop;
  while cardinality(v_pillars) < v_n loop
    select key into c from jsonb_each_text(v_rem) order by value::numeric desc, key limit 1;
    exit when c is null;
    v_pillars := v_pillars || c; v_rem := v_rem || jsonb_build_object(c, -1);
  end loop;
  select array_agg(x order by (abs(hashtext(x || o::text)) % 1000), o) into v_pillars from unnest(v_pillars) with ordinality u(x, o);
  v_pillar := v_pillars[(abs(p_seed) % greatest(cardinality(v_pillars), 1)) + 1];
  select * into i from pb.social_idea where active and pillar = v_pillar and format = any (v_fmts) order by (abs(hashtext(id::text || p_month::text || p_seed::text)) % 1000), id limit 1;
  if i.id is null then select * into i from pb.social_idea where active and pillar = v_pillar order by (abs(hashtext(id::text || p_month::text || p_seed::text)) % 1000), id limit 1; end if;
  if i.id is null then select * into i from pb.social_idea where active order by (abs(hashtext(id::text || p_month::text || p_seed::text)) % 1000), id limit 1; end if;
  if i.id is null then raise exception 'Add a social idea first.' using errcode = 'P0001'; end if;
  return jsonb_build_object('pillar', (select name from pb.social_pillar where key = i.pillar), 'format', case when i.format = 'video' then 'video' else 'photo' end, 'path', null,
    'caption', case when p_channel = 'x' and length(i.caption) > 200 then left(i.caption, 197) || '...' else i.caption end);
end $$;

-- An approved plan post becomes a post in the approval queue (status review): the linter, the disclaimers and the
-- approval of the exact text (and a second approval where needed) still come before it is published. The channels of
-- one idea on one day share one post, so its file is added once.
create function app._social_plan_bridge(p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s app.social_plan_post; ch text; i pb.social_idea; v_cal uuid; v_post uuid; v_fmt text; v_at timestamptz; v_var uuid; v_tz text := app._setting_text('social_tz', 'America/Toronto');
begin
  select * into s from app.social_plan_post where id = p_id;
  if s.id is null or s.status <> 'approved' then return; end if;
  if s.variant_id is not null then
    if exists (select 1 from pb.social_variant where id = s.variant_id and status = 'missed') then
      raise exception 'This slot has passed. Write a new post for another time.' using errcode = 'P0001'; end if;
    update pb.social_variant set status = 'review' where id = s.variant_id and status in ('draft', 'changes');
    return;
  end if;
  ch := app._social_pb_channel(s.channel);
  select * into i from pb.social_idea where s.caption in (caption, left(caption, 197) || '...') order by id limit 1;
  v_fmt := case when ch = 'telegram_channel' then 'telegram' when s.format = 'video' then 'video' when i.format in ('text', 'image') then i.format else 'text' end;
  v_at := (s.day + s.post_time) at time zone v_tz;
  insert into pb.social_calendar (month, generated_by) values (s.month, app.social_actor()) on conflict (month) do nothing;
  select id into v_cal from pb.social_calendar where month = s.month;
  select p.id into v_post from pb.social_post p where p.calendar_id = v_cal and p.format = v_fmt and p.title = coalesce(i.title, left(s.caption, 60))
     and (p.scheduled_at at time zone v_tz)::date = s.day and not exists (select 1 from pb.social_variant v where v.post_id = p.id and v.channel_id = ch) order by p.created_at limit 1;
  if v_post is null then
    insert into pb.social_post (calendar_id, pillar, format, title, media_brief, link, scheduled_at, created_by)
    values (v_cal, coalesce((select key from pb.social_pillar where name = s.pillar or key = s.pillar limit 1), 'product'), v_fmt, coalesce(i.title, left(s.caption, 60)), i.media_brief,
            case when s.path ~ '^https://piggybank\.cards(/[a-z0-9/_-]*)?$' then s.path when s.path ~ '^/[a-z0-9/_-]*$' then 'https://piggybank.cards' || s.path end, v_at, app.social_actor())
    returning id into v_post;
  end if;
  insert into pb.social_variant (post_id, channel_id, caption, hashtags, scheduled_at, status)
  values (v_post, ch, s.caption, case when ch = 'x' then array['PiggyBank', 'crypto'] when ch in ('instagram', 'facebook', 'tiktok') then array['PiggyBank', 'cryptocard', 'oink'] else '{}' end, v_at, 'review')
  returning id into v_var;
  update app.social_plan_post set variant_id = v_var where id = s.id;
end $$;

-- The brand's part of each plan event: posting times per channel and the calendar's reasons when a plan is written;
-- the approval queue kept in step with each decision; the To do closed when no draft is left.
create or replace function app.social_after(p_event text, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_month date := (p ->> 'month')::date; s app.social_plan_post; v pb.social_variant; m jsonb; v_do text := p ->> 'do';
begin
  if p_event = 'ready' then
    update app.social_plan_post set post_time = coalesce(nullif(app._setting('social_times') ->> app._social_pb_channel(channel), '')::time, post_time) where month = v_month and created_at = now() and status = 'draft';
    m := app._social_mix(v_month);
    insert into pb.social_calendar (month, rationale, mix, generated_by) values (v_month, m ->> 'why', m -> 'mix', app.social_actor()) on conflict (month) do nothing;
  elsif p_event = 'decided' then
    select * into s from app.social_plan_post where id = (p ->> 'id')::uuid;
    if s.variant_id is not null then select * into v from pb.social_variant where id = s.variant_id; end if;
    if v_do = 'approve' then
      perform app._social_plan_bridge(s.id);
    elsif v_do = 'approve_all' then
      perform app._social_plan_bridge(x.id) from app.social_plan_post x where x.month = s.month and x.status = 'approved' and x.decided_at = now();
    elsif v_do in ('save', 'regenerate', 'reject') and v.id is not null then
      if v.status in ('publishing', 'published') then raise exception 'This post is going out now. Look again in a minute.' using errcode = 'P0001'; end if;
      if v_do <> 'reject' then update pb.social_variant set caption = s.caption where id = v.id and caption <> s.caption; end if;
      update pb.social_variant set status = case when v_do = 'reject' then 'changes' else 'draft' end where id = v.id and status not in ('missed');
    elsif v_do = 'posted' and v.id is not null and v.status <> 'published' then
      if v.status not in ('manual_task', 'failed') then raise exception 'This post goes out by itself once its text is approved in the approval queue.' using errcode = 'P0001'; end if;
      perform app._adm_social_manual_done(app.social_actor(), jsonb_build_object('id', v.id, 'url', s.posted_url));
    end if;
    perform app._bump('social');
  elsif p_event = 'cleared' then
    update pb.todo set done_at = now() where dedupe = 'socialcal:' || v_month and done_at is null;
  end if;
  return '{}'::jsonb;
end $$;

-- The queue moves the plan: a text approved there approves the plan post (with the approver's name), sent back makes
-- it a draft again, published marks it posted with its link, and a slot that passed without an approval sets it aside.
-- A caption edited in the queue becomes the plan's caption, so the plan never writes an older text back.
create function app._social_plan_sync() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.caption is distinct from old.caption and length(btrim(new.caption)) >= 10 then
    update app.social_plan_post set caption = left(btrim(new.caption), 2200) where variant_id = new.id and status <> 'posted' and caption <> left(btrim(new.caption), 2200);
  end if;
  if new.status is not distinct from old.status then return null; end if;
  if new.status in ('approved', 'scheduled', 'manual_task', 'published') then
    update app.social_plan_post set status = 'approved', decided_at = now(),
           decided_by = (select a.approver_id from pb.social_approval a where a.variant_id = new.id and a.decision = 'approve' order by a.decided_at desc limit 1)
     where variant_id = new.id and status in ('draft', 'rejected');
  end if;
  if new.status = 'published' then
    update app.social_plan_post set status = 'posted', posted_at = coalesce(new.published_at, now()), posted_url = new.url where variant_id = new.id and status = 'approved';
  elsif new.status = 'changes' then
    update app.social_plan_post set status = 'draft', decided_by = null, decided_at = null where variant_id = new.id and status = 'approved';
  elsif new.status = 'missed' then
    update app.social_plan_post set status = 'rejected' where variant_id = new.id and status in ('draft', 'approved');
  end if;
  return null;
end $$;
create trigger social_plan_sync after update of status, caption on pb.social_variant for each row
  when (new.status is distinct from old.status or new.caption is distinct from old.caption) execute function app._social_plan_sync();

-- Writes one month's plan in its two passes, then tells the approvers. Old name kept for the door and the tick.
create function app._social_plan_make(p_month date, p_staff uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a jsonb; b jsonb; v_n integer; v_cal uuid; v_why text;
begin
  if p_month is null or p_month <> date_trunc('month', p_month)::date then raise exception 'A calendar starts on the first of a month.' using errcode = '22023'; end if;
  if exists (select 1 from app.social_plan_post where month = p_month) then raise exception 'That month already has a calendar.' using errcode = '22023'; end if;
  perform set_config('pb.social_actor', coalesce(p_staff::text, ''), true), set_config('pb.social_month', p_month::text, true);
  begin
    perform set_config('pb.social_group', 'daily', true);
    a := app.social_generate(jsonb_build_object('month', p_month));
    perform set_config('pb.social_group', 'weekly', true);
    b := app.social_generate(jsonb_build_object('month', p_month));
  exception when sqlstate 'P0001' then raise exception '%', sqlerrm using errcode = '22023';
  end;
  perform set_config('pb.social_group', '', true), set_config('pb.social_month', '', true);
  v_n := coalesce((a ->> 'created')::int, 0) + coalesce((b ->> 'created')::int, 0);
  select id, rationale into v_cal, v_why from pb.social_calendar where month = p_month;
  perform app._staff_alert('Social calendar for ' || to_char(p_month, 'FMMonth YYYY') || ' is ready for review', v_n || ' posts across channels. ' || left(coalesce(v_why, ''), 200), '/admin/social?view=plan&month=' || p_month, 'socialcal:' || p_month, 'social');
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'calendar', v_cal, 'month', p_month, 'created', v_n, 'variants', v_n, 'why', v_why);
end $$;
create or replace function app._adm_social_generate(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._social_staff(p_staff);
  return app._social_plan_make(coalesce(nullif(p ->> 'month', '')::date, (date_trunc('month', now() at time zone 'America/Toronto') + interval '1 month')::date), p_staff);
end $$;
select pg_temp.patch_fn('app.social_tick()'::regprocedure, $a$not exists (select 1 from pb.social_calendar where month = v_next) then
    return app._social_generate(v_next, null);$a$, $a$not exists (select 1 from app.social_plan_post where month = v_next) then
    return app._social_plan_make(v_next, null);$a$);

-- The door: every staff member reads the plan and edits or writes a post again; approving, setting aside, marking posted
-- and approving all are for Admins and social approvers. A kit refusal reaches the page in plain words.
-- Each row also says whether it is posted by hand (a manual task or a failed post): only those are marked posted here.
create function app._adm_social_plan(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select q.r || jsonb_build_object('rows', (select coalesce(jsonb_agg(t.x || jsonb_build_object('by_hand', exists (select 1 from app.social_plan_post s join pb.social_variant v on v.id = s.variant_id
      where s.id = (t.x ->> 'id')::uuid and v.status in ('manual_task', 'failed'))) order by t.n), '[]'::jsonb) from jsonb_array_elements(q.r -> 'rows') with ordinality t(x, n)))
  from (select app.social_plan(p) r) q $$;
create function app._adm_social_plan_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'do', '') not in ('save', 'regenerate') then perform app._social_staff(p_staff); end if;
  perform set_config('pb.social_actor', p_staff::text, true);
  begin
    return app.social_decide(p);
  exception when sqlstate 'P0001' then raise exception '%', sqlerrm using errcode = '22023';
  end;
end $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'social_plan', '_adm_social_plan'), ('staff_do', 'social_plan_decide', '_adm_social_plan_decide');

-- ------------------------------------------------------------------------------------------------ the copy
-- Every post of a 0033 calendar, with its id, its day and time in the audience's time zone, and its state: a draft or a
-- post sent back is a draft; missed is set aside; published is posted with its link; every other state is approved.
insert into app.social_plan_post (id, month, channel, day, post_time, seed, pillar, format, caption, path, status, decided_by, decided_at, posted_at, posted_url, created_at, variant_id)
select v.id, date_trunc('month', t.l)::date, case when v.channel_id = 'telegram_channel' then 'telegram' else v.channel_id end, t.l::date, t.l::time,
       (row_number() over (partition by date_trunc('month', t.l), v.channel_id order by t.l, v.id) - 1)::int,
       coalesce((select k.name from pb.social_pillar k where k.key = p.pillar), p.pillar), case when p.format = 'video' then 'video' else 'photo' end,
       left(case when length(btrim(v.caption)) >= 10 then btrim(v.caption) when length(btrim(v.final_text)) >= 10 then btrim(v.final_text) else p.title || ': ' || btrim(v.caption) end, 2200), p.link, t.st,
       case when t.st <> 'draft' then a.approver_id end, case when t.st <> 'draft' then coalesce(a.decided_at, v.updated_at) end,
       case when t.st = 'posted' then coalesce(v.published_at, v.updated_at) end, case when t.st = 'posted' then v.url end, p.created_at, v.id
  from pb.social_variant v join pb.social_post p on p.id = v.post_id
  cross join lateral (select v.scheduled_at at time zone app._setting_text('social_tz', 'America/Toronto') l,
                             case when v.status in ('draft', 'changes') then 'draft' when v.status = 'missed' then 'rejected' when v.status = 'published' then 'posted' else 'approved' end st) t
  left join lateral (select x.approver_id, x.decided_at from pb.social_approval x where x.variant_id = v.id order by x.decided_at desc limit 1) a on true
 where p.calendar_id is not null
on conflict do nothing;
do $$
declare n integer;
begin
  select count(*) into n from pb.social_variant v join pb.social_post p on p.id = v.post_id
   where p.calendar_id is not null and not exists (select 1 from app.social_plan_post s where s.variant_id = v.id
     and s.status = case when v.status in ('draft', 'changes') then 'draft' when v.status = 'missed' then 'rejected' when v.status = 'published' then 'posted' else 'approved' end);
  if n > 0 then raise exception '% calendar posts would be lost: not copied with their state.', n; end if;
end $$;

-- ------------------------------------------------------------------------------------------------ grants
-- Only the door reaches the plan: no table privilege and no direct call for the server role.
revoke all on app.social_topic, app.social_plan_post from service_role;
revoke all on sequence app.social_topic_id_seq from service_role;
revoke all on function app.social_plan_guard(), app.social_config(), app.social_actor(), app.social_who(uuid), app.social_compose(integer, text, date),
  app.social_after(text, jsonb), app.social_dress(jsonb, text, jsonb), app.social_generate(jsonb), app.social_plan_job(), app.social_plan(jsonb),
  app.social_decide(jsonb), app.social_approvals(), app._social_pb_channel(text), app._social_count(text, date), app._social_plan_bridge(uuid),
  app._social_plan_sync(), app._social_plan_make(date, uuid), app._adm_social_plan(uuid, jsonb), app._adm_social_plan_decide(uuid, jsonb) from public, service_role;

update app.schema_marker set version = 59, applied_at = now();
