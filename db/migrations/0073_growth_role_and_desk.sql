-- 0073 REQ-081: the growth role and its desk. A growth person sees only what the role may use (the door refuses the rest), and gets
-- this week's jobs, the backlinks and listings tracker, the weekly business profile check, the holiday campaigns, the AI answer log,
-- the community posting plan, the ChatGPT profile log, sign-ups by channel and the Search Console summary. Visitors get a country.
-- New code: no inventory row covers a growth desk.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---------------------------------------------------------------- the role
alter table pb.staff drop constraint staff_role_check;
alter table pb.staff add constraint staff_role_check check (role in ('super_admin', 'admin', 'support', 'growth'));
select pg_temp.patch_fn('app._staff_invite(uuid, jsonb)'::regprocedure, $o$not in ('admin', 'support') then raise exception 'Choose admin or support.'$o$, $n$not in ('admin', 'support', 'growth') then raise exception 'Choose admin, support or growth.'$n$);
select pg_temp.patch_fn('app._staff_set_role(uuid, jsonb)'::regprocedure, $o$not in ('admin', 'support') then raise exception 'Choose admin or support.'$o$, $n$not in ('admin', 'support', 'growth') then raise exception 'Choose admin, support or growth.'$n$);

-- A role listed here may call only the door entries listed for it. The other roles keep the staff, admin and super tiers.
create table app.role_door (
  role text not null, call text not null, name text not null,
  primary key (role, call, name)
);
select pg_temp.patch_fn('app.door(uuid, text, text, jsonb)'::regprocedure,
  $o$  perform app._act(s.staff_id, p_sid);$o$,
  $n$  if v_role = 'growth' and not exists (select 1 from app.role_door d where d.role = v_role and d.call = p_call and d.name = p_name) then raise exception 'This is not part of the growth role.' using errcode = '42501'; end if;
  perform app._act(s.staff_id, p_sid);$n$);

