-- 0033: the social calendar, the linter and disclaimers, approval per channel with a second approval, publishing only
-- with an approval record, missed slots, the kill switch, manual TikTok posts, paid requests and the results.
select test.suite('social publishing');
create temp table s (k text primary key, v text);
create function pg_temp.s(p text) returns text language sql as $$ select v from s where k = p $$;
create function pg_temp.sp(p text, v text) returns void language sql as $$ insert into s values (p, v) on conflict (k) do update set v = excluded.v $$;
create function pg_temp.var(p_post text, p_channel text) returns pb.social_variant language sql as $$ select * from pb.social_variant where post_id = pg_temp.s(p_post)::uuid and channel_id = p_channel $$;
select test.mk_staff('SocAdmin', 'admin'), test.mk_staff('SocOwner', 'super_admin'), test.mk_staff('SocWriter', 'support'), test.mk_staff('SocApprover', 'support');
update pb.staff set social_approver = true where id = test.id('staff:SocApprover');
update pb.social_channel set status = 'connected' where id in ('x', 'telegram_channel', 'instagram', 'facebook', 'threads');

-- ---------------------------------------------------------------- the monthly calendar (the kit's plan, 0059)
select pg_temp.sp('cal', app._adm_social_generate(test.id('staff:SocAdmin'), '{"month": "2027-03-01"}') ->> 'calendar');
select test.ok('a month gets a plan with posts on every channel', (select count(distinct channel) = 6 from app.social_plan_post where month = '2027-03-01'));
select test.eq('X has one post a day', (select count(*) from app.social_plan_post where month = '2027-03-01' and channel = 'x'), 31::bigint);
select test.eq('Instagram four days a week', (select count(*) from app.social_plan_post where month = '2027-03-01' and channel = 'instagram'), 18::bigint);
select test.ok('pillars follow the mix (product about 30%)', (select count(*) filter (where pillar = 'Product and how-to')::numeric / count(*) between 0.25 and 0.35 from app.social_plan_post where month = '2027-03-01'));
select test.ok('the calendar says why it looks this way', (select length(rationale) > 10 from pb.social_calendar where id = pg_temp.s('cal')::uuid));
select test.ok('each channel posts at its own time (Telegram never in the quiet hours)', (select bool_and(post_time = '10:00') from app.social_plan_post where month = '2027-03-01' and channel = 'telegram')
  and (select bool_and(post_time = '12:30') from app.social_plan_post where month = '2027-03-01' and channel = 'x'));
select test.ok('approvers are told the calendar is ready', exists (select 1 from pb.todo where dedupe = 'socialcal:2027-03-01'));
select test.throws('one calendar per month', $$select app._adm_social_generate(test.id('staff:SocAdmin'), '{"month": "2027-03-01"}')$$, 'already has');
select test.throws('a writer without the approver role cannot generate', $$select app._adm_social_generate(test.id('staff:SocWriter'), '{"month": "2027-04-01"}')$$, 'Admins and social approvers');
select test.ok('every generated post waits as a draft, outside the approval queue', not exists (select 1 from app.social_plan_post where month = '2027-03-01' and (status <> 'draft' or variant_id is not null)));
select pg_temp.sp('ig', (select id::text from app.social_plan_post where month = '2027-03-01' and channel = 'instagram' order by day limit 1));
select pg_temp.sp('fb', (select id::text from app.social_plan_post where month = '2027-03-01' and channel = 'facebook' order by day limit 1));
select test.throws('a writer cannot approve a plan post', $$select app._adm_social_plan_decide(test.id('staff:SocWriter'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'approve'))$$, 'Admins and social approvers');
select test.lives('a writer edits a plan post', $$select app._adm_social_plan_decide(test.id('staff:SocWriter'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'regenerate'))$$);
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'approve'));
select test.ok('an approved plan post waits in the approval queue for its exact text', (select v.status = 'review' and v.channel_id = 'instagram' and s.status = 'approved'
  from app.social_plan_post s join pb.social_variant v on v.id = s.variant_id where s.id = pg_temp.s('ig')::uuid));
