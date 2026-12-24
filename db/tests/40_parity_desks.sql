-- Unanswered, Live now, Reports and KPIs desks (migration 0045).
select test.suite('parity_desks');
insert into pb.staff (id, email, name, role, password_hash, status) values
  ('00000000-0000-4000-8000-0000000000b1', 'desk-admin@example.test', 'Dee Admin', 'admin', 'x', 'active');
insert into pb.chat (key_hash, status, last_in_at, path) values (repeat('a', 64), 'open', now() - interval '10 minutes', '/fees');
insert into pb.chat (key_hash, status, last_in_at, last_out_at) values (repeat('b', 64), 'open', now() - interval '10 minutes', now());
insert into pb.lead (email, source, status) values ('desk-lead@example.test', 'form', 'new');
insert into pb.visitor (id, last_path, views) values ('deskvisitor1', '/desk-test', 2);
insert into pb.visit_live (session, visitor, path) values ('deskvisitor1', 'deskvisitor1', '/desk-test');
select test.eq('an unanswered chat and a new lead are listed, an answered chat is not',
  (select count(*) from jsonb_array_elements(app._d_unanswered('00000000-0000-4000-8000-0000000000b1', '{}')) e
    where e ->> 'ref' in (select id::text from pb.chat where key_hash in (repeat('a', 64), repeat('b', 64)) union select id::text from pb.lead where email = 'desk-lead@example.test')), 2::bigint);
select test.eq('live now shows the visitor and both open chats',
  (select (select count(*) from jsonb_array_elements(app._d_live(null, '{}') -> 'visitors') e where e ->> 'path' = '/desk-test')::text || '/' ||
          (select count(*) from jsonb_array_elements(app._d_live(null, '{}') -> 'chats') e where e ->> 'id' in (select id::text from pb.chat where key_hash in (repeat('a', 64), repeat('b', 64))))::text), '1/2');
select test.eq('reports give 30 days', jsonb_array_length(app._d_reports(null, '{}')), 30);
select test.eq('kpis count the lead', (app._d_kpis(null, '{}') ->> 'leads')::int >= 1, true);
select test.eq('support cannot read reports, admin can',
  (select string_agg(call || ':' || name, ',' order by name) from app.door_entry where name in ('reports', 'kpis')), 'admin_read:kpis,admin_read:reports');
-- my bug reports (migration 0046)
insert into pb.staff (id, email, name, role, password_hash, status) values ('00000000-0000-4000-8000-0000000000b2', 'desk-sam@example.test', 'Sam Desk', 'support', 'x', 'active');
select app._bug_report('00000000-0000-4000-8000-0000000000b2', '{"path":"/staff","what":"The list is empty"}');
select app._bug_report('00000000-0000-4000-8000-0000000000b1', '{"path":"/admin","what":"Someone else"}');
select test.eq('a person sees only their own bug reports', jsonb_array_length(app._bugs_mine('00000000-0000-4000-8000-0000000000b2', '{}')), 1);
-- what's new marks (migration 0047)
select test.eq('a new person has seen nothing', app._release_seen('00000000-0000-4000-8000-0000000000b2', '{}') -> 'seen', '[]'::jsonb);
select app._release_seen_mark('00000000-0000-4000-8000-0000000000b2', '{"release":"p2026-12-05"}');
select app._release_seen_mark('00000000-0000-4000-8000-0000000000b2', '{"release":"p2026-12-05"}');
select test.eq('marking twice keeps one mark', app._release_seen('00000000-0000-4000-8000-0000000000b2', '{}') -> 'seen', '["p2026-12-05"]'::jsonb);
select test.eq('another person is not marked', app._release_seen('00000000-0000-4000-8000-0000000000b1', '{}') -> 'seen', '[]'::jsonb);
select test.throws('a bad release name is refused', $$select app._release_seen_mark('00000000-0000-4000-8000-0000000000b2', '{"release":"No Good!"}')$$, 'not valid');
