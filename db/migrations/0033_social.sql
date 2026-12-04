-- 0033 social publishing (CARD_SPEC 7): a monthly calendar made on the 20th, staff approval per post and per channel,
-- the crypto-content linter with disclaimers the writer cannot remove, publishing through each channel's adapter (X,
-- the Telegram channel, Instagram, Facebook, Threads, TikTok with a manual fallback), organic and paid (paid is a boost or
-- ad request the team carries out), the kill switch, and the results pulled back to tune the next month.
-- Rule: nothing is published without an approval record for that exact text. New code: no CarmaCars row covers it.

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
  ('social_paused', 'false', 'Pause all scheduled social posts', 'social', 'switch', false),
  ('social_tz', '"America/Toronto"', 'Time zone of the main audience (posting times)', 'social', 'text', false),
  ('social_times', '{"x": "12:30", "telegram_channel": "10:00", "instagram": "18:00", "facebook": "18:00", "threads": "12:30", "tiktok": "19:00"}', 'Default posting time per channel (24h, audience time zone)', 'social', 'longtext', false),
  ('social_x_cap_usd', '15', 'Monthly spend cap alert for X posts and reads (USD)', 'social', 'number', false),
  ('social_x_post_cents', '1.5', 'X cost of a text post (cents)', 'social', 'number', false),
  ('social_x_link_cents', '20', 'X cost of a post with a link (cents)', 'social', 'number', false),
  ('social_meta_paid_ok', 'false', 'Meta has given written permission for crypto ads (D10)', 'social', 'switch', false),
  ('social_paid_blocked_geo', '"GB,UK,AT,BE,BG,HR,CY,CZ,DK,EE,FI,FR,DE,GR,HU,IE,IT,LV,LT,LU,MT,NL,PL,PT,RO,SK,SI,ES,SE,AU"', 'Countries never targeted by paid or influencer crypto promotion', 'social', 'text', false),
  ('social_issuer_line', '""', 'Card issuer line for card product posts (empty until the issuer allows naming it)', 'social', 'text', false)
on conflict (key) do nothing;

-- ------------------------------------------------------------------------------------------------ channels, mix, disclaimers
create table pb.social_channel (
  id text primary key check (id in ('x', 'telegram_channel', 'instagram', 'facebook', 'threads', 'tiktok')), name text not null, handle text check (length(handle) <= 60),
  status text not null default 'off' check (status in ('off', 'connected', 'expired', 'error')), mode text not null default 'api' check (mode in ('api', 'manual')),
  max_chars int not null check (max_chars between 50 and 70000), max_tags int not null default 5, audited boolean not null default true,
  token_expires_at timestamptz, quota_left int, last_publish_at timestamptz, last_error text check (length(last_error) <= 300), updated_at timestamptz not null default now()
);
insert into pb.social_channel (id, name, max_chars, max_tags, audited, mode) values
  ('x', 'X', 280, 3, true, 'api'), ('telegram_channel', 'Telegram channel', 4096, 0, true, 'api'), ('instagram', 'Instagram', 2200, 5, true, 'api'),
  ('facebook', 'Facebook Page', 5000, 5, true, 'api'), ('threads', 'Threads', 500, 0, true, 'api'), ('tiktok', 'TikTok', 2200, 5, false, 'manual');
create table pb.social_pillar (
  key text primary key check (key ~ '^[a-z_]{2,20}$'), name text not null, share int not null check (share between 0 and 100), second_approval boolean not null default false, sort int not null default 10
);
insert into pb.social_pillar (key, name, share, second_approval, sort) values
  ('product', 'Product and how-to', 30, false, 1), ('rewards', 'Rewards and perks', 20, true, 2), ('trust', 'Trust and transparency', 15, false, 3),
  ('culture', 'Culture and the pig', 20, false, 4), ('community', 'Community and referral', 15, true, 5);
create table pb.social_disclaimer (
  key text primary key check (key ~ '^[a-z_]{2,20}$'), short_text text not null check (length(short_text) between 3 and 200), full_text text not null check (length(full_text) between 3 and 400),
  pattern text, sort int not null default 10
);
insert into pb.social_disclaimer (key, short_text, full_text, pattern, sort) values
  ('funding', 'Crypto prices are volatile. 4% funding fee applies.', 'Crypto prices are volatile. Card balances are in USD after conversion. 4% funding fee applies.', '(crypto|usdt|usdc|btc|bitcoin|eth|ethereum|solana|tron|top[ -]?up|fund)', 1),
  ('rewards', 'Points terms apply: piggybank.cards/rewards-terms', 'Points have no cash value except as stated in the Rewards Terms. Terms apply: piggybank.cards/rewards-terms', '(points?|referr|reward|leaderboard|cashback)', 2),
  ('concierge', 'Savings vs. public retail price; availability varies.', 'Savings vs. public retail price at time of quote; availability varies.', '(concierge|saved|savings|instead of)', 3),
  ('giveaway', 'No purchase necessary. Rules: piggybank.cards/giveaway-rules', 'No purchase necessary. Official rules: piggybank.cards/giveaway-rules. Void where prohibited. Canadian entrants answer a skill-testing question.', '(giveaway|win a|prize|contest)', 4),
  ('paid', '#ad', '#ad (paid partnership)', null, 5),
  ('issuer', '{issuer}', '{issuer}', '(\mcard\M|virtual card|physical card)', 6);
-- phrases the linter blocks (CARD_SPEC 7.3); an approver can let one through only with a second approval
create table pb.social_phrase (pattern text primary key, why text not null check (length(why) between 5 and 160));
insert into pb.social_phrase (pattern, why) values
  ('\m(guaranteed|risk[- ]free|passive income|to the moon)\M', 'No promises of returns or safety.'), ('\m[0-9.]+ ?% ?apy\M|\mearn [0-9.]+ ?%', 'No returns or APY claims.'),
  ('\m(price prediction|will (hit|reach) \$|buy (now|the dip)|investment advice)', 'No price predictions or investment advice.'),
  ('\mcredit card\M', 'Say card, debit or prepaid: the program is not credit.'),
  ('\manonymous(ly)?\M', 'Say "no paperwork to sign up", never anonymous.'),
  ('\m(never declined|works everywhere)\M', 'No promise of approvals; cite the measured rate from the transparency page.'),
  ('\msend (crypto|usdt|btc|eth) to (enter|win)', 'Never "send crypto to enter": it is the main scam pattern.'),
  ('\m(dm|message) (us|me) (first|for support)\M', 'We never DM first. Point to the official bot.');

