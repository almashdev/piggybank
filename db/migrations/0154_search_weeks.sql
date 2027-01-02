-- 0154 (REQ-003): each week the team is told when visits from search, or the place in AI answers, went down.
-- See docs/changes/2027-01-02-0154_search_weeks.md. Test: db/tests/99_zzzzzzzzzzf_search_weeks.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- Search Console gives the last 28 days in one sum. The sum of each day is kept, so that a week can be put next to the one before.
create table pb.search_day (
  day         date primary key,
  clicks      bigint not null check (clicks >= 0),
  impressions bigint not null check (impressions >= 0),
  told        boolean not null default false   -- the team was told of a drop on this day
);
alter table pb.search_day enable row level security;
revoke all on pb.search_day from public, anon, authenticated;

select pg_temp.patch_fn('app.gsc_sync_finish(jsonb)'::regprocedure, $o$  perform app._bump('seo');
  return jsonb_build_object('ok', true, 'pages'$o$, $n$  insert into pb.search_day (day, clicks, impressions) select v_end, l.clicks, l.impressions from pb.gsc_link l where l.id and l.clicks is not null and l.impressions is not null
    on conflict (day) do update set clicks = excluded.clicks, impressions = excluded.impressions;
  delete from pb.search_day where day < v_end - 400;
  perform app._bump('seo');
  return jsonb_build_object('ok', true, 'pages'$n$);

-- One job for the growth person and one To do for the Admins when something went down; nothing when all is well.
-- Two sums of 28 days that are a week apart differ by one new week against the week it replaced: 7.5 percent of the sum is a week about 30 percent
-- under the usual. A drop must also be larger than numbers of that size move by chance. A drop that was told is told again only when it goes on falling.
create function app._search_week_look(p_today date) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_week date := date_trunc('week', p_today)::date; n pb.search_day; w pb.search_day; m pb.search_day; t pb.search_day; v_say text; v_tail text; v_ids text[]; v_ex text; v_n int := 0;
begin
  select * into n from pb.search_day where day between p_today - 10 and p_today order by day desc limit 1;
  select * into w from pb.search_day where day between n.day - 10 and n.day - 7 order by day desc limit 1;
  select * into m from pb.search_day where day between n.day - 35 and n.day - 28 order by day desc limit 1;
  select * into t from pb.search_day where told and day between n.day - 42 and n.day order by day desc limit 1;
  if t.day is null or n.clicks <= t.clicks * 0.9 then
    v_tail := '. Find the pages that lost visits';
    v_say := case
      when w.clicks >= 50 and w.clicks - n.clicks >= greatest(w.clicks * 0.075, 2 * sqrt(w.clicks / 2.0)) then format('Visits from Google went down: %s in 28 days, %s a week ago', n.clicks, w.clicks)
      when m.clicks >= 50 and m.clicks - n.clicks >= greatest(m.clicks * 0.15, 2 * sqrt(m.clicks * 2.0)) then format('Visits from Google went down: %s in 28 days, %s four weeks ago', n.clicks, m.clicks) end;
  end if;
  if v_say is null and (t.day is null or n.impressions <= t.impressions * 0.9) then
    v_tail := '. Find the pages it shows less';
    v_say := case
      when w.impressions >= 1000 and n.impressions <= w.impressions * 0.925 then format('Google shows the site less: %s times in 28 days, %s a week ago', n.impressions, w.impressions)
      when m.impressions >= 1000 and n.impressions <= m.impressions * 0.85 then format('Google shows the site less: %s times in 28 days, %s four weeks ago', n.impressions, m.impressions) end;
  end if;
  if v_say is not null then
    insert into pb.growth_job (week, key, title, url) values (v_week, 'search_drop', left(v_say || v_tail, 200), '/staff/growth?view=search') on conflict do nothing;
    if found then
      v_n := v_n + 1;
      update pb.search_day set told = true where day = n.day;
      perform app._todo(v_say, '/admin/seo', 'growth', 'search_drop:' || v_week);
    end if;
  end if;
  -- the newest two answers of one engine to one question: we were in the earlier one and are not in the new one. Each such answer is told once.
  select array_agg(x.id::text), min(x.engine || ', "' || left(x.question, 90) || '"') into v_ids, v_ex from (
    select a.id, a.engine, q.question, a.appears, a.on_day, lead(a.appears) over s as before, row_number() over s as nth
      from pb.growth_ai_answer a join pb.growth_question q on q.id = a.question_id and q.active where a.on_day > p_today - 120
    window s as (partition by a.question_id, a.engine order by a.on_day desc)) x
   where x.nth = 1 and x.before and not x.appears and x.on_day > p_today - 30
     and not exists (select 1 from pb.reminder r where r.kind = 'ai_drop' and r.key = x.id::text);
  if v_ids is not null then
    v_say := left(case when cardinality(v_ids) = 1 then 'One AI answer no longer names us: ' else cardinality(v_ids) || ' AI answers no longer name us. One is ' end || v_ex, 200);
    insert into pb.growth_job (week, key, title, url) values (v_week, 'ai_drop_' || to_char(p_today, 'YYYYMMDD'), v_say, '/staff/growth?view=ai') on conflict do nothing;
    if found then   -- a second answer written down later the same day is told the next day
      v_n := v_n + 1;
      insert into pb.reminder (kind, key) select 'ai_drop', k from unnest(v_ids) k on conflict do nothing;
      perform app._todo(v_say, '/staff/growth?view=ai', 'growth', 'ai_drop:' || p_today);
    end if;
  end if;
  return v_n;
end $$;
revoke all on function app._search_week_look(date) from public, anon, authenticated;

select pg_temp.patch_fn('app.growth_tick(jsonb)'::regprocedure, $o$  for h in select * from jsonb_array_elements(coalesce(p -> 'holidays', '[]')) loop$o$, $n$  perform app._search_week_look(app._today());
  for h in select * from jsonb_array_elements(coalesce(p -> 'holidays', '[]')) loop$n$);

update app.schema_marker set version = 154, applied_at = now();
