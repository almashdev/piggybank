-- 0065 Kit 0.50.0 for PiggyBank (almash REQ-112). 1: staff email a lead from the site (kit sql/lead-email.sql.tmpl). 2: one person's
-- alerts are one card (kit sql/alert-who.sql.tmpl). 3: a new academy section never takes the portal from staff who had finished
-- (kit sql/learn-new-section.sql.tmpl). No payouts, card or webhook part: this business has none of those.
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

-- 1. email a lead: what is this brand's own
create function app.lead_email_to(p_staff uuid, p_id text) returns text
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text;
begin
  select email::text into v from pb.lead where id = p_id::uuid ;
  if not found then raise exception 'That lead was not found.' using errcode = 'P0002'; end if;
  return v;
end $$;
create function app.lead_email_put(p_to text, p_subject text, p_html text, p_text text) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app.email_queue(jsonb_build_object('to', p_to, 'code', 'lead_email', 'subject', p_subject, 'html', p_html, 'text', p_text, 'category', 'transactional')) $$;
create function app.lead_email_done(p_staff uuid, p_id text, p_subject text, p_body text) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  insert into pb.lead_note (lead_id, staff_id, body) values (p_id::uuid, p_staff, left('Emailed: ' || p_subject || E'\n\n' || p_body, 2000));
  update pb.lead set status = case when status = 'new' then 'contacted' else status end, claimed_at = case when owner_id is null then now() else claimed_at end, owner_id = coalesce(owner_id, p_staff), updated_at = now() where id = p_id::uuid;
  perform app._todo_close('lead:' || p_id);
  perform app._log('lead_email', 'Emailed a lead: ' || left(p_subject, 120), '/staff/leads/' || p_id);
  perform app._bump('leads');
end $$;
-- the kit's part
create table pb.lead_email_sent (
  id        bigint generated always as identity primary key,
  lead_id   text not null check (length(lead_id) between 1 and 80),
  staff_id  uuid references pb.staff (id) on delete set null,
  subject   text not null check (length(subject) between 1 and 200),
  body_hash text not null,
  sent_at   timestamptz not null default now()
);
create index lead_email_sent_lead on pb.lead_email_sent (lead_id, sent_at desc);
create index lead_email_sent_staff on pb.lead_email_sent (staff_id);
alter table pb.lead_email_sent enable row level security;
revoke all on pb.lead_email_sent from public, anon, authenticated, service_role;

-- p: id (the lead), subject and body as typed, html and text as the server made them from those (kit email, sendLeadEmail)
create function app.lead_email_send(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare
  v_id text := left(btrim(coalesce(p ->> 'id', '')), 80);
  v_subject text := btrim(regexp_replace(coalesce(p ->> 'subject', ''), '\s+', ' ', 'g'));
  v_body text := btrim(replace(coalesce(p ->> 'body', ''), E'\r', ''), E' \n\t');
  v_to text; v_first boolean;
begin
  if p_staff is null then raise exception 'Sign in first.' using errcode = '22023'; end if;
  if length(v_subject) not between 1 and 200 then raise exception 'Write a subject of up to 200 characters.' using errcode = '22023'; end if;
  if length(v_body) not between 2 and 20000 then raise exception 'Write a message of 2 to 20,000 characters.' using errcode = '22023'; end if;
  if coalesce(p ->> 'html', '') = '' or coalesce(p ->> 'text', '') = '' then raise exception 'The email was not made. Try again.' using errcode = '22023'; end if;
  v_to := nullif(lower(btrim(app.lead_email_to(p_staff, v_id))), '');
  if v_to is null then raise exception 'This lead left no email address.' using errcode = '22023'; end if;
  if not app.email_may_send(v_to, 'transactional') then raise exception 'Email to this address does not arrive. Reach them another way.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lead_email:' || v_id, 0));
  -- Send tapped twice is one email
  if exists (select 1 from pb.lead_email_sent where lead_id = v_id and staff_id = p_staff and body_hash = md5(v_subject || v_body) and sent_at > now() - interval '2 minutes') then
    return jsonb_build_object('ok', true, 'again', true);
  end if;
  if not app.rate_check('lead_email:' || p_staff, 60, '1 hour') then raise exception 'That is a lot of emails in one hour. Wait a little, then send the next one.' using errcode = '22023'; end if;
  v_first := not exists (select 1 from pb.lead_email_sent where lead_id = v_id);
  insert into pb.lead_email_sent (lead_id, staff_id, subject, body_hash) values (v_id, p_staff, v_subject, md5(v_subject || v_body));
  perform app.lead_email_put(v_to, v_subject, p ->> 'html', p ->> 'text');
  perform app.lead_email_done(p_staff, v_id, v_subject, v_body);
  return jsonb_build_object('ok', true, 'first', v_first);
