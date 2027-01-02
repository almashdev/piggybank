select test.suite('a paused top-up route is offered nowhere in public');
update pb.seo_coin set accepted = true where slug in ('usdt', 'ltc');
update pb.seo_pair set accepted = true where (coin, network) in (('usdt', 'trc20'), ('usdt', 'solana'), ('ltc', 'litecoin'));
insert into pb.seo_wallet (slug, name, kind, listed) values ('test-wallet-r', 'Test Wallet R', 'wallet', true) on conflict (slug) do update set listed = true;
update pb.funding_asset set enabled = true, maintenance = null where id in ('usdt-trc20', 'usdt-solana', 'ltc-litecoin');
create function pg_temp.offered(p_sym text, p_net text) returns text language sql as $$ select (exists (select 1 from jsonb_array_elements(app.site_public() -> 'assets') a where a ->> 'symbol' = p_sym and a ->> 'network' = p_net))::text || ':'
  || (app.seo_hub()::text like '%"/spend/' || lower(p_sym) || '/' || p_net || '"%') || ':' || (app.seo_sitemap()::text like '%"/spend/' || lower(p_sym) || '/' || p_net || '"%') $$;
select test.eq('open: in the figures, the page list, the sitemap', pg_temp.offered('USDT', 'solana'), 'true:true:true');
select test.eq('its page answers', app.seo_page('spend_pair', 'usdt', 'solana') ->> 'status', 'ok');
delete from pb.indexnow_queue;
update pb.funding_asset set maintenance = 'The network is slow' where id = 'usdt-solana';
select test.eq('paused: in none of them', pg_temp.offered('USDT', 'solana'), 'false:false:false');
update pb.funding_asset set maintenance = 'x' where network = 'solana';
select test.ok('nor in the terms', not app.terms_public() -> 'networks' ? 'Solana');
update pb.funding_asset set maintenance = null where network = 'solana' and id <> 'usdt-solana';
select test.eq('its address answers with a note, not as missing', app.seo_page('spend_pair', 'usdt', 'solana') ->> 'status', 'paused');
select test.ok('the note names the networks that are open and no reason of ours', (select x -> 'networks' @> '[{"slug": "trc20"}]' and not x -> 'networks' @> '[{"slug": "solana"}]' and x::text not like '%slow%' from (select app.seo_page('spend_pair', 'usdt', 'solana') x) q));
select test.eq('a wallet page of the route too', app.seo_page('topup', 'usdt', 'solana', 'test-wallet-r') ->> 'status', 'paused');
select test.eq('the coin page stays, without that network', (select (x ->> 'status') || ':' || (x -> 'networks' @> '[{"slug": "solana"}]') from (select app.seo_page('spend_coin', 'usdt') x) q), 'ok:false');
select test.ok('no other page links to it', not exists (select 1 from jsonb_array_elements(app.seo_page('spend_coin', 'usdt') -> 'links') l where l ->> 'path' like '/spend/usdt/solana%'));
select test.ok('search engines are told to read the page again', exists (select 1 from pb.indexnow_queue where path = '/spend/usdt/solana'));
-- the only network of a coin: the coin goes too
update pb.funding_asset set enabled = false where id = 'ltc-litecoin';
select test.eq('a coin whose only network is off is not offered', pg_temp.offered('LTC', 'litecoin') || ' ' || (app.seo_page('spend_coin', 'ltc') ->> 'status') || ' ' || (app.seo_hub()::text like '%"/spend/ltc"%'), 'false:false:false paused false');
select test.eq('a page that never was public stays missing', app.seo_page('spend_pair', 'usdt', 'polygon') ->> 'status', 'gone');
update pb.funding_asset set enabled = true, maintenance = null where id in ('usdt-solana', 'ltc-litecoin');
select test.eq('open again, it is back', pg_temp.offered('USDT', 'solana') || ' ' || (app.seo_page('spend_coin', 'ltc') ->> 'status'), 'true:true:true ok');