-- ------------------------------------------------------------------------------------------------ calendar, posts, variants
create table pb.social_calendar (
  id uuid primary key default gen_random_uuid(), month date not null unique check (extract(day from month) = 1), rationale text not null default '' check (length(rationale) <= 4000),
  mix jsonb not null default '{}', status text not null default 'draft' check (status in ('draft', 'approved')), generated_at timestamptz not null default now(), generated_by uuid references pb.staff
);
create index social_calendar_by on pb.social_calendar (generated_by);
create table pb.social_idea (
  id bigint generated always as identity primary key, pillar text not null references pb.social_pillar, format text not null check (format in ('video', 'image', 'text', 'telegram')),
  title text not null check (length(title) between 3 and 120), caption text not null check (length(caption) between 10 and 2000), media_brief text check (length(media_brief) <= 500), active boolean not null default true
);
create index social_idea_pillar on pb.social_idea (pillar);
insert into pb.social_idea (pillar, format, title, caption, media_brief) values
  ('product', 'video', 'Top up with USDT in 60 seconds', 'Top up your PiggyBank card with USDT in about a minute: pick the coin, see exactly what lands, send. That is it.', '15s screen recording of the bot top-up, pig waves at the end'),
  ('product', 'text', 'Freeze in one tap', 'Lost your card? Tap /freeze in the bot. Every card stops at once. Tap again when you find it.', null),
  ('product', 'image', 'The numberless card', 'No number on the card. The details live behind your PIN, for 60 seconds, only on your screen.', 'Pink numberless card on a plain background'),
  ('rewards', 'image', 'How points work', 'Spend with your card and earn points: 1x on Piglet, 2x on Truffle, 4x on Vault. Use them as card balance or at the concierge.', 'Three cards fanned out, points counter'),
  ('rewards', 'video', 'Concierge savings', 'A real concierge order: paid less than the public price, with the receipt to show it.', 'Before and after receipt, blurred personal details'),
  ('trust', 'text', 'This month in numbers', 'Our monthly transparency figures are up: approval rate, uptime and how fast we answer. See them on piggybank.cards/transparency.', null),
  ('trust', 'image', 'The only fee', 'One fee: 4% when you fund the card. No monthly fee on Piglet. The fees page lists every line.', 'Simple fee table graphic'),
  ('culture', 'video', 'The pig reacts', 'When the coffee is paid before you even finish ordering. Oink.', 'Pig mascot reel, 8 seconds'),
  ('culture', 'image', 'Pig meme of the week', 'Me checking the bot after every payment because the alert is instant.', 'Meme template with the pig'),
  ('community', 'telegram', 'AMA in the group', 'AMA in our Telegram group this Thursday: ask the team anything about cards, top-ups and rewards.', null),
  ('community', 'text', 'Leaderboard shout-out', 'This month''s referral leaderboard is up. Shout-out to everyone who opted in. Invite friends from /refer in the bot.', null),
  ('product', 'telegram', 'Poll: what next', 'Which coin should we add next for top-ups? Vote in the poll below.', null);
create table pb.social_post (
  id uuid primary key default gen_random_uuid(), calendar_id uuid references pb.social_calendar on delete cascade, pillar text not null references pb.social_pillar,
  format text not null check (format in ('video', 'image', 'text', 'telegram')), kind text not null default 'organic' check (kind in ('organic', 'paid')),
  title text not null check (length(title) between 3 and 120), media_brief text check (length(media_brief) <= 500), media_key text check (media_key ~ '^social/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(jpg|png|mp4)$'),
  link text check (link ~ '^https://piggybank\.cards(/[a-z0-9/_-]*)?$'), scheduled_at timestamptz not null, created_by uuid references pb.staff, created_at timestamptz not null default now()
);
create index social_post_calendar on pb.social_post (calendar_id);
create index social_post_by on pb.social_post (created_by);
create index social_post_time on pb.social_post (scheduled_at);
create index social_post_pillar on pb.social_post (pillar);
create table pb.social_variant (
  id uuid primary key default gen_random_uuid(), post_id uuid not null references pb.social_post on delete cascade, channel_id text not null references pb.social_channel,
  caption text not null check (length(caption) between 1 and 5000), hashtags text[] not null default '{}' check (cardinality(hashtags) <= 10), alt_text text check (length(alt_text) <= 500),
  disclaimer_keys text[] not null default '{}', disclaimer_off text[] not null default '{}', final_text text not null default '', text_hash text not null default '',
  lint jsonb not null default '{"errors": [], "warnings": []}', override boolean not null default false, second_needed boolean not null default false,
  status text not null default 'draft' check (status in ('draft', 'review', 'changes', 'approved', 'scheduled', 'publishing', 'published', 'failed', 'missed', 'manual_task')),
  scheduled_at timestamptz not null, platform_post_id text check (length(platform_post_id) <= 120), url text check (url ~ '^https://[^ ]{4,250}$'), published_at timestamptz,
  attempts int not null default 0, next_try_at timestamptz, last_error text check (length(last_error) <= 300), updated_at timestamptz not null default now(),
  unique (post_id, channel_id)
);
create index social_variant_channel on pb.social_variant (channel_id);
create index social_variant_due on pb.social_variant (scheduled_at) where status in ('scheduled', 'review', 'draft', 'changes', 'approved');
create table pb.social_approval (
  id bigint generated always as identity primary key, variant_id uuid not null references pb.social_variant on delete cascade, approver_id uuid not null references pb.staff,
  decision text not null check (decision in ('approve', 'changes')), second boolean not null default false, text_hash text not null check (text_hash ~ '^[0-9a-f]{64}$'),
  note text check (length(note) <= 400), decided_at timestamptz not null default now()
);
create index social_approval_variant on pb.social_approval (variant_id);
create index social_approval_by on pb.social_approval (approver_id);
create table pb.social_paid (
  id uuid primary key default gen_random_uuid(), variant_id uuid not null references pb.social_variant on delete cascade, kind text not null check (kind in ('boost', 'ad', 'influencer')),
  budget_cents bigint not null check (budget_cents between 100 and 10000000), days int not null default 7 check (days between 1 and 60), geo text[] not null check (cardinality(geo) between 1 and 40),
  status text not null default 'requested' check (status in ('requested', 'approved', 'running', 'done', 'refused')), note text check (length(note) <= 400), spent_cents bigint not null default 0,
  requested_by uuid not null references pb.staff, decided_by uuid references pb.staff, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index social_paid_variant on pb.social_paid (variant_id);
create index social_paid_requested on pb.social_paid (requested_by);
create index social_paid_decided on pb.social_paid (decided_by);
create table pb.social_metric (
  variant_id uuid not null references pb.social_variant on delete cascade, day date not null, impressions int not null default 0, engagements int not null default 0, clicks int not null default 0,
  follows int not null default 0, video_completion numeric(5, 2), signups int not null default 0, topups int not null default 0, primary key (variant_id, day)
);
create table pb.social_spend (channel_id text not null references pb.social_channel, month date not null, cost_cents numeric(12, 2) not null default 0, primary key (channel_id, month));
insert into app.audit_tables values ('social_variant'), ('social_approval'), ('social_paid'), ('social_channel');

-- ------------------------------------------------------------------------------------------------ the linter
-- The disclaimers a text needs (by pillar, kind and words), the rendered text exactly as it goes out, and the findings.
create function app._social_render(v pb.social_variant) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare p pb.social_post; ch pb.social_channel; d pb.social_disclaimer; v_keys text[] := '{}'; v_disc text := ''; v_text text; v_err jsonb := '[]'; v_warn jsonb := '[]'; r pb.social_phrase;
  v_tags text := ''; v_issuer text := app._setting_text('social_issuer_line', ''); v_body text; v_local timestamptz;
begin
  select * into p from pb.social_post where id = v.post_id;
  select * into ch from pb.social_channel where id = v.channel_id;
  v_body := lower(v.caption || ' ' || p.title);
  for d in select * from pb.social_disclaimer order by sort loop
    if (d.key = 'paid' and p.kind = 'paid') or (d.key = 'rewards' and p.pillar in ('rewards', 'community')) or (d.key = 'giveaway' and v_body ~ coalesce(d.pattern, '^$'))
       or (d.key not in ('paid', 'giveaway', 'issuer') and d.pattern is not null and v_body ~ d.pattern) or (d.key = 'issuer' and v_issuer <> '' and v_body ~ d.pattern) then
      if not (d.key = any (v.disclaimer_off)) and not (d.key = any (v_keys)) then
        v_keys := v_keys || d.key;
        v_disc := v_disc || ' ' || replace(case when v.channel_id in ('x', 'threads') then d.short_text else d.full_text end, '{issuer}', v_issuer);
      end if;
    end if;
  end loop;
  if ch.max_tags > 0 and cardinality(v.hashtags) > 0 then v_tags := ' ' || array_to_string(array(select '#' || regexp_replace(t, '^#', '') from unnest(v.hashtags[1:ch.max_tags]) t), ' '); end if;
  v_text := btrim(v.caption) || case when p.link is not null and v.channel_id <> 'instagram' then E'\n' || p.link || '?utm_source=' || v.channel_id || '&utm_medium=social&utm_campaign=' || to_char(p.scheduled_at, 'YYYYMM') else '' end
            || v_tags || case when v_disc <> '' then E'\n' || btrim(v_disc) else '' end;
  -- findings
  if length(v_text) > ch.max_chars then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'length', 'msg', ch.name || ' takes ' || ch.max_chars || ' characters; this is ' || length(v_text) || '.')); end if;
  if cardinality(v.hashtags) > ch.max_tags and ch.max_tags > 0 then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'tags', 'msg', 'Only the first ' || ch.max_tags || ' hashtags are used on ' || ch.name || '.')); end if;
  for r in select * from pb.social_phrase loop
    if v_body ~* r.pattern then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'phrase', 'msg', r.why)); end if;
  end loop;
  if v_body ~* '\m(zero|no) fees?\M' and v_text !~ '4%' then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'phrase', 'msg', 'A "no fees" claim must name the 4% funding fee next to it.')); end if;
  if v_body ~* '\m(only|just) [0-9]+ (vault|cards?) left\M' then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'scarcity', 'msg', 'Use the live Vault count from Admin, never a made-up number.')); end if;
  if v.channel_id = 'x' and p.link is not null then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'cost', 'msg', 'A link makes this X post cost about ' || app._setting_num('social_x_link_cents', 20) || ' cents. Use the pinned post when the link is not needed.')); end if;
  if p.kind = 'paid' and p.pillar <> 'trust' and v.channel_id in ('instagram', 'facebook', 'threads') and not app._setting_on('social_meta_paid_ok') then
    v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'paid_meta', 'msg', 'Paid crypto posts on Meta wait for Meta''s written permission (D10).'));
  end if;
  v_local := v.scheduled_at at time zone app._setting_text('social_tz', 'America/Toronto');
  if v.channel_id = 'telegram_channel' and (extract(hour from v_local) >= 22 or extract(hour from v_local) < 8) then v_err := v_err || jsonb_build_array(jsonb_build_object('code', 'quiet', 'msg', 'Telegram posts never go out between 22:00 and 08:00.')); end if;
  if v.channel_id = 'tiktok' then v_warn := v_warn || jsonb_build_array(jsonb_build_object('code', 'tiktok', 'msg', 'Turn on the commercial-content disclosure and check the music rights.')); end if;
  return jsonb_build_object('text', v_text, 'keys', to_jsonb(v_keys), 'errors', v_err, 'warnings', v_warn, 'chars', length(v_text), 'max', ch.max_chars,
    'second', p.pillar in (select key from pb.social_pillar where second_approval) or p.kind = 'paid' or v_body ~ '(\m(fees?|rates?|promo\w*|giveaways?|prizes?|discounts?)\M|%)');
