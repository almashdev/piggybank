-- 0035 social, second part (CARD_SPEC 7.1, 7.4, 7.5): images and videos on a post (private bucket, short-lived signed links for the
-- platforms, type read from the bytes, size and length caps, a post with its media missing stays blocked with a message); sign-ups
-- matched to the post that brought them (UTM on every post link, the first tagged visit kept on the lead and the cardholder, the count
-- per post in the results); the engagement inbox (comments and DMs from the adapters, basic FAQ answered by a labelled AI reply that
-- never touches a balance or an account, everything else to staff with the time to reply). New code: no CarmaCars row covers it.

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

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('social_media_max_image_mb', '8', 'Largest image on a social post (MB)', 'social', 'number', false),
  ('social_media_max_video_mb', '64', 'Largest video on a social post (MB)', 'social', 'number', false),
  ('social_media_max_video_secs', '90', 'Longest video on a social post (seconds)', 'social', 'number', false),
  ('social_media_link_secs', '900', 'Life of the signed link the platforms fetch a file from (seconds, 60 to 3600)', 'social', 'number', false),
  ('social_auto_reply_on', 'true', 'Answer basic questions on social automatically (always labelled as AI, never about an account)', 'social', 'switch', false),
  ('social_reply_hours', '4', 'Hours to answer a social message that needs a person', 'social', 'number', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ media on a post
alter table pb.social_post
  add column media_type text check (media_type in ('image', 'video')),
  add column media_bytes bigint check (media_bytes > 0),
  add column media_secs numeric(7, 1) check (media_secs > 0),
  add column media_sha256 text check (media_sha256 ~ '^[0-9a-f]{64}$'),
  add constraint social_post_media_whole check ((media_key is null) = (media_type is null) and (media_key is null) = (media_sha256 is null));

-- the approval covers the file too: a new file changes the hash, which sends an approved post back to review
select pg_temp.patch_fn('app._social_variant_lint()'::regprocedure,
  $a$new.text_hash := encode(public.digest(new.final_text, 'sha256'), 'hex');$a$,
  $a$new.text_hash := encode(public.digest(new.final_text || coalesce(E'\nmedia:' || (select media_sha256 from pb.social_post where id = new.post_id), ''), 'sha256'), 'hex');$a$);
drop trigger social_post_touch on pb.social_post;
create trigger social_post_touch after update of title, link, kind, pillar, scheduled_at, format, media_key on pb.social_post for each row execute function app._social_post_touch();

select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, $a$  -- findings
$a$, $a$  -- findings
  if p.format in ('image', 'video') and p.media_key is null then
    v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', 'Add the ' || p.format || ' before approving. A ' || p.format || ' post does not go out without its file.'));
  elsif p.format in ('image', 'video') and p.media_type is distinct from p.format then
    v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'media', 'msg', 'This is a ' || p.format || ' post but the file is a ' || coalesce(p.media_type, 'file') || '. Upload the right one.'));
  end if;
$a$);
-- a post is never published without its file (belt and braces: the linter already blocks approving one)
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $a$    if ch.mode = 'manual' or not ch.audited or ch.status <> 'connected' then$a$, $a$    if p.format in ('image', 'video') and p.media_key is null then
      update pb.social_variant set last_error = left('Media missing: upload the ' || p.format || ' on the post.', 300) where id = v.id;
      perform app._staff_alert('Social post is missing its ' || p.format, p.title || ' on ' || ch.name || ' waits for its file.', '/admin/social?view=queue&id=' || v.id, 'socmedia:' || v.id, 'social');
      continue;
    end if;
    if ch.mode = 'manual' or not ch.audited or ch.status <> 'connected' then$a$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $a$'media_key', p.media_key, 'link', p.link,$a$, $a$'media_key', p.media_key, 'media_type', p.media_type, 'link_secs', app._setting_num('social_media_link_secs', 900), 'link', p.link,$a$);

