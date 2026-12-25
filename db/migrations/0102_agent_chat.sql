-- 0102 REQ-050: a visitor in the website chat gets an answer after about 2 minutes, before any agent is switched on (kit 0.73.3, 0.73.6, 0.74.1).
--   1. The list of work is made once a minute. A chat nobody has waits 2 minutes, a chat a person has waits 10 (app.agent_setting).
--      A person has a chat when they opened it since our last answer, or when they answered in it before. For 2 minutes after they opened it no
--      agent takes it, and an agent never answers or closes it while they still have time.
--   2. After an automatic answer, the wait starts when the chat goes to a person, not at the question the automatic answer already took.
--   3. A sentence that gives something away is left out, and the rest is answered.
--   4. One entry that waits for a rate reads "1 entry waits".
-- Test: db/tests/66_role_agents.sql, db/tests/77_books.sql.
alter table app.agent_setting add column chat_wait_minutes integer not null default 2 check (chat_wait_minutes between 0 and 60), -- a live chat nobody has
  add column taken_chat_wait_minutes integer not null default 10 check (taken_chat_wait_minutes between 0 and 120); -- a live chat a person has
alter table pb.chat add column opened_at timestamptz; -- when a person first opened it after our last answer

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

create function app._agent_chat_wait(p_taken boolean) returns interval
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select make_interval(mins => case when p_taken then taken_chat_wait_minutes else chat_wait_minutes end) from app.agent_setting $$;
-- May an agent take this chat, whose visitor waits since then?
create function app._agent_chat_free(p_chat text, p_since timestamptz) returns boolean
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select p_since < now() - app._agent_chat_wait(q.opened or exists (select 1 from pb.staff s where s.id = q.staff_id and s.status = 'active' and not app._agent_is(s.id)))
      and not (q.opened and q.opened_at > now() - interval '2 minutes')
    from (select c.staff_id, c.opened_at, coalesce(c.opened_at >= coalesce(c.last_out_at, c.created_at), false) as opened from pb.chat c where c.id::text = p_chat) q $$;
revoke all on function app._agent_chat_wait(boolean), app._agent_chat_free(text, timestamptz) from public, anon, authenticated, service_role;

-- A person opens a chat: only the first time after our last answer counts, so a page left open holds nothing back.
select pg_temp.patch_fn('app._chat_thread_open(uuid,jsonb)', 'begin perform app._alert_opened_all', 'begin
  if not app._agent_is(p_staff) then
    update pb.chat set opened_at = now() where id = (p ->> ''id'')::uuid and (opened_at is null or opened_at < coalesce(last_out_at, created_at));
  end if;
  perform app._alert_opened_all');
select pg_temp.patch_fn('app._agent_waits(text)', 'select ''chat:'' || c.id, c.id::text, ''a visitor'', min(m.at),',
  'select ''chat:'' || c.id, c.id::text, ''a visitor'', greatest(min(m.at), (select max(h.at) from pb.chat_message h where h.chat_id = c.id and h.sender = ''system'')),');
select pg_temp.patch_fn('app._agent_work(text)', 'where w.since < now() - interval ''10 minutes'' and', 'where case when k.pre = ''chat'' then app._agent_chat_free(w.id, w.since) else w.since < now() - interval ''10 minutes'' end and');
select pg_temp.patch_fn('app._agent_sweep(timestamptz)', 'interval ''5 minutes''', 'interval ''50 seconds''');
select pg_temp.patch_fn('app._agent_may(text,text,jsonb)', '    if p_name = ''inbox_set_status'' and not exists', '    if v_pre = ''chat'' and e.source = ''inbox'' and not app._agent_chat_free(v_id, v_wait.since) then raise exception ''A colleague has this chat now. Leave it to them and finish as done.'' using errcode = ''P0001''; end if;
    if p_name = ''inbox_set_status'' and not exists');
select pg_temp.patch_fn('app._agent_figure_error(uuid,text)', 'An agent gives nothing away: no waived fee, no half price, no discount. Hand back.',
  'An agent gives nothing away: no waived fee, no half price, no discount, and never the words costs nothing. Leave that sentence out and answer the rest. Hand back when it is all they ask.');
select pg_temp.patch_fn('app.fx_state()', 'm.events || '' entries wait''', 'case when m.events = 1 then ''1 entry waits'' else m.events || '' entries wait'' end');

update app.schema_marker set version = 102, applied_at = now();
