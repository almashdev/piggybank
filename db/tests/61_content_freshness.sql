select test.suite('content freshness');
update pb.gsc_link set status = 'connected', last_sync_day = null, last_attempt_at = null;
select app.gsc_sync_finish(jsonb_build_object('ok', true, 'window_start', '2026-11-01', 'window_end', '2026-11-28', 'totals', '{}'::jsonb,
  'candidates', jsonb_build_array(jsonb_build_object('path', '/fees-old', 'reason', 'stale', 'clicks', 9, 'impressions', 30))));
select test.eq('a stale page is queued with its reason', (select reason from pb.gsc_rewrite_queue where path = '/fees-old'), 'stale');
select test.throws('an unknown reason is still refused by the table', $$insert into pb.gsc_rewrite_queue (ref, path, reason, queued_day) values ('/x', '/x', 'other', current_date)$$, 'gsc_rewrite_queue_reason_check');