end $$;
-- every edit renders again; any change to the text after an approval sends it back to review
create function app._social_variant_lint() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r jsonb := app._social_render(new);
begin
  new.final_text := r ->> 'text'; new.text_hash := encode(public.digest(new.final_text, 'sha256'), 'hex');
  new.disclaimer_keys := array(select jsonb_array_elements_text(r -> 'keys')); new.lint := jsonb_build_object('errors', r -> 'errors', 'warnings', r -> 'warnings');
  new.second_needed := (r ->> 'second')::boolean or (new.override and exists (select 1 from jsonb_array_elements(r -> 'errors') e where e ->> 'code' = 'phrase'));
  if tg_op = 'UPDATE' and new.text_hash <> old.text_hash and old.status in ('approved', 'scheduled', 'failed') then new.status := 'review'; new.platform_post_id := null; end if;
  new.updated_at := now();
  return new;
end $$;
create trigger social_variant_lint before insert or update of caption, hashtags, alt_text, disclaimer_off, scheduled_at, override on pb.social_variant for each row execute function app._social_variant_lint();
-- a post's title, link or kind changed: render its variants again
create function app._social_post_touch() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.social_variant set scheduled_at = new.scheduled_at where post_id = new.id;
  return null;
end $$;
create trigger social_post_touch after update of title, link, kind, pillar, scheduled_at on pb.social_post for each row execute function app._social_post_touch();

-- ------------------------------------------------------------------------------------------------ generating the month
-- Slots by the cadence defaults (X and Threads daily, the Telegram channel four times a week, Instagram and Facebook
-- four times a week, TikTok four times a week), pillars spread by share (largest remainder), times from settings.
-- Last month's results move each pillar by up to 10 points toward what brought sign-ups and engagement.
create function app._social_mix(p_month date) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_avg numeric; v_out jsonb := '{}'; v_why text := ''; v_total int := 0; v_k text; v_n numeric;
begin
  select avg(score) into v_avg from (select p.pillar, sum(m.engagements + 50 * m.signups + 100 * m.topups)::numeric / greatest(count(distinct v.id), 1) score
    from pb.social_metric m join pb.social_variant v on v.id = m.variant_id join pb.social_post p on p.id = v.post_id
   where p.scheduled_at >= (p_month - interval '1 month') and p.scheduled_at < p_month group by p.pillar) s;
  for r in select k.key, k.share, s.score from pb.social_pillar k left join (select p.pillar, sum(m.engagements + 50 * m.signups + 100 * m.topups)::numeric / greatest(count(distinct v.id), 1) score
      from pb.social_metric m join pb.social_variant v on v.id = m.variant_id join pb.social_post p on p.id = v.post_id
     where p.scheduled_at >= (p_month - interval '1 month') and p.scheduled_at < p_month group by p.pillar) s on s.pillar = k.key order by k.sort loop
    v_n := r.share;
    if v_avg > 0 and r.score is not null then
      v_n := greatest(0, r.share + greatest(-10, least(10, round((r.score - v_avg) / v_avg * 10))));
      if v_n <> r.share then v_why := v_why || r.key || ' ' || case when v_n > r.share then '+' else '' end || (v_n - r.share) || ' points (results ' || round(r.score) || ' vs average ' || round(v_avg) || '). '; end if;
    end if;
    v_out := v_out || jsonb_build_object(r.key, v_n); v_total := v_total + v_n;
  end loop;
  -- back to 100
  for v_k in select key from jsonb_each(v_out) loop v_out := v_out || jsonb_build_object(v_k, round((v_out ->> v_k)::numeric * 100 / greatest(v_total, 1))); end loop;
  return jsonb_build_object('mix', v_out, 'why', coalesce(nullif(v_why, ''), case when v_avg is null then 'No results from last month yet: the default mix is used.' else 'Last month''s pillars performed evenly: the mix stays.' end));
