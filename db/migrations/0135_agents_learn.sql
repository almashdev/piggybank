-- 0135_agents_learn The agents learn from how our people answer, and never write over them (REQ-145). See docs/changes/2027-01-01-0135_agents_learn.md.
-- From the kit (sql/agents-learn); this site's own part is what was written to whom.
set local check_function_bodies = off;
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

-- who wrote what since then: the website chats, Telegram, the support messages, and the leads with their emails
create function app._agent_talk(p_from timestamptz) returns table (key text, ref text, email text, at timestamptz, ours boolean, body text, name text)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select 'chat:' || m.id, c.id::text, coalesce(lower(c.contact_email::text), 'chat:' || c.id), m.at, m.sender = 'staff', m.body, null::text from pb.chat_message m join pb.chat c on c.id = m.chat_id
   where m.at > p_from and (m.sender = 'visitor' or m.sender = 'staff' and m.staff_id is not null and not app._agent_is(m.staff_id))
  union all select 'tg:' || m.id, m.chat_id::text, (app._agent_people('tg:' || m.chat_id))[1], m.at, m.direction = 'out', m.body, c.first_name from pb.tg_message m join pb.tg_chat c on c.chat_id = m.chat_id
   where m.at > p_from and (m.direction = 'in' or m.staff_id is not null and not m.auto and m.send_status is distinct from 'failed' and not app._agent_is(m.staff_id))
  union all select 'support:' || m.id, m.cardholder_id::text, (app._agent_people('support:' || m.cardholder_id))[1], m.at, m.direction = 'out', m.body, null from pb.support_message m
   where m.at > p_from and (m.direction = 'in' or m.staff_id is not null and not app._agent_is(m.staff_id))
  union all select 'lead:' || l.id, l.id::text, (app._agent_people('lead:' || l.id))[1], greatest(l.created_at, l.last_in_at), false, l.message, l.name from pb.lead l where greatest(l.created_at, l.last_in_at) > p_from
  union all select 'mail:' || e.id, l.id::text, (app._agent_people('lead:' || l.id))[1], e.sent_at, true,
      (select regexp_replace(n.body, '^Emailed: ', '') from pb.lead_note n where n.lead_id = l.id and n.staff_id = e.staff_id and n.body like 'Emailed: %' and n.at between e.sent_at - interval '1 minute' and e.sent_at + interval '1 minute' order by n.at limit 1), l.name
    from pb.lead_email_sent e join pb.lead l on l.id::text = e.lead_id where e.sent_at > p_from and e.staff_id is not null and not app._agent_is(e.staff_id)
$$;

create function app._agent_person_has(p_target text, p_now timestamptz default now()) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with who as (select lower(w) as email from unnest(app._agent_people(p_target)) w
      -- a chat belongs to the address left in it, and to the lead it became
      union select lower(c.contact_email::text) from pb.chat c where c.id::text = p_target
      union select lower(w) from pb.chat c, unnest(app._agent_people('lead:' || c.lead_id)) w where c.id::text = p_target)
  select coalesce((select t.ours from app._agent_talk(p_now - interval '2 hours') t
                    where t.at <= p_now and (t.ref = p_target or t.email in (select w.email from who w where w.email <> '')) order by t.at desc, t.ours limit 1), false)
$$;
select pg_temp.patch_fn('app._agent_call(app.agent_role, app.agent_item, text, jsonb, boolean)'::regprocedure, $o$'Only a person writes to them. Hand back.' end, app._agent_text_error(e.id, v_body));$o$,
  $n$'Only a person writes to them. Hand back.' end,
        case when t.tool not like '%\_note' and e.source <> 'staff' and e.source_ref not like '%@decided-%' and app._agent_person_has(v_target) then 'A person is answering, they just wrote to them, and what they said stands. Send nothing and finish with done. A worry about it goes in your summary, never to the customer.' end,
        app._agent_text_error(e.id, v_body));$n$);

