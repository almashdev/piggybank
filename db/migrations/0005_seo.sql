-- 0005 search pages: coins, networks, wallets, cards, facts, the quality gate, redirects, IndexNow queue.
-- ported from carmacars 0095 (one read per page, the quality gate), 0097 and 0124 (IndexNow queue and back-off),
-- 0433 (redirects), 1100 (scaled-content rule: a missing fact drops its sentence), reshaped for a card brand.
-- Nothing is invented: a term is off until an Admin switches it on, and every number on a page is a fact row with a
-- source and a date. A page is indexable only with enough page-specific facts (the gate).

create table pb.seo_coin (slug text primary key check (slug ~ '^[a-z0-9-]{2,20}$'), symbol text not null, name text not null, accepted boolean not null default false);
create table pb.seo_network (slug text primary key check (slug ~ '^[a-z0-9-]{2,20}$'), name text not null, chain text not null);
create table pb.seo_pair (coin text not null references pb.seo_coin, network text not null references pb.seo_network,
  accepted boolean not null default false, primary key (coin, network));
create index seo_pair_network on pb.seo_pair (network);
create table pb.seo_wallet (slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'), name text not null,
  kind text not null default 'wallet' check (kind in ('wallet', 'exchange')), listed boolean not null default false);
create table pb.seo_card (slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'), name text not null, listed boolean not null default false);
create table pb.seo_synonym (kind text not null check (kind in ('coin', 'network', 'wallet', 'card')), alias text not null check (alias ~ '^[a-z0-9-]{2,40}$'),
  target text not null, primary key (kind, alias));
-- subject: 'own' (our own schedule), 'coin:<slug>', 'pair:<coin>/<network>', 'wallet:<slug>', 'topup:<coin>/<network>/<wallet>'
create table pb.seo_fact (
  id bigint generated always as identity primary key, subject text not null check (subject ~ '^(own|coin:[a-z0-9-]+|pair:[a-z0-9-]+/[a-z0-9-]+|wallet:[a-z0-9-]+|topup:[a-z0-9-]+/[a-z0-9-]+/[a-z0-9-]+)$'),
  label text not null check (length(label) between 2 and 80), value text not null check (length(value) between 1 and 300),
  source text not null check (length(source) between 2 and 200), as_of date not null default current_date,
  updated_at timestamptz not null default now(), unique (subject, label)
);
create table pb.redirect (from_path text primary key check (from_path ~ '^/[^ ?#]*$'), to_path text not null check (to_path ~ '^/[^ ]*$'),
  code int not null default 301 check (code in (301, 302)), created_at timestamptz not null default now());
create table pb.indexnow_queue (path text primary key check (path ~ '^/[^ ?#]*$'), queued_at timestamptz not null default now(),
  attempts int not null default 0, next_try timestamptz not null default now(), sent_at timestamptz);
create index indexnow_due on pb.indexnow_queue (next_try) where sent_at is null;
insert into app.audit_tables values ('seo_coin'), ('seo_pair'), ('seo_wallet'), ('seo_card'), ('seo_fact'), ('redirect');

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('seo_quality_gate', 'true', 'Quality gate: only pages with enough facts are indexable', 'search', 'switch', false),
  ('seo_min_facts', '8', 'Facts a page needs to be indexable', 'search', 'number', false),
  ('seo_index_spend', 'true', 'Index the spend pages', 'search', 'switch', false),
  ('seo_index_topup', 'true', 'Index the top-up guides', 'search', 'switch', false),
  ('seo_index_compare', 'true', 'Index the comparison pages', 'search', 'switch', false),
  ('indexnow_key', '""', 'IndexNow key (32 hex characters)', 'search', 'text', false),
  ('indexnow_daily_max', '10000', 'IndexNow daily ceiling', 'search', 'number', false);

-- The catalogue: real coins and the networks they exist on. All off until the issuer's top-up list is entered.
insert into pb.seo_coin (slug, symbol, name) values
  ('usdt', 'USDT', 'Tether'), ('usdc', 'USDC', 'USD Coin'), ('btc', 'BTC', 'Bitcoin'), ('eth', 'ETH', 'Ether'), ('sol', 'SOL', 'Solana'),
  ('trx', 'TRX', 'TRON'), ('bnb', 'BNB', 'BNB'), ('ltc', 'LTC', 'Litecoin'), ('dai', 'DAI', 'Dai'), ('ton', 'TON', 'Toncoin');
insert into pb.seo_network (slug, name, chain) values
  ('trc20', 'TRC20', 'TRON'), ('erc20', 'ERC20', 'Ethereum'), ('bep20', 'BEP20', 'BNB Smart Chain'), ('solana', 'Solana', 'Solana'),
  ('base', 'Base', 'Base'), ('arbitrum', 'Arbitrum One', 'Arbitrum'), ('polygon', 'Polygon', 'Polygon'), ('bitcoin', 'Bitcoin', 'Bitcoin'),
  ('litecoin', 'Litecoin', 'Litecoin'), ('ton', 'TON', 'TON');
insert into pb.seo_pair (coin, network) values
  ('usdt', 'trc20'), ('usdt', 'erc20'), ('usdt', 'bep20'), ('usdt', 'solana'), ('usdt', 'arbitrum'), ('usdt', 'polygon'), ('usdt', 'ton'),
  ('usdc', 'erc20'), ('usdc', 'solana'), ('usdc', 'base'), ('usdc', 'arbitrum'), ('usdc', 'polygon'), ('usdc', 'bep20'),
  ('btc', 'bitcoin'), ('eth', 'erc20'), ('eth', 'base'), ('eth', 'arbitrum'), ('sol', 'solana'), ('trx', 'trc20'), ('bnb', 'bep20'),
  ('ltc', 'litecoin'), ('dai', 'erc20'), ('ton', 'ton');
insert into pb.seo_synonym (kind, alias, target) values
  ('coin', 'tether', 'usdt'), ('coin', 'usd-coin', 'usdc'), ('coin', 'bitcoin', 'btc'), ('coin', 'ethereum', 'eth'), ('coin', 'ether', 'eth'),
  ('coin', 'tron', 'trx'), ('coin', 'litecoin', 'ltc'), ('coin', 'toncoin', 'ton'), ('network', 'tron', 'trc20'), ('network', 'ethereum', 'erc20'),
  ('network', 'bsc', 'bep20'), ('network', 'sol', 'solana');

create function app._seo_path(p_family text, p_a text, p_b text default null, p_c text default null) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_family when 'spend_coin' then '/spend/' || p_a when 'spend_pair' then '/spend/' || p_a || '/' || p_b
    when 'topup' then '/top-up/' || p_a || '/' || p_b || '/from/' || p_c when 'compare' then '/compare/' || p_a || '-vs-piggybank'
    when 'alternatives' then '/alternatives/' || p_a end;
$$;
-- The fact subjects that belong to a page (page-specific data; 'own' counts only on comparison pages, whose data it is).
create function app._seo_subjects(p_family text, p_a text, p_b text, p_c text) returns text[] language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_family when 'spend_coin' then array['coin:' || p_a] when 'spend_pair' then array['pair:' || p_a || '/' || p_b]
    when 'topup' then array['pair:' || p_a || '/' || p_b, 'wallet:' || p_c, 'topup:' || p_a || '/' || p_b || '/' || p_c]
    when 'compare' then array['own'] when 'alternatives' then array['own'] else '{}'::text[] end;
$$;
-- Does the page exist at all (its terms are real and switched on)? Unknown or off answers 404 before render.
create function app._seo_exists(p_family text, p_a text, p_b text, p_c text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case p_family
    when 'spend_coin' then exists (select 1 from pb.seo_coin c where c.slug = p_a and c.accepted and exists (select 1 from pb.seo_pair x where x.coin = c.slug and x.accepted))
    when 'spend_pair' then exists (select 1 from pb.seo_pair x join pb.seo_coin c on c.slug = x.coin where x.coin = p_a and x.network = p_b and x.accepted and c.accepted)
    when 'topup' then exists (select 1 from pb.seo_pair x join pb.seo_coin c on c.slug = x.coin where x.coin = p_a and x.network = p_b and x.accepted and c.accepted)
                      and exists (select 1 from pb.seo_wallet w where w.slug = p_c and w.listed)
    when 'compare' then exists (select 1 from pb.seo_card k where k.slug = p_a and k.listed)
    when 'alternatives' then exists (select 1 from pb.seo_card k where k.slug = p_a and k.listed)
    else false end;
$$;
create function app._seo_fact_count(p_family text, p_a text, p_b text, p_c text) returns int language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select (select count(*) from pb.seo_fact f where f.subject = any (app._seo_subjects(p_family, p_a, p_b, p_c)))::int
       + case when p_family = 'spend_coin' then (select count(*) from pb.seo_pair x where x.coin = p_a and x.accepted)::int else 0 end;
$$;
-- The gate without the link rule: exists, its family is switched on, and it has enough facts (or the gate is off).
create function app._seo_passes(p_family text, p_a text, p_b text default null, p_c text default null) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._seo_exists(p_family, p_a, p_b, p_c)
     and app._setting_on(case when p_family like 'spend%' then 'seo_index_spend' when p_family = 'topup' then 'seo_index_topup' else 'seo_index_compare' end)
     and (not app._setting_on('seo_quality_gate') or app._seo_fact_count(p_family, p_a, p_b, p_c) >= app._setting_num('seo_min_facts', 8));
$$;
-- Every page that passes the gate without the link rule (the candidates for links and the sitemap).
create function app._seo_candidates() returns table (family text, a text, b text, c text, path text) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select q.family, q.a, q.b, q.c, app._seo_path(q.family, q.a, q.b, q.c) from (
    select 'spend_coin' as family, c.slug as a, null::text as b, null::text as c from pb.seo_coin c where c.accepted
    union all select 'spend_pair', x.coin, x.network, null from pb.seo_pair x where x.accepted
    union all select 'topup', x.coin, x.network, w.slug from pb.seo_pair x cross join pb.seo_wallet w where x.accepted and w.listed
    union all select 'compare', k.slug, null, null from pb.seo_card k where k.listed
    union all select 'alternatives', k.slug, null, null from pb.seo_card k where k.listed) q
   where app._seo_passes(q.family, q.a, q.b, q.c);
$$;
-- Related pages that pass the gate: same hub first, at most 6. A page below the gate is never linked.
create function app._seo_links(p_family text, p_a text, p_b text, p_c text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', x.path, 'family', x.family, 'a', x.a, 'b', x.b, 'c', x.c) order by x.rank, x.path), '[]') from (
    select k.*, case when k.a = p_a and k.family like 'spend%' then 0 when k.a = p_a then 1 when k.b = p_b then 2 else 3 end as rank
      from app._seo_candidates() k where k.path <> app._seo_path(p_family, p_a, p_b, p_c)
     order by rank, k.path limit 6) x;
$$;

-- One read per page (the public route calls this once). status: ok, redirect (synonym, one hop) or gone.
create function app.seo_page(p_family text, p_a text, p_b text default null, p_c text default null) returns jsonb language plpgsql stable
security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_a text := lower(p_a); v_b text := lower(p_b); v_c text := lower(p_c); v_sa text; v_sb text; v_sc text;
  v_links jsonb; v_n int; v_ok boolean;
begin
  if p_family not in ('spend_coin', 'spend_pair', 'topup', 'compare', 'alternatives') or v_a !~ '^[a-z0-9-]{2,40}$'
     or (v_b is not null and v_b !~ '^[a-z0-9-]{2,40}$') or (v_c is not null and v_c !~ '^[a-z0-9-]{2,40}$') then
    return jsonb_build_object('status', 'gone');
  end if;
  select target into v_sa from pb.seo_synonym where alias = v_a and kind = case when p_family in ('compare', 'alternatives') then 'card' else 'coin' end;
  if v_b is not null then select target into v_sb from pb.seo_synonym where alias = v_b and kind = 'network'; end if;
  if v_c is not null then select target into v_sc from pb.seo_synonym where alias = v_c and kind = 'wallet'; end if;
  if v_sa is not null or v_sb is not null or v_sc is not null or p_a <> v_a or p_b is distinct from v_b or p_c is distinct from v_c then
    if app._seo_exists(p_family, coalesce(v_sa, v_a), coalesce(v_sb, v_b), coalesce(v_sc, v_c)) then
      return jsonb_build_object('status', 'redirect', 'to', app._seo_path(p_family, coalesce(v_sa, v_a), coalesce(v_sb, v_b), coalesce(v_sc, v_c)));
    end if;
    return jsonb_build_object('status', 'gone');
  end if;
  if not app._seo_exists(p_family, v_a, v_b, v_c) then return jsonb_build_object('status', 'gone'); end if;
  v_links := app._seo_links(p_family, v_a, v_b, v_c);
  v_n := app._seo_fact_count(p_family, v_a, v_b, v_c);
  v_ok := app._seo_passes(p_family, v_a, v_b, v_c) and (not app._setting_on('seo_quality_gate') or jsonb_array_length(v_links) >= 3);
  return jsonb_build_object('status', 'ok', 'path', app._seo_path(p_family, v_a, v_b, v_c), 'indexable', v_ok, 'fact_count', v_n,
    'coin', (select jsonb_build_object('slug', slug, 'symbol', symbol, 'name', name) from pb.seo_coin where slug = v_a and p_family in ('spend_coin', 'spend_pair', 'topup')),
    'network', (select jsonb_build_object('slug', slug, 'name', name, 'chain', chain) from pb.seo_network where slug = v_b),
    'wallet', (select jsonb_build_object('slug', slug, 'name', name, 'kind', kind) from pb.seo_wallet where slug = v_c),
    'card', (select jsonb_build_object('slug', slug, 'name', name) from pb.seo_card where slug = v_a and p_family in ('compare', 'alternatives')),
    'networks', case when p_family = 'spend_coin' then (select coalesce(jsonb_agg(jsonb_build_object('slug', n.slug, 'name', n.name, 'chain', n.chain) order by n.name), '[]')
        from pb.seo_pair x join pb.seo_network n on n.slug = x.network where x.coin = v_a and x.accepted) end,
    'also', (select coalesce(jsonb_agg(alias order by alias), '[]') from pb.seo_synonym where target = v_a and kind = case when p_family in ('compare', 'alternatives') then 'card' else 'coin' end),
    'facts', (select coalesce(jsonb_agg(jsonb_build_object('subject', f.subject, 'label', f.label, 'value', f.value, 'source', f.source, 'as_of', f.as_of) order by f.subject, f.label), '[]')
        from pb.seo_fact f where f.subject = any (app._seo_subjects(p_family, v_a, v_b, v_c) || case when p_family in ('spend_pair', 'topup') then array['coin:' || v_a] else '{}'::text[] end)),
    'links', v_links,
    'lastmod', (select max(f.updated_at) from pb.seo_fact f where f.subject = any (app._seo_subjects(p_family, v_a, v_b, v_c))));
end $$;

-- The sitemap rows: only pages that pass the whole gate (facts and at least 3 gated links out).
create function app.seo_sitemap() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with k as (select * from app._seo_candidates()), n as (select count(*) as n from k)
  select coalesce(jsonb_agg(jsonb_build_object('path', k.path, 'lastmod',
      (select max(f.updated_at) from pb.seo_fact f where f.subject = any (app._seo_subjects(k.family, k.a, k.b, k.c)))) order by k.path), '[]')
    from k, n where n.n >= 4 or not app._setting_on('seo_quality_gate');
$$;
-- The hub lists (/spend, /compare): gated pages only.
create function app.seo_hub() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('family', k.family, 'a', k.a, 'b', k.b, 'c', k.c, 'path', k.path,
    'label', case k.family when 'spend_coin' then (select symbol from pb.seo_coin where slug = k.a)
      when 'spend_pair' then (select symbol from pb.seo_coin where slug = k.a) || ' on ' || (select name from pb.seo_network where slug = k.b)
      when 'topup' then (select symbol from pb.seo_coin where slug = k.a) || ' on ' || (select name from pb.seo_network where slug = k.b) || ' from ' || (select name from pb.seo_wallet where slug = k.c)
      else (select name from pb.seo_card where slug = k.a) end) order by k.path), '[]')
    from app._seo_candidates() k;
