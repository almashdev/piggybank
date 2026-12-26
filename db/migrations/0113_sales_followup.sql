-- 0113 A form left unfinished is a lead (REQ-112). See docs/changes/2026-12-26-0113_sales_followup.md.
-- locks-ok: the locks last milliseconds: new columns without a rewrite, and one new row of legal text.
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

-- ---------------------------------------------------------------- a form left unfinished
alter table pb.lead add column follow_up_at timestamptz;
create index lead_follow_up on pb.lead (follow_up_at) where follow_up_at is not null;
create table pb.lead_capture (
  id         uuid primary key default gen_random_uuid(),
  browser    uuid not null,
  form       text not null check (form ~ '^[a-z][a-z0-9_]{1,39}$'),
  about      text check (length(about) <= 200),
  name       text check (length(name) <= 80),
  email      text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and length(email) <= 254),
  phone      text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  visitor    text,                             -- the daily key of an address, for the limits only
  lead_id    uuid references pb.lead (id) on delete cascade,
  made       boolean not null default false,   -- this row made that lead; another browser's contact only joined it
  retired    boolean not null default false,   -- closed because another person used the form or the lead was over: never sent
  created_at timestamptz not null default now(),
  typed_at   timestamptz not null default now(),
  sent_at    timestamptz,
  check (email is not null or phone is not null)
);
create unique index lead_capture_open on pb.lead_capture (browser, form) where sent_at is null;
create index lead_capture_waiting on pb.lead_capture (typed_at) where sent_at is null;
create index lead_capture_lead on pb.lead_capture (lead_id);
alter table pb.lead_capture enable row level security;
revoke all on pb.lead_capture from public, anon, authenticated;

