-- 0150 (REQ-095): the inbox shows one conversation for each person over every channel, email too. What the team decides about a conversation
-- (who has it, no answer needed, whose it is) is kept and followed everywhere, and a cardholder or a lead has one history.
-- See docs/changes/2027-01-02-0150_one_person.md. Test: db/tests/99_zzzzzzzzzzzzz_one_person.sql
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

-- ---- what the team decided about a conversation. conv is the key the To dos and the agents use: tg:<chat>, mail:<id>, chat:<id>,
-- support:<cardholder>, lead:<id> or case:<id>. What somebody typed never opens an account by itself: link_to is set when a person of the team says yes
create table pb.inbox_state (
  conv      text primary key check (conv ~ '^(tg:-?[0-9]{1,18}|(mail|chat|support|lead|case):[0-9a-f-]{36})$'),
  link_to   uuid references pb.cardholder (id) on delete set null,
  linked_by uuid references pb.staff (id) on delete set null,
  linked_at timestamptz,
  not_them  uuid references pb.cardholder (id) on delete set null,
  taken_by  uuid references pb.staff (id) on delete set null,
  done_at   timestamptz
);
create index inbox_state_link_to on pb.inbox_state (link_to) where link_to is not null;
create index inbox_state_linked_by on pb.inbox_state (linked_by);
create index inbox_state_not_them on pb.inbox_state (not_them);
create index inbox_state_taken_by on pb.inbox_state (taken_by);
alter table pb.inbox_state enable row level security;
revoke all on pb.inbox_state from public, anon, authenticated;

-- a conversation that is erased takes what we kept about it with it
create function app._inbox_gone() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  delete from pb.inbox_state where conv = case tg_table_name when 'tg_chat' then 'tg:' || (to_jsonb(old) ->> 'chat_id') when 'mail_thread' then 'mail:' || (to_jsonb(old) ->> 'id') else tg_table_name || ':' || (to_jsonb(old) ->> 'id') end;
  return null;
end $$;
create trigger inbox_gone after delete on pb.tg_chat for each row execute function app._inbox_gone();
create trigger inbox_gone after delete on pb.mail_thread for each row execute function app._inbox_gone();
create trigger inbox_gone after delete on pb.chat for each row execute function app._inbox_gone();
create trigger inbox_gone after delete on pb.lead for each row execute function app._inbox_gone();

