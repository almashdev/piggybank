-- 0061: content freshness, queue side (almash REQ-110 = CarmaCars REQ-1229, kit 0.44.2). A written page that still gets
-- clicks (3 or more in 28 days) and has not changed for 180 days joins the Search Console rewrite queue with reason
-- 'stale'. PiggyBank has no table of written pages with a change date (pages are generated from the grid, guides are
-- seeded content), so gsc_sync_begin sends no content_dates and the kit finds no stale page yet; the queue accepts the
-- reason so the first dated page table only needs the kit trigger (sql/freshness.sql.tmpl) and the content_dates list.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

alter table pb.gsc_rewrite_queue drop constraint if exists gsc_rewrite_queue_reason_check;
alter table pb.gsc_rewrite_queue add constraint gsc_rewrite_queue_reason_check check (reason in ('position', 'low_ctr', 'stale'));

select pg_temp.patch_fn('app.gsc_sync_finish(jsonb)'::regprocedure, $o$(x ->> 'reason') in ('position', 'low_ctr')$o$, $n$(x ->> 'reason') in ('position', 'low_ctr', 'stale')$n$);

update app.schema_marker set version = 61, applied_at = now();