-- what staff read as the name of a form
create function app.lead_form_name(p_form text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case p_form when 'contact' then 'contact form' when 'home' then 'email form' when 'licensing' then 'business form' else 'form' end $$;
create function app.lead_say(p_lead uuid, p_text text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.lead_note (lead_id, body) values (p_lead, left(p_text, 2000));
  perform app._bump('leads');
end $$;
-- the one follow-up To do of a lead; no title closes it. The title may name the person, so it goes when the lead goes
create function app.lead_todo(p_lead uuid, p_title text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._todo_close('lead_again:' || p_lead);
  if not exists (select 1 from pb.lead where id = p_lead) then delete from pb.todo where dedupe = 'lead_again:' || p_lead; return; end if;
  if p_title is not null then perform app._todo(p_title, '/staff/leads/' || p_lead, 'lead', 'lead_again:' || p_lead); end if;
end $$;
-- did this person write to us since, in any way?
create function app.lead_sent_since(p_email text, p_phone text, p_since timestamptz) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.lead l where l.source <> 'unfinished_form' and l.source <> 'game' and l.created_at >= p_since and lower(l.email::text) = lower(p_email)) $$;
-- somebody who told us to stop writing is never a lead of ours for an unsent form
create function app.lead_quiet(p_email text, p_phone text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select not app.email_may_send(p_email, 'marketing') or coalesce((select c.status = 'withdrawn' from pb.consent c where lower(c.subject) = lower(p_email) and c.channel = 'email' order by c.at desc, c.id desc limit 1), false) $$;
-- the open lead of this person gets a line; else a new lead, which staff see at once and which opens a To do after half an hour
create function app.lead_open(p pb.lead_capture) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid; p_email text := p.email; p_phone text := p.phone;
begin
  select l.id into v from pb.lead l where l.status in ('new', 'contacted', 'qualified', 'quoted') and l.source <> 'game' and lower(l.email::text) = lower(p_email) order by l.created_at desc limit 1;
  if v is not null then
    perform app.lead_say(v, 'Began the ' || app.lead_form_name(p.form) || ' and did not send it.');
    return v;
  end if;
  insert into pb.lead (name, email, source, path, form, unassigned_alerted_at, is_test, follow_up_at)
  values (p.name, p.email, 'unfinished_form', p.about, 'unfinished', now(), p.email like '%@example.test', now() + interval '30 minutes') returning id into v;
  perform app.lead_say(v, 'Left a contact in the ' || app.lead_form_name(p.form) || coalesce(' on ' || p.about, '') || ' and did not send it.');
  return v;
end $$;
-- they sent it after all, or wrote another way: the unfinished lead goes into the newer one, unless somebody works on it already
create function app.lead_form_sent(p_lead uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.lead; v_into uuid; p_email text; p_phone text;
begin
  select * into o from pb.lead where id = p_lead for update;
  if o.source is distinct from 'unfinished_form' then return; end if;
  p_email := o.email; p_phone := null::text;
  select l.id into v_into from pb.lead l where l.id <> o.id and l.source <> 'unfinished_form' and l.source <> 'game' and l.status in ('new', 'contacted', 'qualified', 'quoted') and lower(l.email::text) = lower(p_email) order by l.created_at desc limit 1;
  perform app.lead_say(o.id, 'They wrote to us after all.');
  if o.status <> 'new' or (o.owner_id is not null) then return; end if;
  delete from pb.lead_capture where lead_id = o.id; delete from pb.lead where id = o.id;
  perform app.lead_todo(o.id, null);
end $$;

-- what a person left in a form, as soon as they leave the field. One open row for each browser and form.
create function app.lead_typed(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_browser uuid := (p ->> 'browser')::uuid; c pb.lead_capture; o pb.lead_capture; v_other boolean := false; v_over boolean := false; v_saved boolean := false;
  v_name text := left(nullif(p ->> 'name', ''), 80); v_email text := lower(nullif(p ->> 'email', '')); v_phone text := null;
begin
  if app._setting_num('unfinished_forms_on', 1) <> 1 then return jsonb_build_object('ok', false); end if;
  if v_email !~ '^[ -~]+$' then v_email := null; end if;   -- an address no mail server of ours can use
  if v_email is null and v_phone is null then return jsonb_build_object('ok', false); end if;
  -- another email, or another phone with no email that matches: another person, whose contact never mixes with the one before.
  -- The first one's row stands with its lead. A lead that is over is not opened again either: a new row starts.
  select * into o from pb.lead_capture where browser = v_browser and form = p ->> 'form' and sent_at is null for update;
  if o.id is not null then
    v_other := case when v_email is not null and o.email is not null then v_email <> o.email else coalesce(v_phone <> o.phone, false) end;
    v_over := exists (select 1 from pb.lead l where l.id = o.lead_id and l.status not in ('new', 'contacted', 'qualified', 'quoted'));
    if o.lead_id is not null and (v_other or v_over) then update pb.lead_capture set sent_at = now(), retired = true where id = o.id; o := null; v_other := false; end if;
  end if;
  -- a new row: at most ten a day from one address and 300 a day in all, so nobody fills the list of leads
  if o.id is null and not ((nullif(p ->> 'visitor', '') is null or app.rate_check('lead_new:' || (p ->> 'visitor'), 10, '1 day')) and app.rate_check('lead_new', 300, '1 day')) then
    return jsonb_build_object('ok', false);
  end if;
  insert into pb.lead_capture as t (browser, form, about, name, email, phone, visitor) values (v_browser, p ->> 'form', left(p ->> 'about', 200), v_name, v_email, v_phone, p ->> 'visitor')
  on conflict (browser, form) where sent_at is null do update set about = coalesce(excluded.about, t.about),
    name = case when v_other then excluded.name else coalesce(excluded.name, t.name) end, email = case when v_other then excluded.email else coalesce(excluded.email, t.email) end,
    phone = case when v_other then excluded.phone else coalesce(excluded.phone, t.phone) end, created_at = case when v_other then now() else t.created_at end, typed_at = now()
  returning * into c;
  -- already a lead: a corrected or added contact goes on it only when this browser alone made it and nobody has used the old one.
  -- Else it is a note: anyone can type the number or address of somebody else.
  if c.lead_id is not null then
    if c.made and not exists (select 1 from pb.lead_capture x where x.lead_id = c.lead_id and x.browser <> v_browser) then
      update pb.lead ld set name = coalesce(c.name, ld.name), email = coalesce(c.email, ld.email) where ld.id = c.lead_id and ld.source = 'unfinished_form' and ld.status = 'new' and not (ld.owner_id is not null);
      v_saved := found;
    end if;
    if not v_saved and c.email is distinct from o.email then perform app.lead_say(c.lead_id, 'Typed in the ' || app.lead_form_name(c.form) || ' since, and not checked: ' || concat_ws(', ', c.name, c.email) || '.'); end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;
-- the form went through: nobody follows up on it any more. A lead that another browser made, or left a contact on, stands.
create function app.lead_form_done(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.lead_capture;
begin
  update pb.lead_capture set sent_at = now() where browser = (p ->> 'browser')::uuid and form = p ->> 'form' and sent_at is null returning * into c;
  if c.made and not exists (select 1 from pb.lead_capture y where y.lead_id = c.lead_id and y.browser <> c.browser and y.sent_at is null) then perform app.lead_form_sent(c.lead_id); end if;
  return jsonb_build_object('ok', c.id is not null);
end $$;
-- the visitor chose the least: what this browser typed and did not send is deleted, and the lead that it alone made and nobody contacted
create function app.lead_forget(p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_leads uuid[]; v_lead uuid;
begin
  with gone as (delete from pb.lead_capture where browser = (p ->> 'browser')::uuid and (sent_at is null or retired) returning lead_id, made) select array_agg(distinct lead_id) into v_leads from gone where made;
  for v_lead in delete from pb.lead o where o.id = any(v_leads) and o.source = 'unfinished_form' and o.status = 'new' and not (o.owner_id is not null) and not exists (select 1 from pb.lead_capture y where y.lead_id = o.id and not y.retired and (y.sent_at is null or y.made or y.browser = (p ->> 'browser')::uuid)) returning o.id loop
    perform app.lead_todo(v_lead, null);
  end loop;
  return jsonb_build_object('ok', true);
end $$;
-- a person's data is erased: what they typed and never sent goes too, with the leads made of it
create function app.lead_erase(p_email text, p_phone text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_lead uuid;
begin
  delete from pb.lead_capture l where lower(l.email) = lower(p_email);
  for v_lead in delete from pb.lead l where l.source = 'unfinished_form' and lower(l.email::text) = lower(p_email) returning l.id loop
    perform app.lead_todo(v_lead, null);
  end loop;
end $$;
-- The job, every five minutes. It sends nothing: a person writes or calls.
create function app.lead_follow(p_now timestamptz default now()) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.lead_capture; r record; v uuid; n_new integer := 0; n_todo integer := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended('app.lead_follow', 0));
  -- 1. typed, left alone for ten minutes and not sent: a lead, unless the person wrote another way (a late save after "sent" counts)
  for c in select * from pb.lead_capture where sent_at is null and lead_id is null and typed_at < p_now - interval '10 minutes' order by typed_at limit 200 for update skip locked loop
    begin   -- one row the rules refuse never stops the others
      if app.lead_quiet(c.email, c.phone) or app.lead_sent_since(c.email, c.phone, c.created_at - interval '10 minutes') then update pb.lead_capture set sent_at = p_now where id = c.id; continue; end if;
      v := app.lead_open(c);
      update pb.lead_capture t set lead_id = v, made = exists (select 1 from pb.lead l where l.id = v and l.source = 'unfinished_form' and l.created_at = now()) and not exists (select 1 from pb.lead_capture x where x.lead_id = v and x.made) where t.id = c.id; n_new := n_new + 1;
    exception when others then
      raise warning 'lead_follow: a typed form was left out (%)', sqlstate;
      update pb.lead_capture set sent_at = p_now where id = c.id;
    end;
  end loop;
  -- 2. an unfinished form of a person who wrote another way since goes into the newer lead
  for r in select o.id from pb.lead o where o.source = 'unfinished_form' and o.status = 'new' and not (o.owner_id is not null) and app.lead_sent_since(o.email, null::text, o.created_at) loop perform app.lead_form_sent(r.id); end loop;
  -- 3. the follow-up is due: one open To do
  for r in update pb.lead o set follow_up_at = null where o.follow_up_at <= p_now and o.status in ('new', 'contacted', 'qualified', 'quoted') returning o.id, o.source, coalesce(o.name, null::text, o.email::text, 'no name') as who, (o.owner_id is not null) as again loop
    perform app.lead_todo(r.id, left(case when r.again then 'Contact this lead again: ' else 'Help them finish the form: ' end || r.who, 160)); n_todo := n_todo + 1;
  end loop;
  -- 4. nothing typed is kept longer than 90 days, nor a lead made of it that nobody contacted
  delete from pb.lead_capture where typed_at < p_now - interval '90 days';
  for r in delete from pb.lead o where o.source = 'unfinished_form' and o.created_at < p_now - interval '90 days' and not (o.owner_id is not null) and o.status not in ('contacted', 'qualified', 'quoted', 'won') and not exists (select 1 from pb.lead_capture y where y.lead_id = o.id) returning o.id loop perform app.lead_todo(r.id, null); end loop;
  return jsonb_build_object('new', n_new, 'todos', n_todo);
end $$;
-- the To do is done when somebody made contact, or the lead is over
create function app.lead_todo_over() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._agent_undoing('pb.lead', new.id::text) then return new; end if;   -- an Admin puts a change back: its day and its To do come back with it
  new.follow_up_at := null; perform app.lead_todo(new.id, null); return new;
end $$;
create trigger lead_todo_over before update of status, owner_id on pb.lead for each row when (new.status is distinct from old.status or (new.owner_id is not null and old.owner_id is null)) execute function app.lead_todo_over();
-- an undo of what an agent did is a line on the lead's history
create or replace function app._agent_undone(p_staff uuid, p_table text, p_id text, p_text text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_table = 'pb.lead' then
    perform app.lead_say(p_id::uuid, p_text);
  end if;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('lead_form_name', 'lead_say', 'lead_todo', 'lead_sent_since', 'lead_open', 'lead_form_sent', 'lead_typed', 'lead_form_done', 'lead_forget', 'lead_follow', 'lead_todo_over', 'lead_quiet', 'lead_erase') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  grant execute on function app.lead_typed(jsonb), app.lead_form_done(jsonb), app.lead_forget(jsonb), app.lead_follow(timestamptz) to service_role;
end $$;

-- ---------------------------------------------------------------- what the rest of the site does with it
alter table pb.lead drop constraint lead_source_check;
alter table pb.lead add constraint lead_source_check check (source in ('form', 'telegram', 'game', 'staff', 'unfinished_form'));
insert into pb.setting (key, value, label, grp, kind, lo, hi, whole) values ('unfinished_forms_on', '1', 'Keep the email a visitor typed in a form they did not send, as a lead (1 on, 0 off)', 'leads', 'number', 0, 1, true);
-- nobody asked us anything yet: no answer is late
select pg_temp.patch_fn('app._d_unanswered(uuid,jsonb)'::regprocedure, $o$from pb.lead l where l.status = 'new'$o$, $n$from pb.lead l where l.source <> 'unfinished_form' and l.status = 'new'$n$);
select pg_temp.patch_fn('app._agent_work(text)'::regprocedure, $o$from pb.lead l where l.status = 'new' and l.owner_id is null$o$, $n$from pb.lead l where l.source <> 'unfinished_form' and l.status = 'new' and l.owner_id is null$n$);
-- the form that comes in is the request itself: the unfinished lead of the same address becomes it, with its own clock
select pg_temp.patch_fn('app.lead_capture(jsonb)'::regprocedure, $o$    update pb.lead set updated_at = now(), visitor = coalesce(visitor, v_vid),$o$, $n$    if exists (select 1 from pb.lead where id = v_id and source = 'unfinished_form') then
      update pb.lead set source = v_source, form = left(p ->> 'form', 40), path = left(p ->> 'path', 500), name = coalesce(nullif(left(trim(p ->> 'name'), 120), ''), name),
        created_at = now(), unassigned_alerted_at = null, follow_up_at = null where id = v_id;
      perform app.lead_todo(v_id, null);
      perform app._log('lead_new', 'New lead from the ' || coalesce(p ->> 'form', 'site') || ' form', '/staff/leads/' || v_id);
      v_new := true;
    end if;
    update pb.lead set updated_at = now(), visitor = coalesce(visitor, v_vid),$n$);
-- the alert says why the lead is hot
select pg_temp.patch_fn('app._lead_rescore(uuid)'::regprocedure, 'v_score int; v_level text;', 'v_score int; v_level text; v_why text;');
select pg_temp.patch_fn('app._lead_rescore(uuid)'::regprocedure, 'select h.score into v_score from', 'select h.score, h.why into v_score, v_why from');
select pg_temp.patch_fn('app._lead_rescore(uuid)'::regprocedure, $o$'Telegram lead'), '/staff/leads/'$o$, $n$'Telegram lead') || coalesce(': ' || v_why, ''), '/staff/leads/'$n$);

-- ---------------------------------------------------------------- an erased person's unfinished forms go too
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$  delete from pb.lead where id = any (v_leads);$o$, $n$  delete from pb.lead where id = any (v_leads);
  perform app.lead_erase(c.email::text, null);$n$);

update app.schema_marker set version = 113, applied_at = now();