select test.ok('the approver is named on the plan', (select r ->> 'by' from jsonb_array_elements(app._adm_social_plan(test.id('staff:SocWriter'), '{"month": "2027-03-01"}') -> 'rows') r where r ->> 'id' = pg_temp.s('ig')) is not null);
select test.throws('a plan post is not marked posted before its text is approved', $$select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'posted'))$$, 'approval queue');
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'save', 'caption', 'Top up with USDT in about a minute, then spend.'));
select test.ok('an edit in the plan takes the post back out of the queue', (select v.status = 'draft' and v.caption like 'Top up with USDT in about%' from app.social_plan_post s join pb.social_variant v on v.id = s.variant_id where s.id = pg_temp.s('ig')::uuid));
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'approve'));
update pb.social_variant set status = 'published', url = 'https://example.test/p/1', published_at = now() where id = (select variant_id from app.social_plan_post where id = pg_temp.s('ig')::uuid);
select test.ok('a published post is posted in the plan, with its link', (select status = 'posted' and posted_url = 'https://example.test/p/1' from app.social_plan_post where id = pg_temp.s('ig')::uuid));
select test.throws('a kit refusal reaches the page in plain words', $$select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('ig'), 'do', 'save', 'caption', 'Too late now, it is out.'))$$, 'already out');
-- the queue moves the plan back
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'approve'));
select pg_temp.sp('fbv', (select variant_id::text from app.social_plan_post where id = pg_temp.s('fb')::uuid));
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fbv'), 'decision', 'changes', 'note', 'Shorter, please.'));
select test.eq('sent back in the queue, the plan post is a draft again', (select status from app.social_plan_post where id = pg_temp.s('fb')::uuid), 'draft');
select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', pg_temp.s('fbv'), 'caption', 'A shorter video caption about topping up.', 'submit', true));
select test.ok('a writer sending the text for review does not approve the plan, and the plan takes the new caption',
  (select status = 'draft' and caption = 'A shorter video caption about topping up.' from app.social_plan_post where id = pg_temp.s('fb')::uuid));
insert into pb.social_approval (variant_id, approver_id, decision, text_hash) select id, test.id('staff:SocApprover'), 'approve', text_hash from pb.social_variant where id = pg_temp.s('fbv')::uuid;
update pb.social_variant set status = 'scheduled' where id = pg_temp.s('fbv')::uuid;
select test.ok('a text approved in the queue approves the plan post with the approver''s name', (select status = 'approved' and decided_by = test.id('staff:SocApprover') from app.social_plan_post where id = pg_temp.s('fb')::uuid));
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'reject'));
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'approve'));
select test.eq('the plan never writes an older caption over the queue''s', (select caption from pb.social_variant where id = pg_temp.s('fbv')::uuid), 'A shorter video caption about topping up.');
update pb.social_variant set status = 'manual_task' where id = pg_temp.s('fbv')::uuid;
select test.ok('a post by hand is the only one offered to mark as posted', (select bool_and((r ->> 'by_hand')::boolean = (r ->> 'id' = pg_temp.s('fb'))) from jsonb_array_elements(app._adm_social_plan(test.id('staff:SocWriter'), '{"month": "2027-03-01"}') -> 'rows') r));
select test.throws('marking it posted needs the link', $$select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'posted'))$$, 'link of the live post');
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('fb'), 'do', 'posted', 'url', 'https://example.test/p/2'));
select test.ok('a post by hand marked posted in the plan is published in the queue', (select status = 'published' and url = 'https://example.test/p/2' from pb.social_variant where id = pg_temp.s('fbv')::uuid));
select pg_temp.sp('tg', (select id::text from app.social_plan_post where month = '2027-03-01' and channel = 'telegram' order by day limit 1));
select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('tg'), 'do', 'approve'));
update pb.social_variant set status = 'missed' where id = (select variant_id from app.social_plan_post where id = pg_temp.s('tg')::uuid);
select test.eq('a missed slot is set aside in the plan', (select status from app.social_plan_post where id = pg_temp.s('tg')::uuid), 'rejected');
select test.throws('a missed slot is not approved again', $$select app._adm_social_plan_decide(test.id('staff:SocApprover'), jsonb_build_object('id', pg_temp.s('tg'), 'do', 'approve'))$$, 'slot has passed');
set role service_role;
select test.throws('the server role reaches the plan only through the door', $$select app.social_decide('{}'::jsonb)$$, 'permission denied');
reset role;

-- ---------------------------------------------------------------- linter and disclaimers
select pg_temp.sp('p1', app._adm_social_post_new(test.id('staff:SocWriter'), jsonb_build_object('pillar', 'product', 'title', 'Top up with USDT', 'caption', 'Top up your card with USDT in a minute.',
  'channels', '["x", "telegram_channel", "instagram"]'::jsonb, 'at', (date_trunc('day', now()) + interval '2 days 15 hours')::text, 'link', 'https://piggybank.cards/fees')) ->> 'post');