end $$;
create function app._social_at(p_day date, p_channel text) returns timestamptz language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (p_day::text || ' ' || coalesce(app._setting('social_times') ->> p_channel, '12:00'))::timestamp at time zone app._setting_text('social_tz', 'America/Toronto')
$$;
create function app._social_generate(p_month date, p_staff uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_cal uuid; m jsonb := app._social_mix(p_month); v_day date; v_slots text[]; v_slot text; v_pillars text[] := '{}'; v_i int := 0; v_n int; i pb.social_idea; v_post uuid; v_fmt text; k record;
  v_rem jsonb := '{}'; v_count int := 0; v_chan text[]; c text; v_dow int;
begin
  if p_month <> date_trunc('month', p_month)::date then raise exception 'A calendar starts on the first of a month.' using errcode = '22023'; end if;
  if exists (select 1 from pb.social_calendar where month = p_month) then raise exception 'That month already has a calendar.' using errcode = '22023'; end if;
  insert into pb.social_calendar (month, rationale, mix, generated_by) values (p_month, m ->> 'why', m -> 'mix', p_staff) returning id into v_cal;
  -- the slots of the month: one per day for X and Threads; four days a week a video for Instagram, Facebook and TikTok; four a Telegram post
  for v_day in select d::date from generate_series(p_month, (p_month + interval '1 month' - interval '1 day')::date, interval '1 day') d loop
    v_dow := extract(isodow from v_day);
    v_slots := v_slots || ('text:' || v_day);
    if v_dow in (1, 3, 5, 6) then v_slots := v_slots || ('video:' || v_day); end if;
    if v_dow in (2, 4, 6, 7) then v_slots := v_slots || ('telegram:' || v_day); end if;
  end loop;
  v_n := cardinality(v_slots);
  -- pillars in proportion to the mix, spread evenly over the month
  for k in select key, (m -> 'mix' ->> key)::numeric share from pb.social_pillar order by sort loop
    v_pillars := v_pillars || array_fill(k.key, array[floor(k.share * v_n / 100)::int]);
    v_rem := v_rem || jsonb_build_object(k.key, k.share * v_n / 100 - floor(k.share * v_n / 100));
  end loop;
  while cardinality(v_pillars) < v_n loop
    select key into c from jsonb_each_text(v_rem) order by value::numeric desc, key limit 1;
    v_pillars := v_pillars || c; v_rem := v_rem || jsonb_build_object(c, -1);
  end loop;
  select array_agg(x order by (abs(hashtext(x || o::text)) % 1000), o) into v_pillars from unnest(v_pillars) with ordinality u(x, o);
  foreach v_slot in array v_slots loop
    v_i := v_i + 1;
    v_fmt := split_part(v_slot, ':', 1); v_day := split_part(v_slot, ':', 2)::date;
    select * into i from pb.social_idea where active and pillar = v_pillars[v_i] and (format = v_fmt or (v_fmt = 'text' and format in ('text', 'image'))) order by (abs(hashtext(id::text || v_day::text)) % 1000) limit 1;
    if i.id is null then select * into i from pb.social_idea where active and pillar = v_pillars[v_i] order by (abs(hashtext(id::text || v_day::text)) % 1000) limit 1; end if;
    if i.id is null then continue; end if;
    v_chan := case v_fmt when 'text' then array['x', 'threads'] when 'video' then array['instagram', 'facebook', 'tiktok'] else array['telegram_channel'] end;
    insert into pb.social_post (calendar_id, pillar, format, title, media_brief, scheduled_at, created_by)
    values (v_cal, i.pillar, case when v_fmt = 'text' then i.format else v_fmt end, i.title, i.media_brief, app._social_at(v_day, v_chan[1]), p_staff) returning id into v_post;
    foreach c in array v_chan loop
      insert into pb.social_variant (post_id, channel_id, caption, hashtags, scheduled_at)
      values (v_post, c, case when c = 'x' and length(i.caption) > 200 then left(i.caption, 197) || '...' else i.caption end,
              case when c in ('x') then array['PiggyBank', 'crypto'] when c in ('instagram', 'facebook', 'tiktok') then array['PiggyBank', 'cryptocard', 'oink'] else '{}' end, app._social_at(v_day, c));
      v_count := v_count + 1;
    end loop;
  end loop;
  perform app._staff_alert('Social calendar for ' || to_char(p_month, 'FMMonth YYYY') || ' is ready for review', v_count || ' posts across channels. ' || left(m ->> 'why', 200), '/admin/social?view=queue', 'socialcal:' || p_month, 'social');
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'calendar', v_cal, 'variants', v_count, 'why', m ->> 'why');
end $$;

-- ------------------------------------------------------------------------------------------------ approval
create function app._social_staff(p_staff uuid) returns pb.staff language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff;
begin
  select * into s from pb.staff where id = p_staff and status = 'active';
  if s.id is null or not (s.role in ('admin', 'super_admin') or s.social_approver) then raise exception 'Social approval is for Admins and social approvers.' using errcode = '42501'; end if;
  return s;
