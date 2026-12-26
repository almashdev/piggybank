-- 0128 (REQ-091): a To do shows only to a person who can do it, and every count of open To dos is that person's own count; the morning
-- email says the same number as the portal and names nothing the reader may not open; a card that is paid but not sent keeps an account
-- open; the growth role reads the team's townhall. See docs/changes/2026-12-26-0128_right_person_right_count.md.
-- Test: db/tests/99_zzzzz_right_person.sql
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

-- ------------------------------------------------------------------------------------------------ 1. who can do a To do
-- Bugs are worked on, and accounts closed, by Admins only: support could open neither.
select pg_temp.patch_fn('app._todo_tier()'::regprocedure, $o$'self_healing', 'ledger'$o$, $n$'self_healing', 'bug', 'privacy', 'ledger'$n$);
update pb.todo set admin_only = true where source in ('bug', 'privacy') and not admin_only;

create function app._todo_for(p_staff uuid, t pb.todo) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.staff s where s.id = p_staff and (not t.admin_only or s.role in ('admin', 'super_admin'))
    -- the second of two people decides: never the one who asked
    and not (coalesce(t.dedupe, '') like 'appr:%' and exists (select 1 from pb.card_approval a where 'appr:' || a.id = t.dedupe and a.requested_by = p_staff))
    and not (coalesce(t.dedupe, '') like 'bill:%' and s.role <> 'super_admin' and exists (select 1 from pb.bill b where 'bill:' || b.id = t.dedupe and b.created_by = p_staff))
    -- only the owner sets a receiving address
    and not (coalesce(t.dedupe, '') like 'licroute:%' and s.role <> 'super_admin'))
$$;
revoke execute on function app._todo_for(uuid, pb.todo) from public, anon, authenticated;

-- ------------------------------------------------------------------------------------------------ 2. the same count everywhere
select pg_temp.patch_fn('app._todos(uuid, jsonb)'::regprocedure, $o$and done_at is null and (snoozed_until is null or snoozed_until < now())))$o$, $n$and done_at is null and (snoozed_until is null or snoozed_until < now()) and app._todo_for(p_staff, todo)))$n$);
select pg_temp.patch_fn('app._menu_counts(uuid, jsonb)'::regprocedure, $o$and (current_setting('app.staff_role', true) in ('admin', 'super_admin') or not admin_only))$o$, $n$and app._todo_for(p_staff, todo))$n$);
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$and (not admin_only or current_setting('app.staff_role', true) in ('admin', 'super_admin'))),
    'alerts_unseen'$o$, $n$and app._todo_for(p_staff, todo)),
    'alerts_unseen'$n$);
select pg_temp.patch_fn('app.glance_facts(text)'::regprocedure, $o$and (not admin_only or v_role in ('admin', 'super_admin'))$o$, $n$and app._todo_for(v, todo)$n$);
select pg_temp.patch_fn('app._work_list(uuid, jsonb)'::regprocedure, $o$and (me.admin or not t.admin_only)$o$, $n$and app._todo_for(p_staff, t)$n$);

