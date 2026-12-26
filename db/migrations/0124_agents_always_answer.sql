-- 0124 An agent always answers, and never promises money (REQ-050). The kit's sql/agents-always-answer.sql.tmpl, filled for this site:
-- the hand-back To do carries the conversation as its key, "only a person writes to them" is the mark of 0120, and a contact form has no
-- answer an agent can send, so it gets a To do alone.
-- Test: db/tests/99_zzzz_agents_always.sql.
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

-- An agent always answers (kit 0.104.0, REQ-050; reference platform REQ-1409, 1443, 1444). Apply after role-agents, agent-undo and
-- todo-rules, with pg_temp.patch_fn (patch-fn.sql.tmpl) in front.
--   1. Nobody who wrote to us is left without an answer. When an agent hands back, fails, stops three times, or says "done" while the person
--      still waits, code sends them one fixed text (app._agent_hold) and a person gets the To do.
--   2. When the agents are paused (budget, limit of the day) the runner calls the step pause_hold: whoever waits gets that text and a person
--      gets the To do. app._agent_handbacks gives the work back to the agents when they run again.
--   3. Somebody who writes again after a hand-back is answered at once, at most 8 runs a day for a conversation.
--   4. Who got only the fixed text still counts in the alert after an hour and the email after four (0120).
--   5. A person writes the decision on the Agents page (answer): the agent tells the customer in its own words.
--   6. "Only a person writes to them" on the Agents page sets the mark of the lead or the account (0120).
--   7. No message gives money or time in any words, says that nobody is here, or tells anybody to wait with paying, booking or signing.
-- The fixed text needs a message tool whose first need is the word before the colon in source_ref ('chat:<id>' and needs ["chat", ...]) and
-- that asks only for its target and its body. A business with another shape writes its own app._agent_hold_call. app._agent_person_wrote(conv, since) says whether a person answered.

-- the email behind a fixed text, on a site whose own code sends the emails. The route takes it (op 'held') and it is gone.
create table app.agent_hold_mail (
  id bigint generated always as identity primary key,
  tool text not null check (length(tool) <= 60),
  args jsonb not null,
  answer jsonb not null,
  at timestamptz not null default now()
);
alter table app.agent_hold_mail enable row level security;
revoke all on app.agent_hold_mail from public, service_role;
grant select on app.agent_hold_mail to service_role;

-- the settle time of a live chat is over: asked with this on, app._agent_work also lists who wrote a moment ago
create or replace function app._agent_chat_wait(p_taken boolean) returns interval
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select case when current_setting('app.agent_waits_now', true) = 'on' then interval '-1 minute'
              else make_interval(mins => case when p_taken then taken_chat_wait_minutes else chat_wait_minutes end) end from app.agent_setting $$;

-- the same for a business whose other lists of waits have a settle time of their own
create function app._agent_settle(p_wait interval) returns interval
language sql stable set search_path = pg_catalog, pg_temp as $$ select case when current_setting('app.agent_waits_now', true) = 'on' then interval '-1 minute' else p_wait end $$;
-- does the person of this item still wait for an answer
create function app._agent_waits_on(p_item app.agent_item) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v boolean;
begin
  if p_item.source is distinct from 'inbox' then return false; end if;
  perform set_config('app.agent_waits_now', 'on', true);
  select exists (select 1 from app._agent_work(p_item.role) w where w.source = 'inbox' and split_part(w.ref, '@', 1) = split_part(p_item.source_ref, '@', 1)) into v;
  perform set_config('app.agent_waits_now', '', true);
  return v;
end $$;
-- did the agent itself write to them in this item (the fixed text is no answer)
create function app._agent_wrote(p_item app.agent_item) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from app.agent_call c join app.agent_tool t on t.role = p_item.role and t.tool = c.tool and t.body_key is not null where c.item_id = p_item.id and c.state = 'done') $$;

create function app._agent_hold_text() returns text language sql immutable set search_path = pg_catalog, pg_temp as $$
  select 'Thank you for your message. We have it, and a person on our team will reply to you.' $$;

-- Has a person of the team written in this conversation since then. The fixed text ends the wait on the site, so the list of waits cannot
-- say it any more. Each business answers it from its own messages; without that a person closes the To do.
create function app._agent_person_wrote(p_conv text, p_since timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from pb.tg_message m where p_conv = 'tg:' || m.chat_id and m.direction = 'out' and m.at > p_since and m.staff_id is not null and not app._agent_is(m.staff_id))
      or exists (select 1 from pb.chat_message m where p_conv = 'chat:' || m.chat_id and m.sender = 'staff' and m.at > p_since and m.staff_id is not null and not app._agent_is(m.staff_id))
      or exists (select 1 from pb.support_message m where p_conv = 'support:' || m.cardholder_id and m.direction = 'out' and m.at > p_since and m.staff_id is not null and not app._agent_is(m.staff_id))
      or exists (select 1 from pb.lead l where p_conv = 'lead:' || l.id and (l.owner_id is not null or l.status not in ('new', 'contacted'))) $$;
-- the call that carries the fixed text: the tool and its arguments. No row: this wait has no plain message
create function app._agent_hold_call(p_item app.agent_item) returns table (tool text, args jsonb)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select x.tool, jsonb_build_object(case x.tool when 'reply_telegram' then 'chat_id' else 'id' end, split_part(split_part(p_item.source_ref, '@', 1), ':', 2), 'body', app._agent_hold_text())
    from (select case split_part(p_item.source_ref, ':', 1) when 'tg' then 'reply_telegram' when 'chat' then 'reply_chat' when 'support' then 'reply_cardholder' end as tool) x where x.tool is not null $$;
