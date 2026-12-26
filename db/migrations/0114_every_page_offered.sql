-- 0114: every page a person can open is offered to search (REQ-112; owner, Dec 26: "offering every single page").
-- A page is no longer held back for too few facts, too few links, a family switch or a kind of spending without card payments: what is
-- missing is left out of the page, and Admin > SEO and facts lists it. A coin, route, wallet or card that is switched off still has no
-- page, a synonym still redirects, and a place where the card is not offered stays out. "indexable" stays in the answer, always true,
-- for the release before this one.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

select pg_temp.patch_fn('app._seo_candidates()'::regprocedure, $o$where app._seo_passes(q.family, q.a, q.b, q.c)$o$, $n$where app._seo_exists(q.family, q.a, q.b, q.c)$n$);
select pg_temp.patch_fn('app.seo_page(text,text,text,text)'::regprocedure, $o$  v_ok := app._seo_passes(p_family, v_a, v_b, v_c) and (not app._setting_on('seo_quality_gate') or jsonb_array_length(v_links) >= 3);
$o$, '');
select pg_temp.patch_fn('app.seo_page(text,text,text,text)'::regprocedure, $o$'indexable', v_ok$o$, $n$'indexable', true$n$);
select pg_temp.patch_fn('app.seo_page(text,text,text,text)'::regprocedure, $o$ v_ok boolean;$o$, '');
create or replace function app.seo_sitemap() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', k.path, 'lastmod',
      (select max(f.updated_at) from pb.seo_fact f where f.subject = any (app._seo_subjects(k.family, k.a, k.b, k.c)))) order by k.path), '[]')
    from app._seo_candidates() k;
$$;
drop function app._seo_passes(text, text, text, text);
drop function app.seo_evidenced_categories();
drop function app._seo_cat_slug(int);

select pg_temp.patch_fn('app._seo_missing()'::regprocedure, $o$s.have || ' of ' || need.n || ' facts. Below ' || need.n || ' the page stays out of search.'$o$, $n$s.have || ' of ' || need.n || ' facts. The page is live without the rest.'$n$);
select pg_temp.patch_fn('app._seo_admin(uuid,jsonb)'::regprocedure, $o$'indexnow_waiting',$o$, $n$'wanted', app._setting_num('seo_min_facts', 8), 'indexnow_waiting',$n$);
delete from pb.setting where key in ('seo_quality_gate', 'seo_index_spend', 'seo_index_topup', 'seo_index_compare', 'seo_category_min_payments', 'seo_category_days');
update pb.setting set label = 'Facts a coin page should have (SEO and facts lists the pages with fewer)' where key = 'seo_min_facts';
select count(app._indexnow_add(k.path)) from app._seo_candidates() k; -- the pages that were held back go to IndexNow

update app.schema_marker set version = 114, applied_at = now();