create function app._adm_social_media_rules(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._social_staff(p_staff);
  return jsonb_build_object('image_mb', app._setting_num('social_media_max_image_mb', 8), 'video_mb', app._setting_num('social_media_max_video_mb', 64), 'video_secs', app._setting_num('social_media_max_video_secs', 90));
end $$;
-- the file is already in the bucket (the server read its type and length from the bytes); the database checks the rules again
create function app._adm_social_media_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare po pb.social_post; v_old text; v_type text := p ->> 'type'; v_bytes bigint := (p ->> 'bytes')::bigint; v_secs numeric := nullif(p ->> 'secs', '')::numeric;
begin
  perform app._social_staff(p_staff);
  select * into po from pb.social_post where id = nullif(p ->> 'id', '')::uuid for update;
  if po.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if exists (select 1 from pb.social_variant where post_id = po.id and status in ('publishing', 'published')) then raise exception 'A published post cannot get a new file.' using errcode = '22023'; end if;
  if v_type not in ('image', 'video') then raise exception 'Upload a JPEG or PNG image, or an MP4 video.' using errcode = '22023'; end if;
  if po.format in ('image', 'video') and po.format <> v_type then raise exception 'This is a % post: upload a %.', po.format, po.format using errcode = '22023'; end if;
  if v_type = 'image' and v_bytes > app._setting_num('social_media_max_image_mb', 8) * 1048576 then raise exception 'The image is larger than % MB.', app._setting_num('social_media_max_image_mb', 8)::int using errcode = '22023'; end if;
  if v_type = 'video' and v_bytes > app._setting_num('social_media_max_video_mb', 64) * 1048576 then raise exception 'The video is larger than % MB.', app._setting_num('social_media_max_video_mb', 64)::int using errcode = '22023'; end if;
  if v_type = 'video' and (v_secs is null or v_secs > app._setting_num('social_media_max_video_secs', 90)) then raise exception 'The video is longer than % seconds.', app._setting_num('social_media_max_video_secs', 90)::int using errcode = '22023'; end if;
  v_old := po.media_key;
  update pb.social_post set media_key = p ->> 'key', media_type = v_type, media_bytes = v_bytes, media_secs = case when v_type = 'video' then v_secs end, media_sha256 = p ->> 'sha256' where id = po.id;
  perform app._audit_write('social_media_set', 'social_post', po.id::text, jsonb_build_object('type', v_type, 'bytes', v_bytes, 'replaced', v_old is not null));
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'old_key', v_old);
exception when check_violation or invalid_text_representation or numeric_value_out_of_range then raise exception 'That file cannot be attached. Check its type and size.' using errcode = '22023';
end $$;
create function app._adm_social_media_clear(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare po pb.social_post;
begin
  perform app._social_staff(p_staff);
  select * into po from pb.social_post where id = nullif(p ->> 'id', '')::uuid for update;
  if po.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if exists (select 1 from pb.social_variant where post_id = po.id and status in ('publishing', 'published')) then raise exception 'A published post cannot lose its file.' using errcode = '22023'; end if;
  update pb.social_post set media_key = null, media_type = null, media_bytes = null, media_secs = null, media_sha256 = null where id = po.id;
  perform app._audit_write('social_media_clear', 'social_post', po.id::text, '{}');
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'old_key', po.media_key);
end $$;
create function app._adm_social_media_file(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare po pb.social_post;
begin
  perform app._social_staff(p_staff);
  select * into po from pb.social_post where id = nullif(p ->> 'id', '')::uuid and media_key is not null;
  if po.id is null then return null; end if;
  return jsonb_build_object('key', po.media_key, 'type', po.media_type, 'title', po.title);
end $$;

-- ------------------------------------------------------------------------------------------------ matching sign-ups to posts
-- Every post link carries utm_source (channel), utm_medium=social, utm_campaign (month) and utm_content: the first 8 characters of the
-- variant id. The first tagged visit of a visitor is kept (first touch); it moves to the lead and to the cardholder when they come
-- through Telegram, and the sign-up and the first top-up are counted on the post that brought them.
select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, $a$&utm_campaign=' || to_char(p.scheduled_at, 'YYYYMM')$a$, $a$&utm_campaign=' || to_char(p.scheduled_at, 'YYYYMM') || '&utm_content=' || left(v.id::text, 8)$a$);
select pg_temp.patch_fn('app.track(jsonb)'::regprocedure, $a$on conflict (id) do update set last_seen_at = now(), last_path = excluded.last_path,$a$,
  $a$on conflict (id) do update set last_seen_at = now(), last_path = excluded.last_path, utm = case when v.utm = '{}'::jsonb then excluded.utm else v.utm end,$a$);

