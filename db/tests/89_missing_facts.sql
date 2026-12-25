-- 0089: which facts the public pages wait for, and the one To-do that points to the list.
select test.suite('missing facts');
create temp table owner89 as select id from pb.staff where role = 'super_admin' order by created_at limit 1;
select test.ok('the list names our own schedule while it is short', app._seo_missing() @> '[{"key": "own"}]' or (select count(*) from pb.seo_fact where subject = 'own') >= 8);
update pb.setting set value = '""' where key = 'legal_entity';
select test.ok('an empty company setting is on the list with the place to enter it', app._seo_missing() @> '[{"key": "set:legal_entity", "where": "/admin/settings?q=legal_entity"}]');
update pb.seo_coin set accepted = true where slug = 'ltc'; update pb.seo_pair set accepted = true where coin = 'ltc';
select test.ok('a page that is on and has no facts is on the list', app._seo_missing() @> '[{"key": "pair:ltc/litecoin", "have": 0, "path": "/spend/ltc/litecoin"}]');
insert into pb.seo_fact (subject, label, value, source) values ('pair:ltc/litecoin', 'smallest TOP-UP', '0.1 LTC', 'Test');
select test.ok('a label that is entered is not asked again', (select x -> 'labels' from jsonb_array_elements(app._seo_missing()) x where x ->> 'key' = 'pair:ltc/litecoin') @> '["Confirmations"]'
  and not (select x -> 'labels' from jsonb_array_elements(app._seo_missing()) x where x ->> 'key' = 'pair:ltc/litecoin') @> '["Smallest top-up"]');
insert into pb.seo_fact (subject, label, value, source) select 'pair:ltc/litecoin', 'Fact ' || g, 'v', 'Test' from generate_series(1, 7) g;
select test.ok('a page with enough facts leaves the list', not app._seo_missing() @> '[{"key": "pair:ltc/litecoin"}]');
-- the To-do
delete from pb.todo where dedupe = 'seo_facts';
select app.job_seo_missing(), app.job_seo_missing();
select test.eq('one open To-do points to the list', (select string_agg(url, ',') from pb.todo where dedupe = 'seo_facts' and done_at is null), '/admin/seo#missing');
select test.ok('only an Admin sees it', (select admin_only from pb.todo where dedupe = 'seo_facts'));
update pb.todo set done_at = now() where dedupe = 'seo_facts';
select app.job_seo_missing();
select test.eq('closed by hand, it stays closed for 30 days', (select count(*) from pb.todo where dedupe = 'seo_facts' and done_at is null), 0::bigint);
update pb.todo set done_at = now() - interval '31 days' where dedupe = 'seo_facts';
select app.job_seo_missing();
select test.eq('then it asks again', (select count(*) from pb.todo where dedupe = 'seo_facts' and done_at is null), 1::bigint);
-- nothing missing closes it
update pb.setting set value = '0' where key = 'seo_min_facts';
update pb.setting set value = '"x"' where key in ('legal_entity', 'postal_address', 'support_email', 'telegram_bot');
insert into pb.seo_card (slug, name, listed) values ('test-card-89', 'Test card', true);
update pb.seo_coin c set accepted = true from pb.funding_asset a where a.enabled and c.slug = lower(a.symbol);
update pb.seo_pair x set accepted = true from pb.funding_asset a where a.enabled and x.coin = lower(a.symbol) and x.network = lower(a.network);
select test.eq('with every fact in, the list is empty', app._seo_missing(), '[]'::jsonb);
select app.job_seo_missing();
select test.eq('and the To-do closes by itself', (select count(*) from pb.todo where dedupe = 'seo_facts' and done_at is null), 0::bigint);
select test.ok('the server may run the job and may not read the list past the door', has_function_privilege('service_role', 'app.job_seo_missing()', 'execute') and not has_function_privilege('service_role', 'app._seo_missing()', 'execute'));