end $$;
-- approve one variant: the exact text hash is recorded; a second approval (owner or compliance, another person) where needed
create function app._adm_social_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.staff := app._social_staff(p_staff); v pb.social_variant; v_first int; v_dec text := coalesce(p ->> 'decision', 'approve'); v_second boolean := false;
begin
  select * into v from pb.social_variant where id = nullif(p ->> 'id', '')::uuid for update;
  if v.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'review', 'changes', 'approved') then raise exception 'This post is % and cannot be decided now.', v.status using errcode = '22023'; end if;
  if v_dec not in ('approve', 'changes') then raise exception 'Approve or ask for changes.' using errcode = '22023'; end if;
  if v_dec = 'changes' then
    if length(coalesce(btrim(p ->> 'note'), '')) < 3 then raise exception 'Say what to change.' using errcode = '22023'; end if;
    insert into pb.social_approval (variant_id, approver_id, decision, text_hash, note) values (v.id, p_staff, 'changes', v.text_hash, left(btrim(p ->> 'note'), 400));
    update pb.social_variant set status = 'changes' where id = v.id;
    perform app._bump('social');
    return jsonb_build_object('ok', true, 'status', 'changes');
  end if;
  if p ->> 'hash' is distinct from v.text_hash then raise exception 'The text changed while you were reading it. Look again.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(v.lint -> 'errors') e where e ->> 'code' <> 'phrase' or not v.override) then raise exception 'Fix the linter findings first.' using errcode = '22023'; end if;
  select count(*) into v_first from pb.social_approval where variant_id = v.id and decision = 'approve' and text_hash = v.text_hash and not second;
  if v_first > 0 then
    if not v.second_needed then raise exception 'This post is already approved.' using errcode = '22023'; end if;
    if exists (select 1 from pb.social_approval where variant_id = v.id and decision = 'approve' and text_hash = v.text_hash and approver_id = p_staff) then raise exception 'The second approval comes from another person.' using errcode = '42501'; end if;
    if not (s.role = 'super_admin' or s.compliance) then raise exception 'The second approval is for the owner or the compliance role.' using errcode = '42501'; end if;
    v_second := true;
  end if;
  insert into pb.social_approval (variant_id, approver_id, decision, second, text_hash) values (v.id, p_staff, 'approve', v_second, v.text_hash);
  if not v.second_needed or v_second then
    update pb.social_variant set status = case when scheduled_at > now() then 'scheduled' else 'approved' end where id = v.id returning * into v;
  else
    update pb.social_variant set status = 'review' where id = v.id returning * into v;
    perform app._staff_alert('Social post needs a second approval', left(v.final_text, 200), '/admin/social?view=queue&id=' || v.id, 'soc2:' || v.id || ':' || v.text_hash, 'admins');
  end if;
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'status', v.status, 'second_needed', v.second_needed and not v_second);
end $$;
create function app._adm_social_edit(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.social_variant; s pb.staff; v_off text[];
begin
  select * into v from pb.social_variant where id = nullif(p ->> 'id', '')::uuid for update;
  if v.id is null then raise exception 'That post was not found.' using errcode = 'P0002'; end if;
  if v.status in ('publishing', 'published') then raise exception 'A published post cannot be edited.' using errcode = '22023'; end if;
  select * into s from pb.staff where id = p_staff;
  v_off := case when p ? 'disclaimer_off' then array(select jsonb_array_elements_text(p -> 'disclaimer_off')) else v.disclaimer_off end;
  -- only the compliance role (or the owner) may remove a required disclaimer or let a blocked phrase through
  if (v_off is distinct from v.disclaimer_off or coalesce((p ->> 'override')::boolean, v.override) <> v.override) and not (s.role = 'super_admin' or s.compliance) then
    raise exception 'Only the compliance role can remove a disclaimer or let a blocked phrase through.' using errcode = '42501';
  end if;
  if p ? 'caption' and length(btrim(p ->> 'caption')) < 1 then raise exception 'Write the caption.' using errcode = '22023'; end if;
  update pb.social_variant set caption = coalesce(nullif(btrim(p ->> 'caption'), ''), caption),
         hashtags = case when p ? 'hashtags' then array(select left(regexp_replace(btrim(t), '[^A-Za-z0-9_]', '', 'g'), 40) from unnest(string_to_array(p ->> 'hashtags', ',')) t where btrim(t) <> '') else hashtags end,
         alt_text = case when p ? 'alt_text' then left(nullif(btrim(p ->> 'alt_text'), ''), 500) else alt_text end, disclaimer_off = v_off, override = coalesce((p ->> 'override')::boolean, override),
         scheduled_at = coalesce(nullif(p ->> 'at', '')::timestamptz, scheduled_at),
         status = case when status in ('draft', 'changes') and coalesce((p ->> 'submit')::boolean, false) then 'review' else status end
   where id = v.id returning * into v;
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'status', v.status, 'lint', v.lint);
end $$;
create function app._adm_social_queue(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'post', sp.id, 'title', sp.title, 'pillar', sp.pillar, 'format', sp.format, 'kind', sp.kind, 'channel', v.channel_id, 'channel_name', ch.name, 'caption', v.caption,
      'hashtags', array_to_string(v.hashtags, ', '), 'alt_text', v.alt_text, 'final_text', v.final_text, 'hash', v.text_hash, 'chars', length(v.final_text), 'max', ch.max_chars, 'lint', v.lint,
      'disclaimers', v.disclaimer_keys, 'disclaimer_off', v.disclaimer_off, 'override', v.override, 'second_needed', v.second_needed, 'status', v.status, 'at', v.scheduled_at, 'media_brief', sp.media_brief, 'url', v.url,
      'approvals', (select coalesce(jsonb_agg(jsonb_build_object('by', (select name from pb.staff where id = a.approver_id), 'decision', a.decision, 'second', a.second, 'note', a.note, 'at', a.decided_at, 'current', a.text_hash = v.text_hash) order by a.decided_at), '[]') from pb.social_approval a where a.variant_id = v.id),
      'mine_approved', exists (select 1 from pb.social_approval a where a.variant_id = v.id and a.approver_id = p_staff and a.decision = 'approve' and a.text_hash = v.text_hash))
    order by v.scheduled_at, ch.id), '[]')
  from pb.social_variant v join pb.social_post sp on sp.id = v.post_id join pb.social_channel ch on ch.id = v.channel_id
  where (nullif(p ->> 'id', '') is null or v.id = (p ->> 'id')::uuid)
    and case coalesce(nullif(p ->> 'status', ''), 'open') when 'open' then v.status in ('draft', 'review', 'changes') when 'all' then true else v.status = p ->> 'status' end
    and v.scheduled_at >= coalesce(nullif(p ->> 'from', '')::timestamptz, now() - case when p ->> 'status' in ('all', 'published', 'missed', 'failed') then interval '40 days' else interval '3 days' end) and v.scheduled_at < coalesce(nullif(p ->> 'to', '')::timestamptz, now() + interval '45 days')