$$;
create function app.redirect_for(p_path text) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('to', to_path, 'code', code) from pb.redirect where from_path = p_path;
$$;
create function app.search_state() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('closed', app._setting_on('site_closed_to_search'), 'scope', app._setting_text('search_scope', 'core'), 'indexnow_key', app._setting_text('indexnow_key'));
$$;

-- IndexNow: a changed gated page is queued; the tick sends batches and reports back (429 and 5xx back off).
create function app._indexnow_add(p_path text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.indexnow_queue (path) values (p_path) on conflict (path) do update set queued_at = now(), sent_at = null, attempts = 0, next_try = now();
$$;
create function app._seo_touch() returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._indexnow_add(k.path) from app._seo_candidates() k;
  select app._bump('seo');
$$;
create function app.indexnow_due(p_limit int default 100) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(q.path), '[]') from (select path from pb.indexnow_queue i where sent_at is null and next_try <= now()
    and (i.path !~ '^/(spend|top-up|compare|alternatives)/' or exists (select 1 from app._seo_candidates() k where k.path = i.path)) order by queued_at limit least(p_limit, 1000)) q;
$$;
create function app.indexnow_done(p_paths text[], p_ok boolean, p_retry_after int default null) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  if p_ok then update pb.indexnow_queue set sent_at = now() where path = any (p_paths);
  else update pb.indexnow_queue set attempts = attempts + 1,
         next_try = now() + make_interval(secs => coalesce(p_retry_after, least(3600 * power(2, attempts)::int, 86400))) where path = any (p_paths);
  end if;
  get diagnostics n = row_count;
  return n;
