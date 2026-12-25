-- 0080: deleting an account for real (REQ-083). A cardholder asks (or an administrator closes the account), a holding
-- period runs, the person can stop it, then the cards end and every personal detail is erased. What stays is money:
-- ledger entries, points, card payments, top-ups and invoices, tied to a row that holds no name, email, Telegram link
-- or address. The audit log stops recording personal values at the source, because it can never be edited afterwards.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('account_delete_hold_days', '30', 'Days between a request to delete an account and the day it is erased (the person can stop it until then)', 'card', 'number', false)
on conflict (key) do nothing;

alter table pb.cardholder add column delete_due_at timestamptz, add column erased_at timestamptz;
alter table pb.cardholder drop constraint cardholder_has_login;
alter table pb.cardholder add constraint cardholder_has_login check (email is not null or telegram_user_id is not null or status = 'closed' or recovered_at is not null or erased_at is not null);
alter table pb.cardholder add constraint cardholder_erased_is_empty check (erased_at is null or (status = 'closed' and email is null and telegram_user_id is null and telegram_username is null and issuer_ref is null
  and password_hash is null and pin_hash is null and referral_code is null and referred_by is null and leaderboard_name is null and signup_post is null));
create index cardholder_delete_due on pb.cardholder (delete_due_at) where delete_due_at is not null and erased_at is null;
-- every open account has an invite code; an erased one has none
alter table pb.cardholder alter column referral_code drop not null;
alter table pb.cardholder add constraint cardholder_has_code check (referral_code is not null or erased_at is not null);
alter table pb.invoice alter column buyer_email drop not null;
update pb.cardholder set delete_due_at = now() + make_interval(days => 30) where deletion_requested_at is not null and erased_at is null;

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('account_deletion_asked', true, 'account', 'Your account will be deleted on {date}', 'You can stop it until then. Not you? Stop it now and message support.', '/account/delete', '🗑 Your PiggyBank account will be deleted on {date}. You can stop it until then in Account, Delete account. Not you? Stop it now and tap /support.', true, true, true),
  ('account_deletion_cancelled', true, 'account', 'Your account stays open', 'The deletion is stopped. Nothing was erased.', '/account', '✅ The deletion is stopped. Your PiggyBank account stays open and nothing was erased.', true, true, true)
on conflict (code) do nothing;

-- ---------------------------------------------------------------- the audit log never holds personal values
-- It says that a personal field changed, never from what to what.
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$  v_secret text[] := array['password_hash', 'totp_secret_enc', 'code_hash', 'totp_last_step'];$o$,
$n$  v_personal text[] := case tg_table_name when 'cardholder' then array['email', 'telegram_user_id', 'telegram_username', 'leaderboard_name', 'issuer_ref', 'signup_post', 'first_utm']
    when 'card' then array['nickname', 'last4', 'blocked_merchants'] when 'card_shipment' then array['address_enc', 'tracking'] when 'dispute' then array['details'] when 'dispute_evidence' then array['storage_key', 'label'] when 'leaderboard_prize' then array['name', 'flag'] when 'sub_allow' then array['merchant_id', 'merchant_name'] when 'card_pass' then array['merchant_id', 'merchant_name']
    when 'card_case' then array['decision', 'needs', 'restricted'] when 'review' then array['body'] else '{}'::text[] end;
  v_secret text[] := array['password_hash', 'pin_hash', 'totp_secret_enc', 'code_hash', 'totp_last_step'] || v_personal;$n$);
select pg_temp.patch_fn('app._audit_row()'::regprocedure, $o$jsonb_build_object('before', v_old, 'after', v_new)$o$,
  $n$jsonb_build_object('before', v_old, 'after', v_new, 'personal_changed', case when tg_op = 'UPDATE' then
                             (select jsonb_agg(k order by k) from unnest(v_personal) k where to_jsonb(old) -> k is distinct from to_jsonb(new) -> k) end)$n$);