$$;
create function app._adm_social_generate(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._social_staff(p_staff);
  return app._social_generate(coalesce(nullif(p ->> 'month', '')::date, (date_trunc('month', now() at time zone 'America/Toronto') + interval '1 month')::date), p_staff);
end $$;
-- a post written by hand (organic or paid), outside the monthly calendar
create function app._adm_social_post_new(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_post uuid; c text; n int := 0;
  -- a time with no zone (the form's date and time picker) is in the audience's time zone
  v_at timestamptz := case when nullif(p ->> 'at', '') is null then null when p ->> 'at' ~ '(Z|[+-][0-9]{2}(:?[0-9]{2})?)$' then (p ->> 'at')::timestamptz
                           else (p ->> 'at')::timestamp at time zone app._setting_text('social_tz', 'America/Toronto') end;
begin
  if v_at is null or v_at < now() + interval '10 minutes' then raise exception 'Pick a time at least 10 minutes from now.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.social_pillar where key = p ->> 'pillar') then raise exception 'Choose a pillar.' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'caption'), '')) < 10 then raise exception 'Write a caption of at least 10 characters.' using errcode = '22023'; end if;
  -- channels as a list, or as the form's ch_<channel> switches
  if jsonb_typeof(p -> 'channels') is distinct from 'array' then
    p := p || jsonb_build_object('channels', (select coalesce(jsonb_agg(substr(k, 4)), '[]') from jsonb_object_keys(p) k where k like 'ch\_%' and (p ->> k) = 'true'));
  end if;
  if jsonb_array_length(p -> 'channels') = 0 then raise exception 'Choose at least one channel.' using errcode = '22023'; end if;
  insert into pb.social_post (pillar, format, kind, title, media_brief, link, scheduled_at, created_by)
  values (p ->> 'pillar', coalesce(nullif(p ->> 'format', ''), 'text'), coalesce(nullif(p ->> 'kind', ''), 'organic'), left(coalesce(nullif(btrim(p ->> 'title'), ''), left(btrim(p ->> 'caption'), 60)), 120),
          nullif(btrim(p ->> 'media_brief'), ''), nullif(btrim(p ->> 'link'), ''), v_at, p_staff) returning id into v_post;
  for c in select jsonb_array_elements_text(p -> 'channels') loop
    insert into pb.social_variant (post_id, channel_id, caption, scheduled_at, status) values (v_post, c, btrim(p ->> 'caption'), v_at, 'review'); n := n + 1;
  end loop;
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'post', v_post, 'variants', n);
exception when check_violation or foreign_key_violation then raise exception 'Check the link (piggybank.cards only), the format and the channels.' using errcode = '22023';
end $$;

-- ------------------------------------------------------------------------------------------------ paid
-- A boost or ad request is a record for the team: budget, days and countries; the UK, EU and Australia are never
-- targeted; Meta waits for written permission. Approving it does not spend: a person runs it in the platform.
create function app._adm_social_paid_new(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.social_variant; v_geo text[] := array(select upper(btrim(x)) from unnest(string_to_array(coalesce(p ->> 'geo', ''), ',')) x where btrim(x) <> ''); v_bad text[]; r pb.social_paid;
begin
  select * into v from pb.social_variant where id = nullif(p ->> 'variant', '')::uuid;
  if v.id is null then raise exception 'Choose the post to promote.' using errcode = '22023'; end if;
  if v.status not in ('scheduled', 'approved', 'published') then raise exception 'Only an approved post can be promoted.' using errcode = '22023'; end if;
  if cardinality(v_geo) = 0 then raise exception 'Name the countries (two-letter codes).' using errcode = '22023'; end if;
  v_bad := array(select g from unnest(v_geo) g where g = any (string_to_array(replace(app._setting_text('social_paid_blocked_geo', ''), ' ', ''), ',')));
  if cardinality(v_bad) > 0 then raise exception 'Paid crypto promotion never targets %.', array_to_string(v_bad, ', ') using errcode = '22023'; end if;
  if v.channel_id in ('instagram', 'facebook', 'threads') and not app._setting_on('social_meta_paid_ok') then raise exception 'Paid posts on Meta wait for Meta''s written permission (setting social_meta_paid_ok).' using errcode = '22023'; end if;
  if v.channel_id = 'telegram_channel' then raise exception 'Telegram channel posts are not boosted.' using errcode = '22023'; end if;
  insert into pb.social_paid (variant_id, kind, budget_cents, days, geo, note, requested_by) values (v.id, coalesce(nullif(p ->> 'kind', ''), 'boost'), round(coalesce(nullif(p ->> 'budget_usd', '')::numeric, 0) * 100)::bigint,
    coalesce(nullif(p ->> 'days', '')::int, 7), v_geo, left(nullif(btrim(p ->> 'note'), ''), 400), p_staff) returning * into r;
  perform app._staff_alert('Paid social request: ' || app._usd(r.budget_cents) || ' on ' || v.channel_id, 'For ' || r.days || ' days in ' || array_to_string(v_geo, ', ') || '. A second Admin approves; a person runs it.', '/admin/social?view=paid', 'socpaid:' || r.id, 'admins');
  return jsonb_build_object('ok', true, 'id', r.id);
exception when check_violation then raise exception 'Budget from $1 to $100,000, 1 to 60 days.' using errcode = '22023';
end $$;
create function app._adm_social_paid_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.social_paid; v_to text := p ->> 'status';
begin
  select * into r from pb.social_paid where id = nullif(p ->> 'id', '')::uuid for update;
  if r.id is null then raise exception 'That request was not found.' using errcode = 'P0002'; end if;
  if not (r.status, v_to) in (('requested', 'approved'), ('requested', 'refused'), ('approved', 'running'), ('running', 'done'), ('approved', 'refused')) then raise exception 'A request moves requested, approved, running, done.' using errcode = '22023'; end if;
  if v_to = 'approved' and r.requested_by = p_staff then raise exception 'A second Admin approves paid spend, not the one who asked.' using errcode = '42501'; end if;
  update pb.social_paid set status = v_to, decided_by = case when v_to in ('approved', 'refused') then p_staff else decided_by end, spent_cents = coalesce(round(nullif(p ->> 'spent_usd', '')::numeric * 100)::bigint, spent_cents),
         note = coalesce(left(nullif(btrim(p ->> 'note'), ''), 400), note), updated_at = now() where id = r.id;
  return jsonb_build_object('ok', true);
end $$;
create function app._adm_social_paid(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'variant', r.variant_id, 'channel', v.channel_id, 'title', (select title from pb.social_post where id = v.post_id), 'kind', r.kind, 'budget_cents', r.budget_cents,
      'days', r.days, 'geo', array_to_string(r.geo, ', '), 'status', r.status, 'spent_cents', r.spent_cents, 'note', r.note, 'by', (select name from pb.staff where id = r.requested_by), 'mine', r.requested_by = p_staff, 'at', r.created_at)
    order by r.status in ('done', 'refused'), r.created_at desc), '[]')
  from pb.social_paid r join pb.social_variant v on v.id = r.variant_id
$$;

-- ------------------------------------------------------------------------------------------------ publishing (the server's side)
-- Due: approved for this exact text, the time reached, not paused (by hand, or any status component in a major outage).
create function app._social_paused() returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when app._setting_on('social_paused') then 'paused by the team' when exists (select 1 from pb.status_component where status = 'major_outage') then 'paused: a major outage is on the status page' end
$$;
create function app._social_approved(v pb.social_variant) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.social_approval a where a.variant_id = v.id and a.decision = 'approve' and a.text_hash = v.text_hash and not a.second)
     and (not v.second_needed or exists (select 1 from pb.social_approval a where a.variant_id = v.id and a.decision = 'approve' and a.text_hash = v.text_hash and a.second))
$$;
create function app.social_due(p_limit int default 10) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.social_variant; v_out jsonb := '[]'; ch pb.social_channel; p pb.social_post; v_missed int := 0;
begin
  -- slots that passed without a full approval do not post: they become missed and the team hears
  for v in update pb.social_variant set status = 'missed' where status in ('draft', 'review', 'changes') and scheduled_at < now() - interval '5 minutes' returning * loop
    perform app._staff_alert('Missed social slot: ' || v.channel_id || ' at ' || to_char(v.scheduled_at at time zone app._setting_text('social_tz', 'America/Toronto'), 'Mon DD HH24:MI'), 'It was not approved in time, so it did not post.', '/admin/social?view=queue&status=missed', 'socmiss:' || v.id, 'social');
    v_missed := v_missed + 1;
  end loop;
  update pb.social_variant set status = 'scheduled' where status = 'approved' and scheduled_at > now();
  if app._social_paused() is not null then return jsonb_build_object('paused', app._social_paused(), 'items', '[]'::jsonb, 'missed', v_missed); end if;
  for v in select * from pb.social_variant where status in ('scheduled', 'approved', 'failed') and scheduled_at <= now() and platform_post_id is null and attempts < 5 and coalesce(next_try_at, now()) <= now()
            order by scheduled_at limit least(greatest(p_limit, 1), 50) for update skip locked loop
    if not app._social_approved(v) then continue; end if;   -- belt and braces: never without the approval record
    select * into ch from pb.social_channel where id = v.channel_id;
    select * into p from pb.social_post where id = v.post_id;
    if ch.mode = 'manual' or not ch.audited or ch.status <> 'connected' then
      update pb.social_variant set status = 'manual_task' where id = v.id;
      perform app._staff_alert('Post by hand on ' || ch.name || ': ' || p.title, 'Download the media, copy the caption, check the music rights and the promotional-content switch, then mark it posted with the link.', '/admin/social?view=queue&status=manual_task', 'socman:' || v.id, 'social');
      continue;
    end if;
    update pb.social_variant set status = 'publishing', attempts = attempts + 1 where id = v.id;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v.id, 'channel', v.channel_id, 'text', v.final_text, 'alt_text', v.alt_text, 'format', p.format, 'media_key', p.media_key, 'link', p.link,
      'idempotency', v.id::text || ':' || v.text_hash));
  end loop;
  return jsonb_build_object('paused', null, 'items', v_out, 'missed', v_missed);