-- Alerts about people go to the people who answer them: a growth person gets only the ones that open a page of the role.
create function app._growth_url(p_url text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(p_url, '') ~ '^/staff/(growth|social|visitors)' $$;
select pg_temp.patch_fn('app._staff_alert(text, text, text, text, text)'::regprocedure, $o$(p_who = 'staff' or$o$, $n$(p_who = 'staff' and (st.role <> 'growth' or app._growth_url(p_url)) or$n$);
select pg_temp.patch_fn('app._push(uuid, text, text, text, text)'::regprocedure, $o$from pb.staff st where st.status = 'active'$o$, $n$from pb.staff st where st.status = 'active' and (st.role <> 'growth' or app._growth_url(p_url))$n$);
select pg_temp.patch_fn('app._staff_phone(text, text, boolean, text)'::regprocedure, $o$(not p_admin or st.role in ('admin', 'super_admin'))$o$, $n$(not p_admin or st.role in ('admin', 'super_admin')) and (st.role <> 'growth' or app._growth_url(p_url))$n$);

-- What a file may be and how large it is, is no secret: a writer who is no approver sees it too (audit B7). Skipped when another change already did it.
do $$
begin
  if position('perform app._social_staff(p_staff);' in pg_get_functiondef('app._adm_social_media_rules(uuid, jsonb)'::regprocedure)) > 0 then
    perform pg_temp.patch_fn('app._adm_social_media_rules(uuid, jsonb)'::regprocedure, 'perform app._social_staff(p_staff);', 'perform 1;');
  end if;
end $$;

create function app._growth_need() returns void language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(current_setting('app.staff_role', true), '') not in ('growth', 'admin', 'super_admin') then raise exception 'This is for the growth role and administrators.' using errcode = '42501'; end if;
end $$;
create function app._today() returns date language sql stable set search_path = pg_catalog, public, pg_temp as $$ select (now() at time zone 'America/Toronto')::date $$;
create function app._plain(p text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$ select coalesce(p, '') !~ '[\u2014\u2013]' $$;

-- ---------------------------------------------------------------- the desk's tables
create table pb.growth_routine (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'), title text not null check (length(title) between 3 and 140), url text check (url ~ '^/[^ ]*$'),
  sort int not null default 0, active boolean not null default true
);
create table pb.growth_job (
  id uuid primary key default gen_random_uuid(), week date not null check (extract(isodow from week) = 1), key text, title text not null check (length(title) between 3 and 200),
  url text check (url ~ '^/[^ ]*$'), note text check (length(note) <= 500), created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(),
  done_at timestamptz, done_by uuid references pb.staff (id) on delete set null
);
create unique index growth_job_once on pb.growth_job (week, key) where key is not null;
create index growth_job_open on pb.growth_job (week desc) where done_at is null;
create index growth_job_created_by on pb.growth_job (created_by);
create index growth_job_done_by on pb.growth_job (done_by);

create table pb.growth_link (
  id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(), created_by uuid references pb.staff (id) on delete set null,
  kind text not null default 'backlink' check (kind in ('backlink', 'listing', 'mention')), site text not null check (length(btrim(site)) between 2 and 120),
  address text check (address ~ '^https?://[^ ]+$' and length(address) <= 500), live_url text check (live_url ~ '^https?://[^ ]+$' and length(live_url) <= 500),
  status text not null default 'idea' check (status in ('idea', 'asked', 'live', 'lost', 'declined')), owner_id uuid references pb.staff (id) on delete set null,
  cost_cents bigint not null default 0 check (cost_cents between 0 and 100000000), currency text not null default 'CAD' check (currency ~ '^[A-Z]{3}$'), notes text check (length(notes) <= 1000),
  check_state text check (check_state in ('ok', 'no_link', 'gone', 'error', 'refused')), checked_at timestamptz, http_status int, check_note text check (length(check_note) <= 200), fails int not null default 0
);
create index growth_link_created on pb.growth_link (created_at desc);
create index growth_link_created_by on pb.growth_link (created_by);
create index growth_link_owner on pb.growth_link (owner_id);
create unique index growth_link_live_once on pb.growth_link (lower(live_url)) where live_url is not null;

-- one log for the business profile and the ChatGPT profile: what was looked at, what was found, what changed
create table pb.growth_profile_log (
  id uuid primary key default gen_random_uuid(), profile text not null check (profile in ('business', 'chatgpt')), on_day date not null default app._today(),
  result text not null check (result in ('ok', 'changed', 'problem')), checks jsonb not null default '{}', url text check (url ~ '^https?://[^ ]+$' and length(url) <= 500),
  note text check (length(note) <= 1000), by_staff uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now()
);
create index growth_profile_log_day on pb.growth_profile_log (profile, on_day desc);
create index growth_profile_log_by on pb.growth_profile_log (by_staff);

create table pb.growth_question (
  id uuid primary key default gen_random_uuid(), question text not null unique check (length(btrim(question)) between 8 and 200), active boolean not null default true, created_at timestamptz not null default now()
);
create table pb.growth_ai_answer (
  id uuid primary key default gen_random_uuid(), question_id uuid not null references pb.growth_question (id) on delete cascade,
  engine text not null check (engine in ('ChatGPT', 'Gemini', 'Claude', 'Perplexity', 'Copilot', 'Google AI answers', 'Other')), on_day date not null default app._today(),
  appears boolean not null, place int check (place between 1 and 50), cited_url text check (cited_url ~ '^https?://[^ ]+$' and length(cited_url) <= 500), note text check (length(note) <= 1000),
  by_staff uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now(), check (place is null or appears)
);
create unique index growth_ai_answer_once on pb.growth_ai_answer (question_id, engine, on_day);
create index growth_ai_answer_by on pb.growth_ai_answer (by_staff);

create table pb.growth_post (
  id uuid primary key default gen_random_uuid(), place text not null check (place in ('reddit', 'forum', 'group', 'other')), community text not null check (length(btrim(community)) between 2 and 120),
  title text not null check (length(btrim(title)) between 5 and 300), body text not null check (length(btrim(body)) between 20 and 8000), plan_on date, status text not null default 'waiting' check (status in ('waiting', 'approved', 'changes', 'posted', 'dropped')),
  rules_read boolean not null default false, decided_by uuid references pb.staff (id) on delete set null, decided_at timestamptz, decision_note text check (length(decision_note) <= 500),
  live_url text check (live_url ~ '^https?://[^ ]+$' and length(live_url) <= 500), posted_at timestamptz, created_by uuid references pb.staff (id) on delete set null, created_at timestamptz not null default now()
);
create index growth_post_created on pb.growth_post (created_at desc);
create index growth_post_created_by on pb.growth_post (created_by);
create index growth_post_decided_by on pb.growth_post (decided_by);

-- ---------------------------------------------------------------- channels: one short code each, /r/ref_x on the site and start=ref_tg in the bot
create table pb.growth_channel (
  code text primary key check (code ~ '^ref_[a-z0-9]{1,16}$'), name text not null check (length(btrim(name)) between 1 and 60), landing text not null default '/' check (landing ~ '^/([a-z0-9][^ ]*)?$'),
  utm_source text unique check (utm_source ~ '^[a-z0-9_]{1,40}$'), active boolean not null default true, created_at timestamptz not null default now()
);
create table pb.growth_click (channel text not null references pb.growth_channel (code) on delete cascade, day date not null, clicks int not null default 0, primary key (channel, day));
alter table pb.visitor add column channel text references pb.growth_channel (code) on delete set null, add column country text check (country ~ '^[A-Z]{2}$');
alter table pb.lead add column channel text references pb.growth_channel (code) on delete set null;
alter table pb.cardholder add column channel text references pb.growth_channel (code) on delete set null;
create index visitor_channel on pb.visitor (channel) where channel is not null;
create index visitor_country on pb.visitor (country, last_seen_at desc) where country is not null;
create index lead_channel on pb.lead (channel) where channel is not null;
create index cardholder_channel on pb.cardholder (channel) where channel is not null;

insert into pb.growth_channel (code, name, utm_source) values ('ref_x', 'X', 'x'), ('ref_tg', 'Telegram channel', 'telegram_channel'), ('ref_ig', 'Instagram', 'instagram'), ('ref_fb', 'Facebook', 'facebook'),
  ('ref_threads', 'Threads', 'threads'), ('ref_tiktok', 'TikTok', 'tiktok'), ('ref_reddit', 'Reddit', 'reddit'), ('ref_mail', 'Email campaigns', 'email'), ('ref_list', 'Listings and directories', 'listing');
insert into pb.growth_routine (key, title, url, sort) values
  ('profile', 'Check the business profile: name, link, hours, photos, reviews answered', '/staff/growth?view=profile', 1),
  ('ai', 'Ask the AI answer engines the list of questions and log where we appear', '/staff/growth?view=ai', 2),
  ('links', 'Look at links that were lost and ask one new site for a listing', '/staff/growth?view=links', 3),
  ('community', 'Plan one helpful community post and send it for approval', '/staff/growth?view=community', 4),
  ('search', 'Read the Search Console summary and pick one page to improve', '/staff/growth?view=search', 5),
  ('campaigns', 'Look at the holiday campaigns of the next three weeks', '/staff/growth?view=campaigns', 6);
insert into pb.growth_question (question) values ('Which crypto cards can I open from Telegram?'), ('How do I spend USDT with a card?'), ('Which crypto card has clear fees?'), ('How do I top up a card with USDT on Tron?'), ('What is PiggyBank card?');

-- ---------------------------------------------------------------- campaigns: a send date, an approval, holiday drafts
alter table pb.campaign drop constraint campaign_status_check;
alter table pb.campaign add constraint campaign_status_check check (status in ('draft', 'scheduled', 'sending', 'sent', 'cancelled'));
alter table pb.campaign add column send_on date, add column holiday_key text unique check (holiday_key ~ '^[a-z0-9-]{3,60}$'), add column holiday text, add column holiday_on date,
  add column approved_by uuid references pb.staff (id) on delete set null, add column approved_at timestamptz, add column tested_at timestamptz;
create index campaign_approved_by on pb.campaign (approved_by);
create index campaign_due on pb.campaign (send_on) where status = 'scheduled';
select pg_temp.patch_fn('app._campaign_save(uuid, jsonb)'::regprocedure, $o$  return jsonb_build_object('id', v_id);$o$,
$n$  if p ? 'send_on' then
    if nullif(p ->> 'send_on', '')::date < app._today() then raise exception 'Pick today or a later day.' using errcode = '22023'; end if;
    update pb.campaign set send_on = nullif(p ->> 'send_on', '')::date where id = v_id;
  end if;
  return jsonb_build_object('id', v_id);$n$);
select pg_temp.patch_fn('app._campaign_set(uuid, jsonb)'::regprocedure, $o$  elsif p ->> 'to' = 'cancelled' then$o$,
$n$  elsif p ->> 'to' = 'scheduled' then
    if exists (select 1 from pb.campaign where id = (p ->> 'id')::uuid and status = 'draft' and (send_on is null or send_on < app._today())) then raise exception 'Set a send date from today on, save the draft, then approve it.' using errcode = '22023'; end if;
    update pb.campaign set status = 'scheduled', approved_by = p_staff, approved_at = now() where id = (p ->> 'id')::uuid and status = 'draft';
    if found then perform app._todo_close('campaign:' || (p ->> 'id')); end if;
  elsif p ->> 'to' = 'draft' then
    update pb.campaign set status = 'draft', approved_by = null, approved_at = null where id = (p ->> 'id')::uuid and status = 'scheduled';
  elsif p ->> 'to' = 'cancelled' then$n$);
select pg_temp.patch_fn('app._campaign_set(uuid, jsonb)'::regprocedure, $o$status in ('draft', 'sending')$o$, $n$status in ('draft', 'scheduled', 'sending')$n$);
select pg_temp.patch_fn('app._campaign_set(uuid, jsonb)'::regprocedure, $o$raise exception 'Send or cancel.'$o$, $n$raise exception 'Send, schedule or cancel.'$n$);
select pg_temp.patch_fn('app._campaigns(uuid, jsonb)'::regprocedure, $o$'audience', c.audience, 'promo_code'$o$,
  $n$'send_on', c.send_on, 'holiday', c.holiday, 'holiday_on', c.holiday_on, 'approved_at', c.approved_at, 'approved_by', (select name from pb.staff where id = c.approved_by), 'tested_at', c.tested_at, 'audience', c.audience, 'promo_code'$n$);

-- ---------------------------------------------------------------- attribution
create function app.channel_click(p_code text, p_ip_key text, p_vid text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.growth_channel;
begin
  select * into c from pb.growth_channel where code = lower(p_code) and active;
  if c.code is null then return jsonb_build_object('ok', false); end if;
  if app._rate('chclick:' || coalesce(p_ip_key, '-'), 30, interval '1 hour') then
    insert into pb.growth_click as k (channel, day, clicks) values (c.code, app._today(), 1) on conflict (channel, day) do update set clicks = k.clicks + 1;
    if p_vid ~ '^[A-Za-z0-9_-]{8,64}$' then
      insert into pb.visitor as v (id, first_path, last_path, channel) values (p_vid, c.landing, c.landing, c.code) on conflict (id) do update set channel = coalesce(v.channel, excluded.channel);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'landing', c.landing, 'days', 30);
end $$;
-- the first channel a person came through stays; a later link never overwrites it
create function app.channel_attach(p_code text, p_kind text, p_ref text, p_vid text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ch text; v_utm jsonb; v pb.visitor;
begin
  if coalesce(p_ref, '') = '' then return false; end if;
  select * into v from pb.visitor where id = case when p_kind = 'visitor' then p_ref else p_vid end;
  v_ch := coalesce(v.channel, (select code from pb.growth_channel where code = lower(p_code) and active));
  if p_kind = 'visitor' then
    update pb.visitor set channel = v_ch where id = p_ref and channel is null and v_ch is not null;
  elsif p_kind = 'lead' then
    update pb.lead set channel = v_ch where id = p_ref::uuid and channel is null and v_ch is not null and created_at > now() - interval '10 minutes';
  elsif p_kind = 'account' then
    -- an email sign-up: the visit it came from, or the form the same address filled in before
    select l.first_utm, coalesce(v_ch, l.channel) into v_utm, v_ch from (select 1) one left join lateral (select first_utm, channel from pb.lead where email = lower(p_ref)::citext and status <> 'spam' order by created_at limit 1) l on true;
    if coalesce(v_utm, '{}') = '{}'::jsonb then v_utm := app._utm_clean(v.utm); end if;
    update pb.cardholder set channel = coalesce(channel, v_ch), first_utm = case when first_utm = '{}'::jsonb then coalesce(v_utm, '{}') else first_utm end,
           signup_post = coalesce(signup_post, case when coalesce(v_utm, '{}') ->> 'utm_medium' = 'social' and v_utm ->> 'utm_content' ~ '^[0-9a-f]{8}$' then v_utm ->> 'utm_content' end)
     where email = lower(p_ref)::citext and last_sign_in_at > now() - interval '30 minutes' and created_at > now() - interval '30 minutes';
  else return false; end if;
  return found;
end $$;
select pg_temp.patch_fn('app._lead_first_touch()'::regprocedure, $o$  return new;$o$, $n$  if new.channel is null and new.visitor is not null then select channel into new.channel from pb.visitor where id = new.visitor; end if;
  return new;$n$);
select pg_temp.patch_fn('app._holder_first_touch()'::regprocedure, $o$  return new;$o$, $n$  if new.channel is null and new.telegram_user_id is not null then select l.channel into new.channel from pb.lead l where l.telegram_user_id = new.telegram_user_id; end if;
  return new;$n$);
-- the bot opened from a channel link: start=ref_tg
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, $o$  update pb.tg_chat set lead_id = v_lead, last_in_at = now()$o$,
  $n$  if v_token ~ '^ref_[a-z0-9]{1,16}$' then update pb.lead set channel = coalesce(channel, (select code from pb.growth_channel where code = v_token and active)) where id = v_lead; end if;
  update pb.tg_chat set lead_id = v_lead, last_in_at = now()$n$);

-- ---------------------------------------------------------------- a visitor's country (the site passes Cloudflare's header only when Cloudflare set it)
select pg_temp.patch_fn('app.track(jsonb)'::regprocedure, $o$(id, first_path, last_path, referrer, utm, device, views)$o$, $n$(id, first_path, last_path, referrer, utm, device, views, country)$n$);
select pg_temp.patch_fn('app.track(jsonb)'::regprocedure, $o$left(p ->> 'device', 12), 1)$o$, $n$left(p ->> 'device', 12), 1, case when p ->> 'country' ~ '^[A-Z]{2}$' then p ->> 'country' end)$n$);
select pg_temp.patch_fn('app.track(jsonb)'::regprocedure, $o$set last_seen_at = now(), last_path = excluded.last_path,$o$, $n$set last_seen_at = now(), last_path = excluded.last_path, country = coalesce(excluded.country, v.country),$n$);
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$    'rows', coalesce($o$,
$n$    'days', case when p ->> 'days' in ('1', '7', '30', '90') then (p ->> 'days')::int else 30 end,
    'countries', coalesce((select jsonb_agg(jsonb_build_object('code', c.country, 'visitors', c.n, 'live', c.l, 'telegram', c.t) order by c.n desc, c.country) from (
      select v.country, count(*) n, count(*) filter (where v.last_seen_at > now() - interval '5 minutes') l, count(*) filter (where exists (select 1 from pb.visitor_signal g where g.visitor = v.id and g.kind = 'telegram_click')) t
        from pb.visitor v where v.country is not null and v.last_seen_at > now() - make_interval(days => case when p ->> 'days' in ('1', '7', '30', '90') then (p ->> 'days')::int else 30 end) group by v.country) c), '[]'),
    'no_country', (select count(*) from pb.visitor v where v.country is null and v.last_seen_at > now() - make_interval(days => case when p ->> 'days' in ('1', '7', '30', '90') then (p ->> 'days')::int else 30 end)),
    'rows', coalesce($n$);
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$select v.id, v.first_seen_at,$o$, $n$select v.id, v.country, v.first_seen_at,$n$);
-- the lead behind a visit opens a person's page, which is not part of the growth role
select pg_temp.patch_fn('app._visitors(uuid, jsonb)'::regprocedure, $o$where l.visitor = v.id order by$o$, $n$where l.visitor = v.id and coalesce(current_setting('app.staff_role', true), '') <> 'growth' order by$n$);

-- ---------------------------------------------------------------- reads
create function app._growth_attribution(p_days int) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with lim as (select case when p_days is null then '-infinity'::timestamptz else now() - make_interval(days => p_days) end as t),
  src as (
    select 'v' k, v.channel ch, v.utm u, v.referrer ref, null::uuid partner, false friend, false tg, false paid from pb.visitor v, lim where v.first_seen_at >= lim.t and not v.is_test
    union all select 'l', l.channel, l.first_utm, null, l.referral_partner_id, false, false, false from pb.lead l, lim where l.created_at >= lim.t and not l.is_test and l.status <> 'spam'
    union all select 'a', c.channel, c.first_utm, null, c.referral_partner_id, c.referred_by is not null, c.email is null or c.signup_tg, c.paid
      from (select h.*, h.telegram_user_id is not null and (h.email is null or exists (select 1 from pb.audit_log a where a.action = 'cardholder_signup' and a.target_id = h.id::text)) signup_tg,
                   exists (select 1 from pb.fund_deposit d where d.cardholder_id = h.id and d.status = 'credited') paid from pb.cardholder h) c, lim where c.created_at >= lim.t and not c.is_test),
  named as (select s.*, coalesce(s.ch, (select g.code from pb.growth_channel g where g.utm_source = lower(s.u ->> 'utm_source'))) code from src s),
  lab as (select n.*, case when n.code is not null then (select name from pb.growth_channel g where g.code = n.code) when n.partner is not null then 'Referral partners' when n.friend then 'Invited by a cardholder'
      when n.u ->> 'utm_source' is not null then 'Tagged link: ' || left(n.u ->> 'utm_source', 40) when n.k = 'v' and n.ref ~ '^https?://' then 'Other websites' else 'Direct or not known' end label from named n),
  agg as (select label, max(code) code, count(*) filter (where k = 'v') visitors, count(*) filter (where k = 'l') leads, count(*) filter (where k = 'a' and tg) tg_signups, count(*) filter (where k = 'a' and not tg) email_signups, count(*) filter (where k = 'a' and paid) topped_up
            from lab group by label),
  full_ as (select coalesce(a.label, g.name) label, coalesce(a.code, g.code) code, coalesce(a.visitors, 0) visitors, coalesce(a.leads, 0) leads, coalesce(a.tg_signups, 0) tg_signups, coalesce(a.email_signups, 0) email_signups, coalesce(a.topped_up, 0) topped_up
              from agg a full join pb.growth_channel g on g.name = a.label)
  select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object('clicks', (select coalesce(sum(clicks), 0) from pb.growth_click k, lim where k.channel = f.code and k.day >= lim.t::date))
           order by f.tg_signups + f.email_signups desc, f.leads desc, f.visitors desc, f.label), '[]') from full_ f $$;