-- ---------------------------------------------------------------- what is in the way of deleting now
-- Money and open matters come first: nothing is erased while a person still has a balance, a case or a dispute.
create function app._delete_blockers(p_holder uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(t order by n), '[]') from (
    select 1 n, 'Your balance is ' || app._usd(app._bal(p_holder)) || '. Spend it, or ask support to send it back.' t where app._bal(p_holder) > 0
    union all select 1, 'Your balance is below zero by ' || app._usd(-app._bal(p_holder)) || '. Top up to clear it.' where app._bal(p_holder) < 0
    union all select 2, 'A card payment is still pending.' where exists (select 1 from pb.card_tx where cardholder_id = p_holder and status = 'pending')
    union all select 3, 'A top-up is still on its way.' where exists (select 1 from pb.fund_deposit where cardholder_id = p_holder and status in ('detected', 'confirming', 'held', 'needs_ok', 'refund_requested'))
    union all select 4, 'A dispute is still open.' where exists (select 1 from pb.dispute where cardholder_id = p_holder and status in ('submitted', 'sent', 'merchant_response'))
    union all select 5, 'A case is still open.' where exists (select 1 from pb.card_case where cardholder_id = p_holder and (status <> 'closed' and decided_at is null or return_status = 'pending' or legal_hold))
    union all select 6, 'A points order is still on its way.' where exists (select 1 from pb.redemption where cardholder_id = p_holder and status = 'requested')
    union all select 7, 'A concierge payment is on its way.' where exists (select 1 from pb.concierge_request q join pb.payment y on y.request_id = q.id where q.cardholder_id = p_holder and q.status = 'quoted')
    -- only pay from before the day: friends keep spending, and that must not hold a deletion open for ever
    union all select 8, app._usd(sum(e.cents)::bigint) || ' of referral pay is not paid yet. It reaches your balance first.' from pb.referral_earning e join pb.cardholder c on c.id = e.referrer_id
      where e.referrer_id = p_holder and e.status in ('pending', 'held') and e.created_at < coalesce(c.delete_due_at, now()) having sum(e.cents) > 0) x
$$;

-- ---------------------------------------------------------------- ask, see, stop
create function app._delete_start(p_holder uuid) returns timestamptz language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v timestamptz;
begin
  update pb.cardholder set deletion_requested_at = coalesce(deletion_requested_at, now()), delete_due_at = coalesce(delete_due_at, now() + make_interval(days => greatest(app._setting_num('account_delete_hold_days', 30), 1)::int))
    where id = p_holder and erased_at is null returning delete_due_at into v;
  return v;
end $$;
select pg_temp.patch_fn('app.ch_delete_request(uuid)'::regprocedure, 'declare c pb.cardholder := app._ch_need(p_sid);', 'declare c pb.cardholder := app._ch_need(p_sid); v timestamptz;');
select pg_temp.patch_fn('app.ch_delete_request(uuid)'::regprocedure, '  update pb.cardholder set deletion_requested_at = coalesce(deletion_requested_at, now()) where id = c.id;',
$n$  v := app._delete_start(c.id);
  if c.deletion_requested_at is null then
    perform app._cev(c.id, 'account_deletion_asked', jsonb_build_object('date', to_char(v at time zone 'America/Toronto', 'FMMonth FMDD, YYYY')), 'delask:' || c.id || ':' || extract(epoch from now())::bigint);
  end if;$n$);