end $$;

-- ------------------------------------------------------------------------------------------------ admin
create function app._seo_admin(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'coins', (select coalesce(jsonb_agg(to_jsonb(c) order by c.slug), '[]') from pb.seo_coin c),
    'pairs', (select coalesce(jsonb_agg(to_jsonb(x) order by x.coin, x.network), '[]') from pb.seo_pair x),
    'wallets', (select coalesce(jsonb_agg(to_jsonb(w) order by w.slug), '[]') from pb.seo_wallet w),
    'cards', (select coalesce(jsonb_agg(to_jsonb(k) order by k.slug), '[]') from pb.seo_card k),
    'facts', (select coalesce(jsonb_agg(to_jsonb(f) order by f.subject, f.label), '[]') from pb.seo_fact f),
    'redirects', (select coalesce(jsonb_agg(to_jsonb(r) order by r.from_path), '[]') from pb.redirect r),
    'pages', (select coalesce(jsonb_agg(jsonb_build_object('path', k.path, 'facts', app._seo_fact_count(k.family, k.a, k.b, k.c)) order by k.path), '[]') from app._seo_candidates() k),
    'indexable', (select jsonb_array_length(app.seo_sitemap())),
    'indexnow_waiting', (select count(*) from pb.indexnow_queue where sent_at is null));
