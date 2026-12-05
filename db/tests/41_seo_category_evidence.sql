-- 0049: a merchant category is evidenced by 3 settled payments in 90 days, and only by that.
select test.suite('seo category evidence');
create temp table g (k text primary key, v text);
create function pg_temp.tx(p_auth text, p_mcc int, p_days int, p_status text default 'settled') returns void language sql as $$
  insert into pb.card_tx (cardholder_id, auth_id, issuer_tx_id, kind, status, amount_cents, settled_cents, settled_at, merchant_name, mcc, auth_at)
  values ((select v::uuid from g where k = 'h'), p_auth, 'itx_' || p_auth, 'purchase', p_status, 1000, 1000, now(), 'TEST SHOP', p_mcc, now() - make_interval(days => p_days)) $$;
insert into g values ('h', app.bot_start(940001, 'evid', 'Eve', null) ->> 'id');
select test.eq('no payments, no evidenced category', app.seo_evidenced_categories(), '[]'::jsonb);
select pg_temp.tx('ev_' || n, 8211, 5) from generate_series(1, 2) n;
select test.eq('two payments are not enough', app.seo_evidenced_categories(), '[]'::jsonb);
select pg_temp.tx('ev_3', 8299, 10);
select test.eq('three in one category (two codes) pass', app.seo_evidenced_categories(), '["education"]'::jsonb);
select pg_temp.tx('ev_old_' || n, 5995, 120) from generate_series(1, 3) n;
select pg_temp.tx('ev_dec_' || n, 4900, 3, 'declined') from generate_series(1, 3) n;
select pg_temp.tx('ev_unk_' || n, 9999, 3) from generate_series(1, 3) n;
select test.eq('old, declined and unmapped payments do not count', app.seo_evidenced_categories(), '["education"]'::jsonb);