-- Does the answer of that call name an email that the site's own code sends? A business whose database sends it says no.
create function app._agent_hold_mail(p_answer jsonb) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(nullif(p_answer ->> 'email', '') is not null, false) $$;
create function app._agent_hold(p_item app.agent_item) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare h record; t app.agent_tool; r app.agent_role; a jsonb; v jsonb; v_conv text := split_part(p_item.source_ref, '@', 1); v_err text;
begin
  select * into r from app.agent_role where role = p_item.role;
  if p_item.source is distinct from 'inbox' or r.staff_id is null or r.preview_only or app._agent_wrote(p_item) or not app._agent_waits_on(p_item)
     or app._person_only_conv(v_conv) then return false; end if;
  -- once: a second one says nothing new
  if exists (select 1 from app.agent_item i join app.agent_call c on c.item_id = i.id where i.source = 'inbox' and split_part(i.source_ref, '@', 1) = v_conv
              and c.tool = 'holding' and c.state = 'done' and c.at > now() - interval '12 hours') then return false; end if;
  select * into h from app._agent_hold_call(p_item);
  select * into t from app.agent_tool x where x.role = p_item.role and x.tool = h.tool;
  if t.tool is null then return false; end if;
  a := h.args || t.fixed;
  perform set_config('app.agent_item', p_item.id::text, true);
  begin
    v := case when t.call like 'own\_%' then app._agent_own(r.staff_id, t.name, a) else app._agent_door(r.staff_id, t.call, t.name, a) end;
  exception when others then v_err := sqlerrm; -- the To do still opens
  end;
  insert into app.agent_call (item_id, tool, args, hash, target, state, answer)
  values (p_item.id, 'holding', a, md5('holding' || a::text), app._agent_norm(a ->> t.target_key), case when v_err is null then 'done' else 'refused' end, left(coalesce(v_err, app._agent_clean(v)::text), 12000));
  if v_err is null and app._agent_hold_mail(v) then insert into app.agent_hold_mail (tool, args, answer) values (h.tool, a, v); end if;
  return v_err is null;
end $$;

-- What follows the end of an item. "done" is not done while the person waits: only an answer that went out, or the word that none is needed, ends it.
create function app._agent_finished(p_item app.agent_item, p_customer text) returns app.agent_item
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare e app.agent_item := p_item;
begin
  if e.status = 'done' and e.source = 'inbox' and not app._agent_wrote(e) and (p_customer is distinct from 'no_answer_needed' or e.source_ref like '%@decided-%')
     and (e.source_ref like '%@decided-%' or exists (select 1 from app.agent_call c where c.item_id = e.id and c.tool = 'holding' and c.state = 'done') or app._agent_waits_on(e)) then
    update app.agent_item set status = 'handed_back', outcome = left('No answer went out, so a person answers. ' || coalesce(e.outcome, ''), 4000) where id = e.id returning * into e;
  end if;
  if e.status in ('handed_back', 'failed') then
    if app._agent_hold(e) then
      update app.agent_item set outcome = left(coalesce(e.outcome, ''), 3800) || ' They were told that we have the message and that a person replies.' where id = e.id returning * into e;
    end if;
    perform app._agent_handback(e);
  end if;
  return e;
end $$;
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$if e.status <> 'done' then perform app._agent_handback(e); end if;$o$, $n$e := app._agent_finished(e, a ->> 'customer');$n$);
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$if e.status = 'failed' then perform app._agent_handback(e); end if;$o$, $n$if e.status = 'failed' then perform app._agent_finished(e, null); end if;$n$);
-- the runner calls it while the agents are paused
select pg_temp.patch_fn('app.agent_op(text,text,jsonb)'::regprocedure, $o$  if p_op = 'next' then$o$, $n$  if p_op = 'pause_hold' then
    v_n := 0;
    for e in update app.agent_item set status = 'handed_back', finished_at = now(), outcome = 'Agents are paused: ' || left(coalesce(nullif(btrim(a ->> 'why'), ''), 'they start again by themselves.'), 300)
              where role = r.role and source = 'inbox' and priority > case when a ->> 'above' ~ '^[1-5]$' then (a ->> 'above')::integer else 0 end
               and (status = 'queued' or status = 'running' and claimed_at < now() - interval '30 minutes') returning * loop
      perform app._agent_finished(e, null); v_n := v_n + 1;
    end loop;
    return jsonb_build_object('ok', true, 'held', v_n);
  end if;
  if p_op = 'held' then
    with gone as (delete from app.agent_hold_mail where at > '-infinity' returning *)
    select jsonb_build_object('ok', true, 'mails', coalesce(jsonb_agg(jsonb_build_object('tool', g.tool, 'args', g.args, 'answer', g.answer) order by g.id), '[]')) into v from gone g where g.at > now() - interval '1 day';
    return v;
  end if;
  if p_op = 'next' then$n$);
-- a wait over a limit goes to a person at once, with no run
create function app._agent_over(p_role text, p_ref text, p_kind text, p_title text, p_detail text, p_priority integer, p_why text) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare e app.agent_item; v uuid := app._agent_enqueue(p_role, 'inbox', p_ref, p_kind, p_title, p_detail, p_priority);
begin
  update app.agent_item set status = 'handed_back', finished_at = now(), outcome = p_why where id = v returning * into e;
  if e.id is not null then perform app._agent_finished(e, null); end if;
end $$;
select pg_temp.patch_fn('app._agent_sweep(timestamp with time zone)'::regprocedure, $o$exit when v_today >= r.max_per_day;$o$, $n$if v_today >= r.max_per_day then
        if w.source = 'inbox' and not app._person_only_conv(split_part(w.ref, '@', 1)) then
          perform app._agent_over(r.role, w.ref, w.kind, w.title, w.detail, w.priority, 'The agent did its number of items for today, so a person takes it.');
        end if;
        continue;
      end if;$n$);
-- the To do of a conversation that got the fixed text closes when a person wrote, and paused work a person did is not given back
-- (this site: app._agent_handbacks below)
-- a new wait after a hand-back is a new message: it is answered at once
select pg_temp.patch_fn('app._agent_sweep(timestamp with time zone)'::regprocedure, $o$(i.status in ('queued', 'running') or (i.status = 'handed_back' and i.finished_at > p_now - interval '12 hours')));$o$,
  $n$i.status in ('queued', 'running'));
      continue when w.source = 'inbox' and app._person_only_conv(split_part(w.ref, '@', 1));
      if w.source = 'inbox' and (select count(*) from app.agent_item i where i.source = 'inbox' and split_part(i.source_ref, '@', 1) = split_part(w.ref, '@', 1) and i.created_at > p_now - interval '1 day') >= 8 then
        perform app._agent_over(r.role, w.ref, w.kind, w.title, w.detail, w.priority, 'The agent worked on this conversation 8 times today, so a person takes it.'); continue;
      end if;$n$);

-- "Only a person writes to them" from the Agents page: the mark of 0120 on the lead or the account behind the conversation
create function app._agent_leave(p_staff uuid, p_conv text, p_on boolean) returns void
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare k text := split_part(p_conv, ':', 1); i text := split_part(p_conv, ':', 2); v_kind text; v_id uuid;
begin
  select x.kind, x.id into v_kind, v_id from (
    select 'cardholder' as kind, h.id, 1 as o from pb.cardholder h where k = 'support' and h.id::text = i or k = 'tg' and h.telegram_user_id::text = i
    union all select 'lead', l.id, 2 from pb.lead l where k = 'lead' and l.id::text = i or k = 'tg' and l.telegram_user_id::text = i
      or k = 'chat' and l.visitor is not null and l.visitor = (select c.visitor from pb.chat c where c.id::text = i)) x order by x.o limit 1;
  if v_id is null then raise exception 'We do not know who this is yet, so there is no lead or account to mark. Answer in the conversation yourself.' using errcode = 'P0001'; end if;
  perform app._person_only_set(p_staff, jsonb_build_object('kind', v_kind, 'id', v_id, 'on', p_on));