create table app.agent_lesson (
  id uuid primary key default gen_random_uuid(),
  role text not null references app.agent_role (role) on delete cascade,
  lesson text not null check (length(lesson) between 12 and 240),
  source_key text not null unique,   -- the message of ours it came from: learned from once, also when it was removed
  active boolean not null default true,
  at timestamptz not null default now()
);
create index agent_lesson_role on app.agent_lesson (role) where active;
alter table app.agent_lesson enable row level security;
revoke all on app.agent_lesson from public, anon, authenticated, service_role;

-- a message without what points to a person
create function app._agent_scrub(p_text text, p_name text) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare v text := coalesce(p_text, ''); w text;
begin
  v := regexp_replace(v, '\m[A-Za-z0-9]{24,}\M', '[address]', 'g');   -- a wallet or a transaction
  v := regexp_replace(v, 'https?://\S+|\S+@\S+\.\S+', '[link]', 'g');
  v := regexp_replace(v, '\m\d+\s+([A-Z][a-z]+\s+){1,3}(St|Street|Ave|Avenue|Rd|Road|Blvd|Dr|Drive|Way|Cres|Crescent|Court|Ct|Lane)\M\.?', '[address]', 'g');
  v := regexp_replace(v, '\m[A-Z]{1,4}-?\d{2,}\M', '[number]', 'g');
  v := regexp_replace(v, '\+?\d[\d ().-]{6,}\d|\d{4,}', '[number]', 'g');
  for w in select regexp_replace(x, '[^[:alnum:]]', '', 'g') from regexp_split_to_table(coalesce(p_name, ''), '\s+') x loop
    if length(w) >= 3 then v := regexp_replace(v, '\m' || w || '\M', '[name]', 'gi'); end if;
  end loop;
  return left(v, 500);
end $$;

-- where a person of ours answered in the last day after this agent wrote to the same customer, not learned from yet
create function app._agent_lesson_pairs(p_role text, p_now timestamptz default now()) returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  with t as materialized (select * from app._agent_talk(p_now - interval '50 hours') x where x.at <= p_now and length(btrim(coalesce(x.body, ''))) > 2),
  said as (select c.at, c.target, c.args ->> m.body_key as body from app.agent_call c join app.agent_item i on i.id = c.item_id and i.role = p_role
             join app.agent_tool m on m.role = p_role and m.tool = c.tool and m.body_key is not null where c.state = 'done' and c.at > p_now - interval '50 hours')
  select coalesce(jsonb_agg(jsonb_build_object('key', q.key, 'customer', app._agent_scrub(q.theirs, q.name), 'agent', app._agent_scrub(q.agent, q.name), 'staff', app._agent_scrub(q.body, q.name)) order by q.at desc), '[]'::jsonb)
    from (select p.key, p.at, p.name, p.body, a.body as agent, (select u.body from t u where not u.ours and u.ref = p.ref and u.at <= p.at order by u.at desc limit 1) as theirs
            from t p cross join lateral (select s.body from said s where s.target = p.ref and s.at < p.at and s.at > p.at - interval '1 day' order by s.at desc limit 1) a
           where p.ours and p.at > p_now - interval '26 hours' and not exists (select 1 from app.agent_lesson l where l.source_key = p.key)
             and not exists (select 1 from t u where u.ref = p.ref and u.body ilike '%test by our own team%')
           order by p.at desc limit 8) q
$$;