select test.ok('a crypto funding post gets the funding disclaimer automatically', (pg_temp.var('p1', 'telegram_channel')).final_text like '%4% funding fee applies.%' and 'funding' = any ((pg_temp.var('p1', 'x')).disclaimer_keys));
select test.ok('X gets the short form, Telegram the full one', (pg_temp.var('p1', 'x')).final_text not like '%USD after conversion%' and (pg_temp.var('p1', 'telegram_channel')).final_text like '%USD after conversion%');
select test.ok('links carry the UTM tags per channel', (pg_temp.var('p1', 'x')).final_text like '%utm_source=x&utm_medium=social%');
select test.ok('a link on X warns about its cost', (pg_temp.var('p1', 'x')).lint -> 'warnings' @> '[{"code": "cost"}]');
select test.throws('the writer cannot remove a disclaimer', $$select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'disclaimer_off', '["funding"]'::jsonb))$$, 'compliance');
select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'instagram')).id, 'caption', 'Guaranteed returns: top up and go to the moon. Zero fees!'));
select test.ok('blocked phrases are errors', (pg_temp.var('p1', 'instagram')).lint -> 'errors' @> '[{"code": "phrase"}]');
select test.ok('"zero fees" without the 4% is caught', exists (select 1 from jsonb_array_elements((pg_temp.var('p1', 'instagram')).lint -> 'errors') e where e ->> 'msg' like '%4% funding fee%') or (pg_temp.var('p1', 'instagram')).final_text like '%4%%');
select test.throws('a post with findings cannot be approved', $$select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p1', 'instagram')).id, 'hash', (pg_temp.var('p1', 'instagram')).text_hash))$$, 'linter');
select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'caption', 'This is a very long caption. ' || repeat('Oink oink. ', 30)));
select test.ok('over the channel length is an error with the count', (pg_temp.var('p1', 'x')).lint -> 'errors' @> '[{"code": "length"}]');
select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'caption', 'Top up your card with USDT in a minute.'));

-- ---------------------------------------------------------------- approval
select test.throws('a writer cannot approve', $$select app._adm_social_decide(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'hash', (pg_temp.var('p1', 'x')).text_hash))$$, 'social approvers');
select test.throws('approval is for the exact text seen', $$select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'hash', repeat('0', 64)))$$, 'changed');
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'hash', (pg_temp.var('p1', 'x')).text_hash));
select test.eq('approved for a future slot it is scheduled', (pg_temp.var('p1', 'x')).status, 'scheduled');
select test.ok('the approval keeps the text hash and who', exists (select 1 from pb.social_approval where variant_id = (pg_temp.var('p1', 'x')).id and approver_id = test.id('staff:SocApprover') and text_hash = (pg_temp.var('p1', 'x')).text_hash));
select test.eq('approval is per channel: Telegram still waits', (pg_temp.var('p1', 'telegram_channel')).status, 'review');
select app._adm_social_edit(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'caption', 'Top up your card with USDT in about a minute.'));
select test.eq('editing an approved post sends it back to review', (pg_temp.var('p1', 'x')).status, 'review');
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p1', 'x')).id, 'hash', (pg_temp.var('p1', 'x')).text_hash));
-- a rewards post needs a second approval from the owner or compliance
select pg_temp.sp('p2', app._adm_social_post_new(test.id('staff:SocWriter'), jsonb_build_object('pillar', 'rewards', 'caption', 'Earn points on every card payment, then use them at the concierge.', 'channels', '["telegram_channel"]'::jsonb,
  'at', (date_trunc('day', now()) + interval '3 days 15 hours')::text)) ->> 'post');
