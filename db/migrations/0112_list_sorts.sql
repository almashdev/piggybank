-- 0112 (REQ-112): find, filter and sort above every list of the team, and late cases on Today.
--   app.list_sort keeps the order each person chose for each list.
--   A case is late by one rule (app._case_late): Today and Cards count it, and Cases lists it under Late.
-- Test: db/tests/99_list_sorts.sql.
-- The sort each person chose for each list (kit list, REQ-112; reference platform REQ-1336). Apply after platform.sql.tmpl.
-- No placeholders. p_person is the id of the signed-in person, which the server reads from the session, never from the browser.
create table app.list_sort (
  person text not null check (char_length(person) between 1 and 80),
  list   text not null check (list ~ '^[a-z0-9-]{2,60}$'),
  sort   text not null check (sort in ('newest', 'oldest', 'az', 'usual')),
  at     timestamptz not null default now(),
  primary key (person, list)
);
alter table app.list_sort enable row level security;
revoke all on app.list_sort from public, anon, authenticated, service_role;

create function app.list_sorts(p_person text) returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select coalesce(jsonb_object_agg(list, sort), '{}'::jsonb) from app.list_sort where person = p_person $$;

-- At most 300 lists a person: a new one past that takes the place of the oldest.
create function app.list_sort_save(p_person text, p_list text, p_sort text) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  insert into app.list_sort (person, list, sort) values (p_person, p_list, p_sort)
    on conflict (person, list) do update set sort = excluded.sort, at = now();
  delete from app.list_sort where person = p_person and list in
    (select list from app.list_sort where person = p_person order by at desc, list offset 300);
end $$;

revoke all on function app.list_sorts(text), app.list_sort_save(text, text, text) from public, anon, authenticated;
grant execute on function app.list_sorts(text), app.list_sort_save(text, text, text) to service_role;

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

-- late: the first reply or the decision is overdue, while the case is open or waits on the person
create function app._case_late(k pb.card_case) returns boolean
language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select k.status in ('open', 'waiting_on_you') and ((k.first_reply_at is null and k.first_reply_due < now()) or k.decision_due < now()) $$;
revoke all on function app._case_late(pb.card_case) from public, anon, authenticated;

select pg_temp.patch_fn('app._adm_card_cases(uuid, jsonb)'::regprocedure, $o$(p ->> 'status' = 'active' and k.status in ('open', 'waiting_on_you'))$o$, $n$(p ->> 'status' = 'active' and k.status in ('open', 'waiting_on_you')) or (p ->> 'status' = 'late' and app._case_late(k))$n$);
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$    'owner_steps_open',$o$, $n$    'cases_late', (select count(*) from pb.card_case k where app._case_late(k)),
    'owner_steps_open',$n$);
select pg_temp.patch_fn('app._adm_card_overview(uuid, jsonb)'::regprocedure, $o$(select count(*) from pb.card_case where status in ('open', 'waiting_on_you') and ((first_reply_at is null and first_reply_due < now()) or decision_due < now()))$o$, $n$(select count(*) from pb.card_case k where app._case_late(k))$n$);

update app.schema_marker set version = 112, applied_at = now();