$$;
create function app._seo_term_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_on boolean := coalesce((p ->> 'on')::boolean, false); v_slug text := lower(trim(p ->> 'slug'));
begin
  case p ->> 'kind'
    when 'coin' then update pb.seo_coin set accepted = v_on where slug = v_slug;
    when 'pair' then update pb.seo_pair set accepted = v_on where coin = v_slug and network = p ->> 'network';
    when 'wallet' then insert into pb.seo_wallet (slug, name, kind, listed) values (v_slug, trim(p ->> 'name'), coalesce(p ->> 'wallet_kind', 'wallet'), v_on)
                       on conflict (slug) do update set listed = v_on, name = coalesce(nullif(trim(p ->> 'name'), ''), pb.seo_wallet.name);
    when 'card' then insert into pb.seo_card (slug, name, listed) values (v_slug, trim(p ->> 'name'), v_on)
                     on conflict (slug) do update set listed = v_on, name = coalesce(nullif(trim(p ->> 'name'), ''), pb.seo_card.name);
    else raise exception 'Unknown kind.' using errcode = '22023';
  end case;
  perform app._seo_touch();
  return jsonb_build_object('ok', true);
end $$;
-- A fact needs a value, a source and a date. Wording that promises anonymity, legality or a guarantee is refused here
-- as well as in the copy check, so it can never reach a page.
create function app._seo_fact_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_text text := lower(coalesce(p ->> 'label', '') || ' ' || coalesce(p ->> 'value', ''));
begin
  if v_text ~ '(legal in|no id required|no id needed|guarantee|anonymous from|untraceable|tax free|risk free)' then
    raise exception 'That wording is not allowed: no legality, identity-check or guarantee claims.' using errcode = '22023';
  end if;
  insert into pb.seo_fact (subject, label, value, source, as_of) values (p ->> 'subject', trim(p ->> 'label'), trim(p ->> 'value'), trim(p ->> 'source'), coalesce(nullif(p ->> 'as_of', '')::date, current_date))
  on conflict (subject, label) do update set value = excluded.value, source = excluded.source, as_of = excluded.as_of, updated_at = now();
  perform app._seo_touch();
  return jsonb_build_object('ok', true);
