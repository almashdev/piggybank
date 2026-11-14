-- Put at the top of any migration that changes a function in place. Migrations are history (spec section 4): an applied
-- migration is never edited, so a change to a function is a new migration that wraps or patches it. patch_fn stops the
-- migration when the old text is not found, so a change another migration made to the same function is noticed instead
-- of overwritten.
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

-- A new function that must be callable by the same roles as the one it replaces.
create function pg_temp.copy_grants(p_new regprocedure, p_old regprocedure) returns void
language plpgsql as $$
declare g text;
begin
  execute format('revoke all on function %s from public, anon, authenticated', p_new);
  foreach g in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(g, p_old, 'execute') then execute format('grant execute on function %s to %I', p_new, g); end if;
  end loop;
end $$;

-- 0015: the reference platform's release 43 and 44 rule for automatic answers (r43 call helper and 2814): an automatic
-- answer waits while a person is talking with the customer. When a staff member replied to the same person in the last
-- 30 minutes (a setting), on any channel this site has (the Telegram inbox, the web chat), matched by the person's lead
-- and by their visit: the Telegram out-of-hours reply is not sent, and the web chat's AI hands the chat to a person
-- instead of answering. A staff reply in the web chat already hands that chat to the person (0012).
-- New for PiggyBank: Telegram is this site's own channel (no reference equivalent); the rule is the reference's.

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('auto_reply_wait_minutes', '30', 'Minutes the automatic answers wait after a person replied to the same customer', 'support', 'number', false)
on conflict (key) do nothing;

-- A person replied to this customer (by lead or by visit) within the wait: true.
create function app._person_replied(p_lead uuid, p_visitor text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with w as (select now() - make_interval(mins => greatest(app._setting_num('auto_reply_wait_minutes', 30)::int, 0)) as since)
  select exists (select 1 from pb.tg_message m join pb.tg_chat t on t.chat_id = m.chat_id, w
                  where m.direction = 'out' and not m.auto and m.staff_id is not null and m.at > w.since
                    and ((p_lead is not null and t.lead_id = p_lead) or (p_visitor is not null and t.visitor = p_visitor)))
      or exists (select 1 from pb.chat_message m join pb.chat c on c.id = m.chat_id, w
                  where m.sender = 'staff' and m.at > w.since
                    and ((p_visitor is not null and c.visitor = p_visitor)
                         or (p_lead is not null and c.visitor is not null and c.visitor = (select l.visitor from pb.lead l where l.id = p_lead))));
$$;

select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure,
  $o$       and app._setting_text('support_auto_reply') is not null then$o$,
  $n$       and app._setting_text('support_auto_reply') is not null and not app._person_replied(v_lead, c.visitor) then$n$);
select pg_temp.patch_fn('app.chat_send(text,text,text,text,text)'::regprocedure,
  $o$  v_ai := c.ai and app._setting_on('chat_ai_on') and app._usage_allow('ai');$o$,
  $n$  v_ai := c.ai and app._setting_on('chat_ai_on') and not app._person_replied((select l.id from pb.lead l where c.visitor is not null and l.visitor = c.visitor order by l.created_at desc limit 1), c.visitor)
    and app._usage_allow('ai');$n$);

revoke all on function app._person_replied(uuid, text) from public;
select app._grant_server();
update app.schema_marker set version = 15, applied_at = now();
