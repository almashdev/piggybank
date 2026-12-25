-- 0096: a number goes away once the thing is opened. One of the team opens a conversation (Telegram, website chat, support) and its
-- alerts are seen for everybody until the person writes again; the inbox and the to-do keep it until somebody answers. Any other alert is
-- seen for the person who opened it, or the page it points at, on every device of theirs.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- 1. one person's own alerts: the ones they opened (ids), or those that point at the page they are on (path). A record named in the
-- alert's address must be open too; a tab of the same page need not be. The Alerts page itself reads nothing.
create function app._alert_points_at(p_url text, p_path text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  with v as (select split_part(replace(replace(coalesce(p_path, ''), '%3A', ':'), '%3a', ':'), '#', 1) as path),
  w as (select rtrim(split_part(path, '?', 1), '/') as base, '&' || split_part(path, '?', 2) || '&' as query from v)
  select w.base ~ '^/(staff|admin)(/|$)' and w.base !~ '^/staff/alerts(/|$)'
     and rtrim(split_part(split_part(p_url, '#', 1), '?', 1), '/') = w.base
     and not exists (select 1 from regexp_split_to_table(split_part(split_part(p_url, '#', 1), '?', 2), '&') kv
           where kv <> '' and split_part(kv, '=', 1) not in ('tab', 'view', 'status') and position('&' || kv || '&' in w.query) = 0)
  from w $$;
create function app._alert_opened(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n integer;
begin
  insert into pb.alert_seen (alert_id, staff_id) select a.id, p_staff from pb.alert a
   where (a.id::text in (select jsonb_array_elements_text(case when jsonb_typeof(p -> 'ids') = 'array' then p -> 'ids' else '[]'::jsonb end)) or app._alert_points_at(a.url, left(p ->> 'path', 400)))
     and (not a.admin_only or current_setting('app.staff_role', true) in ('admin', 'super_admin'))
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then perform app._bump('alerts'); end if;
  return to_jsonb(n);
end $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'alert_opened', '_alert_opened');

-- 2. a conversation anybody opens: its alerts are seen for the whole team. An agent that reads one for its work opens nothing.
create function app._alert_opened_all(p_staff uuid, p_url text) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app._agent_is(p_staff) then return; end if;
  insert into pb.alert_seen (alert_id, staff_id) select a.id, s.id from pb.alert a cross join pb.staff s
   where a.url = p_url and a.code in ('tg_message', 'chat_message', 'support_message', 'support_waiting') on conflict do nothing;
  if found then perform app._bump('alerts'); end if;
end $$;
create function app._inbox_thread_open(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin perform app._alert_opened_all(p_staff, '/staff/inbox/' || (p ->> 'chat_id')); return app._inbox_thread(p_staff, p); end $$;
create function app._chat_thread_open(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin perform app._alert_opened_all(p_staff, '/staff/chat/' || (p ->> 'id')); return app._chat_thread(p_staff, p); end $$;
create function app._cardholder_open(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin perform app._alert_opened_all(p_staff, '/staff/cardholders/' || (p ->> 'id')); return app._cardholder_get(p_staff, p); end $$;
update app.door_entry set fn = case name when 'inbox_thread' then '_inbox_thread_open' when 'chat' then '_chat_thread_open' else '_cardholder_open' end
 where call = 'staff_read' and (name, fn) in (('inbox_thread', '_inbox_thread'), ('chat', '_chat_thread'), ('cardholder', '_cardholder_get'));

-- 3. one alert a conversation an hour: a person who writes again inside the hour makes it count again, without a second push
select pg_temp.patch_fn('app._alert(text, text, text, text, text, text, boolean)'::regprocedure, $o$  if not found then return false; end if;$o$,
  $n$  if not found then
    if p_code in ('tg_message', 'chat_message', 'support_message') then
      delete from pb.alert_seen s using pb.alert a where a.id = s.alert_id and a.dedupe = p_dedupe;
      if found then perform app._bump('alerts'); end if;
    end if;
    return false;
  end if;$n$);

-- 4. the Alerts page, the bell and Today say the same number: every alert not seen is in the list, however old
select pg_temp.patch_fn('app._alerts(uuid, jsonb)'::regprocedure, $o$order by a.created_at desc limit 100)$o$,
  $n$order by exists (select 1 from pb.alert_seen s where s.alert_id = a.id and s.staff_id = p_staff), a.created_at desc
     limit greatest(100, (select count(*) from pb.alert b where not exists (select 1 from pb.alert_seen s where s.alert_id = b.id and s.staff_id = p_staff))))$n$);

-- 5. alerts of conversations nobody waits in no longer count
insert into pb.alert_seen (alert_id, staff_id) select a.id, s.id from pb.alert a cross join pb.staff s
 where a.code in ('tg_message', 'chat_message', 'support_message', 'support_waiting')
   and not exists (select 1 from pb.todo t where t.url = a.url and t.done_at is null) on conflict do nothing;

update app.schema_marker set version = 96, applied_at = now();