create function app._growth(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_view text := coalesce(p ->> 'view', 'week'); v_week date := date_trunc('week', app._today())::date; v_days int := case p ->> 'days' when '7' then 7 when '90' then 90 when 'all' then null else 30 end;
begin
  perform app._growth_need();
  if v_view = 'week' then return jsonb_build_object('week', v_week,
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'week', j.week, 'title', j.title, 'url', j.url, 'note', j.note, 'routine', j.key is not null, 'done_at', j.done_at, 'done_by', (select name from pb.staff where id = j.done_by)) order by j.done_at is not null, j.week, j.key is null, j.created_at)
       from pb.growth_job j where j.week = v_week or (j.done_at is null and j.week > v_week - 28)), '[]'),
    'counts', jsonb_build_object('live', (select count(*) from pb.growth_link where status = 'live'), 'lost', (select count(*) from pb.growth_link where status = 'lost'),
       'waiting', (select count(*) from pb.growth_post where status = 'waiting'), 'drafts', (select count(*) from pb.campaign where status = 'draft' and holiday_key is not null),
       'signups', (select count(*) from pb.cardholder where created_at > now() - interval '7 days' and not is_test)),
    'profile_last', (select max(on_day) from pb.growth_profile_log where profile = 'business'), 'ai_last', (select max(on_day) from pb.growth_ai_answer));
  elsif v_view = 'links' then return jsonb_build_object(
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from pb.staff where status = 'active' and role in ('growth', 'admin', 'super_admin')),
    'spent', (select coalesce(jsonb_object_agg(currency, c), '{}') from (select currency, sum(cost_cents) c from pb.growth_link where cost_cents > 0 group by 1) x),
    'rows', (select coalesce(jsonb_agg(to_jsonb(l) - 'created_by' || jsonb_build_object('owner', (select name from pb.staff where id = l.owner_id)) order by l.created_at desc), '[]')
       from (select * from pb.growth_link where coalesce(nullif(p ->> 'status', ''), 'all') in ('all', status) order by created_at desc limit 300) l));
  elsif v_view in ('profile', 'chatgpt') then return jsonb_build_object('rows', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('by', (select name from pb.staff where id = l.by_staff)) order by l.on_day desc, l.created_at desc), '[]')
       from (select * from pb.growth_profile_log where profile = case v_view when 'profile' then 'business' else 'chatgpt' end order by on_day desc, created_at desc limit 60) l));
  elsif v_view = 'ai' then return jsonb_build_object(
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'active', q.active,
        'latest', (select coalesce(jsonb_agg(jsonb_build_object('engine', x.engine, 'appears', x.appears, 'place', x.place, 'on_day', x.on_day) order by x.engine), '[]') from (select distinct on (a.engine) a.* from pb.growth_ai_answer a where a.question_id = q.id order by a.engine, a.on_day desc) x)) order by q.active desc, q.created_at, q.question), '[]') from pb.growth_question q),
    'rows', (select coalesce(jsonb_agg(to_jsonb(a) || jsonb_build_object('question', (select question from pb.growth_question where id = a.question_id), 'by', (select name from pb.staff where id = a.by_staff)) order by a.on_day desc, a.created_at desc), '[]')
       from (select * from pb.growth_ai_answer order by on_day desc, created_at desc limit 100) a));
  elsif v_view = 'community' then return jsonb_build_object('rows', (select coalesce(jsonb_agg(to_jsonb(g) || jsonb_build_object('by', (select name from pb.staff where id = g.created_by), 'decider', (select name from pb.staff where id = g.decided_by), 'mine', g.created_by = p_staff) order by g.created_at desc), '[]')
       from (select * from pb.growth_post order by created_at desc limit 100) g));
  elsif v_view = 'channels' then return jsonb_build_object('days', v_days, 'rows', app._growth_attribution(v_days),
    'channels', (select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at desc, c.name), '[]') from pb.growth_channel c), 'bot', app._setting_text('telegram_bot'));
  elsif v_view = 'search' then return app._gsc_view(p_staff, '{}') - 'vault' #- '{link,account_email}';
  elsif v_view = 'campaigns' then return app._campaigns(p_staff, '{}');
  end if;
  raise exception 'That page is not part of the growth desk.' using errcode = 'P0002';