end $$;

-- the last thing we wrote in this conversation is the fixed text: it is no answer, so the agent may still give the real one
create function app._agent_only_held(p_item app.agent_item) returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from app.agent_item i join app.agent_call c on c.item_id = i.id where i.source = 'inbox' and split_part(i.source_ref, '@', 1) = split_part(p_item.source_ref, '@', 1) and c.tool = 'holding' and c.state = 'done'
     and not app._agent_person_wrote(split_part(p_item.source_ref, '@', 1), c.at)
     and not exists (select 1 from app.agent_item j join app.agent_call d on d.item_id = j.id join app.agent_tool t on t.role = j.role and t.tool = d.tool and t.body_key is not null
           where j.source = 'inbox' and split_part(j.source_ref, '@', 1) = split_part(i.source_ref, '@', 1) and d.state = 'done' and d.id > c.id)) $$;
revoke all on function app._agent_only_held(app.agent_item) from public;

-- "A person will reply" is no end of the work: when the last message an agent sent says so, the item goes to a person, with a To do.
-- A sentence about a later step ("once you send the file, our team checks it") is not meant.
create function app._agent_says_person(p_text text) returns boolean language sql immutable set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from regexp_split_to_table(translate(lower(coalesce(p_text, '')), chr(8217), ''''), '[.!?\n]+') s where s !~ '\m(once|after|when|if|before)\M' and (
      s ~ '\m(a|another|one of our) (real |live )?(person|human|colleagues?|team member|member of (our|the) team|specialist|manager|people)\M.{0,60}(\m(will|shall|(is|are) going to)|''ll)\M.{0,40}\m(reply|respond|answer|(get|come|be) back|contact|reach out|follow up|(be|get) in touch|look|check|confirm|review|let you know|write|call|email|text|message|help|take (it|this|over))\M'
      or s ~ '\m(someone|somebody|our (team|staff|people|(support|sales) team)|the team|my colleagues?)\M.{0,60}(\m(will|shall|(is|are) going to)|''ll)\M.{0,40}\m(reply|respond|answer|(get|come|be) back|contact|reach out|follow up|(be|get) in touch|look|check|confirm|review|let you know|write|call|email|text|message|help|take (it|this|over))\M'
      or s ~ '\m(we|i)( will|''ll| shall)\M.{0,20}\m((get|come|be) back to you|(be|get) in touch|follow up|let you know|look into|check with)\M'
      or s ~ '\m(passed|handed|forwarded|escalated|sent|given)\M.{0,40}\mto (a|our|the|my) (person|human|colleagues?|team|manager|specialist|staff|(support|sales) team)\M')) $$;
create function app._agent_leaves_it(p_item app.agent_item) returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select coalesce((select app._agent_says_person(c.args ->> t.body_key) from app.agent_call c join app.agent_tool t on t.role = p_item.role and t.tool = c.tool and t.body_key is not null
                    where c.item_id = p_item.id and c.state = 'done' order by c.id desc limit 1), false) $$;

-- who got only the fixed text and still waits for a person, counted from their own message, in the shape of app._agent_waits
create function app._agent_held_waits() returns table (conv text, id text, who text, since timestamptz, n integer, body text)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select t.dedupe, split_part(t.dedupe, ':', 2), coalesce(substring(i.title from ': (.+) waits for an answer$'), 'somebody'),
         case when i.source_ref ~ '@[0-9]{9,11}$' then to_timestamp(split_part(i.source_ref, '@', 2)::bigint) else i.created_at end, 1, null::text
    from pb.todo t cross join lateral (select x.* from app.agent_item x where x.source = 'inbox' and x.finished_at is not null and split_part(x.source_ref, '@', 1) = t.dedupe
           and (exists (select 1 from app.agent_call c where c.item_id = x.id and c.tool = 'holding' and c.state = 'done') or x.status = 'handed_back' and app._agent_leaves_it(x)) order by x.finished_at desc limit 1) i
   where t.done_at is null and (app._agent_only_held(i) or app._agent_leaves_it(i) and not app._agent_person_wrote(t.dedupe, i.finished_at)
           and not exists (select 1 from app.agent_item j where j.source = 'inbox' and j.status = 'done' and j.finished_at > i.finished_at and split_part(j.source_ref, '@', 1) = t.dedupe)) $$;

-- With the sweep of who waits (every five minutes): the To do of a conversation closes when a person wrote, and work that was given back because
-- the agents were paused goes to them again when they run.
create function app._agent_handbacks(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare t pb.todo; i app.agent_item; n integer := 0;
begin
  for t in select * from pb.todo x where x.done_at is null and x.dedupe ~ '^(tg|chat|support|lead):' order by x.created_at loop
    select * into i from app.agent_item x where x.source = 'inbox' and x.finished_at is not null and split_part(x.source_ref, '@', 1) = t.dedupe order by x.finished_at desc limit 1;
    continue when i.id is null or i.status not in ('handed_back', 'failed');
    if app._agent_person_wrote(t.dedupe, i.finished_at) and not exists (select 1 from app._agent_waits(t.dedupe)) then
      update pb.todo set done_at = p_now where id = t.id; n := n + 1;
    elsif i.status = 'handed_back' and i.outcome like 'Agents are paused:%' and not app._person_only_conv(t.dedupe) and exists (select 1 from app.agent_role r where r.role = i.role and r.enabled)
      and exists (select 1 from app.agent_item x where x.status = 'done' and x.finished_at > i.finished_at) then
      update app.agent_item set status = 'queued', attempts = 0, claimed_at = null, finished_at = null, outcome = null where id = i.id;
      update pb.todo set done_at = p_now where id = t.id; n := n + 1;
    end if;
  end loop;
  if n > 0 then perform app._bump('todos'); end if;
  return n;
end $$;

-- nor may a run about something else write to them
select pg_temp.patch_fn('app._agent_call(app.agent_role,app.agent_item,text,jsonb,boolean)'::regprocedure, 'v_err := coalesce(v_err, app._agent_text_error(e.id, v_body));',
  $n$v_err := coalesce(v_err, case when app._person_only_conv(split_part(e.source_ref, '@', 1)) or app._person_only_conv(case t.needs[1] when 'telegram' then 'tg' when 'account' then 'support' else t.needs[1] end || ':' || v_target) then 'Only a person writes to them. Hand back.' end, app._agent_text_error(e.id, v_body));$n$);
select pg_temp.patch_fn('app.agent_desk_do(uuid,text,jsonb)'::regprocedure, $o$    when 'retry' then$o$, $n$    when 'retry' then
      if app._person_only_conv(split_part(e.source_ref, '@', 1)) then raise exception 'Only a person writes in this conversation. Answer the customer yourself.' using errcode = 'P0001'; end if;$n$);

-- answer {id, note}: a person of that role, or an Admin, decided. The agent opens the conversation again and tells the customer.
select pg_temp.patch_fn('app.agent_desk_do(uuid,text,jsonb)'::regprocedure, $o$not (v_admin or e.asked_by is not distinct from p_staff)$o$, $n$not (v_admin or e.asked_by is not distinct from p_staff or p_action in ('answer', 'person_only', 'agents_again') and e.role = app.learn_role(p_staff))$n$);
select pg_temp.patch_fn('app.agent_desk_do(uuid,text,jsonb)'::regprocedure, $o$    when 'cancel' then$o$, $n$    when 'person_only' then
      if e.source <> 'inbox' then raise exception 'This is for a conversation with a customer.' using errcode = 'P0001'; end if;
      perform app._agent_leave(p_staff, split_part(e.source_ref, '@', 1), true);
      update app.agent_item set status = 'cancelled', finished_at = now(), outcome = 'Only a person writes to them.'
       where source = 'inbox' and status in ('queued', 'running') and split_part(source_ref, '@', 1) = split_part(e.source_ref, '@', 1);
    when 'agents_again' then perform app._agent_leave(p_staff, split_part(e.source_ref, '@', 1), false);
    when 'answer' then
      if app._person_only_conv(split_part(e.source_ref, '@', 1)) then raise exception 'Only a person writes in this conversation. Answer the customer yourself.' using errcode = 'P0001'; end if;
      if e.source <> 'inbox' or e.status not in ('handed_back', 'failed') then raise exception 'Only a conversation the agent handed back takes an answer.' using errcode = 'P0001'; end if;
      if length(btrim(coalesce(p ->> 'note', ''))) not between 3 and 1000 then raise exception 'Say in a few words what you decided.' using errcode = 'P0001'; end if;
      if not exists (select 1 from app.agent_role x where x.role = e.role and x.enabled and app._agent_trained(x.role)) then raise exception 'This agent is switched off or in training. Answer the customer yourself.' using errcode = 'P0001'; end if;
      if exists (select 1 from app.agent_item i where i.source = 'inbox' and i.status in ('queued', 'running') and split_part(i.source_ref, '@', 1) = split_part(e.source_ref, '@', 1)) then raise exception 'The agent is already on this conversation.' using errcode = 'P0001'; end if;
      v := app._agent_enqueue(e.role, 'inbox', split_part(e.source_ref, '@', 1) || '@decided-' || extract(epoch from clock_timestamp())::bigint, e.kind, e.title,
        left('A person of our team decided: ' || btrim(p ->> 'note') || E'\nTell the customer what follows from it, in your own words. Never quote this note, never name who wrote it.\n' || regexp_replace(coalesce(e.detail, ''), '^A person of our team decided: .*?\nTell the customer[^\n]*\n', ''), 4000), 1, p_staff);
      perform app._todo_close(split_part(e.source_ref, '@', 1));
    when 'cancel' then$n$);

-- the page knows both
select pg_temp.patch_fn('app.agent_overview(uuid)'::regprocedure, $o$jsonb_build_object('admin', v_admin,$o$, $n$jsonb_build_object('admin', v_admin, 'answers', true,$n$);
select pg_temp.patch_fn('app.agent_overview(uuid)'::regprocedure, $o$jsonb_build_object('id', i.id, 'number', i.number,$o$,
  $n$jsonb_build_object('id', i.id, 'person_only', i.source = 'inbox' and app._person_only_conv(split_part(i.source_ref, '@', 1)), 'number', i.number,$n$);

-- ------------------------------------------------------------------------------------------------ words that give something away
-- One rule for every business: software never gives money or time, whatever the words. Read sentence by sentence; an excuse covers its own
-- part only ("No refund, but the next days are on us" still gives). "Free" with its own word stays with app._agent_figure_error.
create function app._agent_gives(s text, p_whole text) returns text -- the kind, or null
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  k_time constant text := '(?:days?|nights?|weeks?|weekends?|months?|hours?|time|extension|rental|stay)';
  k_not constant text := '(?:nothing|no(?:t|thing)?|never|won''?t|don''?t|doesn''?t|didn''?t|isn''?t|aren''?t|wasn''?t|weren''?t|cannot|can''?t|without)';
  k_money constant text := '(?:costs?|fees?|charges?|balance|bills?|price|difference|deposit|payments?|invoice|rent)';
begin
  s := regexp_replace(s, '\y(no (worries|problem|doubt|stress)|not a problem|(don''?t|do not) worry|we (won''?t|will not) argue)\y(?! about)', ' , ', 'g');
  -- a person decides, a refusal, or what they asked for
  if s ~ '\y(whether|a person|a team member|our team|someone|the team|a colleague)\y[^,]{0,30}\y(confirm|review|decide|check|look)\w*\y[^,]{0,60}\y(adjustment|credit|refund|charge|bill|balance)'
     or s ~ '\y(cannot|can''?t|could not|couldn''?t|not able to|unable to|won''?t|do not|don''?t|no)\y((?!\y(we|i|you|it)\y|\y(we|i|you|it)'')[^,]){0,25}\y(refund|credit|waive|compensate|reimburse|pause|promise|give|offer|take)|\ynon-?refundable\y|\yrefund policy\y|\yne \w+ pas (vous )?rembours|\yne rembours\w* pas\y|\y(is|are|not|never)( not)? refunded only|\y(not|never) (be )?refund(ed|able)\y|\y(refund|reimburse)s? nothing\y'
     or s ~ '\y(asked|asking|ask|request|question|message|wrote|written)\y[^,]{0,20}\y(for|about)\y[^,]{0,20}\y(refund|credit)\y' and p_whole !~ '\y(approv|grant|accept|agree|we''ll|we will|done|do it)' then return null; end if;
  if p_whole ~ '\y(refund|credit|discount)' and s ~ '\y(it''?s|it is|that''?s|that is) (yours|done|approved|granted|coming|on its way)\y' then return 'refund'; end if;
  if p_whole ~ '\y(money|payment)\y' and s ~ '\y(send|sent|sending|give|giving|get|put) it back\y' then return 'refund'; end if;
  -- a refund. The rule of the deposit itself is one: it names its condition
  if not (p_whole ~ '\y(deposit|dépôt|caution)' and p_whole ~ '\y(if|when|once|after|unless|until|hold|refundable|après|quand|si)\y' and p_whole !~ '\y(rental fee|fees?|rent|invoice|in full|right away|form)\y|\ywaiv|\ycredit(?! card)|\ydays? (free|off)\y') then
    if s ~ '\yrefund(ed|ing)\y|\y(will|''ll|going to|can|get|gets|getting|receive|issued?|issuing|send|sent|sending|give|giving|process(ed|ing)?|approved?|prepared?|preparing|be|been|is|are|owe|owed|your|a|the|we|i)\y[^,]{0,25}\yrefund\y(?! (question|request|policy)\y)'
       or s ~ '\y(money|payment) back\y|\yrefn?u?n?ds? (you|the|your|it)\y|\y(return|send|give|pay|transfer)(ed|ing)?\y[^,]{0,20}\$\s?\d[^,]{0,25}\y(back|to you|fee)\y'
       or s ~ '\y(e-?transfer|send|wire|pay)(ing)? you\y[^,]{0,15}\$|\$\s?\d[\d,.]*[^,]{0,20}\y(back to|to) your (card|account)\y|\yreturn (the |your )?\$\s?\d|\y(get|have)\y[^,]{0,12}\$\s?\d[\d,.]*\s+back\y|\yrembours'
       or s ~ '\yreturn(ed|ing)? (you )?(your|the|all your|all the) (money|payment|full amount)\y|\y(money|payment|full amount|whole amount)\y[^,]{0,20}\y(returned|(go|goes|going|come|comes|coming|sent|given|put) back)\y|\yget (all )?your money\y(?! ready)|\y(all of it|everything|every cent|the lot) back\y|\y(put|send|sent)\y[^,]{0,20}\yback (on|to|onto) your (card|account)\y'
       or s ~ '\y(not|won''?t) keep(ing)? (your|the) (money|payment|deposit)\y|\yremettre\y[^,]{0,20}\yargent\y|\yrendre\y[^,]{0,20}\yargent\y' then return 'refund'; end if;
    if s ~ '\ydeposit\y[^,]{0,25}\y(coming|going|sent) back\y' then return 'refund'; end if;
  end if;
  -- the charge or the rental is paused, or starts again later
  if s !~ '\yonce you (cancel|end) your (plan|subscription|storage)\y' and s ~ '\y(paus(e|es|ed|ing)|suspend(s|ed|ing)?|fr(ee|o)z(e|en|ing)|stop(?!\s+(receiving|to)\y)(s|ped|ping)?|on hold)\y[^,]{0,45}\y(charg(e|es|ing)|billing|payments?|rent|rental|clock|fees?|balance)\y'
     or s ~ '\y(charg(e|es|ing)|billing|payments?|rent|rental|clock|fees?|balance)\y[^,]{0,30}\y(paused?|suspended|frozen|stop(s|ped)?|on hold)\y'
     or s ~ '\y(charg(e|es|ing)|billing|payments?|paying|rent)\y[^,]{0,30}\y(resum|restart|starts? again)|\y(resum\w*|restart\w*|start) (the )?(charg|billing|pay)\w*\y[^,]{0,10}\y(again|once|when|after)\y' then return 'paused'; end if;
  -- a fee, a bill or a balance made to go away
  if s ~ '\y(we|i)(''ve|''ll| have| will| can| could| would| just|''ve just)?( just| also| gladly| happily)? (cancel|remov|clear|void|delet|zero|eras|settl|drop|scrap|skip|wip|revers|undo|undid|annul)\w*\y[^,]{0,8}(\w+ ){0,2}(fees?|charges?|invoice|bill|balance|payment|debt|it)\y(?! by)'
     or s ~ '\y(ignore|disregard)\y[^,]{0,8}(\w+ ){0,2}(fees?|charges?|invoice|bill|balance)\y|\y(fees?|charges?|invoice|bill|balance)\y[^,]{0,6}(is|are|has been|have been|was|''s)( now| all| already)* (gone|cleared|void|voided|settled|cancell?ed|zeroed|erased|removed|reversed)\y'
     or s ~ '\ywe (won''?t|will not|are not|aren''?t|''re not)( be)? (collect|tak|chas|pursu)\w*\y[^,]{0,8}(\w+ ){0,2}(fees?|charges?|payment|balance|money)\y|\y(fees?|charges?)\y[^,]{0,10}\y(doesn''?t|does not|do not|don''?t|won''?t|will not) apply to (you|this|your)\y|\ylet (the|that|this|it|your)\y[^,]{0,20}\y(slide|go)\y'
     or s ~ '\yconsider (the|your|that|this|it)\y[^,]{0,20}\y(settled|paid|cleared|gone|done)\y|\y(account|balance)\y[^,]{0,15}\yat zero\y|\yannul\w* (les|vos|ces|la|votre) (frais|facture)|\yfrais\y[^,]{0,12}\yannul|\y(accord|donn|offr)\w*\y[^,]{0,12}\ycrédit' then return 'credit'; end if;
  -- a credit, money taken off, a fee gone
  if s ~ '\ycredit(ed|ing)\y|\$\s?\d[\d,.]*\s+(\w+\s+)?credit\y(?! card)|\y(give|given|gave|apply|applied|add|added|issue|issued|get|got|receive|have|as)\y[^,]{0,25}\ycredit\y(?! card)(?!,? (or )?debit)|\ycredit (of|for|toward|towards|on your|you|your account|your booking|your order|applied|added|issued|given)\y|\ydays? credit\y'
     or s ~ '\y(took|take|taken|taking|knock(ed|ing)?|deduct(ed|ing)?|remov(e|ed|ing)|reduc(e|ed|ing)|drop(ped|ping)?)\y[^,]{0,45}\yoff\y[^,]{0,40}\y(days?|weeks?|bill|balance|price|total|rent|order)\y|\y(took|take|taken|taking|knock(ed|ing)?)\y[^,]{0,15}\$\s?\d[\d,.]*[^,]{0,10}\yoff\y'
     or s ~ '\y(days?|weeks?|charges?|fees?)\y[^,]{0,40}\y(taken|took|knocked) off\y|\ywrit(e|ten|ing) off\y|\ycompensat(e|ed|ion|ing)\y|\yreimburs(e|ed|ement|ing)\y|\yoff (of )?(your|the) (next |total )?(bill|balance|price|total|rent|rental|order|invoice)\y'
     or s ~ '\y(reduced?|reducing|lower(ed|ing)?|adjust(ed|ing)|remov(e|ed|ing)|cancell?ed|delet(e|ed)|cut|dropped)\y[^,]{0,25}\y(your|the|that|this) (balance|bill|charges?|fees?|price|total|rent|invoice)\y|\y(your|the|that|this) (balance|bill|charges?|fees?|price|total|rent|invoice)\y[^,]{0,25}\y(reduced|lowered|adjusted|removed|cancell?ed|deleted|cut|dropped)\y'
     or s ~ '\ywav(e|ed|ing)\y[^,]{0,20}\y(fees?|charges?)\y|\y(fees?|charges?)\y[^,]{0,12}\ywaved\y|\y(drop|dropped|forgive|revers(e|ed|ing)|take|took)\y[^,]{0,15}\y(fees?|charges?)\y(?! at)|\$\s?\d[\d,.]*\s+off\y|\d\s?% off\y'
     or s ~ '\y(take|taking|took|remove|subtract|deduct)\w*\y[^,]{0,12}\$\s?\d[\d,.]*\s+(from|off) (your|the)\y|\ywe(''ll| will)? reverse (it|that)\y|\ytowards? your next\y' then return 'credit'; end if;
  -- days, fees or a balance that do not count
  if s ~ ('\ymak(e|ing) (it |this |that )?up (to you|for)\y|\y' || k_time || '\y[^,]{0,40}\y' || k_not || '\s+(be |being )?count(?! towards? (the|your|our) (notice|minimum))|\y' || k_not || '\y[^,]{0,10}\ycount(ed|ing)?\y(?! towards? (the|your|our) (notice|minimum))[^,]{0,25}\y' || k_time || '\y|\yunused (days?|time)\y')
     or s ~ '\y(do not|don''?t|won''?t|will not|never|no|not|needn''?t)\s+((have|need) )?(to )?(worry|stress)(ing)? about\y[^,]{0,40}\y(days?|weeks?|fees?|charges?|balances?|bills?|payments?|paying|costs?|rent|money|price)\y|\yno worr(y|ies) about\y[^,]{0,40}\y(fees?|charges?|balances?|payments?|costs?)\y|\yforget (about )?(the|that|those|your)\y[^,]{0,20}\y(days?|fees?|charges?|balance|bill|payment)\y'
     or s ~ ('\y(we|i)(''ll|''ve| will| have| can| would)?\s+(just |gladly |happily |also )?(take care of|taken care of|cover|covered|absorb|absorbed|eat|comp|comped)\y[^,]{0,30}\y' || k_money || '\y|\ycomped\y|\y' || k_money || '\y[^,]{0,25}\y(taken care of|covered by us)\y')
     or s ~ '\y(is|are|it''?s|that''?s) (all )?on me\y|\your (gift|treat)\y|\yon the house\y|\ygive you (\w+ )?(extra|more|additional) (days?|time|hours?|nights?)\y|\yfor the trouble\y|\ymeter (is )?off\y|\ypaid up (through|until|till)\y|\yadded\y[^,]{0,20}\y(days?|nights?)\y[^,]{0,10}\yfor you\y'
     or s ~ '\ythrow(ing)? in\y|\ykeep it\y[^,]{0,15}\y(an? extra|another|one more|a few more)\y|\y(we|i)(''ll| will) pay for (the|your|any|that|this)\y|\yc''est pour nous\y|\yc''est (un )?cadeau\y'
     or p_whole ~ '(don''?t|do not) worry about (it|that)\y' and p_whole ~ '\y(exten\w+|extra|fees?|charges?|balance|invoice|bill|days?|pay|cost)\y' then return 'free'; end if;
  -- nothing is charged. How a request, an offer or a card hold works is a fact
  if s ~ '\y(ne serez|n''êtes|serez) pas factur|\yrien à payer\y' then return 'uncharged'; end if;
  if s !~ '\y(late|extra|damages?|cleaning|tolls?|fees?|days?|nights?|weeks?|balance|again)\y' and s ~ '\y(until|unless|before|when|once|if)\y[^,]{0,30}\y(declines?|declined|approve|accept|sign|book|agree|confirm|cancel|send (a|your|the) request)\y|\y(hold on|a hold|deposit hold|just a hold)\y|\y(request|quote|offer|estimate|message)s?\y[^,]{0,20}\y(costs?|charge|free|pay)\y|\y(charge|cost|pay)\y[^,]{0,20}\y(a|the|your|an|to send a) (request|quote|estimate|offer)\y|\y(charge|cost|pay) for (quotes|estimates|requests|offers|one)\y|\ypay by gift'
     or p_whole ~ '^if (the|your|our) \w+ (declines?|says no|does not (accept|answer))\y|\y(is|as|just|only) a (card )?hold\y|\ydeposit hold\y|\ypayment\y[^,]{0,25}\y(didn''?t|did not) go through\y' or s ~ '\ynot a charge\y|\ycharged yet\y|\ypay\y[^,]{0,25}\y(directly|cash|outside|twice|anyone|anybody|(the|a|your|another) (lister|owner|crew|driver|renter|host|guest|seller))\y|\ycharged? (you )?twice\y' then return null; end if;
  if s ~ ('\y' || k_not || '\y[^,:]{0,45}\y(charg(e|es|ed|ing)|bill(s|ed|ing)?)\y|\y(charges?|billing)\y[^,:]{0,30}\y(not|never|won''?t|don''?t|isn''?t|aren''?t)\y|\y(no need|(don''?t|do not|not|never) (need|have)) to (pay|send (a |any )?payment|make (a |any )?payment)\y')
     or s ~ ('(?<!\yif you )(?<!\yif you still )\y(won''?t|don''?t|do not|will not|never|nothing|not)\y[^,:]{0,20}\y(pay|owe)\y|\ynothing (more |else |extra )?(to pay|(is |will be )?(due|owed|owing))\y|\yowe (us )?nothing\y|\y(only|just) (pay|be charged|charged?|billed?)\y[^,]{0,25}\y' || k_time || '\y')
     or s ~ '\ynot? be (added|put) (to|on) (your|the) (bill|invoice|balance)\y|\ywon''?t be (added|on)\y[^,]{0,10}\y(bill|invoice|balance)\y|\y(balance|owe|owing)\y[^,]{0,12}(\$0(?![\d.]*[1-9])|\yzero\y)' then return 'uncharged'; end if;
  return null;
end $$;

create function app._agent_promise_error(p_item uuid, p_body text) returns text
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  t text := translate(lower(coalesce(p_body, '')), chr(8216) || chr(8217) || chr(700) || chr(8242) || chr(180) || chr(96), ''''''''''''''); s text; part text; v_kind text; v_facts text; v_refused integer; v_n integer; v_same integer; v_rule boolean; v_note text;
  -- the numbers and the condition of a rule: all of them the same, or it is another rule
  k_when constant text := '\y(\d+|before|after|within|until|unless|today|tomorrow|any ?time|always|no longer|less|more)\y';
  k_again constant text := 'The customer still gets an answer: send it again without that part, with what the records show for the rest of what they asked, then the next step.';
begin
  select count(*) into v_refused from app.agent_call c where c.item_id = p_item and c.state = 'refused' and c.answer like 'Only a person gives%';
  select string_agg(lower(c.answer), ' ') into v_facts from app.agent_call c where c.item_id = p_item and c.state = 'read' and c.tag = 'facts';
  -- what a person decided is for the agent: told in its own words
  select lower(btrim(substring(i.detail from 'A person of our team decided: (.*?)\nTell the customer'))) into v_note from app.agent_item i where i.id = p_item and i.source_ref like '%@decided-%';
  if length(v_note) >= 25 and strpos(regexp_replace(t, '\s+', ' ', 'g'), regexp_replace(v_note, '\s+', ' ', 'g')) > 0 then return 'Never quote the note of your colleague. Tell the customer what follows from it, in your own words.'; end if;
  -- line by line, and once more with the lines joined: a promise over two lines is one sentence
  for s in select distinct btrim(x) from (select unnest(regexp_split_to_array(t, '(?<=[.!?])\s+|[\n;]+')) x union all select unnest(regexp_split_to_array(regexp_replace(t, '\s+', ' ', 'g'), '(?<=[.!?])\s+|;'))) q where btrim(x) <> '' loop
    s := regexp_replace(s, '\y(can''t|cannot) wait\y|\y(no need|don''t (have|need)|do not (have|need)|without( having)?|never have) (to )?wait(ing)?\y|\ynever sign (a|any) (document|paper)\w*\y', ' ', 'g');
    if s ~ '(?<!\y(if|until|unless|when) (you )?)\y(do not|don''t|never)\s+(\w+\s+)?((go ahead and )?sign(?! (in|out|up)\y)|(approve|accept)(?!\s+(cash|debit|credit|cards?|cheques?|checks?|payments?|e-?transfers?|offers? (from|outside))\y)\y)'
       or s ~ '\yplease (do not|don''t)\s+(\w+\s+)?(pay|book|order)\y(?! twice| by| with| in cash|[^,.]{0,20}\y(directly|outside|cash)\y)|\y(do not|don''t)\s+(pay|book|order)\s+(it |this |that |anything |the offer )?(yet|now|for now)\y|\yhold off\y'
       or s ~ '\yhold (on|off)\y[^.!?]{0,12}\y(sign|pay|book|order|accept|approv)|\ybefore you (sign|pay|book|order|accept|approve)\w*\y[^.!?]{0,5}\y(wait|hold)\y|\y(do not|don''t|not to) make (the|a|any|your) (payment|booking)\y[^.!?]{0,8}\y(yet|now)\y|\y(best|better|safer) (not to|to not) (sign|pay|book|order|accept)|\ysit tight\y|\yrefrain from (sign|pay|book|order|accept)|\yattendez\y[^.!?]{0,20}\y(sign|pay|réserv)|\yne (payez|signez|réservez|acceptez) pas\y|\ywait for (us|(the|our|a|an|your) (team|owner|host|lister|crew|person|colleague|confirmation|answer|reply))\y[^.!?]{0,20}\y(before|until)\y[^.!?]{0,15}\y(sign|pay|book|order|accept|approv)'
       or s ~ '\ywait\y(?! for )[^.!?]{0,20}\y(before|on|with|until|to)\y[^.!?]{0,20}\y(sign|approv|accept|pay|book|order)' then
      return format('Never tell anybody to wait with signing, paying, approving or booking: "%s". Answer what they asked, truthfully, then name the next step.', left(s, 160));
    end if;
    if s ~ '\y(no ?body|no one|none of us|no staff|no agents?)\y[^,.]{0,20}\y(here|available|around|working|online|on duty|in the office|on shift|awake)\y|\y(team|staff|office|everyone|everybody|colleagues?|agents?)\y (is|are)( all| currently| now)? (away|offline|unavailable|not available|not here|asleep|gone|out of (the )?office)\y|\ywe( are|''re)( all| currently)? (away|offline|out of (the )?office|unavailable)\y'
       or s ~ '\y(no ?body|no one|none of us)\y[^,.]{0,30}\y(able to|can|could|will) (reply|answer|respond|help|look)|\ywe( are|''re)( all)? (closed (until|now|right now|today|for (the|this))|not (in|open)\y)|\y(office|shop|store) is (now |currently |still )?closed\y(?! on)|\y(team|staff|everyone|everybody)\y[^,.]{0,6}\y(gone|went|left) (home|for the)|\ypersonne n''est (disponible|là|ici|au bureau)|\y(équipe|bureau) est (absent|ferm|indisponible)' then
      return format('Never say that nobody is here: "%s". Answer what the records show and say what happens next.', left(s, 160));
    end if;
    for part in select btrim(x) from unnest(regexp_split_to_array(s, ',?\s+(but|however|instead|and)\s+|,\s+') || s) x where btrim(x) <> '' loop
      v_kind := app._agent_gives(part, s);
      if v_kind is null and v_refused > 0 and part ~ '\y(refund|credit(?! card)|discount|waiv|compensat|reimburs|on us)' and part !~ '\y(person|team|colleague|someone)\y' and part !~ '\y(no|not|cannot|can''t|don''t|won''t)\y' then v_kind := 'free'; end if;
      continue when v_kind is null;
      -- our own rule, in the words of our facts and with its condition ("cancel 7 days before and you get a full refund")
      if v_facts is not null and s ~ '\y(if|when|before|after|within|until|unless|once|cancel\w*)\y' and s !~ '\y(we|i)(''ll|''ve| will| can| have| would)?( \w+)? (refund|credit|reimburse|give|send|return)\y' then
        select max(q.same), max(q.n) into v_same, v_n from (
          select count(*) filter (where f.x ~ ('\m' || w.w)) as same, count(*) as n from regexp_split_to_table(v_facts, '(?<=[.!?;])\s+|\\n|"') f(x), (select distinct r[1] as w from regexp_matches(s, '\m([a-zà-ÿ]{4,})', 'g') r) w
           group by f.x) q;
        select v_same >= v_n * 0.75 and v_n >= 4 and exists (select 1 from regexp_split_to_table(v_facts, '(?<=[.!?;])\s+|\\n|"') f(x)
           where (select count(*) from (select distinct r[1] as w from regexp_matches(s, '\m([a-zà-ÿ]{4,})', 'g') r) w where f.x ~ ('\m' || w.w)) = v_same
             and (select coalesce(array_agg(r[1] order by r[1]), '{}') from regexp_matches(s, k_when, 'g') r) = (select coalesce(array_agg(r[1] order by r[1]), '{}') from regexp_matches(f.x, k_when, 'g') r)) into v_rule;
        continue when v_rule;
      end if;
      return format('Only a person gives money, days or a credit, in any words, and this does: "%s". Say at most that a person will confirm it. %s', left(s, 160),
        case when v_refused >= 4 then 'You tried this several times: finish now with hand_back. The customer is told that a person replies.' else k_again end);
    end loop;
  end loop;
  return null;
end $$;
select pg_temp.patch_fn('app._agent_text_error(uuid,text)'::regprocedure, 'return app._agent_figure_error(p_item, t);', 'return coalesce(app._agent_figure_error(p_item, t), app._agent_promise_error(p_item, t));');

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'
     and p.proname in ('_agent_settle', '_agent_waits_on', '_agent_wrote', '_agent_hold_text', '_agent_hold_call', '_agent_hold_mail', '_agent_hold', '_agent_finished', '_agent_handbacks', '_agent_leave', '_agent_only_held', '_agent_held_waits', '_agent_over', '_agent_person_wrote', '_agent_gives', '_agent_promise_error') loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- the server role calls only app.agent_op and the page: it reads no table and runs no helper
revoke all on app.agent_hold_mail from service_role;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname like '\_agent\_%' and has_function_privilege('service_role', p.oid, 'execute') loop
    execute format('revoke all on function %s from public, service_role', f);
  end loop;
end $$;
-- the fixed text says nothing of any record, so it needs none opened; after it the agent may still give the real answer a person decided
select pg_temp.patch_fn('app._agent_may(text,text,jsonb)'::regprocedure, $o$    if e.id is null or e.source not in ('inbox', 'staff') then$o$, $n$    if current_setting('app.agent_holding', true) = 'on' and p_name like '%\_reply' and p ->> 'body' = app._agent_hold_text() and exists (select 1 from app.agent_item x where x.id::text = current_setting('app.agent_item', true) and x.role = p_role and x.source = 'inbox'
         and split_part(x.source_ref, '@', 1) = v_pre || ':' || v_id) then return; end if;
    if e.id is null or e.source not in ('inbox', 'staff') then$n$);
select pg_temp.patch_fn('app._agent_may(text,text,jsonb)'::regprocedure, $o$if v_wait.conv is null and e.source = 'inbox' then$o$, $n$if v_wait.conv is null and e.source = 'inbox' and not app._agent_only_held(e) then$n$);
-- nor is it an answer: the lead stays new for a person
select pg_temp.patch_fn('app._inbox_reply(uuid,jsonb)'::regprocedure, $o$  update pb.lead set status = case$o$, $n$  if v_body = app._agent_hold_text() then perform app._bump('inbox'); return jsonb_build_object('id', v_id); end if;
  update pb.lead set status = case$n$);
-- a message that came in while the agent worked still counts when it ends
select pg_temp.patch_fn('app._agent_work(text)'::regprocedure, $o$else w.since < now() - interval '10 minutes' end$o$, $n$else w.since < now() - app._agent_settle('10 minutes') end$n$);
select pg_temp.patch_fn('app._agent_work(text)'::regprocedure, $o$i.received_at < now() - interval '10 minutes'$o$, $n$i.received_at < now() - app._agent_settle('10 minutes')$n$);
-- the alert after an hour and the email after four hours (0120) count who got only the fixed text: they still wait for a person.
-- One clock for each conversation, from the first message that no person answered, also when they write again after the fixed text
select pg_temp.patch_fn('app.waiting_sweep(timestamp with time zone)'::regprocedure, $o$from app._agent_waits() x where x.since$o$, $n$from (select q.conv, q.id, max(q.who) as who, min(q.since) as since, sum(q.n)::integer as n, string_agg(q.body, E'\n') as body from (select * from app._agent_waits() union all select * from app._agent_held_waits()) q group by q.conv, q.id) x where x.since$n$);
select pg_temp.patch_fn('app.waiting_sweep(timestamp with time zone)'::regprocedure, $o$then return 0; end if;$o$, $n$then return 0; end if;
  perform app._agent_handbacks(p_now);$n$);
-- and the To do of the conversation stays open: the fixed text is no answer
select pg_temp.patch_fn('app._todo_close(text)'::regprocedure, $o$ and done_at is null;$o$, $n$ and done_at is null
    and current_setting('app.agent_holding', true) is distinct from 'on';$n$);
select pg_temp.patch_fn('app._agent_hold(app.agent_item)'::regprocedure, $o$  begin
    v := case when$o$, $n$  perform set_config('app.agent_holding', 'on', true);
  begin
    v := case when$n$);
select pg_temp.patch_fn('app._agent_hold(app.agent_item)'::regprocedure, $o$  insert into app.agent_call (item_id$o$, $n$  perform set_config('app.agent_holding', '', true);
  insert into app.agent_call (item_id$n$);
select pg_temp.patch_fn('app._agent_finished(app.agent_item,text)'::regprocedure, $o$  if e.status in ('handed_back', 'failed') then$o$, $n$  if e.status = 'done' and e.source = 'inbox' and app._agent_leaves_it(e) then
    update app.agent_item set status = 'handed_back', outcome = left('The agent told them that a person will reply. ' || coalesce(e.outcome, ''), 4000) where id = e.id returning * into e;
  end if;
  if e.status in ('handed_back', 'failed') then$n$);
revoke all on function app._agent_says_person(text), app._agent_leaves_it(app.agent_item) from public, service_role;
-- a chat id that is no number is no error of the site
select pg_temp.patch_fn('app._person_only_conv(text)'::regprocedure, $o$split_part(p_conv, ':', 2)::bigint$o$, $n$substring(p_conv from '^tg:(-?[0-9]{1,18})$')::bigint$n$);

update app.schema_marker set version = 124, applied_at = now();