end $$;
create function app._seo_fact_delete(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  delete from pb.seo_fact where id = (p ->> 'id')::bigint;
  perform app._bump('seo');
  return jsonb_build_object('ok', found);
end $$;
create function app._redirect_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'to', '') = '' then delete from pb.redirect where from_path = p ->> 'from';
  else
    if p ->> 'from' = p ->> 'to' then raise exception 'A page cannot redirect to itself.' using errcode = '22023'; end if;
    insert into pb.redirect (from_path, to_path) values (p ->> 'from', p ->> 'to') on conflict (from_path) do update set to_path = excluded.to_path;
  end if;
  return jsonb_build_object('ok', true);
end $$;
-- Our own facts for the public fees page and llms.txt (subject 'own'); empty until the issuer schedule is entered.
create function app.own_facts() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', label, 'value', value, 'source', source, 'as_of', as_of) order by label), '[]') from pb.seo_fact where subject = 'own';
$$;

insert into app.door_entry (call, name, fn) values
  ('admin_read', 'seo', '_seo_admin'), ('admin_do', 'seo_term_set', '_seo_term_set'), ('admin_do', 'seo_fact_set', '_seo_fact_set'),
  ('admin_do', 'seo_fact_delete', '_seo_fact_delete'), ('admin_do', 'redirect_set', '_redirect_set');

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 5, applied_at = now();