end $$;
-- the result: the platform's post id is stored once, so a retry never posts twice; failures back off
create function app.social_done(p_id uuid, p_ok boolean, p_post_id text default null, p_url text default null, p_error text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v pb.social_variant; p pb.social_post; v_cost numeric := 0; v_month date := date_trunc('month', now())::date;
begin
  select * into v from pb.social_variant where id = p_id and status = 'publishing' for update;
  if v.id is null then return false; end if;
  if p_ok then
    update pb.social_variant set status = 'published', platform_post_id = left(p_post_id, 120), url = case when p_url ~ '^https://[^ ]{4,250}$' then p_url end, published_at = now(), last_error = null where id = v.id;
    update pb.social_channel set last_publish_at = now(), last_error = null where id = v.channel_id;
    if v.channel_id = 'x' then
      select * into p from pb.social_post where id = v.post_id;
      v_cost := case when p.link is not null then app._setting_num('social_x_link_cents', 20) else app._setting_num('social_x_post_cents', 1.5) end;
      insert into pb.social_spend (channel_id, month, cost_cents) values ('x', v_month, v_cost) on conflict (channel_id, month) do update set cost_cents = pb.social_spend.cost_cents + excluded.cost_cents;
      if (select cost_cents from pb.social_spend where channel_id = 'x' and month = v_month) > app._setting_num('social_x_cap_usd', 15) * 100 then
        perform app._staff_alert('X spend is over the monthly cap', 'Spend this month: ' || app._usd((select round(cost_cents)::bigint from pb.social_spend where channel_id = 'x' and month = v_month)) || '.', '/admin/social?view=channels', 'xcap:' || v_month, 'admins');
      end if;
    end if;
  else
    update pb.social_variant set status = 'failed', last_error = left(p_error, 300), next_try_at = now() + make_interval(mins => (5 * power(2, least(v.attempts, 6)))::int) where id = v.id returning * into v;
    update pb.social_channel set last_error = left(p_error, 300), status = case when p_error ~* '(token|unauthori|expired|401)' then 'expired' else status end where id = v.channel_id;
    if v.attempts >= 5 or p_error ~* '(token|unauthori|expired|401)' then
      perform app._staff_alert('Social post failed on ' || v.channel_id, coalesce(left(p_error, 200), 'No detail.') || case when p_error ~* '(token|expired|401)' then ' Reconnect the channel.' else '' end, '/admin/social?view=channels', 'socfail:' || v.id, 'social');
    end if;
  end if;
  perform app._bump('social');
  return true;
end $$;
create function app._adm_social_manual_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'url', '') !~ '^https://[^ ]{4,250}$' then raise exception 'Paste the link of the live post.' using errcode = '22023'; end if;
  update pb.social_variant set status = 'published', url = p ->> 'url', platform_post_id = left('manual:' || md5(p ->> 'url'), 120), published_at = now() where id = nullif(p ->> 'id', '')::uuid and status in ('manual_task', 'failed');
  if not found then raise exception 'That post is not waiting to be posted by hand.' using errcode = '22023'; end if;
  update pb.todo set done_at = now(), done_by = p_staff where dedupe = 'socman:' || (p ->> 'id') and done_at is null;
  perform app._bump('social');
  return jsonb_build_object('ok', true);