alter table pb.lead add column first_utm jsonb not null default '{}';
alter table pb.cardholder add column first_utm jsonb not null default '{}', add column signup_post text check (signup_post ~ '^[0-9a-f]{8}$');
create index cardholder_signup_post on pb.cardholder (signup_post) where signup_post is not null;

create function app._utm_clean(p jsonb) returns jsonb language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each(case when jsonb_typeof(p) = 'object' then p else '{}'::jsonb end) e(k, v)
   where k ~ '^utm_[a-z]{2,10}$' and jsonb_typeof(v) = 'string' and length(v #>> '{}') <= 100
$$;
create function app._lead_first_touch() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.first_utm = '{}'::jsonb and new.visitor is not null then
    select app._utm_clean(utm) into new.first_utm from pb.visitor where id = new.visitor;
    new.first_utm := coalesce(new.first_utm, '{}');
  end if;
  return new;
end $$;
create trigger lead_first_touch before insert or update of visitor on pb.lead for each row execute function app._lead_first_touch();
create function app._holder_first_touch() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.first_utm = '{}'::jsonb and new.telegram_user_id is not null then
    select l.first_utm into new.first_utm from pb.lead l where l.telegram_user_id = new.telegram_user_id;
    new.first_utm := coalesce(new.first_utm, '{}');
  end if;
  if new.signup_post is null and new.first_utm ->> 'utm_medium' = 'social' and (new.first_utm ->> 'utm_content') ~ '^[0-9a-f]{8}$' then new.signup_post := new.first_utm ->> 'utm_content'; end if;
  return new;
end $$;
create trigger holder_first_touch before insert on pb.cardholder for each row execute function app._holder_first_touch();

select pg_temp.patch_fn('app._adm_social_report(uuid, jsonb)'::regprocedure, $a$select v.id, v.channel_id, p.pillar,$a$, $a$select v.id, v.scheduled_at as at, v.channel_id, p.pillar,$a$);
select pg_temp.patch_fn('app._adm_social_report(uuid, jsonb)'::regprocedure, $a$coalesce(sum(s.signups), 0) su, coalesce(sum(s.topups), 0) tu$a$,
  $a$greatest(coalesce(sum(s.signups), 0), (select count(*) from pb.cardholder c where c.signup_post = left(v.id::text, 8))) su,
               greatest(coalesce(sum(s.topups), 0), (select count(distinct c.id) from pb.cardholder c join pb.fund_deposit d on d.cardholder_id = c.id and d.status = 'credited' where c.signup_post = left(v.id::text, 8))) tu$a$);
select pg_temp.patch_fn('app._adm_social_report(uuid, jsonb)'::regprocedure, $a$'published', (select count(*) from x),$a$, $a$'published', (select count(*) from x), 'signups', (select coalesce(sum(su), 0) from x), 'topups', (select coalesce(sum(tu), 0) from x),$a$);
select pg_temp.patch_fn('app._adm_social_report(uuid, jsonb)'::regprocedure, $a$'top', (select coalesce(jsonb_agg($a$, $a$'posts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'channel', channel_id, 'at', at, 'signups', su, 'topups', tu, 'url', url) order by at, channel_id), '[]') from x),
    'top', (select coalesce(jsonb_agg($a$);
-- the results are pulled back nightly: the live count goes onto the latest day, so the days still add up to it
select pg_temp.patch_fn('app.social_metrics_put(uuid, jsonb)'::regprocedure, $a$  get diagnostics n = row_count;$a$, $a$  update pb.social_metric m set
         signups = case when m.day = coalesce(nullif(p ->> 'day', '')::date, current_date) then a.su else 0 end, topups = case when m.day = coalesce(nullif(p ->> 'day', '')::date, current_date) then a.tu else 0 end
    from (select (select count(*) from pb.cardholder c where c.signup_post = left(p_id::text, 8)) su,
                 (select count(distinct c.id) from pb.cardholder c join pb.fund_deposit d on d.cardholder_id = c.id and d.status = 'credited' where c.signup_post = left(p_id::text, 8)) tu) a
   where m.variant_id = p_id and exists (select 1 from pb.cardholder c where c.signup_post = left(p_id::text, 8));
  n := 1;$a$);
-- the queue shows each post's file and what it brought
select pg_temp.patch_fn('app._adm_social_queue(uuid, jsonb)'::regprocedure, $a$'media_brief', sp.media_brief,$a$,
  $a$'media_brief', sp.media_brief, 'media', case when sp.media_key is null then null else jsonb_build_object('type', sp.media_type, 'bytes', sp.media_bytes, 'secs', sp.media_secs) end,
      'signups', (select count(*) from pb.cardholder c where c.signup_post = left(v.id::text, 8)),$a$);

-- ------------------------------------------------------------------------------------------------ the engagement inbox (7.4)
create table pb.social_faq (
  key text primary key check (key ~ '^[a-z_]{3,30}$'), pattern text not null check (length(pattern) between 3 and 400), answer text not null check (length(answer) between 20 and 200),
  sort int not null default 100, active boolean not null default true
);
-- The answers are fixed text: nothing here reads a balance, a card or an account, and the AI label is added by the database.
insert into pb.social_faq (key, pattern, answer, sort) values
  ('fees', '\m(how much|costs?|price|pricing|fees?)\M', 'Funding the card costs 4% when you top up, shown before you send. There is no monthly fee on Piglet. Every fee is on piggybank.cards/fees.', 10),
  ('get_card', '\m(how (do|can|to|would) (i |we |you )?(get|order|buy|sign ?up|start|join|apply|open)|get (a|the) card|sign ?up)', 'Open the official bot from piggybank.cards and tap Start. Setting up takes about a minute.', 20),
  ('topup', '\m(top ?up|top-up|fund(ing)?|add (money|funds))\M', 'In the bot tap Top up, pick a coin and network, and see exactly what lands on your card before you send. The 4% funding fee is shown first.', 30),
  ('not_credit', '\m(credit (card|line)|borrow(ing)?)', 'PiggyBank is a card you fund yourself with crypto. It is not a credit card and nothing is borrowed.', 40),
  ('official', '\m(official|legit|real|trust(ed)?|scam)\M', 'The only official bot is the one linked from piggybank.cards. We never message you first and never ask for your PIN, CVV or Telegram code.', 50),
  ('rewards', '\m(rewards?|points|perks)\M', 'You earn points on card spend: 1x on Piglet, 2x on Truffle and 4x on Vault. Points work as card balance or at the concierge. See Rewards in the bot.', 60);

create table pb.social_inbox (
  id uuid primary key default gen_random_uuid(), channel_id text not null references pb.social_channel, external_id text not null check (length(external_id) between 1 and 200),
  kind text not null check (kind in ('comment', 'dm')), author text not null check (length(author) between 1 and 120), body text not null check (length(body) between 1 and 2000), post_ref text check (length(post_ref) <= 120),
  received_at timestamptz not null default now(), route text not null check (route in ('auto', 'staff')), why text not null check (length(why) <= 160), faq_key text references pb.social_faq,
  status text not null check (status in ('open', 'reply_queued', 'replied', 'closed', 'failed')), reply_text text check (length(reply_text) <= 1000), reply_auto boolean not null default false,
  reply_by uuid references pb.staff, replied_at timestamptz, due_at timestamptz, send_attempts int not null default 0, send_error text check (length(send_error) <= 300),
  unique (channel_id, external_id),
  check (not reply_auto or (faq_key is not null and reply_by is null)),
  check (route = 'staff' or reply_auto)
);
create index social_inbox_status on pb.social_inbox (status, due_at);
create index social_inbox_faq on pb.social_inbox (faq_key);
create index social_inbox_reply_by on pb.social_inbox (reply_by);
create index social_inbox_author on pb.social_inbox (channel_id, author, received_at desc);

-- Where a message goes. Only a basic question we have a fixed answer for is answered by the AI reply; anything about a person's
-- own money, balance, card, account, security or problem, anything long, and anyone asking for a person goes to staff.
create function app._social_route(p_body text) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare b text := lower(btrim(p_body)); f pb.social_faq;
begin
  if not app._setting_on('social_auto_reply_on') then return jsonb_build_object('route', 'staff', 'why', 'Automatic answers are switched off.'); end if;
  if length(b) > 280 then return jsonb_build_object('route', 'staff', 'why', 'A long message: a person reads it.'); end if;
  if b ~ '\m(human|real person|a person|someone|agent|operator)\M' then return jsonb_build_object('route', 'staff', 'why', 'Asked for a person.'); end if;
  if b ~ '(\m(my|mine)\M|\mi (have|had|paid|sent|lost|was|am|got|cannot|tried|did)\M|\mi''(m|ve|d)\M|\mcan''t\M|balance|account|transaction|statement|declin|refund|charged|chargeback|dispute|froze|freez|stolen|\mpin\M|cvv|password|log ?in|hack|complain|lawyer|legal|police|support|ticket|not (working|received|arrived)|where is|\$ ?[0-9]|[0-9]{4,}|@)' then
    return jsonb_build_object('route', 'staff', 'why', 'About a person''s own money, card or account: only a person answers.');
  end if;
  select * into f from pb.social_faq where active and b ~ pattern order by sort limit 1;
  if f.key is null then return jsonb_build_object('route', 'staff', 'why', 'Not a basic question with a ready answer.'); end if;
  return jsonb_build_object('route', 'auto', 'why', 'Basic question: ' || f.key, 'faq', f.key);
end $$;
create function app._social_ai_text(p_answer text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'AI reply from PiggyBank: ' || p_answer || ' Want a person? Say "human" and our team will follow up.'
$$;

-- the adapters' pull: new comments and DMs of one channel; each is kept once (channel and the platform's id)
create function app.social_inbox_put(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i jsonb; r jsonb; v_id uuid; v_new int := 0; v_auto int := 0; v_staff int := 0; v_ch text := p ->> 'channel'; v_hours numeric := app._setting_num('social_reply_hours', 4);
begin
  if not exists (select 1 from pb.social_channel where id = v_ch) then raise exception 'Unknown channel.' using errcode = '22023'; end if;
  for i in select * from jsonb_array_elements(case when jsonb_typeof(p -> 'items') = 'array' then p -> 'items' else '[]'::jsonb end) limit 200 loop
    if coalesce(i ->> 'external_id', '') = '' or coalesce(btrim(i ->> 'body'), '') = '' or i ->> 'kind' not in ('comment', 'dm') then continue; end if;
    if exists (select 1 from pb.social_inbox where channel_id = v_ch and external_id = left(i ->> 'external_id', 200)) then continue; end if;
    r := app._social_route(i ->> 'body');
    -- a person gets at most 3 automatic answers a day on a channel
    if r ->> 'route' = 'auto' and (select count(*) from pb.social_inbox where channel_id = v_ch and author = left(coalesce(i ->> 'author', 'unknown'), 120) and reply_auto and received_at > now() - interval '1 day') >= 3 then
      r := jsonb_build_object('route', 'staff', 'why', 'Many automatic answers to this person today.');
    end if;
    insert into pb.social_inbox (channel_id, external_id, kind, author, body, post_ref, route, why, faq_key, status, reply_text, reply_auto, due_at)
    values (v_ch, left(i ->> 'external_id', 200), i ->> 'kind', left(coalesce(nullif(i ->> 'author', ''), 'unknown'), 120), left(btrim(i ->> 'body'), 2000), left(i ->> 'post_id', 120), r ->> 'route', left(r ->> 'why', 160), r ->> 'faq',
            case when r ->> 'route' = 'auto' then 'reply_queued' else 'open' end,
            case when r ->> 'route' = 'auto' then app._social_ai_text((select answer from pb.social_faq where key = r ->> 'faq')) end, r ->> 'route' = 'auto',
            case when r ->> 'route' = 'staff' then now() + make_interval(mins => (v_hours * 60)::int) end) returning id into v_id;
    v_new := v_new + 1;
    if r ->> 'route' = 'auto' then v_auto := v_auto + 1; else v_staff := v_staff + 1; end if;
  end loop;
  if v_staff > 0 then
    perform app._staff_alert('Social messages to answer', 'Reply within ' || v_hours || ' hours: ' || v_staff || ' new on ' || v_ch || '.', '/admin/social?view=inbox', 'socinbox:' || v_ch || ':' || to_char(now(), 'YYYYMMDDHH24'), 'social');
  end if;
  if v_new > 0 then perform app._bump('social'); end if;
  return jsonb_build_object('new', v_new, 'auto', v_auto, 'staff', v_staff);
end $$;
create function app.social_inbox_due(p_limit int default 10) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_out jsonb;
begin
  with due as (select id from pb.social_inbox where status = 'reply_queued' and send_attempts < 5 order by received_at limit least(greatest(p_limit, 1), 50) for update skip locked),
       upd as (update pb.social_inbox i set send_attempts = send_attempts + 1 from due where i.id = due.id returning i.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'channel', channel_id, 'external_id', external_id, 'kind', kind, 'author', author, 'post_ref', post_ref, 'text', reply_text) order by received_at), '[]') into v_out from upd;
  return v_out;
end $$;
-- an automatic answer that cannot be sent goes to staff instead; nothing is lost
create function app.social_inbox_done(p_id uuid, p_ok boolean, p_error text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i pb.social_inbox;
begin
  select * into i from pb.social_inbox where id = p_id and status = 'reply_queued' for update;
  if i.id is null then return false; end if;
  if p_ok then
    update pb.social_inbox set status = 'replied', replied_at = now(), send_error = null where id = i.id;
  elsif i.send_attempts >= 5 and i.reply_auto then
    update pb.social_inbox set status = 'open', route = 'staff', why = 'The automatic answer could not be sent.', reply_auto = false, reply_text = null, faq_key = null, send_error = left(p_error, 300),
           due_at = now() + make_interval(mins => (app._setting_num('social_reply_hours', 4) * 60)::int) where id = i.id;
  elsif i.send_attempts >= 5 then
    update pb.social_inbox set status = 'failed', send_error = left(p_error, 300) where id = i.id;
  else
    update pb.social_inbox set send_error = left(p_error, 300) where id = i.id;
  end if;
  perform app._bump('social');
  return true;
end $$;

create function app._adm_social_inbox(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_st text := coalesce(nullif(p ->> 'status', ''), 'open');
begin
  perform app._social_staff(p_staff);
  return (select coalesce(jsonb_agg(rw order by o1, o2 nulls last, o3 desc), '[]') from (
    select jsonb_build_object('id', i.id, 'channel', i.channel_id, 'channel_name', ch.name, 'kind', i.kind, 'author', i.author, 'body', i.body, 'at', i.received_at, 'route', i.route, 'why', i.why,
             'status', i.status, 'reply_text', i.reply_text, 'auto', i.reply_auto, 'by', (select name from pb.staff where id = i.reply_by), 'replied_at', i.replied_at, 'due_at', i.due_at,
             'mins_left', case when i.status = 'open' then floor(extract(epoch from (i.due_at - now())) / 60)::int end, 'error', i.send_error) as rw,
           case when i.status = 'open' then 0 else 1 end o1, case when i.status = 'open' then i.due_at end o2, i.received_at o3
      from pb.social_inbox i join pb.social_channel ch on ch.id = i.channel_id
     where i.received_at > now() - interval '45 days' and (case v_st when 'open' then i.status = 'open' when 'auto' then i.reply_auto when 'all' then true else i.status = v_st end)
     order by 2, 3, 4 limit 200) x);
end $$;
create function app._adm_social_inbox_reply(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_text text := btrim(coalesce(p ->> 'body', ''));
begin
  perform app._social_staff(p_staff);
  if length(v_text) < 2 then raise exception 'Write the reply.' using errcode = '22023'; end if;
  if length(v_text) > 1000 then raise exception 'The reply is longer than 1000 characters.' using errcode = '22023'; end if;
  update pb.social_inbox set status = 'reply_queued', reply_text = v_text, reply_auto = false, reply_by = p_staff, send_attempts = 0 where id = nullif(p ->> 'id', '')::uuid and status = 'open';
  if not found then raise exception 'That message is not waiting for a reply.' using errcode = '22023'; end if;
  perform app._bump('social');
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_social_inbox_close(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._social_staff(p_staff);
  update pb.social_inbox set status = 'closed', reply_by = p_staff, replied_at = now() where id = nullif(p ->> 'id', '')::uuid and status = 'open';
  if not found then raise exception 'That message is not waiting for a reply.' using errcode = '22023'; end if;
  perform app._bump('social');
  return jsonb_build_object('ok', true);
end $$;

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'social_media_rules', '_adm_social_media_rules'), ('staff_read', 'social_media_file', '_adm_social_media_file'),
  ('staff_do', 'social_media_set', '_adm_social_media_set'), ('staff_do', 'social_media_clear', '_adm_social_media_clear'),
  ('staff_read', 'social_inbox', '_adm_social_inbox'), ('staff_do', 'social_inbox_reply', '_adm_social_inbox_reply'), ('staff_do', 'social_inbox_close', '_adm_social_inbox_close');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 35, applied_at = now();