-- the morning email: the reader's own numbers; concierge requests are for Admins; the growth role answers nobody, so it gets none
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$    if (v_counts ->> 'todos')::int + (v_counts ->> 'leads')::int + (v_counts ->> 'support')::int + (v_counts ->> 'requests')::int > 0 then
      for r in select s.email, ($o$, $n$    if (v_counts ->> 'todos')::int + (v_counts ->> 'leads')::int + (v_counts ->> 'support')::int + (v_counts ->> 'requests')::int > 0 then
      for r in select s.email, s.role in ('admin', 'super_admin') as admin,
                 (select count(*) from pb.todo x where x.done_at is null and (x.snoozed_until is null or x.snoozed_until < now()) and app._todo_for(s.id, x))::int as todos, ($n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$and (s.role in ('admin', 'super_admin') or coalesce(x.url, '') !~ '^/admin') order by$o$, $n$and app._todo_for(s.id, x) order by$n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$where s.status = 'active' and not app._agent_is(s.id) and app._staff_allows(s.role, 'digest'$o$, $n$where s.status = 'active' and s.role <> 'growth' and not app._agent_is(s.id) and app._staff_allows(s.role, 'digest'$n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$        insert into pb.reminder (kind, key) values ('staff_digest', $o$, $n$        continue when r.todos + (v_counts ->> 'leads')::int + (v_counts ->> 'support')::int + case when r.admin then (v_counts ->> 'requests')::int else 0 end = 0;
        insert into pb.reminder (kind, key) values ('staff_digest', $n$);
select pg_temp.patch_fn('app.reminders_due()'::regprocedure, $o$'vars', v_counts || jsonb_build_object('items'$o$, $n$'vars', (case when r.admin then v_counts else v_counts - 'requests' end) || jsonb_build_object('todos', r.todos, 'items'$n$);

-- ------------------------------------------------------------------------------------------------ 3. nothing paid is left open
-- a closed account ended the card but kept the fee, and the team was still told to send it
select pg_temp.patch_fn('app._close_blocks(uuid)'::regprocedure, $o$    case when exists (select 1 from pb.redemption where$o$, $n$    case when exists (select 1 from pb.card_shipment s join pb.card k on k.id = s.card_id where k.cardholder_id = p_id and s.status in ('ordered', 'engraving')) then 'a physical card that is not sent yet: send it, or cancel it so the fee goes back' end,
    case when exists (select 1 from pb.redemption where$n$);
select pg_temp.patch_fn('app._delete_blockers(uuid)'::regprocedure, $o$    union all select 7, $o$, $n$    union all select 6, 'A physical card is not sent yet. Ask support to cancel it and the fee comes back to your balance.' where exists (select 1 from pb.card_shipment s join pb.card k on k.id = s.card_id where k.cardholder_id = p_holder and s.status in ('ordered', 'engraving'))
    union all select 7, $n$);

-- ------------------------------------------------------------------------------------------------ 4. the growth role is part of the whole team
insert into app.role_door (role, call, name) values ('growth', 'staff_read', 'townhalls') on conflict do nothing;
select pg_temp.patch_fn('app._growth_url(text)'::regprocedure, '(growth|social|visitors)', '(growth|social|visitors|townhall)');

-- ------------------------------------------------------------------------------------------------ 5. small ones
-- the refusal names the box as it is written on the page
select pg_temp.patch_fn('app._fx_save(uuid, jsonb)'::regprocedure, 'then tick "I checked this rate"', 'then tick "I checked it"');
-- the To do for a missing address closes when the address is there
select pg_temp.patch_fn('app._pay_address_set(uuid, jsonb)'::regprocedure, $o$updated_at = now(); end if;$o$, $n$updated_at = now();
       perform app._todo_close('licroute:' || upper(trim(p ->> 'token')) || '/' || lower(trim(p ->> 'network'))); end if;$n$);

-- a post says why the reader cannot approve it, in place of a button that is always refused
select pg_temp.patch_fn('app._adm_social_queue(uuid, jsonb)'::regprocedure, $o$      'mine_approved', $o$, $n$      'approve_why', case when exists (select 1 from jsonb_array_elements(v.lint -> 'errors') e where e ->> 'code' <> 'phrase' or not v.override) then 'It can be approved once the notes in red are solved.'
        when exists (select 1 from pb.social_approval a where a.variant_id = v.id and a.decision = 'approve' and a.text_hash = v.text_hash and not a.second)
             and not exists (select 1 from pb.staff me where me.id = p_staff and (me.role = 'super_admin' or me.compliance)) then 'The owner or the compliance person gives the second approval.' end,
      'mine_approved', $n$);

-- ------------------------------------------------------------------------------------------------ 6. every button pressed once by every role
-- the growth desk is for the growth role and Admins, and an Admin approves its posts: support could not open that To do
select pg_temp.patch_fn('app._todo_tier()'::regprocedure, $o$coalesce(new.url, '') ~ '^/admin'$o$, $n$coalesce(new.url, '') ~ '^/(admin|staff/growth)'$n$);
update pb.todo set admin_only = true where url like '/staff/growth%' and not admin_only;
-- a button that is always refused is not shown: next month's calendar is made once, a reminder goes out once a day
select pg_temp.patch_fn('app._adm_social_plan(uuid, jsonb)'::regprocedure, $o$select q.r || jsonb_build_object('rows',$o$, $n$select q.r || jsonb_build_object('next_made', exists (select 1 from app.social_plan_post s where s.month = (date_trunc('month', now() at time zone 'America/Toronto') + interval '1 month')::date), 'rows',$n$);
create function app._may_remind(p_subject text, p_id uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select not exists (select 1 from app.data_check_reminder r where r.subject = p_subject and r.subject_id = p_id and r.sent_at > now() - interval '20 hours')
    and (p_subject <> 'business' or exists (select 1 from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id where m.business_id = p_id and c.status = 'active'))
$$;
revoke execute on function app._may_remind(text, uuid) from public, anon, authenticated;
select pg_temp.patch_fn('app._data_checks(uuid, jsonb)'::regprocedure, $o$'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'cardholder' and r.subject_id = ch.id)$o$,
  $n$'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'cardholder' and r.subject_id = ch.id), 'remind', app._may_remind('cardholder', ch.id)$n$);
select pg_temp.patch_fn('app._data_checks(uuid, jsonb)'::regprocedure, $o$'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'business' and r.subject_id = bz.id)$o$,
  $n$'reminded_at', (select r.sent_at from app.data_check_reminder r where r.subject = 'business' and r.subject_id = bz.id), 'remind', app._may_remind('business', bz.id)$n$);
select pg_temp.patch_fn('app._cardholder_get(uuid, jsonb)'::regprocedure, $o$'data_checks', app.data_issues_of('cardholder', c.id),$o$, $n$'data_checks', app.data_issues_of('cardholder', c.id), 'remind', app._may_remind('cardholder', c.id),$n$);
-- quiet hours that start and end at the same hour were saved and did nothing
select pg_temp.patch_fn('app._staff_notify_set(uuid, jsonb)'::regprocedure, $o$  insert into pb.staff_notify$o$, $n$  if v_f = v_t then raise exception 'The quiet hours start and end at the same time. Choose two different hours, or none.' using errcode = '22023'; end if;
  insert into pb.staff_notify$n$);
select pg_temp.patch_fn('app.ch_notify_set(uuid, jsonb)'::regprocedure, $o$  insert into pb.notify_setting$o$, $n$  if v_f = v_t then raise exception 'The quiet hours start and end at the same time. Choose two different hours, or none.' using errcode = '22023'; end if;
  insert into pb.notify_setting$n$);
select pg_temp.patch_fn('app._adm_staff_alert_set(uuid, jsonb)'::regprocedure, $o$(t is null) or f = t then raise exception 'Choose both quiet hours, or none.' using errcode = '22023'; end if;$o$, $n$(t is null) then raise exception 'Choose both quiet hours, or none.' using errcode = '22023'; end if;
  if f = t then raise exception 'The quiet hours start and end at the same time. Choose two different hours, or none.' using errcode = '22023'; end if;$n$);
-- a wrong entry number was answered with a sentence about amounts and dates
select pg_temp.patch_fn('app.d_ledger_entry(jsonb)'::regprocedure, $o$    select * into j from app.journal where id = (p ->> 'id')::bigint$o$, $n$    if coalesce(btrim(p ->> 'id'), '') !~ '^[0-9]{1,15}$' then raise exception 'Type the number of the entry, such as 128. It is in the first column of Manual entries.' using errcode = 'P0001'; end if;
    select * into j from app.journal where id = btrim(p ->> 'id')::bigint$n$);
-- two sentences: one that did not say what to do, one with the wrong article
select pg_temp.patch_fn('app._campaign_set(uuid,jsonb)'::regprocedure, $o$'That campaign cannot change that way.'$o$, $n$'This campaign was sent, approved or discarded in the meantime. Load the page again to see where it stands.'$n$);
select pg_temp.patch_fn('app._social_render(pb.social_variant)'::regprocedure, $o$' before approving. A ' || p.format || ' post does not go out without its file.'$o$, $n$' before approving. The post does not go out without its file.'$n$);
update app.schema_marker set version = 128, applied_at = now();
