-- REQ-035: the notification matrix. Every email in emails/catalogue.json has a recipient and a channel; every notice the
-- database sends (app._cev) has its notice kind (portal update, push, the bot) and its email; every cardholder email
-- has its portal update, except the sign-in ones pinned here.
select test.suite('notification matrix');
\set cat `cat "$(git rev-parse --show-toplevel 2>/dev/null || pwd)/emails/catalogue.json"`
create temp table nm_cat as select e ->> 'code' code, e ->> 'to' aud, e ->> 'category' cat from jsonb_array_elements(:'cat'::jsonb) e;
select test.ok('the catalogue was read', (select count(*) from nm_cat) > 40);
select test.eq('every catalogued email has a recipient', (select string_agg(code, ', ' order by code) from nm_cat where coalesce(btrim(aud), '') = ''), null);
select test.eq('every catalogued email has a channel the outbox takes (staff mail only to staff)', (select string_agg(code, ', ' order by code) from nm_cat
  where cat is null or cat not in ('transactional', 'staff', 'marketing') or (aud in ('staff', 'admins')) <> (cat = 'staff')), null);
select test.eq('every notice kind is catalogued (push-only kinds pinned)', (select string_agg(k.code, ', ' order by k.code) from pb.notice_kind k
  where k.code not in ('alerts_stopped', 'news') and not exists (select 1 from nm_cat c where c.code = k.code)), null);
select test.eq('every cardholder email has its portal update (sign-in mail pinned)', (select string_agg(c.code, ', ' order by c.code) from nm_cat c
  where c.aud = 'cardholder' and c.code not in ('cardholder_magic_link', 'cardholder_digest') and not exists (select 1 from pb.notice_kind k where k.code = c.code)), null);
create temp table nm_sent as select distinct m[1] code from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
  regexp_matches(p.prosrc, $$app\._cev\([^,]+,\s*'([a-z0-9_]+)'$$, 'g') m where n.nspname = 'app';
select test.ok('the database sends through app._cev', (select count(*) from nm_sent) > 20);
select test.eq('every code the database sends has its notice kind', (select string_agg(s.code, ', ' order by s.code) from nm_sent s
  where not exists (select 1 from pb.notice_kind k where k.code = s.code)), null);
select test.eq('every code the database sends is catalogued for the cardholder', (select string_agg(s.code, ', ' order by s.code) from nm_sent s
  where s.code not in ('alerts_stopped', 'news') and not exists (select 1 from nm_cat c where c.code = s.code and c.aud = 'cardholder')), null);
drop table nm_cat; drop table nm_sent;
