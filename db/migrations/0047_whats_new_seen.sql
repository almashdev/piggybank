-- 0047 REQ-068 parity: "What's new" pop-up for staff, once per person and release. The database keeps only who has seen which
-- release; the words are in code (src/features/whats-new/notes.ts). The kit 0.4.3 whatsnew module draws the pop-up.
create table pb.staff_release_seen (
  staff_id uuid not null references pb.staff (id) on delete cascade,
  release  text not null check (release ~ '^[a-z0-9][a-z0-9_-]{0,31}$'),
  seen_at  timestamptz not null default now(),
  primary key (staff_id, release)
);
alter table pb.staff_release_seen enable row level security;

create function app._release_seen(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('seen', coalesce((select jsonb_agg(release order by release) from pb.staff_release_seen where staff_id = p_staff), '[]'::jsonb));
$$;
create function app._release_seen_mark(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if coalesce(p ->> 'release', '') !~ '^[a-z0-9][a-z0-9_-]{0,31}$' then raise exception 'That release name is not valid.'; end if;
  insert into pb.staff_release_seen (staff_id, release) values (p_staff, p ->> 'release') on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;
insert into app.door_entry (call, name, fn) values ('staff_read', 'release_seen', '_release_seen'), ('staff_do', 'release_seen_mark', '_release_seen_mark');
update app.schema_marker set version = 47, applied_at = now();
