-- 0053 Phone alerts for the team (REQ-094). A staff phone registers like a cardholder phone (pb.native_push, 0023) with a staff_id.
-- One phone may hold both a cardholder and a staff sign-in. The team notices the portal already shows (every alert except digests,
-- and every to-do the site did not raise as an alert in the same moment) are queued in the phone outbox (0050) and the minute tick
-- sends them. The words are the notice title only, as for cardholders: a fixed body, and any money amount in a title is hidden.
-- Each person's own choice and quiet hours (pb.staff_notify, 0022) apply, and only active staff get alerts; Admin notices
-- (admin_only, or an /admin address) reach Admins only.
alter table pb.native_push alter column cardholder_id drop not null;
alter table pb.native_push add column staff_id uuid references pb.staff on delete cascade;
create index native_push_staff on pb.native_push (staff_id);

-- a cardholder turning alerts off now leaves the phone's team sign-in alone
create or replace function app.ch_native_push_remove(p_sid uuid, p_token text default null) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); n int;
begin
  update pb.native_push set cardholder_id = null, gone_at = case when staff_id is null then now() end
   where cardholder_id = c.id and gone_at is null and (p_token is null or token = p_token);
  get diagnostics n = row_count;
  return n;
end $$;

create function app.staff_native_push_put(p_staff uuid, p_token text, p_platform text, p_device text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not exists (select 1 from pb.staff where id = p_staff and status = 'active') then raise exception 'sign-in needed'; end if;
  insert into pb.native_push (staff_id, token, platform, device) values (p_staff, p_token, p_platform, left(p_device, 80))
  on conflict (token) do update set staff_id = p_staff, last_seen_at = now(), gone_at = null, platform = excluded.platform, device = excluded.device;
  return true;
end $$;
create function app.staff_native_push_remove(p_staff uuid, p_token text default null) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare n int;
begin
  update pb.native_push set staff_id = null, gone_at = case when cardholder_id is null then now() end
   where staff_id = p_staff and gone_at is null and (p_token is null or token = p_token);
  get diagnostics n = row_count;
  return n;
end $$;

-- one team notice to the phones of the people who may see it
create function app._staff_phone(p_title text, p_url text, p_admin boolean, p_tag text) returns void language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  insert into pb.native_push_outbox (device_id, topic, payload)
    select d.id, 'staff', jsonb_build_object('title', left(regexp_replace(p_title, '\$[0-9][0-9.,]*', 'an amount', 'g'), 80), 'body', 'Open PiggyBank to read it.',
                                              'url', coalesce(p_url, '/staff'), 'tag', left(p_tag, 64))
      from pb.native_push d join pb.staff st on st.id = d.staff_id
     where d.gone_at is null and st.status = 'active' and (not p_admin or st.role in ('admin', 'super_admin'))
       and not exists (select 1 from pb.staff_notify sn where sn.staff_id = st.id and (not sn.push_on or app._quiet_now(sn.quiet_from, sn.quiet_to, sn.tz)));
$$;
create function app._staff_phone_notice() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if tg_table_name = 'alert' then
    if new.tier <> 'digest' then perform app._staff_phone(new.title, new.url, new.admin_only or new.url ~ '^/admin', 'alert:' || new.code || ':' || left(new.id::text, 8)); end if;
  -- a manual to-do is the person's own note; these sources raise an alert in the same moment, which already sent the phone alert
  elsif new.source not in ('manual', 'inbox', 'chat', 'lead', 'support') then
    perform app._staff_phone(new.title, coalesce(new.url, '/staff/todos'), coalesce(new.url, '') ~ '^/admin', 'todo:' || left(new.id::text, 8));
  end if;
  return null;
end $$;
create trigger alert_phone after insert on pb.alert for each row execute function app._staff_phone_notice();
create trigger todo_phone after insert on pb.todo for each row execute function app._staff_phone_notice();
revoke all on function app._staff_phone(text, text, boolean, text), app._staff_phone_notice() from public;

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 53, applied_at = now();
