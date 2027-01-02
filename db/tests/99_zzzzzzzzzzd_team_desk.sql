-- 0152 (REQ-003): several roles for one person, leads in waves, the summaries of each role, and the last rules of the agents.
select test.suite('team desk');
create temp table td_was as select id, status from pb.staff where status = 'active' and not app._agent_is(id);
select test.mk_staff('td_own', 'super_admin') as own, test.mk_staff('td_adm', 'admin') as adm, test.mk_staff('td_kim') as kim, test.mk_staff('td_lee') as lee, test.mk_staff('td_max') as max, test.mk_staff('td_gro', 'growth') as gro \gset
update pb.staff set status = 'suspended' where id in (select id from td_was);
update pb.staff set created_at = now() + case email when 'td_kim@example.test' then interval '1 second' when 'td_lee@example.test' then interval '2 seconds' else interval '3 seconds' end where email in ('td_kim@example.test', 'td_lee@example.test', 'td_max@example.test');
update pb.lead set status = 'lost' where status in ('new', 'contacted', 'qualified');
create function pg_temp.s(p text) returns uuid language sql as $$ select test.id('staff:td_' || p) $$;
create function pg_temp.d(p text, p_call text, p_name text, p_args jsonb default '{}') returns jsonb language sql as $$ select app.door(test.id('sid:td_' || p), p_call, p_name, p_args) $$;
create function pg_temp.again(p text) returns void language sql as $$ update pb.session set revoked_at = null, revoke_reason = null where id = test.id('sid:td_' || p) $$;

-- ---- 1. who may change a role: every role that may not is refused, and nobody changes their own
select test.throws('no role but the super admin changes one: ' || w, format($$select pg_temp.d(%L, 'super_do', 'staff_set_role', %L)$$, w, jsonb_build_object('id', pg_temp.s('max'), 'role', 'support,growth')), 'super admin') from unnest(array['adm', 'kim', 'gro']) w;
select test.throws('nor invites with two roles: ' || w, format($$select pg_temp.d(%L, 'super_do', 'staff_invite', %L)$$, w, jsonb_build_object('email', 'td-x@example.test', 'name', 'X', 'role', 'support,growth', 'password_hash', repeat('x', 30))), 'super admin') from unnest(array['adm', 'kim', 'gro']) w;
select test.throws('the super admin does not change their own', format($$select pg_temp.d('own', 'super_do', 'staff_set_role', %L)$$, jsonb_build_object('id', pg_temp.s('own'), 'role', 'support')), 'your own role');
select test.throws('nobody is made super admin here', format($$select pg_temp.d('own', 'super_do', 'staff_set_role', %L)$$, jsonb_build_object('id', pg_temp.s('max'), 'role', 'support,super_admin')), 'Choose admin, support or growth');
select test.throws('no role at all is refused', format($$select pg_temp.d('own', 'super_do', 'staff_set_role', %L)$$, jsonb_build_object('id', pg_temp.s('max'), 'role', '')), 'Choose admin, support or growth');
select test.throws('the table refuses a mix that means nothing', format($$update pb.staff set extra_roles = '{admin}' where id = %L$$, pg_temp.s('max')), 'staff_extra_roles');
select test.throws('and growth with support on top', format($$update pb.staff set extra_roles = '{support}' where id = %L$$, pg_temp.s('gro')), 'staff_extra_roles');