create function app._inbox_conv(p_channel text, p_ref text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$ select case p_channel when 'telegram' then 'tg' when 'email' then 'mail' else p_channel end || ':' || p_ref $$;
-- No answer needed counts for what was written before it, never for the next message
create function app._inbox_done_at(p_conv text) returns timestamptz language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((select s.done_at from pb.inbox_state s where s.conv = p_conv), '-infinity') $$;
-- a lead where somebody said so, until the lead writes again: it is off every list and reminder of new leads, its status stays
create function app._inbox_lead_done(p_lead uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.inbox_state s join pb.lead l on l.id = p_lead where s.conv = 'lead:' || p_lead and s.done_at >= greatest(l.created_at, l.last_in_at)) $$;
-- a colleague took it: the agents leave it alone
create function app._inbox_taken(p_conv text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.inbox_state s join pb.staff f on f.id = s.taken_by and f.status = 'active' where s.conv = p_conv) $$;

-- every channel, with what the team decided on top. p_only (channel:ref) looks up just those, however old they are: the lists read the newest 500 of a channel
do $$
declare d text := pg_get_functiondef('app._desk_threads(uuid,boolean)'::regprocedure); x text[];
begin
  foreach x slice 1 in array array[
    array['_desk_threads(p_staff uuid, p_all boolean)', '_desk_raw(p_staff uuid, p_all boolean, p_only text[])'],
    array['where c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- email', 'where (p_only is null or ''telegram:'' || c.chat_id = any (p_only)) and c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- email'],
    -- an email that was set aside, or blocked from there, is not in the lists: only somebody who looks for it finds it, with the reason
    array['where c.status <> ''aside'' and c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)', 'where (p_only is null and c.status <> ''aside'' and c.last_in_at is not null or ''email:'' || c.id = any (p_only)) and (p_all or w.waiting) order by c.last_in_at desc nulls last limit 500)'],
    array['greatest(c.last_in_at, c.last_out_at), case when w.waiting then c.last_in_at end, null, c.status, coalesce(c.owner_id', 'coalesce(greatest(c.last_in_at, c.last_out_at), (select max(m.at) from pb.mail_message m where m.thread_id = c.id), c.created_at), case when w.waiting then c.last_in_at end, null, c.status, coalesce(c.owner_id'],
    array['where c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- a cardholder', 'where (p_only is null or ''chat:'' || c.id = any (p_only)) and c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- a cardholder'],
    array['from pb.support_message m order by m.cardholder_id', 'from pb.support_message m where p_only is null or ''support:'' || m.cardholder_id = any (p_only) order by m.cardholder_id'],
    array['from pb.card_case k where p_all or k.status = ''open''', 'from pb.card_case k where (p_only is null or ''case:'' || k.id = any (p_only)) and (p_all or k.status = ''open'')'],
    array['from pb.social_inbox i where exists', 'from pb.social_inbox i where (p_only is null or ''social:'' || i.id = any (p_only)) and exists']] loop
    if position(x[1] in d) = 0 then raise exception 'the text to change was not found in _desk_threads: %', left(x[1], 120); end if;
    d := replace(d, x[1], x[2]);
  end loop;
  drop function app._desk_threads(uuid, boolean);
  execute d;
end $$;
create function app._desk_threads(p_staff uuid, p_all boolean, p_only text[] default null)
returns table(channel text, ref text, who text, line text, last_at timestamptz, since timestamptz, due timestamptz, status text, owner_id uuid, holder uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select d.channel, d.ref, d.who, d.line, d.last_at, w.since, d.due, d.status, coalesce(s.taken_by, d.owner_id), coalesce(d.holder, s.link_to)
    from app._desk_raw(p_staff, p_all, p_only) d left join pb.inbox_state s on s.conv = app._inbox_conv(d.channel, d.ref)
    cross join lateral (select case when d.channel not in ('case', 'social') and s.done_at >= d.since then null else d.since end as since) w
   where p_all or w.since is not null or d.since is null $$;

-- and contact forms, each with the person it belongs to. key: the account when it is certain, else the conversation itself. Certain is the account they
-- signed in to, the Telegram account it is linked to, or a colleague who said yes. The lead of a chat is found by an address anybody can type: it joins nothing.
-- Emails from one address are one row: that says nothing about whose address it is
create function app._inbox_rows(p_staff uuid, p_all boolean, p_only text[] default null)
returns table(channel text, ref text, who text, line text, last_at timestamptz, since timestamptz, due timestamptz, status text, owner_id uuid, holder uuid, key text)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select t.channel, t.ref, t.who, t.line, t.last_at, t.since, t.due, t.status, t.owner_id, t.holder, coalesce('holder:' || t.holder, case when t.channel = 'email' and t.status <> 'aside' then (select 'address:' || lower(m.address::text) from pb.mail_thread m where m.id = t.ref::uuid) end, t.channel || ':' || t.ref)
    from (select * from app._desk_threads(p_staff, p_all, p_only)
      union all
      (select 'lead', f.id::text, coalesce(nullif(f.name, ''), f.email::text, '@' || f.telegram_username, 'Website form'), left(f.message, 160), greatest(f.created_at, f.last_in_at, e.at),
             case when f.status = 'new' and f.owner_id is null and not app._inbox_lead_done(f.id) then greatest(f.created_at, f.last_in_at) end, null, f.status, f.owner_id, (select s.link_to from pb.inbox_state s where s.conv = 'lead:' || f.id)
        from pb.lead f left join lateral (select max(m.sent_at) as at from pb.lead_email_sent m where m.lead_id = f.id::text) e on true
       where (p_only is null or 'lead:' || f.id = any (p_only)) and f.source = 'form' and f.telegram_user_id is null and btrim(coalesce(f.message, '')) <> '' and not f.is_test and f.status <> 'spam'
         and (p_all or f.status = 'new' and f.owner_id is null and not app._inbox_lead_done(f.id))
       order by f.created_at desc limit 500)) t $$;
-- every conversation that is certainly of these cardholders, as channel:ref
create function app._inbox_refs(p_holders uuid[]) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg(x), '{}') from (
    select 'support:' || h from unnest(p_holders) h
    union select 'telegram:' || c.telegram_user_id from pb.cardholder c where c.id = any (p_holders) and c.telegram_user_id is not null
    union select 'case:' || k.id from pb.card_case k where k.cardholder_id = any (p_holders)
    union select regexp_replace(regexp_replace(s.conv, '^tg:', 'telegram:'), '^mail:', 'email:') from pb.inbox_state s where s.link_to = any (p_holders)) q(x) $$;
-- the other conversations by email from the same address. One that was set aside belongs to nobody
create function app._inbox_same(p_refs text[]) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(array_agg('email:' || t.id), '{}') from pb.mail_thread t where t.status <> 'aside' and t.address in (select x.address from pb.mail_thread x where x.id in (select substr(r, 7)::uuid from unnest(p_refs) r where r like 'email:%')) $$;

-- the cardholder a typed address or Telegram name may belong to. Only ever a suggestion, and only when it is exactly one
create function app._inbox_guess(p_channel text, p_ref text) returns uuid language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with typed as (
    select c.contact_email as email, lower(c.contact_telegram) as tg, c.lead_id from pb.chat c where p_channel = 'chat' and c.id::text = p_ref
    union all select null, lower(c.username), c.lead_id from pb.tg_chat c where p_channel = 'telegram' and c.chat_id::text = p_ref
    union all select t.address, null, null from pb.mail_thread t where p_channel = 'email' and t.id::text = p_ref
    union all select null, null, l.id from pb.lead l where p_channel = 'lead' and l.id::text = p_ref),
  a as (select t.email, t.tg from typed t union all select l.email, lower(l.telegram_username) from typed t join pb.lead l on l.id = t.lead_id),
  g as (select distinct h.id from a join pb.cardholder h on h.email = a.email or lower(h.telegram_username) = a.tg where h.erased_at is null)
  select min(g.id::text)::uuid from g having count(*) = 1 and min(g.id::text)::uuid is distinct from (select s.not_them from pb.inbox_state s where s.conv = app._inbox_conv(p_channel, p_ref)) $$;

-- who wrote these words, or is called so
create function app._inbox_find(p_text text) returns table(channel text, ref text, holder uuid) language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with q as (select '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%' as t),
  l as (select x.id from pb.lead x, q where x.name ilike q.t or x.email::text ilike q.t or x.telegram_username ilike q.t or x.message ilike q.t)
  select 'telegram', c.chat_id::text, null::uuid from pb.tg_chat c, q where c.username ilike q.t or c.first_name ilike q.t or c.lead_id in (select id from l) or exists (select 1 from pb.tg_message m where m.chat_id = c.chat_id and m.body ilike q.t)
  union all select 'chat', c.id::text, null from pb.chat c, q where c.contact_email::text ilike q.t or c.contact_telegram ilike q.t or c.lead_id in (select id from l) or exists (select 1 from pb.chat_message m where m.chat_id = c.id and m.body ilike q.t)
  union all select 'email', t.id::text, null from pb.mail_thread t, q where t.address::text ilike q.t or t.name ilike q.t or t.subject ilike q.t or exists (select 1 from pb.mail_message m where m.thread_id = t.id and m.body ilike q.t)
  union all select 'lead', id::text, null from l
  union all select distinct 'support', m.cardholder_id::text, null::uuid from pb.support_message m, q where m.body ilike q.t
  union all select distinct 'case', m.case_id::text, null::uuid from pb.card_case_message m, q where m.body ilike q.t
  union all select null, null, h.id from pb.cardholder h, q where h.email::text ilike q.t or h.telegram_username ilike q.t $$;

-- one row a person: the conversation that waits longest (or the newest), and the channels of the others
create function app._inbox_people(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with s as (select left(btrim(coalesce(p ->> 'q', '')), 80) as q, nullif(p ->> 'channel', '') as channel, coalesce(p ->> 'show', 'waiting') as show),
  hit as materialized (select f.* from s, app._inbox_find(s.q) f where length(s.q) >= 2),
  -- a search looks up what it found, and the other conversations of those people, however old they are
  asked as (select array_agg(hit.holder) filter (where hit.holder is not null) as holders, array_agg(hit.channel || ':' || hit.ref) filter (where hit.ref is not null) as refs from hit),
  known as materialized (select a.refs, a.holders || (select array_agg(distinct x.holder) from app._inbox_rows(p_staff, true, coalesce(a.refs, '{}')) x where x.holder is not null) as holders from asked a where a.refs is not null or a.holders is not null),
  r as materialized (select x.* from s, app._inbox_rows(p_staff, s.show <> 'waiting' or s.q <> '') x
    union select x.* from known k, app._inbox_rows(p_staff, true, k.refs || app._inbox_refs(k.holders) || app._inbox_same(k.refs)) x),
  keys as (select distinct r.key from r, s where s.q = '' or exists (select 1 from hit where hit.holder = r.holder or hit.channel = r.channel and hit.ref = r.ref) or r.who ilike '%' || replace(replace(replace(s.q, '\', '\\'), '%', '\%'), '_', '\_') || '%'),
  one as (select distinct on (r.key) r.* from r join keys using (key) cross join s
     where (s.channel is null or r.channel = s.channel) and (s.show <> 'mine' or r.owner_id = p_staff) and (s.show <> 'aside' or r.status = 'aside')
     order by r.key, (r.due < now()) desc nulls last, r.since nulls last, r.last_at desc)
  select coalesce(jsonb_agg(jsonb_build_object('channel', t.channel, 'ref', t.ref, 'who', case when t.holder is null then t.who else app._desk_name(t.holder) end, 'line', t.line, 'last_at', t.last_at, 'since', t.since, 'due', t.due, 'status', t.status, 'why', case when t.status = 'aside' then (select m.why from pb.mail_thread m where m.id = t.ref::uuid) end,
      'owner', (select f.name from pb.staff f where f.id = t.owner_id), 'mine', t.owner_id is not distinct from p_staff,
      'also', (select coalesce(jsonb_agg(distinct x.channel), '[]') from r x where x.key = t.key and x.channel <> t.channel), 'refs', (select jsonb_agg(x.channel || ':' || x.ref) from r x where x.key = t.key), 'waits', (select count(*) from r x where x.key = t.key and x.since is not null))
      order by (t.due < now()) desc nulls last, t.since nulls last, t.last_at desc), '[]')
    from (select * from one order by (due < now()) desc nulls last, since nulls last, last_at desc limit 500) t $$;
-- an app that is not updated yet asks without people and gets one row a conversation, as before
create function app._inbox_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when p ->> 'people' is distinct from '1' then app._inbox_all(p_staff, p)
    when p ->> 'show' = 'aside' and length(btrim(coalesce(p ->> 'q', ''))) < 2 then (select coalesce(jsonb_agg(x || jsonb_build_object('also', '[]'::jsonb, 'refs', jsonb_build_array('email:' || (x ->> 'ref')), 'waits', 0) order by n), '[]') from jsonb_array_elements(app._inbox_aside()) with ordinality a(x, n))
    else app._inbox_people(p_staff, p) end $$;
update app.door_entry set fn = '_inbox_list' where call = 'staff_read' and name = 'inbox_all';
-- the number in the menu is people too
select pg_temp.patch_fn('app._menu_counts(uuid,jsonb)'::regprocedure, $o$(select count(*) from app._desk_threads(p_staff, false) t where t.since is not null)$o$, $n$(select count(distinct t.key) from app._inbox_rows(p_staff, false) t where t.since is not null)$n$);

-- the person beside a conversation: their other conversations, who has it, and the account it may belong to
alter function app._desk_person(uuid, jsonb) rename to _desk_who;
-- an email has the lead of its address, never the Telegram lead of the account with that address
select pg_temp.patch_fn('app._desk_who(uuid,jsonb)'::regprocedure, $o$or (h.telegram_user_id is not null and$o$, $n$or (v_ch <> 'email' and h.telegram_user_id is not null and$n$);
create function app._desk_person(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ch text := p ->> 'channel'; v_ref text := p ->> 'ref'; s pb.inbox_state; v jsonb; r record; g uuid; v_own text[] := array[v_ch || ':' || v_ref];
begin
  select * into s from pb.inbox_state where conv = app._inbox_conv(v_ch, v_ref);
  select * into r from app._inbox_rows(p_staff, true, v_own) x;
  v := app._desk_who(p_staff, p);
  if v_ch = 'lead' then v := v || (select jsonb_build_object('unconfirmed', l.email is not null, 'lead', app._lead_json(l)) from pb.lead l where l.id = v_ref::uuid); end if;
  -- an address in an email proves nothing: the account is a suggestion until a colleague says yes, and what is in it is never shown beside an email
  if v_ch = 'email' then v := v || '{"holder":null}' || case when s.not_them::text = v #>> '{holder,id}' then '{"business":null}' else '{}' end::jsonb; end if;
  if v -> 'holder' = 'null' and r.holder is not null then v := v || jsonb_build_object('holder', app._desk_who(p_staff, jsonb_build_object('channel', 'support', 'ref', r.holder)) -> 'holder'); end if;
  if v_ch = 'email' and r.holder is not null then v := v || jsonb_build_object('holder', (select jsonb_object_agg(k.key, k.value) from jsonb_each(v -> 'holder') k where k.key in ('id', 'name', 'person_only'))); end if;
  if r.holder is null and r.status is distinct from 'aside' then g := app._inbox_guess(v_ch, v_ref); end if;
  return v || jsonb_build_object(
    'linked', case when s.link_to is not null then jsonb_build_object('by', (select f.name from pb.staff f where f.id = s.linked_by), 'at', s.linked_at) end,
    'guess', case when g is not null then jsonb_build_object('id', g, 'name', app._desk_name(g)) end,
    -- a lead is taken by its owner, with the rules of the Leads page
    'taken', (select f.name from pb.staff f where f.id = case v_ch when 'lead' then r.owner_id else s.taken_by end), 'mine', case v_ch when 'lead' then r.owner_id else s.taken_by end is not distinct from p_staff,
    'may_take', v_ch <> 'lead' or r.owner_id is null or current_setting('app.staff_role', true) in ('admin', 'super_admin'),
    'waits', r.since is not null, 'done', r.since is null and s.done_at is not null and case v_ch when 'lead' then r.status = 'new' and r.owner_id is null else exists (select 1 from app._desk_raw(p_staff, true, v_own) d where d.since is not null) end,
    'threads', (select coalesce(jsonb_agg(jsonb_build_object('channel', x.channel, 'ref', x.ref, 'since', x.since, 'last_at', x.last_at, 'line', x.line) order by x.since nulls last, x.last_at desc), '[]')
       from (select * from app._inbox_rows(p_staff, true, case when r.holder is null then v_own || app._inbox_same(v_own) else app._inbox_refs(array[r.holder]) || v_own end) y where y.key = r.key order by y.since nulls last, y.last_at desc limit 20) x));
end $$;

-- take, give back, no answer needed, and whose conversation it is. Each is in the audit log, none of them sends anything
create function app._inbox_mark(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ch text := coalesce(p ->> 'channel', ''); v_ref text := coalesce(p ->> 'ref', ''); v_do text := coalesce(p ->> 'do', ''); v_conv text := app._inbox_conv(v_ch, v_ref); s pb.inbox_state; g uuid; v_by text; v_all text[] := array[v_conv];
begin
  if app._agent_is(p_staff) then raise exception 'A person decides this one.' using errcode = '42501'; end if;
  if v_ch not in ('telegram', 'email', 'chat', 'support', 'lead', 'case') or v_ref !~ (case v_ch when 'telegram' then '^-?[0-9]{1,18}$' else '^[0-9a-f-]{36}$' end)
     or not (case v_ch when 'telegram' then exists (select 1 from pb.tg_chat where chat_id::text = v_ref) when 'email' then exists (select 1 from pb.mail_thread where id::text = v_ref) when 'chat' then exists (select 1 from pb.chat where id::text = v_ref) when 'support' then exists (select 1 from pb.cardholder where id::text = v_ref)
       when 'lead' then exists (select 1 from pb.lead where id::text = v_ref) else exists (select 1 from pb.card_case where id::text = v_ref) end) then
    raise exception 'That conversation is not here any more.' using errcode = 'P0002'; end if;
  if v_ch = 'email' then
    if exists (select 1 from pb.mail_thread where id::text = v_ref and status = 'aside') then raise exception 'This email was set aside. Press "This is a customer" first.' using errcode = '22023'; end if;
    -- whose it is holds for every conversation from that address
    if v_do in ('link', 'not_them', 'unlink') then v_all := (select array_agg('mail:' || substr(x, 7)) from unnest(app._inbox_same(array['email:' || v_ref])) x); end if;
  end if;
  insert into pb.inbox_state (conv) select unnest(v_all) on conflict do nothing;
  select * into s from pb.inbox_state where conv = v_conv for update;
  if v_do in ('take', 'give_back') and v_ch = 'case' then raise exception 'Open the case instead.' using errcode = '22023'; end if;
  if v_ch = 'lead' and v_do in ('take', 'give_back') then
    select f.name into v_by from pb.lead l join pb.staff f on f.id = l.owner_id where l.id = v_ref::uuid and l.owner_id <> p_staff;
    if v_do = 'take' and v_by is not null and current_setting('app.staff_role', true) in ('admin', 'super_admin') and coalesce(p ->> 'from', '') <> v_by then raise exception '% has this lead.', v_by using errcode = '22023'; end if;
    if v_do = 'take' then perform app._lead_claim(p_staff, jsonb_build_object('id', v_ref)); else perform app._lead_release(p_staff, jsonb_build_object('id', v_ref)); end if;
  elsif v_do = 'take' then
    select f.name into v_by from pb.staff f where f.id = s.taken_by and f.id <> p_staff and f.status = 'active';
    if v_by is not null and coalesce(p ->> 'from', '') <> v_by then raise exception '% has this conversation.', v_by using errcode = '22023'; end if;
    update pb.inbox_state set taken_by = p_staff where conv = v_conv;
  elsif v_do = 'give_back' then
    if s.taken_by is distinct from p_staff then raise exception 'You do not have this conversation.' using errcode = '22023'; end if;
    update pb.inbox_state set taken_by = null where conv = v_conv;
  elsif v_do in ('no_answer', 'answer_again') then
    if v_ch = 'case' then raise exception 'A case ends with a decision. Open the case to decide it.' using errcode = '22023'; end if;
    -- at: the newest message that was on the screen. One that came while they read it still waits
    update pb.inbox_state set done_at = case v_do when 'no_answer' then least(coalesce(nullif(p ->> 'at', '')::timestamptz, 'infinity'), clock_timestamp()) end where conv = v_conv;
    if v_do = 'no_answer' and not exists (select 1 from app._inbox_rows(p_staff, false, array[v_ch || ':' || v_ref]) x where x.since is not null) then perform app._todo_close(v_conv); end if;
  elsif v_do in ('link', 'not_them') then
    g := app._inbox_guess(v_ch, v_ref);
    if g is null or g::text is distinct from p ->> 'holder' then raise exception 'This suggestion is gone. Open the conversation again.' using errcode = '22023'; end if;
    update pb.inbox_state set link_to = case v_do when 'link' then g end, linked_by = case v_do when 'link' then p_staff end, linked_at = case v_do when 'link' then now() end, not_them = case v_do when 'not_them' then g else not_them end where conv = any (v_all) and link_to is null;
  elsif v_do = 'unlink' then
    if s.link_to is null then raise exception 'This conversation is not linked.' using errcode = '22023'; end if;
    g := s.link_to;
    update pb.inbox_state set link_to = null, linked_by = null, linked_at = null, not_them = g where conv = any (v_all) and link_to = g;
  else raise exception 'Unknown action.' using errcode = '22023'; end if;
  perform app._audit_write('inbox_' || v_do, 'conversation', v_conv, case when g is null then '{}' else jsonb_build_object('cardholder', g) end);
  perform app._bump('inbox', 'chat', 'support', 'leads');
  return jsonb_build_object('ok', true);
end $$;

-- everything one person wrote and got, newest first, 60 at a time: every channel, the emails, the calls and the notices about the account. Sign-in
-- emails are left out. An email from the address of a cardholder that nobody linked is there with unsure: the address proves nothing. One that was set
-- aside is there with its reason (why), never as a message somebody answered; a code, a bank notice, a virus or a forged sender stays under Set aside only
create function app._person_history(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare h pb.cardholder; l pb.lead; v_leads uuid[]; v_said uuid[]; v_tg bigint[]; v_chats uuid[]; v_before timestamptz := coalesce((p ->> 'before')::timestamptz, 'infinity'); v_out jsonb;
begin
  if p ->> 'holder' is not null then
    select * into h from pb.cardholder where id = (p ->> 'holder')::uuid;
    if h.id is null then return '[]'; end if;
    -- what a form or a chat says about a lead can be anybody's words: only what a colleague linked counts as hers
    select coalesce(array_agg(substr(s.conv, 6)::uuid) filter (where s.conv like 'lead:%'), '{}'), coalesce(array_agg(substr(s.conv, 6)::uuid) filter (where s.conv like 'chat:%'), '{}'), coalesce(array_agg(substr(s.conv, 4)::bigint) filter (where s.conv like 'tg:%'), '{}') || h.telegram_user_id
      into v_said, v_chats, v_tg from pb.inbox_state s where s.link_to = h.id;
    select v_said || coalesce(array_agg(x.id), '{}') into v_leads from pb.lead x where x.telegram_user_id = h.telegram_user_id;
  else
    select * into l from pb.lead where id = (p ->> 'lead')::uuid;
    if l.id is null then return '[]'; end if;
    -- their Telegram, and the chats of the same browser. Not every chat where the address was typed
    v_leads := array[l.id]; v_said := v_leads; v_tg := array[l.telegram_user_id];
    select coalesce(array_agg(c.id), '{}') into v_chats from pb.chat c where c.visitor = case when l.telegram_user_id is null then l.visitor else (select g.visitor from pb.tg_chat g where g.chat_id = l.telegram_user_id) end;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'channel', x.channel, 'ref', x.ref, 'out', x.out, 'by', x.by, 'body', left(x.body, 1500), 'unsure', x.unsure, 'why', x.why) order by x.at desc), '[]') into v_out from (
    select * from (
      select m.at, 'telegram' as channel, m.chat_id::text as ref, m.direction = 'out' as out, case when m.direction = 'in' then 'Them' when m.auto or m.staff_id is null then 'Bot' else (select f.name from pb.staff f where f.id = m.staff_id) end as by, m.body, false as unsure, null as why
        from pb.tg_message m where m.chat_id = any (v_tg) and m.notice_code is null
      union all select m.at, 'chat', m.chat_id::text, m.sender <> 'visitor', case m.sender when 'visitor' then 'Them' when 'ai' then 'Assistant' when 'staff' then (select f.name from pb.staff f where f.id = m.staff_id) end, m.body, false, null from pb.chat_message m where m.chat_id = any (v_chats) and m.sender <> 'system'
      union all select m.at, 'support', m.cardholder_id::text, m.direction = 'out', case when m.direction = 'in' then 'Them' else (select f.name from pb.staff f where f.id = m.staff_id) end, m.body, false, null from pb.support_message m where m.cardholder_id = h.id
      union all select m.at, 'case', m.case_id::text, m.author <> 'user', case m.author when 'user' then 'Them' end, m.body, false, null from pb.card_case_message m join pb.card_case k on k.id = m.case_id where k.cardholder_id = h.id
      union all select f.created_at, 'lead', f.id::text, false, 'Them', f.message, false, null from pb.lead f where f.id = any (v_said) and f.source <> 'email' and btrim(coalesce(f.message, '')) <> ''
      union all select m.at, 'email', t.id::text, m.direction = 'out', case when m.direction = 'out' then (select f.name from pb.staff f where f.id = m.staff_id) when m.why is null then 'Them' end, concat_ws(E'\n', nullif(t.subject, ''), m.body),
             m.direction = 'in' and m.why is null and s.link_to is null, m.why
        from pb.mail_thread t join pb.mail_message m on m.thread_id = t.id left join pb.inbox_state s on s.conv = 'mail:' || t.id
       where coalesce(m.why, '') not in ('code', 'bank', 'virus', 'forged', 'bounce', 'loop') and (s.link_to = h.id or t.address = h.email and s.link_to is null and s.not_them is distinct from h.id or h.id is null and (t.lead_id = l.id or t.status = 'aside' and t.address = l.email))
      union all select k.created_at, 'call', null, false, 'Them', 'Booked a call about the licence for ' || app._call_when(k.starts_at) || '.' || case when k.status = 'cancelled' then ' It was cancelled.' else '' end, false, null from pb.licence_call k where k.lead_id = any (v_leads)
      union all select e.sent_at, 'email', null, true, (select f.name from pb.staff f where f.id = e.staff_id), e.subject, false, null from pb.lead_email_sent e where e.lead_id = any (v_leads::text[])
      union all select o.created_at, 'email', null, true, null, o.subject, false, null from pb.notification_outbox o where o.to_address = h.email and o.category <> 'marketing'
           and o.code not in ('cardholder_magic_link', 'cardholder_email_change', 'cardholder_email_hold', 'cardholder_pin_reset', 'cardholder_security_notice', 'sign_in_alert', 'cardholder_support_reply', 'mail_reply') and o.code not like 'lead\_%' and o.code not like 'investor\_%' and o.code not like 'staff\_%'
      union all select n.created_at, 'notice', null, true, null, n.title, false, null from pb.holder_notice n where n.cardholder_id = h.id and n.code <> 'cardholder_support_reply'
    ) q where q.at < v_before order by q.at desc limit 60) x;
  return v_out;
end $$;

insert into app.door_entry (call, name, fn) values ('staff_do', 'inbox_mark', '_inbox_mark'), ('staff_read', 'person_history', '_person_history');

-- "No answer needed" holds for the agents and the reminders too, and an agent leaves what a colleague took
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$m.direction = 'in' and m.body !~ '^/'$o$, $n$m.direction = 'in' and m.body !~ '^/' and m.at > app._inbox_done_at('tg:' || c.chat_id)$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$and m.id > coalesce((select max(o.id) from pb.mail_message o$o$, $n$and m.at > app._inbox_done_at('mail:' || t.id) and m.id > coalesce((select max(o.id) from pb.mail_message o$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$on m.chat_id = c.id and m.sender = 'visitor'$o$, $n$on m.chat_id = c.id and m.sender = 'visitor' and m.at > app._inbox_done_at('chat:' || c.id)$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$m.direction = 'in' and m.at > now() - interval '90 days'$o$, $n$m.direction = 'in' and m.at > greatest(now() - interval '90 days', app._inbox_done_at('support:' || h.id))$n$);
select pg_temp.patch_fn('app._agent_waits(text)'::regprocedure, $o$where l.status = 'new' and l.owner_id is null$o$, $n$where l.status = 'new' and not app._inbox_lead_done(l.id) and l.owner_id is null$n$);
-- nor on a list, a count or a reminder of leads without an owner, and a chat that was marked so is not "unanswered" on its own page
do $$
declare x text[];
begin
  foreach x slice 1 in array array[
    array['_agent_work(text)', $o$l.status = 'new' and l.owner_id is null$o$, 'l.id'],
    array['_d_unanswered(uuid,jsonb)', $o$l.status = 'new' and l.owner_id is null$o$, 'l.id'],
    array['_work_list(uuid,jsonb)', $o$where l.owner_id is null and not l.is_test$o$, 'l.id'],
    array['_menu_counts(uuid,jsonb)', $o$status = 'new' and owner_id is null$o$, 'id'],
    array['_dashboard(uuid,jsonb)', $o$status = 'new' and owner_id is null$o$, 'id'],
    array['glance_facts(text)', $o$status = 'new' and owner_id is null$o$, 'id'],
    array['job_leads_unassigned()', $o$status = 'new' and owner_id is null$o$, 'id'],
    array['_lead_alerts(timestamptz)', $o$status = 'new' and owner_id is null$o$, 'id'],
    array['reminders_due()', $o$status = 'new' and owner_id is null$o$, 'id']] loop
    perform pg_temp.patch_fn(('app.' || x[1])::regprocedure, x[2], x[2] || ' and not app._inbox_lead_done(' || x[3] || ')');
  end loop;
end $$;
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$where m.direction = 'in' and not exists (select 1 from pb.support_message o$o$, $n$where m.direction = 'in' and m.at > app._inbox_done_at('support:' || m.cardholder_id) and not exists (select 1 from pb.support_message o$n$);
select pg_temp.patch_fn('app._chats(uuid,jsonb)'::regprocedure, $o$(c.status = 'open' and not c.ai and$o$, $n$(c.status = 'open' and not c.ai and c.last_in_at > app._inbox_done_at('chat:' || c.id) and$n$);
select pg_temp.patch_fn('app._inbox(uuid,jsonb)'::regprocedure, $o$c.last_in_at is not null and not exists$o$, $n$c.last_in_at > app._inbox_done_at('tg:' || c.chat_id) and not exists$n$);
-- the time of a lead's newest words, for the button
select pg_temp.patch_fn('app._lead_json(pb.lead)'::regprocedure, $o$'updated_at', l.updated_at,$o$, $n$'updated_at', l.updated_at, 'last_in_at', greatest(l.created_at, l.last_in_at),$n$);
select pg_temp.patch_fn('app._agent_work(text)'::regprocedure, $o$where not app._person_only_conv(w.conv) and ($o$, $n$where not app._person_only_conv(w.conv) and not app._inbox_taken(w.conv) and ($n$);
select pg_temp.patch_fn('app._agent_may(text,text,jsonb)'::regprocedure, $o$    if v_pre = 'chat' and e.source = 'inbox' and not$o$, $n$    if e.source = 'inbox' and app._inbox_taken(v_pre || ':' || v_id) then raise exception 'A colleague has this conversation now. Leave it to them and finish as done.' using errcode = 'P0001'; end if;
    if v_pre = 'chat' and e.source = 'inbox' and not$n$);

-- two leads joined: what was decided goes along. An account that is erased takes the conversations a colleague linked to it
select pg_temp.patch_fn('app._lead_merge(uuid,jsonb)'::regprocedure, $o$  perform app._todo_close('lead:' || o.id);$o$, $n$  update pb.inbox_state set conv = 'lead:' || k.id where conv = 'lead:' || o.id and not exists (select 1 from pb.inbox_state x where x.conv = 'lead:' || k.id);
  perform app._todo_close('lead:' || o.id);$n$);
-- their Telegram chats: their own, and those a colleague linked that are not somebody else's sign-in
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$v_links text[];
begin$o$, $n$v_links text[]; v_tgs bigint[];
begin$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$  select coalesce(array_agg(l.id), '{}'), coalesce(array_agg(l.visitor)$o$, $n$  select array_remove(array_agg(substr(s.conv, 4)::bigint) || c.telegram_user_id, null) into v_tgs from pb.inbox_state s
   where s.link_to = c.id and s.conv like 'tg:%' and not exists (select 1 from pb.cardholder h where h.telegram_user_id = substr(s.conv, 4)::bigint and h.id <> c.id);
  select coalesce(array_agg(l.id), '{}'), coalesce(array_agg(l.visitor)$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$from pb.tg_chat g where g.chat_id = c.telegram_user_id;$o$, $n$from pb.tg_chat g where g.chat_id = any (v_tgs);$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$    if c.telegram_user_id is not null then
      v_talk := v_talk || array['tg:' || c.telegram_user_id, 'tg:' || c.telegram_user_id || '@%', '/staff/inbox/' || c.telegram_user_id, '%"' || c.telegram_user_id || '"%', '%Telegram chat ' || c.telegram_user_id || '.%', '%/staff/inbox/' || c.telegram_user_id || '"%'];
    end if;$o$, $n$    select v_talk || coalesce(array_agg(replace(f, '#', g::text)), '{}') into v_talk from unnest(v_tgs) g, unnest(array['tg:#', 'tg:#@%', '/staff/inbox/#', '%"#"%', '%Telegram chat #.%', '%/staff/inbox/#"%']) f;$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$delete from pb.tg_chat where chat_id = c.telegram_user_id;$o$, $n$delete from pb.tg_chat where chat_id = any (v_tgs);$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$delete from pb.bot_state where tg_user = c.telegram_user_id;$o$, $n$delete from pb.bot_state where tg_user = any (v_tgs);$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$l.telegram_user_id = c.telegram_user_id;
$o$, $n$l.telegram_user_id = any (v_tgs) or 'lead:' || l.id in (select s.conv from pb.inbox_state s where s.link_to = c.id);
$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$lower(k.contact_telegram) = lower(c.telegram_username);$o$, $n$lower(k.contact_telegram) = lower(c.telegram_username) or 'chat:' || k.id in (select s.conv from pb.inbox_state s where s.link_to = c.id);$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$or lower(contact_telegram) = lower(c.telegram_username);
  delete from pb.referral_visitor$o$, $n$or lower(contact_telegram) = lower(c.telegram_username) or 'chat:' || id in (select s.conv from pb.inbox_state s where s.link_to = c.id);
  delete from pb.inbox_state where link_to = c.id or not_them = c.id or conv = 'support:' || c.id or conv in (select 'case:' || k.id from pb.card_case k where k.cardholder_id = c.id);
  delete from pb.referral_visitor$n$);

-- their emails: from their address, and those a colleague linked. The files of what goes are named, so they go from the disk too
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$from pb.mail_thread t where t.address = c.email)$o$, $n$from pb.mail_thread t where t.address = c.email or 'mail:' || t.id in (select s.conv from pb.inbox_state s where s.link_to = c.id))$n$);
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, $o$delete from pb.mail_thread where address = c.email;$o$, $n$delete from pb.mail_thread where address = c.email or 'mail:' || id in (select s.conv from pb.inbox_state s where s.link_to = c.id);$n$);
select pg_temp.patch_fn('app.deletion_due(integer)'::regprocedure, $o$where x.address = c.email) f$o$, $n$where x.address = c.email or 'mail:' || x.id in (select s.conv from pb.inbox_state s where s.link_to = c.id)) f$n$);
select pg_temp.patch_fn('app.deletion_due(integer)'::regprocedure, $o$where m.chat_id = c.telegram_user_id
$o$, $n$where m.chat_id = c.telegram_user_id or 'tg:' || m.chat_id in (select s.conv from pb.inbox_state s where s.link_to = c.id) and not exists (select 1 from pb.cardholder h where h.telegram_user_id = m.chat_id and h.id <> c.id)
$n$);

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'app'::regnamespace and p.proname in ('_inbox_gone', '_inbox_conv', '_inbox_done_at', '_inbox_taken', '_inbox_lead_done', '_inbox_refs', '_desk_raw', '_desk_threads', '_inbox_rows', '_inbox_guess', '_inbox_find', '_inbox_people', '_inbox_list',
      '_inbox_same', '_desk_who', '_desk_person', '_inbox_mark', '_person_history') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

update app.schema_marker set version = 150, applied_at = now();
