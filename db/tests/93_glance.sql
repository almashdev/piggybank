-- 0093 (REQ-120): a phone's widget and card belong to one live sign-in; what they are made of has no name, amount or address; a
-- top-up's change is looked at in the next minute; and a phone that changes owner or is signed out keeps nothing.
select test.suite('glance');
insert into pb.cardholder (id, email, terms_accepted) values (test.id('gl:a'), 'gl-a@example.test', '1'), (test.id('gl:b'), 'gl-b@example.test', '1');
insert into pb.cardholder_session (id, cardholder_id, expires_at) values (test.id('gl:sa'), test.id('gl:a'), now() + interval '30 days'), (test.id('gl:sa2'), test.id('gl:a'), now() + interval '30 days'), (test.id('gl:sb'), test.id('gl:b'), now() + interval '30 days');
insert into pb.staff (id, email, name, role, status, password_hash) select test.id('gl:' || r), ('gl-' || r || '@example.test')::citext, 'Glance ' || n, n, 'active', 'x' from (values ('sup', 'support'), ('adm', 'admin'), ('gro', 'growth')) x(r, n);
insert into pb.session (id, staff_id, aal, expires_at) select test.id('gl:s-' || r), test.id('gl:' || r), 'aal2', now() + interval '12 hours' from unnest(array['sup', 'adm', 'gro']) r;
insert into pb.session (id, staff_id, aal, expires_at) values (test.id('gl:s-one'), test.id('gl:sup'), 'aal1', now() + interval '12 hours');
create function pg_temp.open(p_kind text, p_sid text, p_token text) returns jsonb language plpgsql as $$
declare v jsonb; begin set local role pb_server; v := app.glance_open(jsonb_build_object('kind', p_kind, 'sid', test.id(p_sid), 'token', repeat(p_token, 40), 'platform', 'ios', 'app', '1.1.0', 'start', repeat('ab', 32), 'who', 'cardholder:someone')); reset role; return v; end $$;
create function pg_temp.due() returns text language sql as $$ select coalesce(string_agg(left(x ->> 'token', 1), '' order by x ->> 'token'), '') from jsonb_array_elements(app.glance_due(100)) x $$;
create function pg_temp.who(p_token text) returns text language sql as $$ select coalesce((select who from app.glance_phone where token = repeat(p_token, 40)), 'nobody') $$;
create function pg_temp.started(p_token text, p_key text) returns void language sql as $$ select app.glance_result(jsonb_build_array(jsonb_build_object('token', repeat(p_token, 40), 'event', 'start', 'key', p_key, 'hash', 'h', 'outcome', 'sent'))) $$;

-- whose phone it is comes from the sign-in, never from the body
select test.eq('a cardholder with nothing going on', pg_temp.open('cardholder', 'gl:sa', 'g') -> 'facts', '{"kind": "cardholder", "topups": [], "cases": [], "prices": 0, "shipping": null, "making": 0, "updates": 0}'::jsonb);
select test.eq('the phone is kept for that sign-in', pg_temp.who('g'), 'cardholder:' || test.id('gl:sa'));
select test.ok('looking at the widget is not using the site', (select last_seen_at = created_at from pb.cardholder_session where id = test.id('gl:sa')));
select test.eq('the tick looks at the phone', pg_temp.due(), 'g');
select test.eq('and not again at once', pg_temp.due(), '');

-- a top-up: every change is looked at in the next minute
insert into pb.fund_deposit (id, cardholder_id, asset_id, tx_hash, amount, confirmations, status) values (test.id('gl:d'), test.id('gl:a'), 'usdt-trc20', 'glancehash0000001', 4321.09, 3, 'confirming');
select test.eq('a transfer that is seen', pg_temp.due(), 'g');
create temp table gl_facts as select app.glance_facts('cardholder:' || test.id('gl:sa')) v;
select test.eq('its state and its confirmations', (select v -> 'topups' -> 0 ->> 'status' || ' ' || (v -> 'topups' -> 0 ->> 'have') || '/' || (v -> 'topups' -> 0 ->> 'need') from gl_facts), 'confirming 3/20');
select test.ok('no amount, coin, network, hash, name or address', (select v::text !~* '4321|usdt|tron|trc|glancehash|example|amount|cents' from gl_facts));
update pb.fund_deposit set confirmations = 9 where id = test.id('gl:d');
select test.eq('more confirmations', pg_temp.due(), 'g');
select pg_temp.started('g', 'topup:' || test.id('gl:d'));
update pb.fund_deposit set status_at = now() - interval '3 hours' where id = test.id('gl:d');
update pb.fund_deposit set status = 'credited', gross_cents = 432109, credited_at = now() where id = test.id('gl:d');
select test.ok('the moment of the last change is kept', (select status_at > now() - interval '1 minute' from pb.fund_deposit where id = test.id('gl:d')));
select test.eq('credited', pg_temp.due() || (app.glance_facts('cardholder:' || test.id('gl:sa')) -> 'topups' -> 0 ->> 'status'), 'gcredited');
update pb.fund_deposit set status_at = now() - interval '2 hours' where id = test.id('gl:d');
select test.eq('two hours later it is no news', app.glance_facts('cardholder:' || test.id('gl:sa')) -> 'topups', '[]'::jsonb);
insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, status, gross_cents) values (test.id('gl:a'), 'usdt-trc20', 'glancehash0000002', 1, 'credited', 0);
select test.eq('a small transfer credited with a later one is no news of its own', app.glance_facts('cardholder:' || test.id('gl:sa')) -> 'topups', '[]'::jsonb);
select pg_temp.due();
select test.eq('the other phones of the person are theirs, those of another person hear nothing', (pg_temp.open('cardholder', 'gl:sa2', 'h') is not null and pg_temp.open('cardholder', 'gl:sb', 'i') is not null)::text || pg_temp.due(), 'truehi');
update pb.fund_deposit set screening = 'clear' where id = test.id('gl:d');
select test.eq('only this person''s phones', pg_temp.due(), 'gh');