end $$;
revoke all on function app.lead_email_send(uuid, jsonb), app.lead_email_to(uuid, text), app.lead_email_put(text, text, text, text), app.lead_email_done(uuid, text, text, text) from public, anon, authenticated, service_role;
-- the door
create function app._lead_email(p_staff uuid, p jsonb) returns jsonb
language sql security definer set search_path = pg_catalog, public, pg_temp as $$ select app.lead_email_send(p_staff, p) $$;
revoke all on function app._lead_email(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('staff_do', 'lead_email', '_lead_email');

-- 2. who an alert is about: the person behind the record its address opens
create function app.alert_about(p_url text) returns table (visitor text, email text, phone text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.visitor, l.email::text, null from pb.lead l where l.id = substring(p_url from '^/staff/leads/([0-9a-f]{8}-[0-9a-f-]{27})')::uuid
  union all select c.visitor, null, null from pb.chat c where c.id = substring(p_url from '^/staff/chat/([0-9a-f]{8}-[0-9a-f-]{27})')::uuid
  union all select coalesce(t.visitor, l.visitor), l.email::text, null from pb.tg_chat t left join pb.lead l on l.id = t.lead_id where t.chat_id::text = substring(p_url from '^/staff/inbox/(-?[0-9]+)') $$;
create function app.alert_who(p_url text) returns text[]
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_agg(distinct md5(m.k || m.v)) from app.alert_about(p_url) a
  cross join lateral (values
    -- a browser two people gave their address in (a shared computer) joins nobody
    ('v:', case when (select count(distinct lower(l.email)) from pb.lead l where l.visitor = a.visitor) < 2 then nullif(a.visitor, '') end),
    ('e:', nullif(lower(btrim(a.email)), '')),
    ('p:', case when length(regexp_replace(a.phone, '\D', '', 'g')) >= 10 then right(regexp_replace(a.phone, '\D', '', 'g'), 10) end)) m (k, v)
  where m.v is not null $$;
revoke all on function app.alert_who(text), app.alert_about(text) from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._alerts(uuid, jsonb)'::regprocedure, $o$a.url, a.created_at,$o$, $n$a.url, a.created_at, app.alert_who(a.url) as who,$n$);

-- 3. a new academy section: who had finished before the paths change is excused from what is new, everyone else must pass it
create table app.academy_excused (
  staff_id   uuid not null references pb.staff (id) on delete cascade,
  section_id uuid not null references app.academy_section (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, section_id)
);
create index academy_excused_section on app.academy_excused (section_id);
comment on table app.academy_excused is 'Sections added to a path after this person had finished it: the academy gate does not ask for them.';
alter table app.academy_excused enable row level security;
revoke all on app.academy_excused from public, anon, authenticated, service_role;

select pg_temp.patch_fn('app.learn_gate(uuid)'::regprocedure,
  $old$and a.section_id = ps.section_id and a.passed)))$old$,
  $new$and a.section_id = ps.section_id and a.passed)
       and not exists (select 1 from app.academy_excused x where x.staff_id = p_staff and x.section_id = ps.section_id)))$new$);

select pg_temp.patch_fn('app.learn_seed(jsonb)'::regprocedure, $old$v_i integer;$old$, $new$v_i integer; v_done uuid[];$new$);
select pg_temp.patch_fn('app.learn_seed(jsonb)'::regprocedure,
  $old$  delete from app.academy_path where code not in ($old$,
  $new$  -- who has finished, before the paths change
  select coalesce(array_agg(s.id), '{}') into v_done from pb.staff s
   where exists (select 1 from app.academy_path p join app.academy_path_section ps on ps.path_code = p.code where s.role = any (p.roles))
     and not exists (select 1 from app.academy_path p join app.academy_path_section ps on ps.path_code = p.code
                      where s.role = any (p.roles)
                        and not exists (select 1 from app.academy_attempt a where a.staff_id = s.id and a.section_id = ps.section_id and a.passed)
                        and not exists (select 1 from app.academy_excused x where x.staff_id = s.id and x.section_id = ps.section_id));
  delete from app.academy_path where code not in ($new$);
select pg_temp.patch_fn('app.learn_seed(jsonb)'::regprocedure,
  $old$  return jsonb_build_object('guides', (select count(*) from app.guide), 'sections',$old$,
  $new$  insert into app.academy_excused (staff_id, section_id)
  select distinct s.id, ps.section_id from pb.staff s join app.academy_path p on s.role = any (p.roles) join app.academy_path_section ps on ps.path_code = p.code
   where s.id = any (v_done) and not exists (select 1 from app.academy_attempt a where a.staff_id = s.id and a.section_id = ps.section_id and a.passed)
  on conflict do nothing;
  return jsonb_build_object('guides', (select count(*) from app.guide), 'sections',$new$);
update app.schema_marker set version = 65, applied_at = now();
