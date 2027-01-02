-- 0156_team_greeting: the team is greeted on holidays, and late follow-ups are told without the agents (REQ-150)
-- See docs/changes/0156_team_greeting.md.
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

-- the To do "leads wait over a day for their next message" comes from the site's own jobs too: only the round of the agents counted them, so
-- with the agents' server down nobody heard that leads wait. Nothing changes while that round runs. One To do, never two.
create function app._agent_follow_tick(p_now timestamptz default now()) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if (select swept_at from app.agent_setting) > p_now - interval '15 minutes' then return false; end if;
  if not pg_try_advisory_xact_lock(hashtext('app.agent_sweep')) then return false; end if;
  perform app._agent_follow_watch(p_now);
  return true;
end $$;

select pg_temp.patch_fn('app._agent_follow_watch(timestamptz)'::regprocedure, $o$case when v_on then 'The agent$o$, $n$case when v_on and (select swept_at from app.agent_setting) < p_now - interval '15 minutes' then 'The agents are silent: their server is down or has no key. Answer these leads yourself.'
        when v_on then 'The agent$n$);

-- the team gets a short greeting on nine holidays, by itself: greetings go to cardholders only and leave staff out.
-- One email a person, on the day, between 10 AM and 6 PM Toronto, never late. Not to an agent, not to someone who switched their emails off.
insert into pb.setting (key, value, label, grp, kind, is_public, lo, hi, whole, money) values
  ('greeting_team_on', 'true', 'Send the team a short greeting by email on the big holidays', 'greetings', 'switch', false, null, null, false, false);
alter table pb.staff_mail drop constraint staff_mail_code_check;
alter table pb.staff_mail add constraint staff_mail_code_check check (code in ('staff_alert', 'staff_holiday_greeting'));
create function app._team_greet(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_day date := (p_now at time zone 'America/Toronto')::date; h pb.greeting_holiday; n integer;
begin
  if extract(hour from p_now at time zone 'America/Toronto') not between 10 and 17 or not app._setting_on('greeting_team_on') then return 0; end if;
  select x.* into h from pb.greeting_date d join pb.greeting_holiday x on x.code = d.code
   where d.on_date = v_day and x.enabled and x.code in ('new_year', 'eid_al_fitr', 'eid_al_adha', 'family_day', 'easter', 'canada_day', 'labour_day', 'thanksgiving', 'christmas') order by x.sort limit 1;
  if h.code is null then return 0; end if;
  insert into pb.staff_mail (staff_id, code, vars, dedupe)
  select s.id, 'staff_holiday_greeting', jsonb_build_object('greeting', h.greeting, 'name', split_part(btrim(s.name), ' ', 1), 'holiday', h.name), 'team_greeting:' || h.code || ':' || v_day || ':' || s.id
    from pb.staff s where s.status = 'active' and not app._agent_is(s.id) and not exists (select 1 from pb.staff_notify x where x.staff_id = s.id and not x.email_on)
  on conflict (dedupe) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app._agent_follow_tick(timestamptz), app._team_greet(timestamptz) from public, anon, authenticated, service_role;
-- an Admin who gets staff emails once a day still gets the greeting on the day itself
select pg_temp.patch_fn('app._admin_email_locked(text)'::regprocedure, $o$|calendar|invite)'$o$, $n$|calendar|invite|staff_holiday)'$n$);
select pg_temp.patch_fn('app.lead_follow(timestamptz)'::regprocedure, $o$  perform pg_advisory_xact_lock(hashtextextended('app.lead_follow', 0));$o$, $n$  begin perform app._agent_follow_tick(p_now); exception when others then raise warning 'late follow-ups: %', sqlerrm; end;
  begin perform app._team_greet(p_now); exception when others then raise warning 'team greeting: %', sqlerrm; end;
  perform pg_advisory_xact_lock(hashtextextended('app.lead_follow', 0));$n$);

update app.schema_marker set version = 156, applied_at = now();
