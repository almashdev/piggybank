-- 0013 email routed by category (kit 0.1.2, decision 0002).
-- ported from the kit's upgrade-email-routing.sql.tmpl, adapted to this database's layout (the outbox is
-- pb.notification_outbox, written only through app.email_queue; the template's `template` column is this table's
-- `code`). What it does: the outbox takes the kit's categories (booking, payment, account, owner, order beside
-- transactional, staff and marketing), refuses a marketing row marked as sent by SES or one without an unsubscribe
-- link, suppresses queued mail to an address that may not get it (a trigger, as well as the check in email_queue),
-- and an unsubscribe, bounce or complaint now also stops mail that is already queued.

-- from the kit's patch-fn.sql.tmpl: stops the migration when the text to change is not found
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

alter table pb.notification_outbox add column unsubscribe_url text check (unsubscribe_url ~ '^https?://');
-- marketing still queued without an unsubscribe link column could never be sent under the new rule
update pb.notification_outbox set status = 'failed', last_error = 'marketing mail needs an unsubscribe link' where category = 'marketing' and status = 'queued';
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'pb.notification_outbox'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%category%transactional%' loop
    execute format('alter table pb.notification_outbox drop constraint %I', c.conname);
  end loop;
end $$;
alter table pb.notification_outbox add constraint notification_outbox_category_check check (category in ('transactional', 'booking', 'payment', 'account', 'staff', 'owner', 'order', 'marketing'));
-- not valid: rows from before this rule stay in the history; no new row may break it
alter table pb.notification_outbox add constraint notification_outbox_provider_check check (provider is null or provider in ('ses', 'resend')) not valid;
alter table pb.notification_outbox add constraint notification_outbox_marketing_not_ses check (not (category = 'marketing' and provider = 'ses')) not valid;
alter table pb.notification_outbox add constraint notification_outbox_marketing_unsubscribe check (category <> 'marketing' or unsubscribe_url is not null) not valid;

create function app.email_may_send(p_address text, p_category text) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select not exists (select 1 from pb.email_suppression s where s.address = lower(btrim(p_address))::citext and (s.reason in ('bounce', 'complaint') or p_category = 'marketing'));
$$;
create function app._outbox_guard() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.status = 'queued' and not app.email_may_send(new.to_address::text, new.category) then new.status := 'suppressed'; end if;
  return new;
end $$;
create trigger notification_outbox_guard before insert or update of status, to_address, category on pb.notification_outbox for each row execute function app._outbox_guard();

select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $a$category, status, dedupe, send_after)$a$, $a$category, status, dedupe, unsubscribe_url, send_after)$a$);
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, $a$v_cat, v_status, p ->> 'dedupe',$a$, $a$v_cat, v_status, p ->> 'dedupe', nullif(p ->> 'unsubscribe_url', ''),$a$);
-- an unsubscribe stops marketing that is already queued; a bounce or a complaint stops everything queued
select pg_temp.patch_fn('app.email_suppress(text, text)'::regprocedure,
  $a$  return true;$a$,
  $a$  update pb.notification_outbox set status = 'suppressed' where status = 'queued' and to_address = lower(p_address)::citext and (category = 'marketing' or p_reason <> 'unsubscribe');
  return true;$a$);
update pb.notification_outbox o set status = 'suppressed' where o.status = 'queued' and not app.email_may_send(o.to_address::text, o.category);

select app._lock_tables();
select app.attach_audit();
select app._grant_server();
update app.schema_marker set version = 13, applied_at = now();