end $$;
-- channels: health, connect state (the token lives in the server's secrets; this keeps only its state)
create function app.social_channel_state(p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.social_channel set status = coalesce(nullif(p ->> 'status', ''), status), handle = coalesce(left(nullif(p ->> 'handle', ''), 60), handle), quota_left = coalesce(nullif(p ->> 'quota_left', '')::int, quota_left),
         token_expires_at = coalesce(nullif(p ->> 'expires_at', '')::timestamptz, token_expires_at), updated_at = now() where id = p ->> 'id';
  if found and nullif(p ->> 'expires_at', '')::timestamptz < now() + interval '7 days' then
    perform app._staff_alert('The ' || (p ->> 'id') || ' token expires soon', 'Reconnect it before ' || to_char((p ->> 'expires_at')::timestamptz, 'Mon DD') || '.', '/admin/social?view=channels', 'soctok:' || (p ->> 'id') || ':' || to_char((p ->> 'expires_at')::timestamptz, 'YYYYMMDD'), 'admins');
  end if;
  return found;
end $$;
create function app._adm_social_channels(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('paused', app._social_paused(), 'channels', (select jsonb_agg(to_jsonb(c) || jsonb_build_object('spend_cents', (select round(cost_cents) from pb.social_spend s where s.channel_id = c.id and s.month = date_trunc('month', now())::date)) order by c.id) from pb.social_channel c),
    'x_cap_usd', app._setting_num('social_x_cap_usd', 15))
$$;
create function app._adm_social_channel_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.social_channel set mode = coalesce(nullif(p ->> 'mode', ''), mode), audited = coalesce((p ->> 'audited')::boolean, audited), handle = coalesce(left(nullif(btrim(p ->> 'handle'), ''), 60), handle), updated_at = now() where id = p ->> 'id';
  if not found then raise exception 'That channel does not exist.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
exception when check_violation then raise exception 'Mode is api or manual.' using errcode = '22023';
end $$;
create function app._adm_social_pause(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.setting set value = to_jsonb(coalesce((p ->> 'paused')::boolean, true)), updated_at = now() where key = 'social_paused';
  perform app._staff_alert(case when coalesce((p ->> 'paused')::boolean, true) then 'Social posts paused' else 'Social posts resumed' end, 'By ' || (select name from pb.staff where id = p_staff) || '.', '/admin/social?view=channels', 'socpause:' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'), 'social');
  perform app._bump('social');
  return jsonb_build_object('ok', true, 'paused', coalesce((p ->> 'paused')::boolean, true));
end $$;

-- ------------------------------------------------------------------------------------------------ results
create function app.social_metrics_due() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'channel', v.channel_id, 'post_id', v.platform_post_id)), '[]') from pb.social_variant v
   where v.status = 'published' and v.platform_post_id is not null and v.platform_post_id not like 'manual:%' and v.published_at > now() - interval '30 days'
$$;
create function app.social_metrics_put(p_id uuid, p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int := 0;
begin
  if not exists (select 1 from pb.social_variant where id = p_id) then return false; end if;
  -- sign-ups and first top-ups come from the UTM-tagged visits that led to a Telegram start on that day
  insert into pb.social_metric (variant_id, day, impressions, engagements, clicks, follows, video_completion, signups, topups)
  values (p_id, coalesce(nullif(p ->> 'day', '')::date, current_date), greatest(coalesce((p ->> 'impressions')::int, 0), 0), greatest(coalesce((p ->> 'engagements')::int, 0), 0), greatest(coalesce((p ->> 'clicks')::int, 0), 0),
          greatest(coalesce((p ->> 'follows')::int, 0), 0), nullif(p ->> 'video_completion', '')::numeric, greatest(coalesce((p ->> 'signups')::int, 0), 0), greatest(coalesce((p ->> 'topups')::int, 0), 0))
  on conflict (variant_id, day) do update set impressions = excluded.impressions, engagements = excluded.engagements, clicks = excluded.clicks, follows = excluded.follows,
     video_completion = excluded.video_completion, signups = greatest(pb.social_metric.signups, excluded.signups), topups = greatest(pb.social_metric.topups, excluded.topups);
  get diagnostics n = row_count;
  return n > 0;
end $$;
create function app._adm_social_report(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with m as (select coalesce(nullif(p ->> 'month', '')::date, date_trunc('month', now())::date) as month),
  x as (select v.id, v.channel_id, p.pillar, p.format, p.title, v.url, extract(hour from v.scheduled_at at time zone app._setting_text('social_tz', 'America/Toronto'))::int hr,
               coalesce(sum(s.impressions), 0) imp, coalesce(sum(s.engagements), 0) eng, coalesce(sum(s.clicks), 0) clk, coalesce(sum(s.signups), 0) su, coalesce(sum(s.topups), 0) tu
          from pb.social_variant v join pb.social_post p on p.id = v.post_id left join pb.social_metric s on s.variant_id = v.id, m
         where v.status = 'published' and v.scheduled_at >= m.month and v.scheduled_at < m.month + interval '1 month' group by v.id, p.id)
  select jsonb_build_object('month', to_char((select month from m), 'YYYY-MM'), 'published', (select count(*) from x),
    'by_pillar', (select coalesce(jsonb_agg(jsonb_build_object('pillar', pillar, 'posts', n, 'engagements', e, 'signups', s) order by s desc, e desc), '[]') from (select pillar, count(*) n, sum(eng) e, sum(su) s from x group by pillar) a),
    'by_channel', (select coalesce(jsonb_agg(jsonb_build_object('channel', channel_id, 'posts', n, 'impressions', i, 'engagements', e, 'signups', s, 'best_hour', bh, 'best_format', bf) order by channel_id), '[]')
       from (select channel_id, count(*) n, sum(imp) i, sum(eng) e, sum(su) s, (select hr from x y where y.channel_id = x.channel_id group by hr order by sum(eng) desc limit 1) bh,
                    (select format from x y where y.channel_id = x.channel_id group by format order by sum(eng) desc limit 1) bf from x group by channel_id) b),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'channel', channel_id, 'engagements', eng, 'signups', su, 'url', url) order by su desc, eng desc), '[]') from (select * from x order by su desc, eng desc limit 5) t),
    'drop', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'channel', channel_id, 'engagements', eng) order by eng), '[]') from (select * from x where imp > 0 order by eng limit 3) t),
    'x_spend_cents', (select round(cost_cents) from pb.social_spend, m where channel_id = 'x' and pb.social_spend.month = m.month),
    'cost_per_signup_cents', (select round(cost_cents / nullif((select sum(su) from x where channel_id = 'x'), 0)) from pb.social_spend, m where channel_id = 'x' and pb.social_spend.month = m.month),
    'calendar', (select jsonb_build_object('month', to_char(month, 'YYYY-MM'), 'why', rationale, 'mix', mix) from pb.social_calendar where month = (select (month + interval '1 month')::date from m)))
$$;
-- the minute tick: on the 20th, the next month's calendar (once), made by the system
create function app.social_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_next date := (date_trunc('month', now() at time zone 'America/Toronto') + interval '1 month')::date;
begin
  if extract(day from now() at time zone 'America/Toronto') >= 20 and not exists (select 1 from pb.social_calendar where month = v_next) then
    return app._social_generate(v_next, null);
  end if;
  return jsonb_build_object('ok', true);
end $$;
-- /a_social_pause in the bot (Admins): pause or resume
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure,
  $a$p_cmd in ('a_freeze', 'a_incident', 'a_stats', 'a_broadcast')$a$, $a$p_cmd in ('a_freeze', 'a_incident', 'a_stats', 'a_broadcast', 'a_social_pause')$a$);
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure,
  $a$  when 'a_broadcast' then$a$,
  $a$  when 'a_social_pause' then
    v := app._adm_social_pause(s.id, jsonb_build_object('paused', coalesce(a[1], '') <> 'off'));
    return jsonb_build_object('say', case when (v ->> 'paused')::boolean then '⏸ Social posts paused. /a_social_pause off resumes them.' else '▶️ Social posts resume on schedule.' end);
  when 'a_broadcast' then$a$);
select pg_temp.patch_fn('app.bot_admin(bigint, text, text)'::regprocedure, $a$/a_case, /a_broadcast. Unfreezing$a$, $a$/a_case, /a_broadcast, /a_social_pause. Unfreezing$a$);

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'social_queue', '_adm_social_queue'), ('staff_do', 'social_decide', '_adm_social_decide'), ('staff_do', 'social_edit', '_adm_social_edit'),
  ('staff_do', 'social_generate', '_adm_social_generate'), ('staff_do', 'social_post_new', '_adm_social_post_new'), ('staff_do', 'social_manual_done', '_adm_social_manual_done'),
  ('admin_do', 'social_paid_new', '_adm_social_paid_new'), ('admin_do', 'social_paid_set', '_adm_social_paid_set'), ('admin_read', 'social_paid', '_adm_social_paid'),
  ('staff_read', 'social_channels', '_adm_social_channels'), ('admin_do', 'social_channel_set', '_adm_social_channel_set'), ('admin_do', 'social_pause', '_adm_social_pause'),
  ('staff_read', 'social_report', '_adm_social_report');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 33, applied_at = now();