-- before: Support opens no growth page, Growth opens no desk
select test.throws('Support does not open the growth desk', $$select pg_temp.d('max', 'staff_read', 'growth', '{"view":"week"}')$$, 'growth role');
select test.throws('Growth opens no list of leads', $$select pg_temp.d('gro', 'staff_read', 'leads')$$, 'growth role');
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('max'), 'role', 'growth,support')) \g /dev/null
select test.eq('Support stays the first role', (select role || ' ' || extra_roles::text from pb.staff where id = pg_temp.s('max')), 'support {growth}');
select test.throws('the session of before is over at once', $$select pg_temp.d('max', 'staff_read', 'leads')$$, 'sign-in has ended');
select test.ok('the audit log has who, before and after', exists (select 1 from pb.audit_log where action = 'row_update' and target_id = pg_temp.s('max')::text and detail #>> '{before,extra_roles}' = '[]' and detail #>> '{after,extra_roles}' = '["growth"]'));
select pg_temp.again('max');
-- after: the union, and no more than the union
select test.lives('both desks open: leads', $$select pg_temp.d('max', 'staff_read', 'leads')$$);
select test.lives('both desks open: growth', $$select pg_temp.d('max', 'staff_read', 'growth', '{"view":"week"}')$$);
select test.lives('they write on the growth desk', $$select pg_temp.d('max', 'staff_do', 'growth_job_save', '{"title":"Td a job of the week"}')$$);
select test.lives('they own a link', format($$select pg_temp.d('gro', 'staff_do', 'growth_link_save', %L)$$, jsonb_build_object('site', 'td.example', 'owner_id', pg_temp.s('max'))));
select test.ok('they are in the growth team', (select x -> 'staff' @> jsonb_build_array(jsonb_build_object('id', pg_temp.s('max'))) from pg_temp.d('gro', 'staff_read', 'growth', '{"view":"links"}') x));
select test.lives('they add a file to a post', format('select app._social_writer(%L)', pg_temp.s('max')));
select test.throws('an Admin page stays closed for both: ' || w, format($$select pg_temp.d(%L, 'admin_read', 'settings')$$, w), 'administrators') from unnest(array['max', 'kim', 'gro']) w;
select test.throws('and the one of the super admin: ' || w, format($$select pg_temp.d(%L, 'super_read', 'staff')$$, w), 'super admin') from unnest(array['max', 'kim', 'gro', 'adm']) w;
select test.throws('a growth post is not approved by the person with two roles', $$select pg_temp.d('max', 'admin_do', 'growth_post_decide', '{}')$$, 'administrators');
select test.eq('sign-in and screens learn both', (app.session_get(test.id('sid:td_max')) ->> 'roles') || (pg_temp.d('max', 'staff_read', 'whoami') ->> 'roles') || (select x ->> 'roles' from jsonb_array_elements(pg_temp.d('own', 'super_read', 'staff')) x where x ->> 'id' = pg_temp.s('max')::text), '["support", "growth"]["support", "growth"]["support", "growth"]');
select test.eq('they ask the agent of each role', (select string_agg(r ->> 'role', ',' order by r ->> 'role') from jsonb_array_elements(app.agent_overview(pg_temp.s('max')) -> 'roles') r), 'growth,support');
select test.eq('Support asks its own only', (select string_agg(r ->> 'role', ',') from jsonb_array_elements(app.agent_overview(pg_temp.s('kim')) -> 'roles') r), 'support');
select test.eq('the Academy has both paths', (select string_agg(p ->> 'code', ',' order by p ->> 'code') from jsonb_array_elements(app.learn_home(pg_temp.s('max')) -> 'paths') p), 'growth,support');
select test.ok('the Guide has the chapters of both', (select count(*) from jsonb_array_elements(app.learn_guides(pg_temp.s('max')))) >= greatest((select count(*) from jsonb_array_elements(app.learn_guides(pg_temp.s('kim')))), (select count(*) from jsonb_array_elements(app.learn_guides(pg_temp.s('gro'))))));
-- PDFs to sign: the documents of both desks, of no other
insert into app.sign_doc (created_by, title, desk, file_key, file_sha256, bytes, pages) select pg_temp.s('own'), 'Td paper ' || k, k, 'sign/2031/01/' || gen_random_uuid() || '.pdf', repeat('a', 64), 100, 1 from unnest(array['support', 'growth', 'admin']) k;
create function pg_temp.docs(p text) returns text language sql as $$ select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(pg_temp.d(p, 'staff_read', 'sign_docs', '{"q":"Td paper"}')) x $$;
select test.eq('papers by role', concat_ws(' | ', pg_temp.docs('max'), pg_temp.docs('kim'), pg_temp.docs('gro'), pg_temp.docs('adm')), 'Td paper growth,Td paper support | Td paper support | Td paper growth | Td paper admin,Td paper growth,Td paper support');
select pg_temp.d('max', 'staff_do', 'sign_doc_new', jsonb_build_object('title', 'Td paper new', 'file_key', 'sign/2031/01/' || gen_random_uuid() || '.pdf', 'file_sha256', repeat('b', 64), 'bytes', 100, 'pages', 1, 'signers', '[{"name":"Jo Smith","email":"jo@example.test"}]'::jsonb)) \g /dev/null
select test.eq('a new one of theirs is a Support paper', (select desk from app.sign_doc where title = 'Td paper new'), 'support');
-- alerts: a rule that is off for Support does not silence what belongs to Growth
insert into pb.native_push (staff_id, token, platform) select pg_temp.s(w), repeat(w, 15), 'ios' from unnest(array['own', 'adm', 'kim', 'lee', 'max', 'gro']) w;
create function pg_temp.phones(p_url text) returns text language sql as $$ select string_agg(distinct substr(s.email::text, 4, 3), ',' order by substr(s.email::text, 4, 3)) from pb.native_push_outbox o join pb.native_push n on n.id = o.device_id join pb.staff s on s.id = n.staff_id where o.payload ->> 'url' = p_url $$;
update pb.staff_alert_rule set enabled = false where role = 'support' and channel = 'push' and event = 'social'; update pb.staff_alert_rule set enabled = true, quiet_from = null, quiet_to = null where role in ('admin', 'super_admin') and channel = 'push' and event = 'social';
select app._alert('social_td', 'normal', 'Td', null, '/staff/social?view=queue&id=td1', 'td:soc1'); select app._alert('lead_hot', 'normal', 'Td', null, '/staff/leads/td1', 'td:lead1');
select test.eq('a growth matter reaches both roles of one person', pg_temp.phones('/staff/social?view=queue&id=td1'), 'adm,gro,max,own');
select test.eq('a lead never reaches Growth', pg_temp.phones('/staff/leads/td1'), 'adm,kim,lee,max,own');
update pb.staff_alert_rule set enabled = true where role = 'support' and channel = 'push' and event = 'social';
-- one role again: the second one goes
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('max'), 'role', 'support')) \g /dev/null
select pg_temp.again('max');
select test.throws('what was taken away is closed', $$select pg_temp.d('max', 'staff_read', 'growth', '{"view":"week"}')$$, 'growth role');
select test.throws('and writing there', $$select pg_temp.d('max', 'staff_do', 'growth_job_save', '{"title":"Td again"}')$$, 'growth role');
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('max'), 'role', 'admin,growth')) \g /dev/null
select test.eq('Admin holds both already', (select role || extra_roles::text from pb.staff where id = pg_temp.s('max')), 'admin{}');
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('max'), 'role', 'support')) \g /dev/null
select pg_temp.again('max');
-- the last super admin
select test.throws('the last super admin is not made something else', format($$update pb.staff set role = 'admin' where id = %L$$, pg_temp.s('own')), 'last super admin');
select test.throws('nor suspended', format($$update pb.staff set status = 'suspended' where id = %L$$, pg_temp.s('own')), 'last super admin');
select test.throws('nor deleted', format($$delete from pb.staff where id = %L$$, pg_temp.s('own')), 'last super admin');
select test.mk_staff('td_ow2', 'super_admin') \g /dev/null
select test.lives('with a second one, one may go', format($$update pb.staff set status = 'suspended' where id = %L$$, pg_temp.s('ow2')));
select test.throws('an agent does not count as one', format($$update pb.staff set status = 'ended' where id = %L$$, pg_temp.s('own')), 'last super admin');

