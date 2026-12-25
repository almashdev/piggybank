-- 0078: the public site's figures, the places without the card, the dated guides.
select test.suite('public site');
select test.eq('the fee is the live setting', (app.site_public() ->> 'fee_bps')::int, 400);
select test.eq('the three tiers come in rank order', (select string_agg(x ->> 'key', ',') from jsonb_array_elements(app.site_public() -> 'tiers') x), 'piglet,truffle,vault');
select test.eq('the concierge discount is read from the tier', (app.site_public() #>> '{tiers,0,concierge_pct}')::int, 25);
-- a lower price shows at once (a higher one waits for the notice of 0079), and moves the date of the figures; a future one does not show
insert into pb.card_tier select (jsonb_populate_record(t, jsonb_build_object('version', t.version + 1, 'paid_price_cents', 8900, 'effective_from', now() - interval '1 second'))).* from pb.card_tier t where key = 'truffle' order by version desc limit 1;
insert into pb.card_tier select (jsonb_populate_record(t, jsonb_build_object('version', t.version + 1, 'paid_price_cents', 99900, 'effective_from', now() + interval '10 days'))).* from pb.card_tier t where key = 'truffle' order by version desc limit 1;
select test.eq('the newest price in force is shown', (app.site_public() #>> '{tiers,1,price_cents}')::int, 8900);
select test.ok('the figures date follows the change', (app.site_public() ->> 'figures_at')::timestamptz > now() - interval '1 hour');
select test.eq('a coin that needs a memo is not listed', (select count(*) from jsonb_array_elements(app.site_public() -> 'assets') x where x ->> 'symbol' = 'XRP'), 0::bigint);
select test.eq('the free Vault numbers add up', jsonb_array_length(app.site_public() #> '{vault,free}'), (app.site_public() #>> '{vault,left}')::int);
select test.ok('the places without the card are listed', app.site_public() -> 'restricted' @> '["cuba", "iran", "north-korea", "syria", "ukraine-crimea", "ukraine-donetsk", "ukraine-luhansk"]');
update pb.setting set value = '"Cuba, bad place!, iran"' where key = 'card_restricted_places';
select test.eq('the owner can change the places; a malformed name is left out', (select string_agg(x, ',' order by x) from jsonb_array_elements_text(app.site_public() -> 'restricted') x), 'cuba,iran');
select test.ok('no cardholder id leaves with the public figures', (app.site_public() - 'offers')::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-' and app.site_public()::text !~ 'cardholder_id');
-- guides
select test.eq('eight guides are published', jsonb_array_length(app.site_guides()), 8);
update pb.site_guide set published = false where slug = 'refunds-and-disputes';
select test.eq('an unpublished guide is not read', jsonb_array_length(app.site_guides()), 7);
update pb.site_guide set content_updated_at = '2026-01-01' where slug = 'lost-or-stolen-card';
select test.ok('a plain date edit has no effect', (select content_updated_at > '2026-06-01' from pb.site_guide where slug = 'lost-or-stolen-card'));
alter table pb.site_guide disable trigger site_guide_content_touch;
update pb.site_guide set content_updated_at = '2026-01-01';
alter table pb.site_guide enable trigger site_guide_content_touch;
update pb.site_guide set sort = 50 where slug = 'lost-or-stolen-card';
select test.eq('a new place in the list keeps the date', (select content_updated_at from pb.site_guide where slug = 'lost-or-stolen-card'), '2026-01-01'::timestamptz);
update pb.site_guide set body_md = body_md || ' More.' where slug = 'lost-or-stolen-card';
select test.ok('new text moves the date', (select content_updated_at > '2026-06-01' from pb.site_guide where slug = 'lost-or-stolen-card'));
-- the Search Console sync gets the dates
update pb.gsc_link set status = 'connected', last_sync_day = null, last_attempt_at = null;
create temp table t75 as select app.gsc_sync_begin('[{"path": "/guides/how-the-card-fee-works"}]') j;
select test.eq('the sync gets the date of each published guide', (select count(*) from t75, jsonb_object_keys(j -> 'content_dates')), 7::bigint);
select test.eq('as an ISO date', (select j -> 'content_dates' ->> '/guides/how-the-card-fee-works' from t75), '2026-01-01T00:00:00Z');
-- every advice names something that exists
select test.eq('no decline advice points to a list the fees page does not have', (select count(*) from pb.decline_reason where fix like '%fees page%'), 0::bigint);