create function app.ch_delete_state(p_sid uuid) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return jsonb_build_object('asked_at', c.deletion_requested_at, 'due_at', c.delete_due_at, 'days', app._setting_num('account_delete_hold_days', 30), 'blockers', app._delete_blockers(c.id), 'points', app._pts_available(c.id));
end $$;
create function app._delete_stop(p_holder uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder set deletion_requested_at = null, delete_due_at = null, status = 'active' where id = p_holder and erased_at is null and delete_due_at is not null;
  if not found then return false; end if;
  perform app._todo_close('delete:' || p_holder), app._todo_close('delblock:' || p_holder);
  perform app._cev(p_holder, 'account_deletion_cancelled', '{}', 'delstop:' || p_holder || ':' || extract(epoch from now())::bigint);
  return true;
end $$;
create function app.ch_delete_cancel(p_sid uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return app._delete_stop(c.id);
end $$;
select pg_temp.patch_fn('app.ch_session(uuid)'::regprocedure, $o$'deletion_requested', c.deletion_requested_at is not null,$o$, $n$'deletion_requested', c.deletion_requested_at is not null, 'delete_due_at', c.delete_due_at,$n$);

-- ---------------------------------------------------------------- closing: the cards end, the sessions end
create function app._account_close(p_holder uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder set status = 'closed' where id = p_holder and status = 'active';
  update pb.cardholder_session set revoked_at = now() where cardholder_id = p_holder and revoked_at is null;
  delete from pb.card_snapshot where cardholder_id = p_holder;
  perform app._cards_end(p_holder);
  update pb.concierge_request set status = 'cancelled' where cardholder_id = p_holder and status in ('requested', 'quoted');
end $$;
-- An Admin who closes an account starts the same holding period; opening it again stops the deletion, until it is erased.
select pg_temp.patch_fn('app._cardholder_close(uuid, jsonb)'::regprocedure, $o$  update pb.concierge_request set status = 'cancelled' where cardholder_id = c.id and status in ('requested', 'quoted');
  update pb.cardholder set status = 'closed' where id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null;
  delete from pb.card_snapshot where cardholder_id = c.id;$o$, $n$  perform app._account_close(c.id);
  perform app._delete_start(c.id);$n$);
select pg_temp.patch_fn('app._cardholder_close(uuid, jsonb)'::regprocedure, $o$'Closed. Cards ended at the issuer: ' || n || '.'$o$,
  $n$'Closed. Cards ended at the issuer: ' || n || '. The personal details are erased in ' || greatest(app._setting_num('account_delete_hold_days', 30), 1)::int || ' days.'$n$);
select pg_temp.patch_fn('app._cardholder_reopen(uuid, jsonb)'::regprocedure, $o$  if c.email is null and c.telegram_user_id is null then$o$, $n$  if c.erased_at is not null then raise exception 'This account was deleted and its details are erased. The person can open a new one.' using errcode = '22023'; end if;
  if c.email is null and c.telegram_user_id is null then$n$);
select pg_temp.patch_fn('app._cardholder_reopen(uuid, jsonb)'::regprocedure, $o$  update pb.cardholder set status = 'active', deletion_requested_at = null where id = c.id;$o$,
  $n$  if not app._delete_stop(c.id) then update pb.cardholder set status = 'active', deletion_requested_at = null where id = c.id; end if;$n$);
create function app._cardholder_keep(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not app._delete_stop((p ->> 'id')::uuid) then raise exception 'No deletion is waiting on that account.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;
select pg_temp.patch_fn('app._cardholder_get(uuid, jsonb)'::regprocedure, $o$'deletion_requested_at', c.deletion_requested_at,$o$,
  $n$'deletion_requested_at', c.deletion_requested_at, 'delete_due_at', c.delete_due_at, 'erased_at', c.erased_at, 'blockers', case when c.delete_due_at is not null and c.erased_at is null then app._delete_blockers(c.id) end,$n$);

select pg_temp.patch_fn('app._cardholders(uuid, jsonb)'::regprocedure, 'c.deletion_requested_at, c.is_test,', 'c.deletion_requested_at, c.erased_at, c.is_test,');

-- ---------------------------------------------------------------- the job
-- Every minute: an account whose day has come closes, or waits with a to-do for a person when money or a case is open.
create function app.deletion_tick() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; b jsonb; n int := 0; w int := 0;
begin
  for c in select * from pb.cardholder where delete_due_at <= now() and erased_at is null order by delete_due_at limit 100 for update skip locked loop
    b := app._delete_blockers(c.id);
    if jsonb_array_length(b) > 0 then
      perform app._todo('Account deletion is waiting: ' || (select string_agg(x, ' ') from jsonb_array_elements_text(b) x), '/staff/cardholders/' || c.id, 'privacy', 'delblock:' || c.id);
      w := w + 1;
    else
      perform app._todo_close('delblock:' || c.id);
      if c.status = 'active' then perform app._account_close(c.id); n := n + 1; end if;
    end if;
  end loop;
  return jsonb_build_object('closed', n, 'waiting', w);
end $$;
-- What the server does next for each closed account: end the cards at the issuer first, then the last email, then the
-- stored files and the erasure.
create function app.deletion_due(p_limit int default 20) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'email', c.email, 'mailed', c.email is null or exists (select 1 from pb.notification_outbox o where o.dedupe = 'deldone:' || c.id),
      'keys', (select coalesce(jsonb_agg(f.k), '[]') from (select e.storage_key k from pb.dispute_evidence e where e.cardholder_id = c.id union all select s.storage_key from pb.support_photo s where s.cardholder_id = c.id
        union all select t.storage_key from pb.tg_file t join pb.tg_message m on m.id = t.message_id where m.chat_id = c.telegram_user_id) f)) order by c.delete_due_at), '[]')
    from (select * from pb.cardholder h where h.delete_due_at <= now() and h.erased_at is null and h.status = 'closed' and jsonb_array_length(app._delete_blockers(h.id)) = 0
        and not exists (select 1 from pb.issuer_cmd m where m.cardholder_id = h.id and m.op = 'terminate' and m.status <> 'done')
        and not exists (select 1 from pb.notification_outbox o where o.dedupe = 'deldone:' || h.id and o.status = 'queued')
      order by h.delete_due_at limit least(greatest(p_limit, 1), 100)) c
$$;

-- Everything personal goes. Money records stay and point at a row that names nobody.
create function app.deletion_erase(p_id uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; t text; v_leads uuid[]; v_vis text[]; v_links text[];
begin
  select * into c from pb.cardholder where id = p_id and status = 'closed' and erased_at is null and delete_due_at <= now() for update;
  if c.id is null then return false; end if;
  if jsonb_array_length(app._delete_blockers(c.id)) > 0 then return false; end if;

  -- the same person outside the account: their lead, their website chat, their messages to the bot, their consent
  select coalesce(array_agg(l.id), '{}'), coalesce(array_agg(l.visitor) filter (where l.visitor is not null), '{}') into v_leads, v_vis
    from pb.lead l where l.email = c.email or l.telegram_user_id = c.telegram_user_id;
  select v_vis || coalesce(array_agg(g.visitor) filter (where g.visitor is not null), '{}') into v_vis from pb.tg_chat g where g.chat_id = c.telegram_user_id;
  select array_agg('%' || x || '%') into v_links from unnest(array[c.id] || v_leads) x;

  -- the staff side: alerts, to-dos, activity, phone notices and emails that point at this person
  delete from pb.alert where url like any (v_links) or dedupe like any (v_links);
  delete from pb.todo where url like any (v_links) or dedupe like any (v_links);
  delete from pb.activity where url like any (v_links);
  delete from pb.push_notice where url like any (v_links);
  delete from pb.native_push_outbox where payload::text like any (v_links);
  delete from pb.staff_mail where vars::text like any (v_links) or dedupe like any (v_links);

  delete from pb.notification_outbox where to_address = c.email::text or to_address = lower(c.email::text) or html like any (v_links);
  delete from pb.comms_mail where to_address = c.email::text;
  delete from pb.status_sub where email = c.email;
  delete from pb.email_suppression where address = c.email;
  delete from pb.consent where subject = c.email::text or subject = c.telegram_user_id::text;
  delete from pb.campaign_send where email = c.email;
  delete from pb.job_application where email = c.email;
  delete from pb.chat where visitor = any (v_vis);
  delete from pb.referral_visitor where visitor = any (v_vis);
  delete from pb.tg_start where visitor = any (v_vis);
  delete from pb.tg_chat where chat_id = c.telegram_user_id;
  delete from pb.bot_nonce where tg_user = c.telegram_user_id;
  delete from pb.cardholder_tg_token where tg_user_id = c.telegram_user_id;
  delete from pb.bot_state where tg_user = c.telegram_user_id;
  delete from pb.tg_app_open where tg_user = c.telegram_user_id;
  delete from pb.tg_group_member where tg_user = c.telegram_user_id;
  delete from pb.lead where id = any (v_leads);
  delete from pb.visitor where id = any (v_vis);

  -- the account itself
  foreach t in array array['bot_nonce', 'broadcast_send', 'business_member', 'card_mail', 'card_pass', 'card_snapshot', 'cardholder_email_change', 'cardholder_login', 'cardholder_session', 'cardholder_tg_token', 'deposit_address',
      'dispute_evidence', 'holder_note', 'holder_notice', 'holder_signal', 'issuer_cmd', 'native_push', 'notify_pref', 'notify_setting', 'passkey', 'pin_reset', 'push_subscription', 'recovery_code', 'review', 'step_up', 'sub_allow', 'support_photo', 'support_message', 'tg_web_login', 'threeds', 'vault_waitlist', 'web_confirm'] loop
    execute format('delete from pb.%I where cardholder_id = $1', t) using c.id;
  end loop;
  delete from pb.card_case_message m using pb.card_case k where k.id = m.case_id and k.cardholder_id = c.id;
  update pb.card_case set decision = null, needs = 'Erased with the account.', restricted = 'Erased with the account.' where cardholder_id = c.id;
  update pb.dispute set details = 'Erased with the account.' where cardholder_id = c.id;
  delete from pb.dispute_event e using pb.dispute d where d.id = e.dispute_id and d.cardholder_id = c.id;
  update pb.card_shipment s set address_enc = null, tracking = null, country = null from pb.card k where k.id = s.card_id and k.cardholder_id = c.id;
  update pb.issuer_event v set payload = '{}' from pb.card k where k.cardholder_id = c.id and v.card_ref = k.issuer_card_id and v.processed_at is not null;
  update pb.card set nickname = 'Card', last4 = null, blocked_merchants = '{}' where cardholder_id = c.id;
  update pb.concierge_request set note = null where cardholder_id = c.id;
  delete from pb.leaderboard_prize where cardholder_id = c.id and status <> 'paid';
  update pb.leaderboard_prize set name = 'Deleted account', flag = null where cardholder_id = c.id;
  update pb.invoice set buyer_email = null where cardholder_id = c.id;
  delete from app.data_check_answer where subject_id = c.id;
  delete from app.data_check_reminder where subject_id = c.id;
  delete from app.guide_me_pref where person_id = c.id;
  delete from app.guide_me_run where person_id = c.id;
  delete from app.bug_report where reporter_id = c.id;
  delete from app.live_topic where topic = 'holder:' || c.id;

  update pb.cardholder set email = null, issuer_ref = null, password_hash = null, password_set_at = null, pw_locked_until = null, telegram_user_id = null, telegram_username = null, pin_hash = null, pin_set_at = null, pin_fails = 0,
      pin_locked_until = null, referral_code = null, referred_by = null, referral_partner_id = null, leaderboard_on = false, leaderboard_name = null, first_utm = '{}', signup_post = null, last_sign_in_at = null, restricted_case = null,
      points_hold_reason = null, low_balance_cents = default, low_balance_sent_at = null, erased_at = now() where id = c.id;
  perform app._audit_write('cardholder_erased', 'cardholder', c.id::text, jsonb_build_object('asked_at', c.deletion_requested_at));
  perform app._bump('support');
  return true;
end $$;

insert into app.door_entry (call, name, fn) values ('admin_do', 'cardholder_keep', '_cardholder_keep');
do $$
declare f record;
begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname in ('_delete_blockers', '_delete_start', '_delete_stop', '_account_close', '_cardholder_keep',
    'ch_delete_state', 'ch_delete_cancel', 'deletion_tick', 'deletion_due', 'deletion_erase') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.sig::text !~ '^app\._' then execute format('grant execute on function %s to service_role', f.sig); end if;
  end loop;
end $$;

update app.schema_marker set version = 80, applied_at = now();
