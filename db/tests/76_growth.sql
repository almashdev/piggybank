select test.suite('growth');
create temp table t_g as select test.mk_staff('Gro', 'growth') as gro, test.mk_staff('Gadm', 'admin') as adm, test.mk_staff('Gsup', 'support') as sup, test.mk_staff('Gsuper', 'super_admin') as sa;
-- the role: what it may call and what it may not
select test.throws('growth cannot read leads', format($$select app.door(%L, 'staff_read', 'leads')$$, (select gro from t_g)), 'growth role');
select test.throws('growth cannot read cardholders', format($$select app.door(%L, 'staff_read', 'cardholders')$$, (select gro from t_g)), 'growth role');
select test.throws('growth cannot write to a cardholder', format($$select app.door(%L, 'staff_do', 'cardholder_reply', '{}')$$, (select gro from t_g)), 'growth role');
select test.throws('growth cannot open an admin page', format($$select app.door(%L, 'admin_read', 'campaigns')$$, (select gro from t_g)), 'administrators');
select test.eq('growth is refused every staff entry about people', (select count(*) from app.role_door where role = 'growth' and name in ('leads', 'lead', 'inbox', 'inbox_thread', 'cardholders', 'cardholder', 'chats', 'chat', 'card_holder', 'card_cases', 'todos', 'alerts', 'activity', 'search', 'risk', 'dashboard')), 0::bigint);
select test.throws('growth decides about posts in bulk, never about leads', format($$select app.door(%L, 'staff_do', 'bulk', '{"act":"lead_claim","items":[{"id":"x"}]}')$$, (select gro from t_g)), 'growth role');
select test.eq('each entry of the role exists', (select count(*) from app.role_door d where not exists (select 1 from app.door_entry e where e.call = d.call and e.name = d.name)), 0::bigint);
select test.throws('support cannot open the growth desk', format($$select app.door(%L, 'staff_read', 'growth')$$, (select sup from t_g)), 'growth role and administrators');
select test.ok('support keeps the leads page', app.door((select sup from t_g), 'staff_read', 'leads') is not null);
select app.door((select sa from t_g), 'super_do', 'staff_invite', jsonb_build_object('email', 'newgrowth@example.test', 'name', 'New Growth', 'role', 'growth', 'password_hash', repeat('x', 30)));
select test.eq('the owner can invite a growth person', (select role from pb.staff where email = 'newgrowth@example.test'), 'growth');
select test.throws('an unknown role is refused', format($$select app.door(%L, 'super_do', 'staff_invite', '{"email":"a1@example.test","name":"A","role":"boss"}')$$, (select sa from t_g)), 'growth');
-- alerts about people stay away from the role
insert into pb.staff_notify (staff_id) select s.staff_id from pb.session s, t_g where s.id = t_g.gro on conflict do nothing;
select app._staff_alert('A case is waiting', 'detail', '/staff/cases', 'gtest:case', 'staff');
select app._staff_alert('A link was lost', 'detail', '/staff/growth?view=links', 'gtest:link', 'staff');
select test.eq('the growth person gets the growth alert only', (select string_agg(vars ->> 'title', ',') from pb.staff_mail m join pb.session s on s.staff_id = m.staff_id, t_g where s.id = t_g.gro), 'A link was lost');
-- this week's jobs
select app.growth_tick('{}');
select app.growth_tick('{}');
select test.eq('the week''s jobs are made once', (select count(*) from pb.growth_job where week = date_trunc('week', app._today())::date and key is not null), (select count(*) from pb.growth_routine where active));
select app.door((select gro from t_g), 'staff_do', 'growth_job_save', '{"title":"Write to the listing site"}');
select test.eq('an own job is on the desk', (select count(*) from jsonb_array_elements(app.door((select gro from t_g), 'staff_read', 'growth', '{"view":"week"}') -> 'jobs') j where j ->> 'title' = 'Write to the listing site'), 1::bigint);
select app.door((select gro from t_g), 'staff_do', 'growth_profile_save', '{"profile":"business","result":"ok","c_name":true,"c_hours":false}');
select test.ok('logging the profile check ticks this week''s job', (select done_at is not null from pb.growth_job where key = 'profile' and week = date_trunc('week', app._today())::date));
select test.eq('and keeps what was checked', (select checks::text from pb.growth_profile_log), '{"name": true, "hours": false}');
select test.throws('a problem needs words', format($$select app.door(%L, 'staff_do', 'growth_profile_save', '{"profile":"business","result":"problem"}')$$, (select gro from t_g)), 'Write what');
-- links
select app.door((select gro from t_g), 'staff_do', 'growth_link_save', '{"site":"Card list","kind":"listing","live_url":"https://list.example.test/cards","status":"live","cost":"12.50","currency":"usd"}');
create temp table t_gl as select id from pb.growth_link;
select test.eq('the cost is kept in cents with its currency', (select cost_cents || currency from pb.growth_link), '1250USD');
select test.throws('one page once', format($$select app.door(%L, 'staff_do', 'growth_link_save', '{"site":"Again","live_url":"https://list.example.test/CARDS"}')$$, (select gro from t_g)), 'already in the list');
select test.throws('only web addresses', format($$select app.door(%L, 'staff_do', 'growth_link_save', '{"site":"Bad one","live_url":"javascript:alert(1)"}')$$, (select gro from t_g)), 'https');
select test.eq('a new link is due for its check', jsonb_array_length(app.growth_links_due(10)), 1);
select app.growth_link_checked((select id from t_gl), 'ok', 200, 'Found');
select test.eq('a checked link rests for a week', jsonb_array_length(app.growth_links_due(10)), 0);
select test.eq('one miss does not lose a link', app.growth_link_checked((select id from t_gl), 'gone', 404, 'x'), 'live');
select test.eq('a site that is down decides nothing', app.growth_link_checked((select id from t_gl), 'error', null, 'x'), 'live');
select test.eq('a second miss does', app.growth_link_checked((select id from t_gl), 'no_link', 200, 'x'), 'lost');
select test.eq('and makes a job', (select count(*) from pb.growth_job where key like 'lost\_%'), 1::bigint);
-- AI answers
select app.door((select gro from t_g), 'staff_do', 'growth_ai_save', jsonb_build_object('question_id', (select id from pb.growth_question order by question limit 1), 'engine', 'ChatGPT', 'appears', 'yes', 'place', '3'));
select test.throws('no position without an answer that names us', format($$select app.door(%L, 'staff_do', 'growth_ai_save', %L)$$, (select gro from t_g), jsonb_build_object('question_id', (select id from pb.growth_question limit 1), 'engine', 'Gemini', 'appears', 'no', 'place', '3')), 'position');
-- community posts: written by growth, approved by an admin
create temp table t_gp as select (app.door((select gro from t_g), 'staff_do', 'growth_post_save', '{"place":"reddit","community":"r/example","title":"How we built the bot","body":"A helpful text about how the card works.","rules_read":true}') ->> 'id')::uuid id;
select test.throws('growth cannot approve its own post', format($$select app.door(%L, 'admin_do', 'growth_post_decide', %L)$$, (select gro from t_g), jsonb_build_object('id', (select id from t_gp), 'to', 'approved')), 'administrators');
select test.throws('a post is not marked posted before approval', format($$select app.door(%L, 'staff_do', 'growth_post_posted', %L)$$, (select gro from t_g), jsonb_build_object('id', (select id from t_gp), 'url', 'https://forum.example.test/1')), 'approved');
select app.door((select adm from t_g), 'admin_do', 'growth_post_decide', jsonb_build_object('id', (select id from t_gp), 'to', 'approved'));
select test.eq('approval closes the to-do', (select count(*) from pb.todo where dedupe = 'growthpost:' || (select id from t_gp) and done_at is null), 0::bigint);
select app.door((select gro from t_g), 'staff_do', 'growth_post_save', jsonb_build_object('id', (select id from t_gp), 'place', 'reddit', 'community', 'r/example', 'title', 'A new title', 'body', 'A helpful text about how the card works.', 'rules_read', true));
select test.eq('a changed text needs approval again', (select status from pb.growth_post), 'waiting');
select test.throws('claims are refused', format($$select app.door(%L, 'staff_do', 'growth_post_save', '{"place":"reddit","community":"r/example","title":"No KYC card","body":"A text that is long enough here.","rules_read":true}')$$, (select gro from t_g)), 'not allowed');
select test.throws('a long dash is refused', format($$select app.door(%L, 'staff_do', 'growth_post_save', %L)$$, (select gro from t_g), jsonb_build_object('place', 'reddit', 'community', 'r/example', 'title', 'A title here', 'body', 'A text ' || chr(8212) || ' long enough here.', 'rules_read', true)), 'long dash');
-- channels: a Telegram start, a form and an email sign-up all count for the link they came through
select app.track('{"vid":"growthvisit01","kind":"page_view","path":"/","country":"CA"}');
select test.eq('an unknown code does nothing', app.channel_click('ref_nope', 'k', 'growthvisit01') ->> 'ok', 'false');
select app.channel_click('ref_x', 'k', 'growthvisit01');
select app.channel_click('ref_tg', 'k', 'growthvisit01');
select test.eq('the first channel stays', (select channel from pb.visitor where id = 'growthvisit01'), 'ref_x');
select app.lead_capture('{"email":"grow1@example.com","vid":"growthvisit01","form":"contact","path":"/contact","ip_key":"g1"}');
select test.eq('a form lead carries the channel', (select channel from pb.lead where email = 'grow1@example.com'), 'ref_x');
insert into pb.cardholder (email, last_sign_in_at) values ('grow2@example.com', now()), ('grow1@example.com', now());
insert into pb.visitor (id, utm) values ('growthvisit02', '{"utm_source":"instagram","utm_medium":"social","utm_content":"abcdef12"}');
select test.ok('an email sign-up is tied to its visit', app.channel_attach('ref_mail', 'account', 'grow2@example.com', 'growthvisit02'));
select test.eq('with the channel, the tags and the post', (select channel || ':' || (first_utm ->> 'utm_source') || ':' || signup_post from pb.cardholder where email = 'grow2@example.com'), 'ref_mail:instagram:abcdef12');
select app.channel_attach(null, 'account', 'grow1@example.com', null);
select test.eq('a sign-up without a cookie takes the channel of its own lead', (select channel from pb.cardholder where email = 'grow1@example.com'), 'ref_x');
insert into pb.cardholder (email, created_at, last_sign_in_at) values ('grow3@example.com', now() - interval '2 days', now());
select test.eq('an old account is never re-labelled', app.channel_attach('ref_x', 'account', 'grow3@example.com', null), false);
select app.tg_inbound('{"update_id":990001,"chat_id":880001,"user_id":880001,"message_id":1,"text":"/start ref_tg","first_name":"T"}');
select app.bot_start(880001, null, 'T', null);
select test.eq('a bot start with a channel code reaches the account', (select channel from pb.cardholder where telegram_user_id = 880001), 'ref_tg');
create temp table t_ga as select r from jsonb_array_elements(app.door((select gro from t_g), 'staff_read', 'growth', '{"view":"channels"}') -> 'rows') r;
select test.eq('X: one visitor, one lead, one email sign-up, one click', (select concat_ws(':', r ->> 'visitors', r ->> 'leads', r ->> 'email_signups', r ->> 'tg_signups', r ->> 'clicks') from t_ga where r ->> 'code' = 'ref_x'), '1:1:1:0:1');
select test.eq('Telegram: one sign-up in the bot', (select r ->> 'tg_signups' from t_ga where r ->> 'code' = 'ref_tg'), '1');
-- the country of a visitor
select app.track('{"vid":"growthvisit03","kind":"page_view","path":"/","country":"ca; drop"}');
select test.eq('a country is two capital letters or nothing', (select country from pb.visitor where id = 'growthvisit03'), null);
select app.track('{"vid":"growthvisit01","kind":"page_view","path":"/fees"}');
select test.eq('a later view without the header keeps it', (select country from pb.visitor where id = 'growthvisit01'), 'CA');
select test.eq('the map counts it', (select c ->> 'visitors' from jsonb_array_elements(app.door((select gro from t_g), 'staff_read', 'visitors') -> 'countries') c where c ->> 'code' = 'CA'), '1');
select test.eq('growth sees no link to a person', (select count(*) from jsonb_array_elements(app.door((select gro from t_g), 'staff_read', 'visitors') -> 'rows') r where r ->> 'lead_id' is not null), 0::bigint);
select test.ok('support still does', (select count(*) > 0 from jsonb_array_elements(app.door((select sup from t_g), 'staff_read', 'visitors') -> 'rows') r where r ->> 'lead_id' is not null));
-- campaigns: holiday drafts 21 days ahead, an approval, the day
create temp table t_h as select jsonb_build_object('holidays', jsonb_build_array(
  jsonb_build_object('key', 'near-day', 'name', 'Near Day', 'on', app._today() + 20, 'subject', 'A subject line', 'heading', 'A heading', 'body', 'A body that is long enough to pass.'),
  jsonb_build_object('key', 'far-day', 'name', 'Far Day', 'on', app._today() + 22, 'subject', 'A subject line', 'heading', 'A heading', 'body', 'A body that is long enough to pass.'))) h;
