-- An email to a lead goes out once through the outbox and is kept on the lead; one person's alerts share a mark (REQ-112).
select test.suite('lead email and alert person');
insert into pb.visitor (id) values ('br-le-0001') on conflict do nothing;
insert into pb.staff (id, email, name, role, password_hash, status) values ('00000000-0000-4000-8000-0000001e0001', 'le-rep@example.test', 'Lea Rep', 'support', 'x', 'active');
insert into pb.lead (id, name, email, visitor, owner_id) values ('00000000-0000-4000-8000-0000001e0011', 'Ann', 'le-ann@example.test', 'br-le-0001', null);
insert into pb.chat (id, key_hash, visitor) values ('00000000-0000-4000-8000-0000001e0012', repeat('e', 64), 'br-le-0001');
create function pg_temp.send(p_body text) returns text language plpgsql as $$
begin return app._lead_email('00000000-0000-4000-8000-0000001e0001', jsonb_build_object('id', '00000000-0000-4000-8000-0000001e0011', 'subject', 'Your question', 'body', p_body, 'html', '<p>Hello</p>', 'text', p_body)) ->> 'ok'; exception when others then return sqlerrm; end $$;
select test.eq('the email goes out', pg_temp.send(E'Hello,\n\nYes.'), 'true');
select test.eq('Send tapped twice is one email', pg_temp.send(E'Hello,\n\nYes.') || (select count(*) from pb.notification_outbox where to_address = 'le-ann@example.test'), 'true1');
select test.eq('it waits in the outbox as a transactional reply', (select status || '|' || category || '|' || subject from pb.notification_outbox where to_address = 'le-ann@example.test'), 'queued|transactional|Your question');
select test.eq('the lead keeps it and is contacted', (select l.status || '|' || (select string_agg(n.body, '') from pb.lead_note n where n.lead_id = l.id and n.body like 'Emailed%') from pb.lead l where l.id = '00000000-0000-4000-8000-0000001e0011'), E'contacted|Emailed: Your question\n\nHello,\n\nYes.');
select test.eq('an empty message is refused', pg_temp.send(' '), 'Write a message of 2 to 20,000 characters.');
select test.eq('two records of one person share a mark', app.alert_who('/staff/leads/00000000-0000-4000-8000-0000001e0011') && app.alert_who('/staff/chat/00000000-0000-4000-8000-0000001e0012'), true);
select test.eq('a list page is about nobody', app.alert_who('/staff/leads') is null, true);
delete from pb.chat where id = '00000000-0000-4000-8000-0000001e0012';
delete from pb.notification_outbox where to_address = 'le-ann@example.test';
delete from pb.lead where id in ('00000000-0000-4000-8000-0000001e0011', '00000000-0000-4000-8000-0000001e0012');
