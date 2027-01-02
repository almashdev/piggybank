-- 0159_social_order (REQ-149): files chosen together for a carousel stand in the order they were tapped, whichever arrives first.
-- See docs/changes/2027-01-02-0159_social_order.md. Test: db/tests/77_books.sql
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

alter table pb.social_media add column pick uuid, add column place smallint not null default 0 check (place between 0 and 99), add column picked_at timestamptz;
-- locks-ok: one row for each extra file of a carousel, at most nine a post
update pb.social_media set picked_at = created_at;
alter table pb.social_media alter column picked_at set default now(), alter column picked_at set not null;
comment on column pb.social_media.pick is 'The files of one choosing: they share picked_at (when the first of them arrived) and stand by place';

-- the other files of a post, in the order they are posted
create function app._social_more(p_post uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'key', m.key, 'type', m.type, 'bytes', m.bytes) order by m.picked_at, m.pick, m.place, m.created_at, m.id), '[]') from pb.social_media m where m.post_id = p_post $$;
revoke all on function app._social_more(uuid) from public, anon, authenticated;
select pg_temp.patch_fn('app._social_media_add(uuid, jsonb)'::regprocedure, $o$insert into pb.social_media (post_id, key, type, bytes, secs, sha256) values (po.id, p ->> 'key', p ->> 'type', (p ->> 'bytes')::bigint, nullif(p ->> 'secs', '')::numeric, p ->> 'sha256');$o$,
  $n$insert into pb.social_media (post_id, key, type, bytes, secs, sha256, pick, place, picked_at) values (po.id, p ->> 'key', p ->> 'type', (p ->> 'bytes')::bigint, nullif(p ->> 'secs', '')::numeric, p ->> 'sha256', nullif(p ->> 'pick', '')::uuid, coalesce((p ->> 'place')::smallint, 0),
    coalesce((select min(m.picked_at) from pb.social_media m where m.post_id = po.id and m.pick = nullif(p ->> 'pick', '')::uuid), now()));$n$);
select pg_temp.patch_fn('app._adm_social_queue(uuid, jsonb)'::regprocedure, $o$(select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'type', m.type, 'bytes', m.bytes) order by m.created_at, m.id), '[]') from pb.social_media m where m.post_id = sp.id)$o$,
  $n$(select coalesce(jsonb_agg(x - 'key' order by o), '[]') from jsonb_array_elements(app._social_more(sp.id)) with ordinality e(x, o))$n$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $o$(select coalesce(jsonb_agg(jsonb_build_object('key', m.key, 'type', m.type) order by m.created_at, m.id), '[]') from pb.social_media m where m.post_id = p.id)$o$,
  $n$(select coalesce(jsonb_agg(x - 'id' - 'bytes' order by o), '[]') from jsonb_array_elements(app._social_more(p.id)) with ordinality e(x, o))$n$);
-- what an approval covers: the files in the order they are posted
select pg_temp.patch_fn('app._social_extra(uuid)'::regprocedure, $o$order by created_at, id)$o$, $n$order by picked_at, pick, place, created_at, id)$n$);

update app.schema_marker set version = 159, applied_at = now();
