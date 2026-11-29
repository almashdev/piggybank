select test.suite('security');
select test.eq('every security definer function sets search_path', (
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), 0::bigint);
select test.eq('PUBLIC can execute nothing in app', (
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and has_function_privilege('public', p.oid, 'execute')), 0::bigint);
-- The list of functions the server may call. Adding one is a visible decision: change this list in the same commit.
select test.eq('server-callable functions', (
  select string_agg(distinct p.proname, ' ' order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and has_function_privilege('service_role', p.oid, 'execute')),
  'account_options api_read audit_chain_ok biz_decline biz_home biz_invoices biz_licence biz_licence_fake_pay biz_offer_save biz_quote bootstrap_owner campaign_batch careers_feed cg_cancel cg_my cg_promo_apply cg_request ch_delete_request ch_email_change_finish ch_email_change_start ch_invoice ch_login_finish ch_login_start ch_password_remove ch_password_set ch_push_state ch_push_subscribe ch_push_unsubscribe ch_pw_finish ch_pw_start ch_review_save ch_session ch_sign_out ch_snapshot_get ch_snapshot_put ch_support ch_support_send ch_terms_accept ch_tg_link_start ch_tg_login_finish ch_tg_login_start ch_tg_unlink chat_ai_reply chat_read chat_send concierge_offers concierge_state db_schema door email_brand email_done email_due email_may_send email_queue email_suppress fake_chain_find fake_pay game_play game_state health_probe indexnow_done indexnow_due issuer_state job_apply job_chat_auto_close job_leads_unassigned job_licence_invoices job_purge job_record job_usage lead_capture own_facts pay_match pay_routes pay_seen pay_watch public_settings push_done push_due push_pull rate_check recovery_use redirect_for ref_attach ref_click ref_portal reminders_due review_asks_due reviews_public search_log search_state seo_hub seo_page seo_sitemap session_get signin_finish signin_start signout staff_emails sync_get sync_set tg_account_code tg_account_start tg_inbound tg_outbox_done tg_outbox_due tg_start_new totp_enrol_secret totp_fail totp_material totp_pass track usage_allow');
select test.eq('every door entry names an internal function that exists', (
  select count(*) from app.door_entry e where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname = e.fn and pg_get_function_identity_arguments(p.oid) = 'p_staff uuid, p jsonb')), 0::bigint);
select test.eq('door entries', (select count(*) from app.door_entry), 85::bigint);
select test.eq('audited tables carry the trigger', (select count(*) from app.audit_tables t where not exists (
  select 1 from pg_trigger g join pg_class c on c.oid = g.tgrelid where c.relname = t.table_name and g.tgname = 'audit_row')), 0::bigint);
select test.throws('the audit log cannot be changed', $$update pb.audit_log set action = 'x'$$, 'append only');
select test.ok('the audit chain verifies', app.audit_chain_ok());
select test.eq('schema marker equals the newest migration', (select version from app.schema_marker), (select max(number) from app.schema_migrations));
select test.eq('every app function ends its search_path with pg_temp', (
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.prokind = 'f' and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%pg_temp')), 0::bigint);
-- a SECURITY DEFINER function in public or app that replaces or adds one must keep pg_temp last; the failing names are listed
select test.eq('every security definer function in public and app has a search_path that ends with pg_temp (names any other)', (
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prosecdef and n.nspname in ('public', 'app') and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c ~ '^search_path=.*, pg_temp$')), null::text);
-- a to-do raised twice with one dedupe key is one open to-do and no error (the second call gives way)
select app._todo('Check the wallet', null, 'test', 'hotfix:dedupe');
select app._todo('Check the wallet', null, 'test', 'hotfix:dedupe');
select test.eq('a to-do raised twice by one key stays one open row', (select count(*) from pb.todo where dedupe = 'hotfix:dedupe' and done_at is null), 1::bigint);
select test.throws('the audit log refuses TRUNCATE', $$truncate pb.audit_log$$, 'append only');
select test.eq('browser roles can execute nothing in app', (
  select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))), 0::bigint);
