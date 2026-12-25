-- The growth agent (migration 0085, REQ-050): what waits for it, what it reads, and that it only prepares. The shared checks are in 66_role_agents.sql.
select test.suite('growth agent');
select test.mk_staff('ga_grow', 'growth'), test.mk_staff('ga_admin', 'admin');
create function pg_temp.op(p_op text, p_args jsonb default '{}') returns jsonb language sql as $$ select app.agent_op(repeat('9', 64), p_op, p_args) $$;
create function pg_temp.tool(p_tool text, p_args jsonb, p_confirm boolean default false) returns jsonb language sql as $$
  select pg_temp.op('call', jsonb_build_object('id', (select id from app.agent_item where role = 'growth' and status = 'running'), 'tool', p_tool, 'args', p_args, 'confirm', p_confirm)) $$;
select app._agent_setup_make('{"growth": "9999999999999999999999999999999999999999999999999999999999999999"}');
insert into app.academy_attempt (staff_id, section_id, correct, total, score_bps, passed)
  select distinct r.staff_id, ps.section_id, 5, 5, 10000, true from app.agent_role r join app.academy_path p on r.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code
   where r.role = 'growth' and not exists (select 1 from app.academy_attempt a where a.staff_id = r.staff_id and a.section_id = ps.section_id);
delete from app.agent_item where role = 'growth';
update app.agent_role set enabled = role = 'growth';

select test.ok('a growth person opens the Agents page of the role', (select x -> 'roles' -> 0 ->> 'role' = 'growth' and jsonb_array_length(x -> 'roles') = 1 from app.door(test.id('sid:ga_grow'), 'staff_read', 'agents') x));
select test.throws('and cannot switch it', format($$select app.door(%L, 'staff_do', 'agents_do', '{"action": "switch", "role": "growth", "on": false}')$$, test.id('sid:ga_grow')), 'administrators');
select test.lives('but asks it for something', format($$select app.door(%L, 'staff_do', 'agents_do', '{"action": "ask", "role": "growth", "title": "Which links were lost?"}')$$, test.id('sid:ga_grow')));
update app.agent_item set status = 'cancelled' where role = 'growth';

delete from pb.growth_job; delete from pb.growth_link; delete from pb.growth_post;
select test.eq('nothing open, no round', (select count(*) from app._agent_work('growth')), 0::bigint);
insert into pb.growth_job (week, title, created_by) values (date_trunc('week', app._today())::date, 'Write to a listing site', test.id('staff:ga_grow'));
insert into pb.growth_post (id, place, community, title, body, rules_read, status, decided_at, decided_by, decision_note, created_by)
  values (test.id('ga:post'), 'reddit', 'r/example', 'How the bot works', 'A helpful text about how the card works.', true, 'changes', now() - interval '1 hour', test.id('staff:ga_admin'), 'Say who we are.', test.id('staff:ga_grow'));
select test.eq('one round a week and the post that came back, the post first', (select string_agg(kind, ',' order by priority) from app._agent_work('growth')), 'community,round');
update app.agent_setting set swept_at = null;
select test.eq('both are queued', pg_temp.op('sweep') ->> 'queued', '2');
select test.ok('it takes the post', pg_temp.op('next') #>> '{item,title}' = 'A community post came back: How the bot works');
select test.eq('it reads the note', pg_temp.tool('community_posts', '{}') #>> '{result,rows,0,decision_note}', 'Say who we are.');
select test.ok('without the ids of the team', not (pg_temp.tool('community_posts', '{}') #> '{result,rows,0}') ?| array['created_by', 'decided_by']);
select test.eq('by its id it opens the one post', pg_temp.tool('community_posts', jsonb_build_object('id', test.id('ga:post'))) #>> '{result,id}', test.id('ga:post')::text);
select pg_temp.tool('site_facts', '{}');
create temp table t_ga as select jsonb_build_object('id', test.id('ga:post'), 'place', 'reddit', 'community', 'r/example', 'title', 'How our bot works', 'body', 'We make this card. Here is how the bot works, step by step.', 'rules_read', true) a;
select test.ok('it prepares a better text', pg_temp.tool('community_post', a) ? 'preview') from t_ga;
select test.ok('and can never save it', pg_temp.tool('community_post', a, true) ->> 'message' like 'This agent can only preview%') from t_ga;
select test.eq('the post is as it was', (select title || ':' || status from pb.growth_post where id = test.id('ga:post')), 'How the bot works:changes');
select test.eq('wording that is not allowed is refused in the preview', pg_temp.tool('community_post', a || '{"title": "No KYC card"}') ->> 'message' like '%not allowed%', true) from t_ga;
select test.eq('it has no tool that opens a person', (select count(*) from app.agent_tool where role = 'growth' and name in ('lead', 'leads', 'search', 'cardholder', 'card_holder', 'chat', 'inbox_thread', 'visitors', 'todos')), 0::bigint);
select test.throws('and its account is refused one', format($$select app._agent_door(%L, 'staff_read', 'leads', '{}')$$, (select staff_id from app.agent_role where role = 'growth')), 'growth role');
select test.eq('it hands back', pg_temp.op('finish', jsonb_build_object('id', (select id from app.agent_item where role = 'growth' and status = 'running'), 'result', 'hand_back', 'summary', 'Save the new text.')) ->> 'status', 'handed_back');
select test.eq('the To do opens the Agents page', (select url from pb.todo where dedupe like 'agent:growth:growthpost:%' and done_at is null), '/staff/agents');
update app.agent_role set enabled = false;
