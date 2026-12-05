-- 0049 REQ-071: merchant category pages become indexable by evidence, not by hand. A category counts as evidenced when the
-- card has at least N settled purchases in it over the last D days (the rule in docs/handoff/SEO_PAGES.md: 3 in 90 days).
-- The function returns only category slugs, never an amount, a merchant or a person. The web app adds a category to the
-- sitemap only when it is on this list; the page text never says a category is accepted.
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('seo_category_min_payments', '3', 'Settled card payments a merchant category needs before its pages are indexable', 'search', 'number', false),
  ('seo_category_days', '90', 'Days back that those payments are counted', 'search', 'number', false)
  on conflict (key) do nothing;

-- The page grid's category slug for a merchant category code (null when a code has no page).
create function app._seo_cat_slug(p_mcc int) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case
    when p_mcc in (5411, 5422, 5441, 5451, 5462, 5499) then 'groceries'
    when p_mcc between 5811 and 5813 then 'restaurants'
    when p_mcc in (4899, 5815) then 'streaming'
    when p_mcc in (5734, 5817, 7372, 7379) then 'software'
    when p_mcc = 5816 then 'gaming'
    when p_mcc between 3000 and 3350 or p_mcc in (4511) then 'airlines'
    when p_mcc between 3501 and 3999 or p_mcc = 7011 then 'hotels'
    when p_mcc between 3351 and 3500 or p_mcc = 7512 then 'car-rental'
    when p_mcc = 4121 then 'ride-hailing'
    when p_mcc in (4111, 4112, 4131) then 'public-transit'
    when p_mcc in (5045, 5732) then 'electronics'
    when p_mcc in (8211, 8220, 8241, 8244, 8249, 8299) then 'education'
    when p_mcc in (4812, 4814) then 'telecom'
    when p_mcc = 4900 then 'utilities'
    when p_mcc in (8398, 8661) then 'charity'
    when p_mcc in (7922, 7929, 7941, 7991) then 'events'
    when p_mcc between 8000 and 8099 then 'health'
    when p_mcc = 5995 then 'pets'
    else null end
$$;

create function app.seo_evidenced_categories() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(c.slug order by c.slug), '[]'::jsonb) from (
    select app._seo_cat_slug(t.mcc) as slug
      from pb.card_tx t
     where t.kind = 'purchase' and t.status = 'settled' and t.mcc is not null
       and t.auth_at > now() - make_interval(days => app._setting_num('seo_category_days', 90)::int)
     group by 1
    having count(*) >= app._setting_num('seo_category_min_payments', 3)::int
  ) c where c.slug is not null
$$;
select app._grant_server();
update app.schema_marker set version = 49, applied_at = now();