end $$;

-- ---------------------------------------------------------------- writes
create function app._growth_done(p_staff uuid, p_key text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update pb.growth_job set done_at = now(), done_by = p_staff where key = p_key and week = date_trunc('week', app._today())::date and done_at is null; select app._bump('growth') $$;

create function app._growth_job_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._growth_need();
  if length(btrim(coalesce(p ->> 'title', ''))) < 3 then raise exception 'Say what the job is.' using errcode = '22023'; end if;
  insert into pb.growth_job (week, title, note, created_by) values (date_trunc('week', app._today())::date, left(btrim(p ->> 'title'), 200), nullif(left(btrim(p ->> 'note'), 500), ''), p_staff);
  perform app._bump('growth'); return jsonb_build_object('ok', true);
end $$;
create function app._growth_job_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on boolean := coalesce((p ->> 'done')::boolean, true);
begin
  perform app._growth_need();
  update pb.growth_job set done_at = case when v_on then coalesce(done_at, now()) end, done_by = case when v_on then coalesce(done_by, p_staff) end where id = (p ->> 'id')::uuid;
  if not found then raise exception 'That job was not found.' using errcode = 'P0002'; end if;
  perform app._bump('growth'); return jsonb_build_object('ok', true);
end $$;
create function app._growth_link_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_live text := nullif(btrim(p ->> 'live_url'), ''); v_st text := coalesce(nullif(p ->> 'status', ''), 'idea'); v_cost bigint := round(coalesce(nullif(p ->> 'cost', '')::numeric, 0) * 100); v_owner uuid := nullif(p ->> 'owner_id', '')::uuid;
begin
  perform app._growth_need();
  if v_st = 'live' and v_live is null then raise exception 'Paste the page the link is on, so it can be checked each week.' using errcode = '22023'; end if;
  if v_owner is not null and not exists (select 1 from pb.staff where id = v_owner and status = 'active' and role in ('growth', 'admin', 'super_admin')) then raise exception 'Choose an owner from the growth team.' using errcode = '22023'; end if;
  if v_id is null then
    insert into pb.growth_link (kind, site, address, live_url, status, owner_id, cost_cents, currency, notes, created_by)
    values (coalesce(nullif(p ->> 'kind', ''), 'backlink'), btrim(p ->> 'site'), nullif(btrim(p ->> 'address'), ''), v_live, v_st, coalesce(v_owner, p_staff), v_cost, upper(coalesce(nullif(p ->> 'currency', ''), 'CAD')), nullif(btrim(p ->> 'notes'), ''), p_staff) returning id into v_id;
  else
    -- a new address is checked from the start
    update pb.growth_link set kind = coalesce(nullif(p ->> 'kind', ''), kind), site = btrim(p ->> 'site'), address = nullif(btrim(p ->> 'address'), ''), status = v_st, owner_id = v_owner, cost_cents = v_cost, currency = upper(coalesce(nullif(p ->> 'currency', ''), currency)), notes = nullif(btrim(p ->> 'notes'), ''),
           checked_at = case when live_url is distinct from v_live or status = 'lost' and v_st = 'live' then null else checked_at end, check_state = case when live_url is distinct from v_live then null else check_state end, fails = case when v_st = 'live' then 0 else fails end, live_url = v_live where id = v_id;
    if not found then raise exception 'That link was not found.' using errcode = 'P0002'; end if;
  end if;
  perform app._bump('growth'); return jsonb_build_object('id', v_id);
exception
  when unique_violation then raise exception 'That page is already in the list.' using errcode = '22023';
  when check_violation or not_null_violation then raise exception 'Check the site name and that each address starts with https://.' using errcode = '22023';
end $$;
create function app._growth_link_recheck(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._growth_need();
  update pb.growth_link set checked_at = null, status = case when status = 'lost' then 'live' else status end, fails = 0 where id = (p ->> 'id')::uuid and live_url is not null;
  if not found then raise exception 'Add the page the link is on first.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
create function app._growth_profile_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_prof text := coalesce(p ->> 'profile', 'business'); v_checks jsonb;
begin
  perform app._growth_need();
  select coalesce(jsonb_object_agg(substr(k, 3), v), '{}') into v_checks from jsonb_each(p) e(k, v) where k ~ '^c_[a-z]{2,20}$' and jsonb_typeof(v) = 'boolean';
  if p ->> 'result' in ('changed', 'problem') and length(btrim(coalesce(p ->> 'note', ''))) < 3 then raise exception 'Write what changed or what is wrong.' using errcode = '22023'; end if;
  insert into pb.growth_profile_log (profile, result, checks, url, note, by_staff) values (v_prof, p ->> 'result', v_checks, nullif(btrim(p ->> 'url'), ''), nullif(btrim(p ->> 'note'), ''), p_staff);
  if v_prof = 'business' then perform app._growth_done(p_staff, 'profile'); end if;
  perform app._bump('growth'); return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation then raise exception 'Choose what you found, and check that the link starts with https://.' using errcode = '22023';
end $$;
create function app._growth_question_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._growth_need();
  if nullif(p ->> 'id', '') is null then insert into pb.growth_question (question) values (btrim(p ->> 'question')) on conflict (question) do update set active = true;
  else update pb.growth_question set active = coalesce((p ->> 'active')::boolean, active) where id = (p ->> 'id')::uuid; end if;
  perform app._bump('growth'); return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation then raise exception 'Write a question of 8 to 200 characters.' using errcode = '22023';
end $$;
create function app._growth_ai_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_yes boolean := p ->> 'appears' = 'yes';
begin
  perform app._growth_need();
  if not v_yes and nullif(p ->> 'place', '') is not null then raise exception 'A position goes with an answer that names us.' using errcode = '22023'; end if;
  insert into pb.growth_ai_answer (question_id, engine, on_day, appears, place, cited_url, note, by_staff)
  values ((p ->> 'question_id')::uuid, p ->> 'engine', coalesce(nullif(p ->> 'on_day', '')::date, app._today()), v_yes, nullif(p ->> 'place', '')::int, nullif(btrim(p ->> 'cited_url'), ''), nullif(btrim(p ->> 'note'), ''), p_staff)
  on conflict (question_id, engine, on_day) do update set appears = excluded.appears, place = excluded.place, cited_url = excluded.cited_url, note = excluded.note, by_staff = excluded.by_staff;
  perform app._growth_done(p_staff, 'ai'); return jsonb_build_object('ok', true);
exception when check_violation or not_null_violation or foreign_key_violation then raise exception 'Choose a question and an engine; a position is a number from 1 to 50.' using errcode = '22023';
end $$;
create function app._growth_post_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_all text := concat_ws(' ', p ->> 'title', p ->> 'body');
begin
  perform app._growth_need();
  if not app._copy_ok(v_all) then raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023'; end if;
  if not app._plain(v_all) then raise exception 'Use a comma or a full stop, not a long dash.' using errcode = '22023'; end if;
  if not coalesce((p ->> 'rules_read')::boolean, false) then raise exception 'Read the community''s rules on brand posts first, then tick the box.' using errcode = '22023'; end if;
  if v_id is null then
    insert into pb.growth_post (place, community, title, body, plan_on, rules_read, created_by) values (p ->> 'place', btrim(p ->> 'community'), btrim(p ->> 'title'), btrim(p ->> 'body'), nullif(p ->> 'plan_on', '')::date, true, p_staff) returning id into v_id;
  else
    -- a changed text goes back to approval
    update pb.growth_post set place = p ->> 'place', community = btrim(p ->> 'community'), title = btrim(p ->> 'title'), body = btrim(p ->> 'body'), plan_on = nullif(p ->> 'plan_on', '')::date, status = 'waiting', decided_by = null, decided_at = null
     where id = v_id and status in ('waiting', 'changes', 'approved');
    if not found then raise exception 'A post that is up or set aside cannot be changed.' using errcode = '22023'; end if;
  end if;
  perform app._todo('Approve a community post: ' || left(btrim(p ->> 'title'), 120), '/staff/growth?view=community', 'growth', 'growthpost:' || v_id);
  perform app._growth_done(p_staff, 'community'); return jsonb_build_object('id', v_id);
exception when check_violation or not_null_violation then raise exception 'Fill in the community, a title of 5 characters or more and a text of 20 characters or more.' using errcode = '22023';
end $$;
create function app._growth_post_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare g pb.growth_post;
begin
  select * into g from pb.growth_post where id = (p ->> 'id')::uuid for update;
  if g.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if g.status not in ('waiting', 'changes') then raise exception 'That post was already decided.' using errcode = '22023'; end if;
  if p ->> 'to' not in ('approved', 'changes') then raise exception 'Approve it or ask for changes.' using errcode = '22023'; end if;
  if p ->> 'to' = 'changes' and length(btrim(coalesce(p ->> 'note', ''))) < 3 then raise exception 'Say what to change.' using errcode = '22023'; end if;
  update pb.growth_post set status = p ->> 'to', decided_by = p_staff, decided_at = now(), decision_note = nullif(btrim(p ->> 'note'), '') where id = g.id;
  perform app._todo_close('growthpost:' || g.id); perform app._bump('growth'); return jsonb_build_object('ok', true);
end $$;
create function app._growth_post_posted(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._growth_need();
  if coalesce((p ->> 'drop')::boolean, false) then
    update pb.growth_post set status = 'dropped' where id = (p ->> 'id')::uuid and status in ('waiting', 'changes', 'approved');
    if found then perform app._todo_close('growthpost:' || (p ->> 'id')); end if;
  else
    if coalesce(p ->> 'url', '') !~ '^https?://[^ ]+$' then raise exception 'Paste the address of the live post.' using errcode = '22023'; end if;
    update pb.growth_post set status = 'posted', live_url = btrim(p ->> 'url'), posted_at = now() where id = (p ->> 'id')::uuid and status = 'approved';
  end if;
  if not found then raise exception 'Only an approved post can be marked as posted.' using errcode = '22023'; end if;
  perform app._bump('growth'); return jsonb_build_object('ok', true);
end $$;
create function app._growth_channel_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_code text := lower(btrim(p ->> 'code'));
begin
  perform app._growth_need();
  if v_code !~ '^ref_' then v_code := 'ref_' || v_code; end if;
  if p ? 'active' and not p ? 'name' then update pb.growth_channel set active = (p ->> 'active')::boolean where code = v_code;
  else insert into pb.growth_channel (code, name, landing) values (v_code, btrim(p ->> 'name'), coalesce(nullif(btrim(p ->> 'landing'), ''), '/')); end if;
  if not found then raise exception 'That channel was not found.' using errcode = 'P0002'; end if;
  perform app._bump('growth'); return jsonb_build_object('code', v_code);
exception
  when unique_violation then raise exception 'That code is already used.' using errcode = '22023';
  when check_violation or not_null_violation then raise exception 'Use 1 to 16 small letters or digits for the code, a name, and a page of this site such as /fees.' using errcode = '22023';
end $$;
create function app._growth_campaign_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb;
begin
  perform app._growth_need();
  v := app._campaign_save(p_staff, p);
  perform app._todo('Approve a campaign: ' || left(btrim(p ->> 'name'), 120), '/admin/campaigns', 'growth', 'campaign:' || (v ->> 'id'));
  perform app._bump('growth'); return v;
exception when check_violation or not_null_violation then raise exception 'Fill in the name, a subject of 5 to 90 characters, a heading and a text of 20 characters or more. A button page starts with /.' using errcode = '22023';
end $$;
-- one test email of a campaign to the person who asks: never to anyone else
create function app._growth_campaign_test(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.campaign;
begin
  perform app._growth_need();
  if not app._rate('camptest:' || p_staff, 10, interval '1 hour') then raise exception 'That is 10 test emails this hour. Wait a little.' using errcode = '22023'; end if;
  update pb.campaign set tested_at = now() where id = (p ->> 'id')::uuid and status in ('draft', 'scheduled') returning * into c;
  if c.id is null then raise exception 'That campaign was not found.' using errcode = 'P0002'; end if;
  return jsonb_build_object('to', (select email from pb.staff where id = p_staff), 'vars', jsonb_strip_nulls(jsonb_build_object('subject', c.subject, 'heading', c.heading, 'body', c.body, 'button_label', c.button_label, 'button_path', c.button_path, 'promo_code', c.promo_code)));
end $$;

-- ---------------------------------------------------------------- jobs the server runs
-- p.holidays: [{key, name, on, subject, heading, body}], worked out by the site from the shared holiday rules
create function app.growth_tick(p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_week date := date_trunc('week', app._today())::date; h jsonb; v_id uuid; v_new int := 0; v_send int := 0; r record;
begin
  insert into pb.growth_job (week, key, title, url) select v_week, key, title, url from pb.growth_routine where active on conflict do nothing;
  for h in select * from jsonb_array_elements(coalesce(p -> 'holidays', '[]')) loop
    continue when (h ->> 'on')::date < app._today() or (h ->> 'on')::date > app._today() + 21;
    v_id := null;
    insert into pb.campaign (name, subject, heading, body, send_on, holiday_key, holiday, holiday_on) values (left((h ->> 'name') || ' ' || to_char((h ->> 'on')::date, 'YYYY'), 80), h ->> 'subject', h ->> 'heading', h ->> 'body', (h ->> 'on')::date, h ->> 'key', h ->> 'name', (h ->> 'on')::date)
    on conflict (holiday_key) do nothing returning id into v_id;
    if v_id is not null then
      v_new := v_new + 1;
      perform app._todo('Read and approve the ' || (h ->> 'name') || ' email, planned for ' || to_char((h ->> 'on')::date, 'FMMon FMDD'), '/admin/campaigns', 'growth', 'campaign:' || v_id);
      insert into pb.growth_job (week, key, title, url) values (v_week, 'camp_' || replace(h ->> 'key', '-', '_'), 'Finish the ' || (h ->> 'name') || ' email: wording, offer and a test to yourself', '/staff/growth?view=campaigns') on conflict do nothing;
    end if;
  end loop;
  -- an approved campaign goes out on its day from 10:00 Toronto; one that missed its day goes back to a person, never out late
  for r in update pb.campaign set status = 'draft', approved_by = null, approved_at = null where status = 'scheduled' and send_on < app._today() returning id, name loop
    perform app._todo('A campaign missed its day and was not sent: ' || r.name, '/admin/campaigns', 'growth', 'campaign:' || r.id);
  end loop;
  if extract(hour from now() at time zone 'America/Toronto') >= 10 or coalesce((p ->> 'any_hour')::boolean, false) then
    update pb.campaign set status = 'sending', started_at = now() where status = 'scheduled' and send_on = app._today(); get diagnostics v_send = row_count;
  end if;
  return jsonb_build_object('drafts', v_new, 'started', v_send);
end $$;
create function app.growth_links_due(p_limit int default 20) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'url', live_url)), '[]') from (select id, live_url from pb.growth_link where live_url is not null and status in ('asked', 'live')
     and (checked_at is null or checked_at < now() - interval '7 days') order by checked_at nulls first, created_at limit least(greatest(p_limit, 1), 100)) x $$;
create function app.growth_link_checked(p_id uuid, p_state text, p_http int, p_note text) returns text language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.growth_link; v_st text;
begin
  select * into l from pb.growth_link where id = p_id for update;
  if l.id is null then return null; end if;
  -- two checks in a row must miss the link before it counts as lost; a site that is down or refuses the check decides nothing
  v_st := case when p_state = 'ok' then 'live' when p_state in ('gone', 'no_link') and l.status = 'live' and l.fails >= 1 then 'lost' else l.status end;
  update pb.growth_link set check_state = p_state, http_status = p_http, check_note = left(p_note, 200), status = v_st, fails = case when p_state = 'ok' then 0 when p_state in ('gone', 'no_link') then fails + 1 else fails end,
         -- a first miss is looked at again after a day
         checked_at = case when p_state in ('gone', 'no_link') and l.status = 'live' and v_st = 'live' then now() - interval '6 days' else now() end where id = l.id;
  if v_st = 'lost' then
    insert into pb.growth_job (week, key, title, url) values (date_trunc('week', app._today())::date, 'lost_' || replace(l.id::text, '-', ''), left('A link was lost: ask ' || l.site || ' to put it back', 200), '/staff/growth?view=links&status=lost') on conflict do nothing;
  end if;
  perform app._bump('growth');
  return v_st;
end $$;

-- ---------------------------------------------------------------- door, grants, audit, guards
insert into app.door_entry (call, name, fn) values ('staff_read', 'growth', '_growth'), ('staff_do', 'growth_job_save', '_growth_job_save'), ('staff_do', 'growth_job_done', '_growth_job_done'), ('staff_do', 'growth_link_save', '_growth_link_save'),
  ('staff_do', 'growth_link_recheck', '_growth_link_recheck'), ('staff_do', 'growth_profile_save', '_growth_profile_save'), ('staff_do', 'growth_question_save', '_growth_question_save'), ('staff_do', 'growth_ai_save', '_growth_ai_save'),
  ('staff_do', 'growth_post_save', '_growth_post_save'), ('admin_do', 'growth_post_decide', '_growth_post_decide'), ('staff_do', 'growth_post_posted', '_growth_post_posted'), ('staff_do', 'growth_channel_save', '_growth_channel_save'),
  ('staff_do', 'growth_campaign_save', '_growth_campaign_save'), ('staff_do', 'growth_campaign_test', '_growth_campaign_test');
insert into app.role_door (role, call, name) select 'growth', call, name from app.door_entry
 where call in ('staff_read', 'staff_do') and (name like 'growth%' or name in ('agreement', 'agreement_sign', 'bug_report', 'bugs_mine', 'live', 'notify_prefs', 'notify_prefs_set', 'push_subscribe', 'release_seen', 'release_seen_mark', 'whoami', 'visitors', 'views', 'view_save', 'bulk',
   'social_plan', 'social_queue', 'social_report', 'social_channels', 'social_media_rules', 'social_media_file', 'social_media_set', 'social_media_clear', 'social_post_new', 'social_edit', 'social_decide', 'social_generate', 'social_plan_decide', 'social_manual_done', 'social_inbox', 'social_inbox_reply', 'social_inbox_close'));

-- many at once: a growth person decides about posts only
select pg_temp.patch_fn('app._bulk(uuid,jsonb)'::regprocedure, $o$  select fn into v_fn from app.door_entry where call = 'staff_do' and name = v_act;$o$,
  $n$  if current_setting('app.staff_role', true) = 'growth' and v_act <> 'social_decide' then raise exception 'This is not part of the growth role.' using errcode = '42501'; end if;
  select fn into v_fn from app.door_entry where call = 'staff_do' and name = v_act;$n$);

select app._lock_tables();
insert into app.audit_tables (table_name) values ('growth_link'), ('growth_post'), ('growth_channel'), ('growth_profile_log'), ('growth_ai_answer') on conflict do nothing;
select app.attach_audit();
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.channel_click(text, text, text), app.channel_attach(text, text, text, text), app.growth_tick(jsonb), app.growth_links_due(int), app.growth_link_checked(uuid, text, int, text) to service_role;

update app.schema_marker set version = 73, applied_at = now();
