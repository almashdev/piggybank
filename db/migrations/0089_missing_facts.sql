-- 0089 REQ-070: the public pages that wait for facts. One list of what is missing and where an Admin enters it, on SEO and facts,
-- and one open To-do that points to it. The To-do closes by itself when nothing is missing.
-- Test: db/tests/89_missing_facts.sql.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- The labels worth asking the card issuer for, by kind of subject. A page may use other labels; these are the ones we suggest.
create function app._seo_wanted(p_kind text) returns text[] language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_kind
    when 'own' then array['Cash machine withdrawal fee', 'Cash machine limit a day', 'Card network', 'Largest top-up', 'Time to get a virtual card', 'Delivery time of a physical card', 'Shops that are not supported', 'Cards you can hold at once']
    when 'pair' then array['Smallest top-up', 'Largest top-up', 'Confirmations', 'Usual time', 'Top-up fee', 'Usual network fee', 'Address format', 'Token contract']
    when 'coin' then array['Smallest top-up', 'Largest top-up', 'Top-up fee', 'How the rate is set', 'Rate hold time', 'Decimals'] end;
$$;
create function app._seo_missing() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with need as (select app._setting_num('seo_min_facts', 8)::int as n),
  subjects as (
    select 1 as sort, 'own' as kind, 'own' as subject, 'Fees and compare pages' as title, '/fees' as path, (select count(*) from pb.seo_fact where subject = 'own')::int as have
    union all select 2, 'coin', 'coin:' || c.slug, c.symbol || ' page', '/spend/' || c.slug, app._seo_fact_count('spend_coin', c.slug, null, null)
      from pb.seo_coin c where app._seo_exists('spend_coin', c.slug, null, null)
    union all select 3, 'pair', 'pair:' || x.coin || '/' || x.network, c.symbol || ' on ' || n.name || ' page', '/spend/' || x.coin || '/' || x.network, app._seo_fact_count('spend_pair', x.coin, x.network, null)
      from pb.seo_pair x join pb.seo_coin c on c.slug = x.coin join pb.seo_network n on n.slug = x.network where app._seo_exists('spend_pair', x.coin, x.network, null)),
  rows as (
    select 10 + s.sort as sort, jsonb_build_object('key', s.subject, 'title', s.title, 'path', s.path, 'have', s.have, 'need', need.n, 'subject', s.subject,
        'labels', (select coalesce(jsonb_agg(w order by o), '[]') from unnest(app._seo_wanted(s.kind)) with ordinality q(w, o)
                    where not exists (select 1 from pb.seo_fact f where f.subject = s.subject and lower(f.label) = lower(q.w))),
        'note', s.have || ' of ' || need.n || ' facts. Below ' || need.n || ' the page stays out of search.') as r
      from subjects s, need where s.have < need.n
    -- the coins the card takes, whose pages are still switched off
    union all select 5, jsonb_build_object('key', 'routes_off', 'title', 'Coin pages that are switched off', 'path', '/spend', 'note',
        string_agg(a.symbol || ' on ' || a.network_label, ', ' order by a.sort) || '. The card takes these today, but their pages are off.', 'where', '/admin/seo#routes')
      from pb.funding_asset a join pb.seo_pair x on x.coin = lower(a.symbol) and x.network = lower(a.network) join pb.seo_coin c on c.slug = x.coin
     where a.enabled and not (x.accepted and c.accepted) having count(*) > 0
    union all select 6, jsonb_build_object('key', 'cards_none', 'title', 'Pages that compare PiggyBank with another card', 'path', '/compare', 'note', 'No other card is listed yet. Add one by name: its page shows only our own numbers.', 'where', '/admin/seo#cards')
     where not exists (select 1 from pb.seo_card where listed)
    union all select 1, jsonb_build_object('key', 'set:' || k.key, 'title', k.title, 'path', k.path, 'note', k.note, 'where', '/admin/settings?q=' || k.key)
      from (values ('legal_entity', 'Legal name of the company', '/legal/terms', 'The footer and the emails show it.'), ('postal_address', 'Postal address', '/contact', 'The footer and every news email need it.'),
                   ('support_email', 'Support email', '/contact', 'The contact page and the footer show it.'), ('telegram_bot', 'Telegram bot name', '/', 'Every "Get the card" button opens this bot.')) k(key, title, path, note)
     where app._setting_text(k.key) is null)
  select coalesce(jsonb_agg(r order by sort, r ->> 'key'), '[]') from rows;
$$;

-- One To-do for the whole list. A person who closes it by hand is not asked again for 30 days.
create function app.job_seo_missing() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int := jsonb_array_length(app._seo_missing());
begin
  if n = 0 then
    if exists (select 1 from pb.todo where dedupe = 'seo_facts' and done_at is null) then perform app._todo_close('seo_facts'); end if;
  elsif not exists (select 1 from pb.todo where dedupe = 'seo_facts' and (done_at is null or done_at > now() - interval '30 days')) then
    perform app._todo('Facts are missing on public pages: see the list and enter them', '/admin/seo#missing', 'seo', 'seo_facts');
  end if;
  return n;
end $$;

select pg_temp.patch_fn('app._seo_admin(uuid,jsonb)', $o$'indexnow_waiting',$o$, $n$'missing', app._seo_missing(), 'indexnow_waiting',$n$);
select pg_temp.patch_fn('app._seo_touch()', $o$select app._bump('seo');$o$, $n$select app.job_seo_missing(); select app._bump('seo');$n$);

revoke all on function app._seo_wanted(text), app._seo_missing(), app.job_seo_missing() from public, anon, authenticated;
grant execute on function app.job_seo_missing() to service_role;
update app.schema_marker set version = 89, applied_at = now();