-- what else a cardholder sees
insert into pb.card (id, cardholder_id, kind, status) values (test.id('gl:c'), test.id('gl:a'), 'physical', 'pending_ship'), (test.id('gl:c2'), test.id('gl:a'), 'virtual', 'pending_issue');
insert into pb.card_shipment (card_id, status) values (test.id('gl:c'), 'engraving');
select app._case_open(test.id('gl:a'), 'support', 'support', 'Nothing is restricted.', 'Send a picture.', null, false);
update pb.card_case set status = 'waiting_on_you' where cardholder_id = test.id('gl:a');
select test.eq('a card in the making, one in the post and a case that waits for the person', (select (v ->> 'making') || (v ->> 'shipping') || ((v -> 'cases' ->> 0) ~ '^PB-\d{6}$') || jsonb_array_length(v -> 'cases') from (select app.glance_facts('cardholder:' || test.id('gl:sa')) v) x), '1engravingtrue1');
select test.eq('nothing of it reaches another person', app.glance_facts('cardholder:' || test.id('gl:sb')) - 'updates', '{"kind": "cardholder", "topups": [], "cases": [], "prices": 0, "shipping": null, "making": 0}'::jsonb);

-- the team
insert into pb.support_message (cardholder_id, direction, body) values (test.id('gl:a'), 'in', 'A question of glance');
insert into pb.card_approval (kind, payload, summary, requested_by) values ('adjust', '{}', 'Glance approval', test.id('gl:sup'));
select test.ok('support: people who wait, and no approvals', (select (v ->> 'waiting')::int > 0 and v ->> 'approvals' = '0' and v ->> 'role' = 'support' from (select pg_temp.open('staff', 'gl:s-sup', 's') -> 'facts' v) x));
select test.ok('an Admin: the approvals somebody else asked for', (select (v ->> 'approvals')::int > 0 from (select pg_temp.open('staff', 'gl:s-adm', 't') -> 'facts' v) x));
select test.eq('Growth: its own posts, nothing about a cardholder', (select string_agg(k, ',' order by k) from jsonb_object_keys(pg_temp.open('staff', 'gl:s-gro', 'u') -> 'facts') k), 'kind,posts,role');
select test.eq('a team phone never gets a card', (select count(*) from app.glance_phone where who like 'staff:%' and start_token is not null), 0::bigint);
select test.ok('a team sign-in without the second step shows nothing', pg_temp.open('staff', 'gl:s-one', 'v') is null and pg_temp.who('v') = 'nobody');

-- the phone changes owner or is signed out
select test.eq('another person cannot speak for this phone', app.glance_card_of(jsonb_build_object('sid', test.id('gl:sb'), 'token', repeat('g', 40), 'over', 'done')) ->> 'ok', 'false');
select test.eq('the phone was showing the card of the first person', (select key from app.glance_phone where token = repeat('g', 40)), 'topup:' || test.id('gl:d'));
select test.ok('another cardholder signs in on it: no card of the one before', (select (v ->> 'showing') is null and v -> 'seen' = '[]' and v -> 'facts' -> 'cases' = '[]' from (select pg_temp.open('cardholder', 'gl:sb', 'g') v) x));
select test.eq('and no history of it', (select count(*) from app.glance_card where token = repeat('g', 40)), 0::bigint);
select pg_temp.started('g', 'topup:' || test.id('gl:d')), pg_temp.due();
select app.ch_sign_out(test.id('gl:sb'));
select test.eq('signed out with a card on the screen: looked at at once', pg_temp.due(), 'g');
select test.eq('with nothing to show, so the card ends', app.glance_facts('cardholder:' || test.id('gl:sb')), '{"kind": "none"}'::jsonb);
select test.eq('its other phone, with no card, is forgotten in the same moment', pg_temp.who('i'), 'nobody');
select test.ok('the signed-out phone asks: nobody, and it is forgotten', pg_temp.open('cardholder', 'gl:sb', 'g') is null and pg_temp.who('g') = 'nobody');
update pb.staff set status = 'suspended' where id = test.id('gl:sup');
select test.eq('a suspended team member sees nothing', app.glance_facts('staff:' || test.id('gl:s-sup')) ->> 'kind', 'none');
update pb.session set last_seen_at = now() - interval '31 minutes' where id = test.id('gl:s-adm');
select test.eq('nor does a team sign-in that ran out', app.glance_facts('staff:' || test.id('gl:s-adm')) ->> 'kind', 'none');
select app.job_purge();
select test.eq('the daily purge forgets the phones of sign-ins that ran out, and keeps the others', pg_temp.who('s') || pg_temp.who('t') || (pg_temp.who('h') <> 'nobody')::text, 'nobodynobodytrue');
update pb.staff set status = 'active' where id = test.id('gl:sup');
delete from pb.cardholder_session where id = test.id('gl:sa2');
select test.eq('an erased sign-in takes its phone with it', pg_temp.who('h'), 'nobody');
update pb.card_approval set decided_at = now(), approved = false, decided_by = test.id('gl:adm') where summary = 'Glance approval';