select test.eq('a holiday within 21 days gets one draft', app.growth_tick((select h from t_h)) ->> 'drafts', '1');
select test.eq('and only once', app.growth_tick((select h from t_h)) ->> 'drafts', '0');
create temp table t_hc as select id from pb.campaign where holiday_key = 'near-day';
select test.throws('growth cannot approve a campaign', format($$select app.door(%L, 'admin_do', 'campaign_set', %L)$$, (select gro from t_g), jsonb_build_object('id', (select id from t_hc), 'to', 'scheduled')), 'administrators');
select test.eq('a test goes to the person who asks', app.door((select gro from t_g), 'staff_do', 'growth_campaign_test', jsonb_build_object('id', (select id from t_hc))) ->> 'to', 'gro@example.test');
select app.door((select adm from t_g), 'admin_do', 'campaign_set', jsonb_build_object('id', (select id from t_hc), 'to', 'scheduled'));
select app.growth_tick('{"any_hour":true}');
select test.eq('an approved campaign waits for its day', (select status from pb.campaign where id = (select id from t_hc)), 'scheduled');
update pb.campaign set send_on = app._today() where id = (select id from t_hc);
select app.growth_tick('{"any_hour":true}');
select test.eq('and starts on it', (select status from pb.campaign where id = (select id from t_hc)), 'sending');
update pb.campaign set status = 'scheduled', send_on = app._today() - 1 where id = (select id from t_hc);
select app.growth_tick('{"any_hour":true}');
select test.eq('one that missed its day goes back to a person', (select status from pb.campaign where id = (select id from t_hc)), 'draft');
select test.throws('no approval without a date from today on', format($$select app.door(%L, 'admin_do', 'campaign_set', %L)$$, (select adm from t_g), jsonb_build_object('id', (select id from t_hc), 'to', 'scheduled')), 'send date');
update pb.campaign set status = 'cancelled' where id = (select id from t_hc);
select test.eq('every view of the desk reads', (select count(*) from unnest(array['week', 'links', 'profile', 'chatgpt', 'ai', 'community', 'channels', 'search', 'campaigns']) v where app.door((select gro from t_g), 'staff_read', 'growth', jsonb_build_object('view', v)) is not null), 9::bigint);
select test.ok('the search summary names no account', not (app.door((select gro from t_g), 'staff_read', 'growth', '{"view":"search"}') -> 'link' ? 'account_email') or app.door((select gro from t_g), 'staff_read', 'growth', '{"view":"search"}') -> 'link' = 'null');
