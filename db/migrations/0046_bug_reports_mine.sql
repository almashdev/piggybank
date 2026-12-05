-- Staff see the bug reports they sent and whether each one is fixed (REQ-068 parity). Read-only, the person's own rows.
create function app._bugs_mine(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'at', b.at, 'path', b.path, 'what', b.what, 'status', b.status) order by b.at desc), '[]'::jsonb)
    from pb.bug_report b where b.staff_id = p_staff;
$$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'bugs_mine', '_bugs_mine');
update app.schema_marker set version = 46, applied_at = now();