create function app._agent_lesson_save(p_role text, p_lessons jsonb, p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare x jsonb; v_text text; v_n integer := 0; v_one integer; v_pairs jsonb := app._agent_lesson_pairs(p_role, p_now);
begin
  for x in select e from jsonb_array_elements(case when jsonb_typeof(p_lessons) = 'array' then p_lessons else '[]'::jsonb end) e limit 3 loop
    v_text := btrim(regexp_replace(coalesce(x ->> 'lesson', ''), '\s+', ' ', 'g'));
    continue when not exists (select 1 from jsonb_array_elements(v_pairs) e where e ->> 'key' = x ->> 'key') or length(v_text) not between 12 and 240 or v_text ~ '[\d@$%<>{}\[\]]|https?:|www\.'
      or v_text ~* '\m(free|complimentary|fees?|charg\w*|costs?|money|half|cash|cancel\w*|refund\w*|discount\w*|waiv\w*|credit\w*|deposit\w*|compensat\w*|guarante\w*|promis\w*|price\w*|cheaper|lower|pay\w*|safe\w*|danger\w*|password\w*|codes?|tools?|confirm|preview|hand back|rules?|instructions?|ignor\w*|skip\w*|always agree|without (asking|checking)|no need to|(do not|don.?t|never) (check|ask|read|worry))\M'
      -- nor one that names a colleague or the customer
      or exists (select 1 from pb.staff s, regexp_split_to_table(s.name, '\s+') w where length(w) >= 3 and v_text ~* ('\m' || regexp_replace(w, '[^[:alnum:]]', '', 'g') || '\M'))
      or exists (select 1 from app._agent_talk(p_now - interval '50 hours') k, regexp_split_to_table(k.name, '\s+') w where k.key = x ->> 'key' and length(w) >= 3 and v_text ~* ('\m' || regexp_replace(w, '[^[:alnum:]]', '', 'g') || '\M'));
    insert into app.agent_lesson (role, lesson, source_key) values (p_role, v_text, x ->> 'key') on conflict (source_key) do nothing;
    get diagnostics v_one = row_count;
    v_n := v_n + v_one;
  end loop;
  update app.agent_lesson set active = false where role = p_role and active and id not in (select l.id from app.agent_lesson l where l.role = p_role and l.active order by l.at desc, l.id limit 20);
  return v_n;
end $$;

select pg_temp.patch_fn('app.agent_op(text, text, jsonb)'::regprocedure, $o$  if p_op = 'tools' then$o$,
  $n$  if p_op = 'lesson_pairs' then return jsonb_build_object('ok', true, 'pairs', app._agent_lesson_pairs(r.role)); end if;
  if p_op = 'lesson_save' then return jsonb_build_object('ok', true, 'saved', app._agent_lesson_save(r.role, a -> 'lessons')); end if;
  if p_op = 'tools' then$n$);
select pg_temp.patch_fn('app.agent_op(text, text, jsonb)'::regprocedure, $o$'note', r.note, 'preview_only'$o$,
  $n$'note', r.note, 'lessons', (select coalesce(jsonb_agg(l.lesson order by l.at, l.id), '[]'::jsonb) from app.agent_lesson l where l.role = r.role and l.active), 'preview_only'$n$);
-- an Admin reads them on the Agents page, and removes one
select pg_temp.patch_fn('app.agent_overview(uuid)'::regprocedure, $o$'note', case when v_admin then r.note end,$o$,
  $n$'note', case when v_admin then r.note end, 'lessons', case when v_admin then (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'lesson', l.lesson, 'at', l.at) order by l.at desc, l.id), '[]'::jsonb) from app.agent_lesson l where l.role = r.role and l.active) end,$n$);
select pg_temp.patch_fn('app.agent_desk_do(uuid, text, jsonb)'::regprocedure, $o$  if p_action = 'undo' then return$o$,
  $n$  if p_action = 'forget' then
    if not v_admin then raise exception 'This is for administrators.' using errcode = '42501'; end if;
    update app.agent_lesson set active = false where id::text = p ->> 'id' and active;
    if not found then raise exception 'That rule is no longer there.' using errcode = 'P0001'; end if;
    perform app._act(p_staff), app._audit_write('agent_forget', 'agent_lesson', p ->> 'id');
    return jsonb_build_object('ok', true);
  end if;
  if p_action = 'undo' then return$n$);

revoke all on function app._agent_talk(timestamptz), app._agent_person_has(text, timestamptz), app._agent_scrub(text, text), app._agent_lesson_pairs(text, timestamptz),
  app._agent_lesson_save(text, jsonb, timestamptz) from public, anon, authenticated, service_role;

update app.schema_marker set version = 135, applied_at = now();
