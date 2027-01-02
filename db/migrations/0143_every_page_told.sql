-- 0143 (REQ-086): every page is told to Bing and the engines that share its notices (IndexNow), and we hear it when Google stops reading.
-- 1. app.indexnow_own(pages): the site's own pages (fixed, answers, guides, roles, coin pages) join the queue when they are new or their
--    content changed. 2. pb.page_offer keeps how far the pages of the grids were told (lib/seo-grid/offer.ts); a share a day, at most
--    indexnow_daily_max (0 stops it), the strongest first. A refusal waits a day, and three in a row open a To do. 3. The crawler watch
--    says when Google reads far fewer pages than before. The notice key needs no setting any more: it is made from the site's address.
-- See docs/changes/2027-01-02-0143_every_page_told.md. Test: db/tests/99_zzzzzzzzzz_every_page_told.sql.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

create table pb.page_offer (
  id       boolean primary key default true check (id),
  part     text check (part ~ '^[a-z][a-z-]*$'),                  -- the next kind of page to tell
  pos      bigint not null default 0 check (pos >= 0),            -- its pages already told
  offered  bigint not null default 0 check (offered >= 0),        -- told in all
  day      date,                                                  -- the day of the last notice (Toronto) and what it told
  day_sent integer not null default 0 check (day_sent >= 0),
  next_at  timestamptz not null default now(),
  fails    integer not null default 0 check (fails >= 0),         -- in a row
  error    text,
  done_at  timestamptz                                            -- every page told; new ones go out by the queue
);
alter table pb.page_offer enable row level security;
revoke all on pb.page_offer from public, anon, authenticated, service_role;
comment on table pb.page_offer is 'How far the pages of the grids were told to Bing (0143). One row.';
insert into pb.page_offer default values;

update pb.setting set label = 'IndexNow key (empty: made from the site address)' where key = 'indexnow_key';
update pb.setting set label = 'Pages told to Bing in one day (0 stops it)' where key = 'indexnow_daily_max';

create function app.indexnow_own(p_pages jsonb) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  insert into pb.indexnow_queue as i (path)
  select x.path from (select e ->> 'path' as path, max((e ->> 'lastmod')::timestamptz) as changed from jsonb_array_elements(p_pages) e where e ->> 'path' ~ '^/[^ ?#]*$' group by 1) x
    left join pb.indexnow_queue o on o.path = x.path
   where o.path is null or x.changed > o.queued_at
  on conflict (path) do update set queued_at = now(), sent_at = null, attempts = 0, next_try = now();
  get diagnostics n = row_count;
  return n;
end $$;

-- taking the day's share holds it for an hour: when the answer cannot be stored, the same pages do not go out again at once
create function app.offer_due(p_now timestamptz default now()) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.page_offer; v_room integer;
begin
  select * into o from pb.page_offer where id for update;
  v_room := least(app._setting_num('indexnow_daily_max', 10000)::integer, 10000) - case when o.day = (p_now at time zone 'America/Toronto')::date then o.day_sent else 0 end;
  if app._setting_on('site_closed_to_search') or o.done_at is not null or o.next_at > p_now or v_room <= 0 then return null; end if;
  update pb.page_offer set next_at = p_now + interval '1 hour' where id;
  return jsonb_build_object('part', o.part, 'pos', o.pos, 'max', v_room, 'indexnow_key', app._setting_text('indexnow_key'));
end $$;

create function app.offer_store(p_part text, p_pos bigint, p_sent integer, p_end boolean, p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (p_now at time zone 'America/Toronto')::date;
begin
  update pb.page_offer set part = p_part, pos = p_pos, offered = offered + p_sent, day_sent = case when day = v_day then day_sent else 0 end + p_sent, day = v_day,
    next_at = p_now, fails = 0, error = null, done_at = case when p_end then p_now end where id;
  if exists (select 1 from pb.todo where dedupe = 'page_offer' and done_at is null) then perform app._todo_close('page_offer'); end if;
end $$;

-- nothing was told: the same pages again tomorrow (an engine asks a sender it refused to wait)
create function app.offer_fail(p_error text, p_now timestamptz default now()) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_fails integer;
begin
  update pb.page_offer set next_at = p_now + interval '1 day', fails = fails + 1, error = left(p_error, 200) where id returning fails into v_fails;
  if v_fails >= 3 and not exists (select 1 from pb.todo where dedupe = 'page_offer' and done_at is null) then
    perform app._todo(format('Bing did not take our pages %s days in a row. Its last answer: %s', v_fails, left(p_error, 120)), '/admin/seo', 'seo', 'page_offer');
  end if;
end $$;

select pg_temp.patch_fn('app._seo_admin(uuid,jsonb)'::regprocedure, $o$'indexnow_waiting',$o$,
  $n$'offer', (select jsonb_build_object('offered', o.offered, 'day', o.day, 'error', o.error, 'done', o.done_at is not null) from pb.page_offer o where o.id), 'indexnow_waiting',$n$);

-- a week of Google under a fifth of the best of the three weeks before; a small site is left alone
select pg_temp.patch_fn('app._crawl_problems(timestamptz)'::regprocedure, $o$      from w, pth where w.slow >= 5 or (w.hits >= 20 and w.ms_sum > 3000 * w.hits)$o$,
$n$      from w, pth where w.slow >= 5 or (w.hits >= 20 and w.ms_sum > 3000 * w.hits)
    union all
    select jsonb_build_object('key', 'crawler_gone', 'title', 'Google reads far fewer pages than before',
             'detail', format('%s pages in the last 7 days, and %s in the best of the three weeks before. Search Console, Settings, Crawl stats says why.', g.now7, g.best), 'state', 'gone', 'paths', '[]'::jsonb)
      from (select coalesce(sum(hits) filter (where wk = 0), 0) now7, coalesce(max(hits) filter (where wk > 0), 0) best
              from (select floor(extract(epoch from p_now - minute) / 604800)::int wk, sum(hits) hits from pb.crawler_minute
                     where engine = 'google' and minute > p_now - interval '28 days' group by 1) k) g
     where g.best >= 700 and g.now7 * 5 < g.best$n$);

revoke all on function app.indexnow_own(jsonb), app.offer_due(timestamptz), app.offer_store(text,bigint,integer,boolean,timestamptz), app.offer_fail(text,timestamptz) from public, anon, authenticated;
grant execute on function app.indexnow_own(jsonb), app.offer_due(timestamptz), app.offer_store(text,bigint,integer,boolean,timestamptz), app.offer_fail(text,timestamptz) to service_role;
update app.schema_marker set version = 143, applied_at = now();