-- ---- 2. a lead in waves
update pb.setting set value = '4' where key = 'lead_wave_minutes'; update pb.setting set value = '10' where key = 'lead_unassigned_minutes'; update pb.setting set value = '120' where key = 'lead_claim_minutes';
delete from pb.lead_offer;
create function pg_temp.lead(p_name text) returns uuid language sql as $$ insert into pb.lead (name, email, created_at) values (p_name, lower(p_name) || '@td-lead.example', now()) returning id $$;
create function pg_temp.told(p uuid, p_code text) returns text language sql as $$ select string_agg(substr(s.email::text, 4, 3), ',' order by s.email) from pb.alert a join pb.staff s on s.id = any (a.staff_ids) where a.url = '/staff/leads/' || p and a.code = p_code $$;
select pg_temp.lead('Ana') as ana \gset
select app._lead_waves(now()) \g /dev/null
select test.eq('first one person has it on offer', (select wave || ' ' || (offered_until = created_at + interval '4 minutes') from pb.lead where id = :'ana') || ' ' || pg_temp.told(:'ana', 'lead_offer'), '1 true kim');
select test.eq('only their phone rings, and it opens that lead', pg_temp.phones('/staff/leads/' || :'ana'), 'kim');
select test.eq('only they have the alert in the list', (select string_agg(w, ',') from unnest(array['kim', 'lee', 'adm']) w where exists (select 1 from jsonb_array_elements(pg_temp.d(w, 'staff_read', 'alerts')) x where x ->> 'url' = '/staff/leads/' || :'ana')), 'kim');
select test.eq('a second look the same minute tells nobody again', app._lead_waves(now()), 0);
select test.throws('a colleague waits for the end of the offer', format($$select pg_temp.d('lee', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', :'ana')), 'on offer to td_kim until');
select test.throws('Growth claims nothing', format($$select pg_temp.d('gro', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', :'ana')), 'growth role');
select test.eq('the list of work says so', (select string_agg(w || ':' || (select x ->> 'action' from jsonb_array_elements(pg_temp.d(w, 'staff_read', 'work') -> 'rows') x where x ->> 'ref' = :'ana'), ' ') from unnest(array['kim', 'lee', 'adm']) w), 'kim:Claim lee:Open adm:Claim');
select test.ok('"Mine" has what is on offer to me', pg_temp.d('kim', 'staff_read', 'leads', '{"status":"mine"}') @> jsonb_build_array(jsonb_build_object('id', :'ana', 'offered', 'td_kim')));
select pg_temp.lead('Ben') as ben \gset
select app._lead_waves(now()) \g /dev/null
select test.eq('the next lead goes to the next person', pg_temp.told(:'ben', 'lead_offer'), 'lee');
select app._lead_waves(now() + interval '5 minutes') \g /dev/null
select test.eq('then the rest of Support', (select wave from pb.lead where id = :'ana') || ' ' || pg_temp.told(:'ana', 'lead_wave'), '2 lee,max');
select test.eq('not everyone yet', (select count(*) from pb.alert where code = 'lead_unassigned' and url = '/staff/leads/' || :'ana'), 0::bigint);
select app._lead_waves(now() + interval '11 minutes') \g /dev/null
select test.eq('then everyone and the Admins, with a To do', pg_temp.phones('/staff/leads/' || :'ana') || ' ' || (select count(*) from pb.todo where dedupe = 'lead:' || :'ana' and done_at is null), 'adm,kim,lee,max,own 1');
select test.eq('and that is the last word', app._lead_waves(now() + interval '12 minutes'), 0);
-- claim: one person has it
update pb.lead set offered_to = null, offered_until = null where id = :'ana';
select pg_temp.d('lee', 'staff_do', 'lead_claim', jsonb_build_object('id', :'ana')) \g /dev/null
select test.throws('the second press of two people gets a refusal', format($$select pg_temp.d('max', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', :'ana')), 'already has an owner');
select test.ok('the offers of a claimed lead are gone from the lists', not exists (select 1 from pb.alert where code in ('lead_offer', 'lead_wave') and url = '/staff/leads/' || :'ana'));
select claim_ends_at as ends from pb.lead where id = :'ana' \gset
update pb.lead set claim_ends_at = claim_ends_at - interval '1 minute' where id = :'ana';
select pg_temp.d('lee', 'staff_do', 'lead_claim', jsonb_build_object('id', :'ana')) \g /dev/null
select test.eq('pressing Claim again wins no time', (select claim_ends_at from pb.lead where id = :'ana'), :'ends'::timestamptz - interval '1 minute');
select test.eq('the clock of a claim runs by day', concat_ws(' ', app._day_plus('2031-01-06 15:00+00', 120), app._day_plus('2031-01-07 00:30+00', 120), app._day_plus('2031-01-07 08:00+00', 60)), concat_ws(' ', '2031-01-06 17:00+00'::timestamptz, '2031-01-07 15:30+00'::timestamptz, '2031-01-07 15:00+00'::timestamptz));
select app._lead_waves(:'ends'::timestamptz) \g /dev/null
select test.eq('nobody acted: it goes back with the reason', (select (owner_id is null)::text || wave from pb.lead where id = :'ana') || (select count(*) from pb.lead_note where lead_id = :'ana' and staff_id is null and body like 'td_lee claimed this lead and nobody answered it in time%'), 'true11');
select test.eq('the next offer is for somebody who did not have it', pg_temp.told(:'ana', 'lead_offer'), 'max');
select test.eq('who lost it is told', pg_temp.told(:'ana', 'lead_back'), 'lee');
-- a note is acting on it
update pb.lead set offered_to = null, offered_until = null where id = :'ana';
select pg_temp.d('max', 'staff_do', 'lead_claim', jsonb_build_object('id', :'ana')) \g /dev/null
select pg_temp.d('max', 'staff_do', 'lead_note', jsonb_build_object('id', :'ana', 'body', 'Called, no answer yet')) \g /dev/null
select app._lead_waves((select claim_ends_at from pb.lead where id = :'ana')) \g /dev/null
select test.eq('a claim with work on it stays', (select (owner_id = pg_temp.s('max'))::text || (claim_ends_at is null)::text from pb.lead where id = :'ana'), 'truetrue');
-- one person answers
select test.throws('a colleague does not answer a lead that has an owner', format($$select app.lead_email_send(%L, %L)$$, pg_temp.s('kim'), jsonb_build_object('id', :'ana', 'subject', 'Hello', 'body', 'Hello there', 'html', 'x', 'text', 'x')), 'td_max has this lead');
select test.lives('its owner does', format($$select app.lead_email_send(%L, %L)$$, pg_temp.s('max'), jsonb_build_object('id', :'ana', 'subject', 'Hello', 'body', 'Hello there', 'html', 'x', 'text', 'x')));
select test.lives('an Admin may step in', format($$select app._lead_taken(%L, %L, now())$$, pg_temp.s('adm'), :'ana'));
select test.lives('who waited over an hour gets an answer from anybody', format($$select app._lead_taken(%L, %L, now() - interval '61 minutes')$$, pg_temp.s('kim'), :'ana'));
select test.throws('not before', format($$select app._lead_taken(%L, %L, now() - interval '50 minutes')$$, pg_temp.s('kim'), :'ana'), 'has this lead');
-- giving it back, and giving it to somebody
select pg_temp.d('lee', 'staff_do', 'lead_claim', jsonb_build_object('id', (select pg_temp.lead('Cy')))) \g /dev/null
select id as cy from pb.lead where name = 'Cy' \gset
select pg_temp.d('lee', 'staff_do', 'lead_release', jsonb_build_object('id', :'cy')) \g /dev/null
select test.eq('a lead given back starts again, with a note of who', (select (owner_id is null)::text || wave || (pool_at is not null) from pb.lead where id = :'cy') || (select count(*) from pb.lead_note where lead_id = :'cy' and staff_id = pg_temp.s('lee')), 'true0true1');
select test.throws('nobody gives back what is not theirs', format($$select pg_temp.d('kim', 'staff_do', 'lead_release', %L)$$, jsonb_build_object('id', :'ana')), 'do not own');
select pg_temp.d('adm', 'staff_do', 'lead_claim', jsonb_build_object('id', :'cy', 'to', pg_temp.s('kim'))) \g /dev/null
select test.eq('a lead an Admin gives away is told to that person', pg_temp.told(:'cy', 'lead_given'), 'kim');
-- quiet hours of a person: they come last. 0 minutes: no single offer. One person: at once, once
update pb.lead set status = 'lost' where name in ('Ana', 'Ben', 'Cy'); delete from pb.lead_offer;
insert into pb.staff_notify (staff_id, quiet_from, quiet_to) values (pg_temp.s('kim'), extract(hour from now() at time zone 'America/Toronto')::int, (extract(hour from now() at time zone 'America/Toronto')::int + 2) % 24) on conflict (staff_id) do update set quiet_from = excluded.quiet_from, quiet_to = excluded.quiet_to;
select pg_temp.lead('Dan') as dan \gset
select app._lead_waves(now()) \g /dev/null
select test.eq('a person who sleeps is not first', pg_temp.told(:'dan', 'lead_offer'), 'lee');
delete from pb.staff_notify where staff_id = pg_temp.s('kim');
update pb.setting set value = '0' where key = 'lead_wave_minutes';
select pg_temp.lead('Eve') as eve \gset
select app._lead_waves(now()) \g /dev/null
select test.eq('0 minutes tells all of Support at once', pg_temp.told(:'eve', 'lead_wave'), 'kim,lee,max');
update pb.setting set value = '4' where key = 'lead_wave_minutes';
update pb.staff set status = 'suspended' where id in (pg_temp.s('kim'), pg_temp.s('lee'), pg_temp.s('max'), pg_temp.s('adm'));
select pg_temp.lead('Flo') as flo \gset
select app._lead_waves(now()) \g /dev/null
select test.eq('one person alone hears it at once', (select wave from pb.lead where id = :'flo') || ' ' || pg_temp.phones('/staff/leads/' || :'flo') || ' ' || (select count(*) from pb.alert where url = '/staff/leads/' || :'flo'), '3 own 1');
select pg_temp.d('own', 'staff_do', 'lead_claim', jsonb_build_object('id', :'flo')) \g /dev/null
select app._lead_waves((select claim_ends_at from pb.lead where id = :'flo')) \g /dev/null
select test.eq('and keeps what they claimed', (select owner_id from pb.lead where id = :'flo'), pg_temp.s('own'));
update pb.staff set status = 'active' where id in (pg_temp.s('kim'), pg_temp.s('lee'), pg_temp.s('max'), pg_temp.s('adm'));
select test.ok('an agent is never on the list of people', not exists (select 1 from unnest(app._lead_team(true)) t where app._agent_is(t)) and pg_temp.s('gro') <> all (app._lead_team(true)));

-- ---- 3. the summaries. 2031-01-06 is a Monday; 13:00 UTC is 8:00 in Toronto
update pb.lead set status = 'lost' where status = 'new'; update pb.todo set done_at = now() where done_at is null; delete from pb.reminder where kind = 'staff_digest';
update pb.growth_job set done_at = now() where done_at is null; update pb.social_variant set status = 'draft' where status in ('changes', 'failed', 'missed', 'manual_task'); update pb.growth_post set status = 'posted' where status in ('changes', 'approved');
select pg_temp.lead('Gil') as gil \gset
update pb.lead set wave = 3, unassigned_alerted_at = now(), created_at = '2031-01-06 09:00+00' where id = :'gil';
insert into pb.todo (title, url, source, dedupe, created_at) values ('Td admin thing', '/admin/health', 'site', 'tdadm:1', '2031-01-03 09:00+00');
insert into pb.growth_job (week, title, url, created_at) values ('2031-01-06', 'Td write the guide', '/staff/growth?view=community', '2031-01-06 09:00+00');
update pb.staff set extra_roles = '{growth}' where id = pg_temp.s('max');
create function pg_temp.dig(p_at timestamptz) returns table (who text, code text, urls text, v jsonb) language sql as $$
  select substr(x ->> 'to', 4, 3), x ->> 'code', coalesce((select string_agg(r.url, ' ' order by r.url) from pb.staff s, app._digest_rows(s.id, p_at) r where s.email::text = x ->> 'to' and r.title ~ '^(Td|Gil)'), ''), x -> 'vars' from jsonb_array_elements(app._staff_digests(p_at)) x $$;
select test.eq('nothing at 7:59', (select count(*) from pg_temp.dig('2031-01-06 12:59+00')), 0::bigint);
create temp table td_am as select * from pg_temp.dig('2031-01-06 13:00+00');
select test.ok('Support reads the desk, no Admin page and no growth job', (select code = 'staff_digest_morning' and urls = '/staff/leads/' || :'gil' from td_am where who = 'kim'));
select test.ok('an Admin reads both', (select urls = '/admin/health /staff/leads/' || :'gil' from td_am where who = 'adm'));
select test.ok('two roles read both desks', (select urls = '/staff/growth?view=community /staff/leads/' || :'gil' from td_am where who = 'max'));
select test.ok('Growth reads its own work and nobody''s name', (select urls = '/staff/growth?view=community' and v::text !~ 'Gil|leads|/staff/inbox|/staff/cardholders' from td_am where who = 'gro'));
select test.eq('how long it waits is said', (select string_agg(r ->> 'note', ',') from td_am, jsonb_array_elements(v -> 'rows') r where who = 'gro' and r ->> 'title' like 'Td%'), '4 hours');
select test.eq('once a day', (select count(*) from pg_temp.dig('2031-01-06 14:30+00')), 0::bigint);
select test.ok('the phone hears it once, and one single thing opens that thing', (select count(*) = 1 and min(o.payload ->> 'url') = '/staff/growth?view=community' from pb.native_push_outbox o join pb.native_push n on n.id = o.device_id where n.staff_id = pg_temp.s('gro') and o.payload ->> 'tag' like 'digest:morning%'));
-- each one can be switched off, by the person
select pg_temp.d('kim', 'staff_do', 'notify_prefs_set', '{"push_on":true,"email_on":true,"digest_evening":false}') \g /dev/null
select pg_temp.d('lee', 'staff_do', 'notify_prefs_set', '{"push_on":true,"email_on":true,"digest_weekly":false}') \g /dev/null
select pg_temp.d('gro', 'staff_do', 'notify_prefs_set', '{"push_on":true,"email_on":true,"digest_weekly":false,"digest_evening":false,"digest_morning":false}') \g /dev/null
select test.eq('an older screen leaves the three as they were', (pg_temp.d('kim', 'staff_do', 'notify_prefs_set', '{"push_on":true,"email_on":true}') ->> 'ok') || (pg_temp.d('kim', 'staff_read', 'notify_prefs') ->> 'digest_evening') || (pg_temp.d('kim', 'staff_read', 'notify_prefs') ->> 'digest_morning'), 'truefalsetrue');
select test.eq('the evening reaches who wants it', (select string_agg(who, ',' order by who) from pg_temp.dig('2031-01-06 23:00+00') where code = 'staff_digest_evening'), 'adm,lee,max,own');
select test.eq('on Sunday the week goes in its place', (select string_agg(who || ':' || replace(code, 'staff_digest_', ''), ',' order by who) from pg_temp.dig('2031-01-05 23:00+00')), 'adm:weekly,kim:weekly,lee:evening,max:weekly,own:weekly');
select test.eq('Growth switched all three off', (select count(*) from pg_temp.dig('2031-01-07 13:00+00') where who = 'gro'), 0::bigint);
-- the evening and the week have numbers, each role its own
insert into pb.activity (kind, summary, url, at) values ('lead_status', 'Lead marked won', '/staff/leads/td', now());
select test.ok('numbers of the desk', app._digest_facts(pg_temp.s('kim'), now() - interval '1 minute') @> '[["Leads won", 1]]');
select test.ok('Growth reads no number of the desk', app._digest_facts(pg_temp.s('gro'), now() - interval '40 years')::text !~ 'Lead|To dos');
-- nothing to say, nothing sent
update pb.lead set status = 'lost' where id = :'gil'; update pb.todo set done_at = now() where done_at is null; update pb.growth_job set done_at = now() where done_at is null;
select test.ok('an empty morning sends nothing about it', not exists (select 1 from pg_temp.dig('2031-01-08 13:00+00') where (v ->> 'count')::int = 0));
update pb.setting set value = 'false' where key = 'digest_on';
select test.eq('the switch for all stops them', (select count(*) from pg_temp.dig('2031-01-09 13:00+00')), 0::bigint);
update pb.setting set value = 'true' where key = 'digest_on';

-- ---- 4. the agents
-- where the person is
insert into pb.visitor (id, country) values ('td-visitor-jp1', 'JP'), ('td-visitor-us1', 'US');
select pg_temp.lead('Hana') as hana \gset
select pg_temp.lead('Ira') as ira \gset
update pb.lead set visitor = 'td-visitor-jp1' where id = :'hana'; update pb.lead set visitor = 'td-visitor-us1' where id = :'ira';
select test.eq('a country with one clock is known, one with many is not', app._lead_tz(:'hana') || ' ' || app._lead_tz(:'ira'), 'Asia/Tokyo America/Toronto');
select test.eq('by day there, not by day here', concat_ws(' ', app._agent_by_day(:'hana', '2031-01-06 15:00+00'), app._agent_by_day(:'hana', '2031-01-06 01:00+00'), app._agent_by_day(:'ira', '2031-01-06 15:00+00'), app._agent_by_day(:'ira', '2031-01-06 22:59+00'), app._agent_by_day(:'ira', '2031-01-06 23:00+00'), app._agent_by_day(:'ira', '2031-01-06 13:59+00')), 'f t t t f f');
insert into pb.licence_call (lead_id, starts_at, ends_at, tz) values (:'ira', '2031-02-01 15:00+00', '2031-02-01 15:30+00', 'Europe/London');
select test.eq('the zone they chose for a call wins', app._lead_tz(:'ira'), 'Europe/London');
-- a queued follow-up leaves the list when the day of that person is over
insert into app.agent_item (role, source, source_ref, title, status) values ('support', 'routine', 'lead:' || :'hana' || '@follow-1-1', 'x', 'queued'), ('support', 'routine', 'lead:' || :'ira' || '@follow-1-2', 'x', 'queued');
select app._agent_follow_watch('2031-01-06 15:00+00');
select test.eq('it is evening for one of two', (select string_agg(right(source_ref, 1), ',') from app.agent_item where source_ref ~ '@follow-1-[12]$'), '2');
-- at the moment of writing: refused, and it comes back in the morning
select staff_id as agent from app.agent_role where role = 'support' \gset
insert into app.agent_item (role, source, source_ref, title, status, finished_at) values ('support', 'routine', 'lead:' || :'hana' || '@follow-1-3', 'x', 'done', now());
insert into app.agent_call (item_id, tool, hash, target, state, answer) select id, 'lead_answer', 'x', :'hana', 'refused', to_jsonb('It is evening or night where they live. Send nothing.'::text) from app.agent_item where source_ref like '%@follow-1-3';
select app._agent_follow_watch(now());
select test.ok('a follow-up that was refused for the hour gives its name back', exists (select 1 from app.agent_item where source_ref like '%@follow-1-3@evening-%' and status = 'done'));
-- what the team asks for: to a lead of the person who asked, past the hourly limit of the agent, at any priority
update pb.lead set owner_id = pg_temp.s('kim'), status = 'contacted' where id = :'hana';
create function pg_temp.ask(p_by text, p_lead uuid) returns jsonb language plpgsql as $$ declare v uuid; begin
  insert into app.agent_item (role, source, title, status, asked_by, claimed_at) values ('support', 'staff', 'Write to them', 'running', pg_temp.s(p_by), now()) returning id into v;
  perform set_config('app.agent_item', v::text, false);
  return app._lead_answer((select staff_id from app.agent_role where role = 'support'), jsonb_build_object('id', p_lead, 'body', 'Hello, here is the answer we promised you today.')); end $$;
select test.throws('not to a lead of a colleague', format('select pg_temp.ask(%L, %L)', 'lee', :'hana'), 'A colleague has this lead');
select test.lives('to their own lead', format('select pg_temp.ask(%L, %L)', 'kim', :'hana'));
update pb.comms_mail set dedupe = dedupe || ':td' where dedupe like 'leadanswer:' || :'hana' || ':%';
select test.lives('to anybody''s, when an Admin asks', format('select pg_temp.ask(%L, %L)', 'adm', :'hana'));
update pb.lead set person_only = true where id = :'hana';
select test.ok('"only a person" still holds', app._person_only_conv('lead:' || :'hana'));
update app.agent_item set status = 'done', finished_at = now() where status in ('queued', 'running');
insert into app.agent_item (role, source, title, status, claimed_at, finished_at) select 'support', 'routine', 'x', 'done', now(), now() from generate_series(1, 130);
insert into app.agent_item (role, source, title, status, priority) values ('support', 'routine', 'Td its own work', 'queued', 1), ('support', 'staff', 'Td asked by a person', 'queued', 5);
select key_hash as k from app.agent_role where role = 'support' \gset
update app.agent_role set enabled = true where role = 'support';
select test.eq('over its hourly limit the agent still takes what a person asked', app.agent_op(:'k', 'next', '{"max_priority":2,"waiting":true}') #>> '{item,title}', 'Td asked by a person');
select test.eq('and nothing of its own', app.agent_op(:'k', 'next', '{}') ->> 'why', 'hourly cap reached');

-- ---- 5. what another reader found
-- a claim whose owner acted stays theirs: an answer on any channel, or a planned call
create function pg_temp.lq(p text) returns uuid language sql as $$ select id from pb.lead where email = p || '@td-lead.example' $$;
insert into pb.cardholder (email) values ('td-sup@td-lead.example');
insert into pb.visitor (id, first_path, last_path) values ('td-visitor-acted1', '/', '/'), ('td-visitor-acted2', '/', '/');
insert into pb.lead (name, email, source, form, message, telegram_user_id, visitor, owner_id, claimed_at, claim_ends_at, pool_at) select 'Td ' || k, 'td-' || k || '@td-lead.example', 'form', 'contact', 'Hello', case k when 'tg' then 990077001 end, case k when 'chat' then 'td-visitor-acted1' end, pg_temp.s('kim'), now() - interval '3 hours', now() - interval '1 minute', now() - interval '4 hours'
  from unnest(array['chat', 'tg', 'sup', 'call', 'none', 'agent']) k;
insert into pb.chat (key_hash, visitor, lead_id) values (repeat('a1', 32), 'td-visitor-acted1', pg_temp.lq('td-chat')) returning id as acted \gset
insert into pb.chat_message (chat_id, sender, body, staff_id) values (:'acted', 'staff', 'Hi', pg_temp.s('kim'));
insert into pb.tg_chat (chat_id, lead_id) values (990077001, pg_temp.lq('td-tg'));
insert into pb.tg_message (chat_id, direction, body, staff_id) values (990077001, 'out', 'Hi', pg_temp.s('kim'));
insert into pb.support_message (cardholder_id, direction, body, staff_id) select id, 'out', 'Hi', pg_temp.s('kim') from pb.cardholder where email = 'td-sup@td-lead.example';
insert into pb.licence_call (lead_id, starts_at, ends_at) values (pg_temp.lq('td-call'), now() + interval '2 days', now() + interval '2 days 30 minutes');
insert into pb.mail_thread (address, lead_id) values ('td-agent@td-lead.example', pg_temp.lq('td-agent')) returning id as amail \gset
insert into pb.mail_message (thread_id, direction, body, staff_id) select :'amail', 'out', 'Hi', s.id from pb.staff s where app._agent_is(s.id) limit 1;
select app._lead_waves(now()) \g /dev/null
select test.eq('an answer by chat, Telegram or support and a planned call keep a claimed lead; nothing, or only an agent, does not', (select string_agg(split_part(email::text, '@', 1) || case when owner_id is null or owner_id <> pg_temp.s('kim') then ':back' else ':kept' end, ' ' order by email) from pb.lead where email::text ~ '^td-(chat|tg|sup|call|none|agent)@'),
  'td-agent:back td-call:kept td-chat:kept td-none:back td-sup:kept td-tg:kept');

-- the website chat follows the lead, and an offer holds for answers too
insert into pb.lead (name, email, source, form, message, offered_to, offered_until, wave) select 'Td offer', 'td-offer@td-lead.example', 'form', 'contact', 'Hello', pg_temp.s('kim'), now() + interval '5 minutes', 1;
insert into pb.chat (key_hash, visitor, lead_id, last_in_at) values (repeat('a2', 32), 'td-visitor-acted2', pg_temp.lq('td-offer'), now()) returning id as och \gset
insert into pb.chat_message (chat_id, sender, body) values (:'och', 'visitor', 'Are you there?');
insert into pb.mail_thread (address, lead_id, last_in_at) values ('td-offer@td-lead.example', pg_temp.lq('td-offer'), now()) returning id as oml \gset
select test.throws('during an offer a colleague does not answer in the chat', format($$select pg_temp.d('lee', 'staff_do', 'chat_reply', %L)$$, jsonb_build_object('id', :'och', 'body', 'Hello')), 'on offer to td_kim until');
select test.throws('nor by email', format($$select pg_temp.d('lee', 'staff_do', 'mail_reply', %L)$$, jsonb_build_object('id', :'oml', 'body', 'Hello')), 'on offer to td_kim until');
select test.ok('and the refused words are nowhere', not exists (select 1 from pb.chat_message where chat_id = :'och' and sender = 'staff') and (select ai from pb.chat where id = :'och'));
select test.lives('the person who has it on offer answers', format($$select pg_temp.d('kim', 'staff_do', 'chat_reply', %L)$$, jsonb_build_object('id', :'och', 'body', 'Hello')));
select test.eq('with that the lead is theirs and answered', (select status || ':' || (owner_id = pg_temp.s('kim')) from pb.lead where id = pg_temp.lq('td-offer')), 'contacted:true');
insert into pb.chat_message (chat_id, sender, body) values (:'och', 'visitor', 'Thanks, and how long does it take?');
select test.throws('then a colleague does not answer over them in the chat', format($$select pg_temp.d('lee', 'staff_do', 'chat_reply', %L)$$, jsonb_build_object('id', :'och', 'body', 'Hello')), 'td_kim has this lead');
select test.lives('an Admin may step in', format($$select pg_temp.d('adm', 'staff_do', 'chat_reply', %L)$$, jsonb_build_object('id', :'och', 'body', 'I help here.')));
select test.ok('and the lead stays with its owner', (select owner_id = pg_temp.s('kim') from pb.lead where id = pg_temp.lq('td-offer')));

-- a lead is never given to somebody who cannot open it, and who cannot open it any more does not keep it
select test.throws('no lead for the growth role alone', format($$select pg_temp.d('adm', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', pg_temp.lq('td-none'), 'to', pg_temp.s('gro'))), 'growth role alone');
select test.throws('nor for somebody who left', format($$select pg_temp.d('adm', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', pg_temp.lq('td-none'), 'to', (select id from pb.staff where status = 'suspended' limit 1))), 'not active');
insert into pb.inbox_state (conv, taken_by) values ('chat:' || :'och', pg_temp.s('kim'));
select test.ok('a conversation is taken', app._inbox_taken('chat:' || :'och') and pg_temp.d('lee', 'staff_read', 'desk_person', jsonb_build_object('channel', 'chat', 'ref', :'och')) ->> 'taken' = 'td_kim');
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('kim'), 'role', 'growth')) \g /dev/null
select test.ok('not any more when the person has the growth role alone', not app._inbox_taken('chat:' || :'och') and pg_temp.d('lee', 'staff_read', 'desk_person', jsonb_build_object('channel', 'chat', 'ref', :'och')) ->> 'taken' is null
  and not exists (select 1 from app._desk_threads(pg_temp.s('lee'), true, array['chat:' || :'och']) t where t.owner_id = pg_temp.s('kim') and not exists (select 1 from pb.chat c where c.id = :'och' and c.staff_id = t.owner_id)));
select test.lives('a colleague takes it', format($$select pg_temp.d('lee', 'staff_do', 'inbox_mark', %L)$$, jsonb_build_object('channel', 'chat', 'ref', :'och', 'do', 'take')));
select test.lives('and claims the lead', format($$select pg_temp.d('lee', 'staff_do', 'lead_claim', %L)$$, jsonb_build_object('id', pg_temp.lq('td-offer'))));
update pb.staff set status = 'suspended' where id = pg_temp.s('lee');
select test.ok('nor when the person has left', not app._inbox_taken('chat:' || :'och'));
update pb.staff set status = 'active' where id = pg_temp.s('lee');
select pg_temp.d('own', 'super_do', 'staff_set_role', jsonb_build_object('id', pg_temp.s('kim'), 'role', 'support')) \g /dev/null

-- an erased person leaves the summaries the team got, and only those
insert into pb.cardholder (id, email, telegram_user_id, telegram_username, status, deletion_requested_at, delete_due_at) values (test.id('td:gone'), 'td-gone@people.example', 99007, 'td_gone_tg', 'closed', now() - interval '40 days', now() - interval '1 minute');
insert into pb.chat (key_hash, contact_email) values (repeat('a3', 32), 'td-gone@people.example') returning id as gch \gset
insert into pb.mail_thread (address) values ('td-gone@people.example') returning id as gml \gset
insert into pb.tg_chat (chat_id) values (99007);
insert into pb.notification_outbox (to_address, code, subject, body_text, html, category, dedupe) select 'td_kim@example.test', code, 'x', 'x', html, 'staff', 'tdgone:' || n from (values
  (1, 'staff_digest_morning', '<a href="https://x.example/staff/inbox?open=telegram:99007">A name</a>'), (2, 'staff_digest_evening', '<a href="https://x.example/staff/inbox?open=chat:' || :'gch' || '">A name</a>'), (3, 'staff_digest_weekly', '<a href="https://x.example/staff/inbox?open=email:' || :'gml' || '">A name</a>'),
  (4, 'staff_digest_morning', '<a href="https://x.example/staff/cases">TD-Gone@people.example: a case</a>'), (5, 'admin_digest', '@td_gone_tg wrote'),
  (6, 'staff_digest_morning', '<a href="https://x.example/staff/inbox?open=telegram:990071">Somebody else</a>'), (7, 'staff_digest_morning', 'tdxgone@people.example')) v(n, code, html);
insert into pb.staff_mail (staff_id, code, vars, dedupe) values (pg_temp.s('adm'), 'staff_alert', '{"rows":[{"title":"A name","url":"/staff/inbox?open=telegram:99007"}]}', 'tdgone:1'), (pg_temp.s('adm'), 'staff_alert', '{"rows":[{"title":"td-gone@people.example: a case","url":"/staff"}]}', 'tdgone:2'), (pg_temp.s('adm'), 'staff_alert', '{"rows":[{"title":"Other","url":"/staff/inbox?open=telegram:990071"}]}', 'tdgone:3');
insert into pb.push_notice (subscription_id, topic, title, url) select id, 'alerts', 'x', '/staff/inbox?open=telegram:99007' from pb.push_subscription limit 1;
select test.ok('the account is erased', app.deletion_erase(test.id('td:gone')));
select test.eq('with every summary that has a line about the person, and no other', (select string_agg(dedupe, ' ' order by dedupe) from pb.notification_outbox where dedupe like 'tdgone:%'), 'tdgone:6 tdgone:7');
select test.eq('also what was still held for an Admin', (select string_agg(dedupe, ' ') from pb.staff_mail where dedupe like 'tdgone:%'), 'tdgone:3');
select test.ok('and the notices on a phone', not exists (select 1 from pb.push_notice where url like '%open=telegram:99007'));
delete from pb.notification_outbox where dedupe like 'tdgone:%'; delete from pb.staff_mail where dedupe like 'tdgone:%'; delete from pb.licence_call where lead_id = pg_temp.lq('td-call'); delete from pb.chat where key_hash in (repeat('a1', 32), repeat('a2', 32)); delete from pb.mail_thread where address like 'td-%@td-lead.example'; delete from pb.tg_chat where chat_id = 990077001;
delete from pb.support_message where cardholder_id in (select id from pb.cardholder where email = 'td-sup@td-lead.example'); delete from pb.cardholder where email = 'td-sup@td-lead.example';

-- whole addresses and whole @names only, and only mail to the team
create function pg_temp.named(p_html text, p_words text[]) returns boolean language plpgsql as $$
declare v boolean;
begin
  insert into pb.notification_outbox (to_address, code, subject, body_text, html, category, dedupe) values ('td_kim@example.test', 'staff_digest_morning', 'x', 'x', p_html, 'staff', 'tdname:1');
  insert into pb.staff_mail (staff_id, code, vars, dedupe) values (pg_temp.s('adm'), 'staff_alert', jsonb_build_object('rows', jsonb_build_array(jsonb_build_object('title', E'Row\n' || p_html))), 'tdname:1');
  perform app._erase_named(p_words);
  select not exists (select 1 from pb.notification_outbox where dedupe = 'tdname:1') into v;
  if v is distinct from not exists (select 1 from pb.staff_mail where dedupe = 'tdname:1') then raise exception 'the two tables differ: %', p_html; end if;
  delete from pb.notification_outbox where dedupe = 'tdname:1'; delete from pb.staff_mail where dedupe = 'tdname:1';
  return v;
end $$;
select test.ok('ann@example.test goes: ' || h, pg_temp.named(h, array['ann@example.test'])) from unnest(array['ann@example.test', '<b>Ann@Example.test</b>: a case', 'From ann@example.test.', '(ann@example.test)', 'to=ann@example.test, x']) h;
select test.ok('another address stays: ' || h, not pg_temp.named(h, array['ann@example.test'])) from unnest(array['joann@example.test', 'mary.ann@example.test', 'jo-ann@example.test', 'jo+ann@example.test', 'o''ann@example.test', 'ann@example.test.org', 'ann@example.tests', 'ann@exampleZtest']) h;
select test.ok('@alex1 goes: ' || h, pg_temp.named(h, array['@alex1'])) from unnest(array['@alex1', '<b>@Alex1</b>: hi', 'ask @alex1.']) h;
select test.ok('another name stays: ' || h, not pg_temp.named(h, array['@alex1'])) from unnest(array['@alex12', '@alex1_b', 'jo@alex1.example']) h;
select test.ok('@proton is no mail domain: ' || h, not pg_temp.named(h, array['@proton'])) from unnest(array['bob@proton.me', 'bob@proton', '@proton.me']) h;
select test.ok('an empty list, or one with nothing in it, deletes nothing', not pg_temp.named('ann@example.test', '{}') and not pg_temp.named('ann@example.test', array[null, '']::text[]));

-- a row of Social names the platform
insert into pb.social_inbox (channel_id, external_id, kind, author, body, route, why, status) select id, 'td-' || id, 'comment', 'Td fan ' || id, 'Hello', 'staff', 'x', 'open' from pb.social_channel order by id limit 2;
select test.ok('each row of Social has its platform, other rows none', (select count(*) filter (where x ->> 'channel' = 'social' and x ->> 'who' like 'Td fan %' and x ->> 'place' = (select c.name from pb.social_channel c where c.id = substr(x ->> 'who', 8))) = 2 and bool_and(x ->> 'channel' = 'social' or x ->> 'place' is null)
  from jsonb_array_elements(pg_temp.d('adm', 'staff_read', 'inbox_all', '{"show":"waiting","people":"1"}')) x));
delete from pb.social_inbox where external_id like 'td-%';

-- as it was
delete from app.agent_item where title in ('x', 'Write to them', 'Td its own work', 'Td asked by a person');
delete from pb.activity where url = '/staff/leads/td'; delete from pb.todo where title like 'Td %' or dedupe like 'lead:%'; delete from pb.growth_job where title like 'Td %'; delete from pb.growth_link where site = 'td.example';
delete from app.sign_doc where title like 'Td paper%'; delete from pb.lead where email like '%@td-lead.example'; delete from pb.visitor where id like 'td-visitor%'; delete from pb.alert where staff_ids is not null or dedupe like 'td:%';
update pb.staff set status = w.status from td_was w where w.id = pb.staff.id;
update pb.staff set status = 'suspended' where email like 'td\_%' or email = 'td_ow2@example.test';
select set_config('app.agent_item', '', false), set_config('app.actor', '', false), set_config('app.staff_role', '', false);