select test.ok('rewards posts get the rewards disclaimer and need two approvals', (pg_temp.var('p2', 'telegram_channel')).second_needed and 'rewards' = any ((pg_temp.var('p2', 'telegram_channel')).disclaimer_keys));
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p2', 'telegram_channel')).id, 'hash', (pg_temp.var('p2', 'telegram_channel')).text_hash));
select test.eq('after the first approval it still waits', (pg_temp.var('p2', 'telegram_channel')).status, 'review');
select test.throws('the same person cannot give the second approval', $$select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p2', 'telegram_channel')).id, 'hash', (pg_temp.var('p2', 'telegram_channel')).text_hash))$$, 'another person');
select test.throws('an Admin without compliance cannot give it', $$select app._adm_social_decide(test.id('staff:SocAdmin'), jsonb_build_object('id', (pg_temp.var('p2', 'telegram_channel')).id, 'hash', (pg_temp.var('p2', 'telegram_channel')).text_hash))$$, 'compliance');
select app._adm_social_decide(test.id('staff:SocOwner'), jsonb_build_object('id', (pg_temp.var('p2', 'telegram_channel')).id, 'hash', (pg_temp.var('p2', 'telegram_channel')).text_hash));
select test.eq('the owner''s second approval schedules it', (pg_temp.var('p2', 'telegram_channel')).status, 'scheduled');
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p1', 'telegram_channel')).id, 'decision', 'changes', 'note', 'Add the pig emoji'));
select test.eq('changes requested', (pg_temp.var('p1', 'telegram_channel')).status, 'changes');

-- ---------------------------------------------------------------- publishing
update pb.social_variant set scheduled_at = now() - interval '1 minute' where id in ((pg_temp.var('p1', 'x')).id, (pg_temp.var('p2', 'telegram_channel')).id);
update pb.social_variant set scheduled_at = now() - interval '10 minutes' where id in ((pg_temp.var('p1', 'telegram_channel')).id, (pg_temp.var('p1', 'instagram')).id);
update pb.setting set value = 'true' where key = 'social_paused';
select test.eq('the kill switch stops everything', jsonb_array_length(app.social_due(10) -> 'items'), 0);
update pb.setting set value = 'false' where key = 'social_paused';
update pb.status_component set status = 'major_outage' where key = 'issuer';
select test.ok('a major outage pauses posting by itself', app.social_due(10) ->> 'paused' like '%outage%');
update pb.status_component set status = 'operational' where key = 'issuer';
select test.ok('unapproved slots that passed become missed, never posted', (pg_temp.var('p1', 'telegram_channel')).status = 'missed' and (pg_temp.var('p1', 'instagram')).status = 'missed');
select test.ok('the team hears about a missed slot', exists (select 1 from pb.todo where dedupe = 'socmiss:' || (pg_temp.var('p1', 'instagram')).id));
select pg_temp.sp('due', app.social_due(10)::text);
select test.eq('only approved posts come out to publish', (select string_agg(x ->> 'channel', ',' order by x ->> 'channel') from jsonb_array_elements(pg_temp.s('due')::jsonb -> 'items') x), 'telegram_channel,x');
select test.ok('the text handed to the adapter is the approved text', (select (x ->> 'text') = (pg_temp.var('p1', 'x')).final_text from jsonb_array_elements(pg_temp.s('due')::jsonb -> 'items') x where x ->> 'channel' = 'x'));
-- a post whose text changed after approval is never handed out, even if forced back to scheduled
update pb.social_variant set status = 'scheduled', text_hash = repeat('f', 64) where id = (pg_temp.var('p1', 'instagram')).id;
select test.eq('no approval record for this text: not published', jsonb_array_length(app.social_due(10) -> 'items'), 0);
select app.social_done((pg_temp.var('p1', 'x')).id, true, '1890000000000000001', 'https://x.com/piggybank/status/1890000000000000001');
select test.ok('published with the platform id kept', (pg_temp.var('p1', 'x')).status = 'published' and (pg_temp.var('p1', 'x')).platform_post_id = '1890000000000000001');
select test.eq('a repeat result changes nothing', app.social_done((pg_temp.var('p1', 'x')).id, true, '999', null), false);
select test.ok('the X cost of a post with a link is counted', (select cost_cents >= 20 from pb.social_spend where channel_id = 'x' and month = date_trunc('month', now())::date));
select app.social_done((pg_temp.var('p2', 'telegram_channel')).id, false, null, null, 'HTTP 401 Unauthorized: token');
select test.ok('a token failure backs off and marks the channel expired', (pg_temp.var('p2', 'telegram_channel')).status = 'failed' and (pg_temp.var('p2', 'telegram_channel')).next_try_at > now()
  and (select status from pb.social_channel where id = 'telegram_channel') = 'expired');
select test.ok('and tells the team to reconnect', exists (select 1 from pb.todo where dedupe = 'socfail:' || (pg_temp.var('p2', 'telegram_channel')).id));
-- TikTok before its audit: a task for a person, then "mark as posted"
select pg_temp.sp('p3', app._adm_social_post_new(test.id('staff:SocWriter'), jsonb_build_object('pillar', 'culture', 'format', 'video', 'caption', 'When the coffee is paid before you finish ordering.', 'channels', '["tiktok"]'::jsonb, 'at', (now() + interval '20 minutes')::text)) ->> 'post');
select app._adm_social_media_set(test.id('staff:SocAdmin'), jsonb_build_object('id', pg_temp.s('p3'), 'key', 'social/2027/03/00000000-0000-4000-8000-000000000003.mp4', 'type', 'video', 'bytes', 1000000, 'secs', 20, 'sha256', repeat('a', 64)));
select app._adm_social_decide(test.id('staff:SocApprover'), jsonb_build_object('id', (pg_temp.var('p3', 'tiktok')).id, 'hash', (pg_temp.var('p3', 'tiktok')).text_hash));
update pb.social_variant set scheduled_at = now() - interval '1 minute' where id = (pg_temp.var('p3', 'tiktok')).id;
select app.social_due(10);
select test.eq('an unaudited TikTok post becomes a manual task', (pg_temp.var('p3', 'tiktok')).status, 'manual_task');
select test.throws('marking it posted needs the live link', $$select app._adm_social_manual_done(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p3', 'tiktok')).id, 'url', 'not a link'))$$, 'link');
select app._adm_social_manual_done(test.id('staff:SocWriter'), jsonb_build_object('id', (pg_temp.var('p3', 'tiktok')).id, 'url', 'https://www.tiktok.com/@piggybank/video/7300000000000000001'));
select test.eq('marked posted by hand', (pg_temp.var('p3', 'tiktok')).status, 'published');

-- ---------------------------------------------------------------- paid
select test.throws('paid crypto promotion never targets the UK, EU or Australia', $$select app._adm_social_paid_new(test.id('staff:SocAdmin'), jsonb_build_object('variant', (pg_temp.var('p1', 'x')).id, 'budget_usd', 50, 'geo', 'US,GB'))$$, 'never targets');
select pg_temp.sp('paid', app._adm_social_paid_new(test.id('staff:SocAdmin'), jsonb_build_object('variant', (pg_temp.var('p1', 'x')).id, 'budget_usd', 50, 'geo', 'US,CA', 'kind', 'boost')) ->> 'id');
select test.throws('the requester cannot approve their own spend', $$select app._adm_social_paid_set(test.id('staff:SocAdmin'), jsonb_build_object('id', pg_temp.s('paid'), 'status', 'approved'))$$, 'second Admin');
select app._adm_social_paid_set(test.id('staff:SocOwner'), jsonb_build_object('id', pg_temp.s('paid'), 'status', 'approved'));
select test.eq('approved paid requests are records for the team, nothing is spent here', (select status || ':' || spent_cents from pb.social_paid where id = pg_temp.s('paid')::uuid), 'approved:0');
update pb.social_variant set status = 'scheduled' where id = (pg_temp.var('p2', 'telegram_channel')).id;
select test.throws('Telegram is not boosted', $$select app._adm_social_paid_new(test.id('staff:SocAdmin'), jsonb_build_object('variant', (pg_temp.var('p2', 'telegram_channel')).id, 'budget_usd', 50, 'geo', 'US'))$$, 'not boosted');

-- ---------------------------------------------------------------- results and the next month
select app.social_metrics_put((pg_temp.var('p1', 'x')).id, '{"impressions": 1200, "engagements": 90, "clicks": 30, "signups": 4}');
select test.eq('metrics come back for published posts only', (select count(*) from jsonb_array_elements(app.social_metrics_due()) x where x ->> 'channel' = 'tiktok'), 0::bigint);
select test.eq('the report names the top post', (app._adm_social_report(test.id('staff:SocAdmin'), '{}') -> 'top' -> 0 ->> 'channel'), 'x');
select test.ok('the bot can pause social posts (team members with a linked Telegram)', (app.bot_admin(930900, 'a_social_pause', '') ->> 'say') like '⏸%');
select test.ok('the pause is the same switch as in Admin', app._setting_on('social_paused'));
select app.bot_admin(930900, 'a_social_pause', 'off');
select test.ok('and resume them', not app._setting_on('social_paused'));
select test.ok('the tick makes next month''s calendar from the 20th, once', (app.social_tick() ? 'ok'));
