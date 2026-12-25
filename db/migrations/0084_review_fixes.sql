-- 0084: the findings of the fresh review of REQ-075 to REQ-084, each fixed at its cause.
--   access  a first PIN and first recovery codes ask for the same proof as every other sign-in setting; a recovery sign-in and "Not me" end
--           passkeys too; a stranger can no longer use up the sign-in links of an address
--   money   one open request per balance return; a deposit that waits keeps its chain hash and its provider id, and old ones never starve new ones
--   mail    a message is claimed first and marked as sent after it is queued, so nothing is lost and nothing leaves twice
--   privacy erasure waits for money held for payments, and takes what the role agents stored about the person
-- Test: db/tests/84_review_fixes.sql, db/tests/80_account_deletion.sql.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---------------------------------------------------------------- access
-- A session alone is no proof: whoever sets the first PIN can change the email address with it one minute later.
select pg_temp.patch_fn('app._op_pin_set(pb.cardholder,jsonb)', $o$if e is not null then return jsonb_build_object('ok', false, 'error', e); end if; end if;$o$,
  $n$if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  else perform app._need_proof(current_setting('app.holder_sid')::uuid, c); end if;$n$);
select pg_temp.patch_fn('app._op_recovery_new(pb.cardholder,jsonb)', $o$elsif app._via() <> 'web' then raise exception 'Recovery codes are shown on the PiggyBank website only.' using errcode = 'PB401'; end if;$o$,
  $n$elsif app._via() <> 'web' then raise exception 'Recovery codes are shown on the PiggyBank website only.' using errcode = 'PB401';
  else perform app._need_proof(current_setting('app.holder_sid')::uuid, c); end if;$n$);
-- Recovery means that somebody else may hold the account: every way in that was set up before ends, not only the open browsers.
select pg_temp.patch_fn('app.ch_recovery_sign_in(text,text,text)', $o$The Telegram account that was connected and every other browser lost access. Money actions wait $o$,
  $n$The Telegram account that was connected and every other browser lost access. The password, the PIN and the passkeys are removed: set a new PIN on the Security page. Money actions wait $n$);
select pg_temp.patch_fn('app.ch_recovery_sign_in(text,text,text)', $o$telegram_user_id = null, recovered_at = now() where id = c.id;$o$,
  $n$telegram_user_id = null, recovered_at = now(), password_hash = null, password_set_at = null, pin_hash = null, pin_set_at = null, pin_fails = 0, pin_locked_until = null where id = c.id;
  delete from pb.passkey where cardholder_id = c.id;
  delete from pb.pin_reset where cardholder_id = c.id;
  delete from pb.cardholder_login where cardholder_id = c.id;$n$);
select pg_temp.patch_fn('app._op_session_not_me(pb.cardholder,jsonb)', $o$  return jsonb_build_object('ok', true, 'say', '⛔ Every browser is signed out. If$o$,
  $n$  delete from pb.passkey where cardholder_id = c.id;
  delete from pb.cardholder_login where cardholder_id = c.id;
  return jsonb_build_object('ok', true, 'say', '⛔ Every browser is signed out and your passkeys are removed. If$n$);
-- The limit for one address across all networks: 10 was used up by four strangers, and then nobody new could sign in with it.
select pg_temp.patch_fn('app.ch_login_start(text,text,text,text,text)', $o$app._rate('chlogin:' || v_email, 10, interval '1 hour')$o$, $n$app._rate('chlogin:' || v_email, 30, interval '1 hour')$n$);

-- ---------------------------------------------------------------- money
drop index pb.card_approval_one_open;
create unique index card_approval_one_open on pb.card_approval (kind, coalesce(payload ->> 'id', payload ->> 'key')) where decided_at is null and kind in ('deposit_release', 'setting', 'concierge_refund', 'case_return');

alter table pb.fund_deposit add column checked_at timestamptz;
-- The confirmed top-ups that still wait, the one looked at longest ago first, with what the screening needs: the hash that is really on the chain.
create or replace function app.fund_waiting() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_again jsonb;
begin
  for r in select d.id, d.cardholder_id, d.screening from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.status = 'confirming' and d.confirmations >= a.confirmations and d.created_at < now() - interval '1 hour' loop
    perform app._money_todo('A confirmed top-up waits for its ' || case when r.screening = 'pending' then 'screening result' else 'rate' end || ' for more than an hour', r.cardholder_id, 'fundwait:' || r.id);
  end loop;
  with pick as (select d.id from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.status = 'confirming' and d.confirmations >= a.confirmations order by d.checked_at nulls first, d.created_at limit 20),
       upd as (update pb.fund_deposit d set checked_at = clock_timestamp() from pick where d.id = pick.id returning d.*)
  select coalesce(jsonb_agg(jsonb_build_object('asset', d.asset_id, 'address', ad.address, 'tx_hash', d.tx_hash, 'chain_hash', d.chain_hash, 'provider_id', d.provider_id, 'amount', trim_scale(d.amount)::text, 'confirmations', d.confirmations,
           'output_index', d.output_index) order by d.created_at), '[]') into v_again
    from upd d join pb.deposit_address ad on ad.cardholder_id = d.cardholder_id and ad.asset_id = d.asset_id;
  return jsonb_build_object('again', v_again,
    'symbols', (select coalesce(jsonb_agg(distinct a.symbol), '[]') from pb.fund_deposit d join pb.funding_asset a on a.id = d.asset_id where d.status = 'needs_ok'));
end $$;

-- ---------------------------------------------------------------- messages: claimed first, done when it left
alter table pb.tg_message add column claimed_at timestamptz;
-- The webhook and the minute tick both send. A row in the hands of one is left alone by the other; a sender that died gives it back after 5 minutes.
create or replace function app.tg_outbox_due(p_limit integer default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with stale as (update pb.tg_message set send_status = 'failed', error = 'dropped: too old to send' where send_status = 'queued' and notice_code is not null and at < now() - interval '6 hours' returning id),
       due as (select id from pb.tg_message where send_status = 'queued' and id not in (select id from stale) and attempts < 5 and (claimed_at is null or claimed_at < now() - interval '5 minutes') order by id limit least(p_limit, 50) for update skip locked),
       upd as (update pb.tg_message m set attempts = attempts + 1, claimed_at = now() from due where m.id = due.id returning m.id, m.chat_id, m.body, m.buttons, m.edit_message_id, m.reply_to_id)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'chat_id', chat_id, 'body', body, 'buttons', buttons, 'edit', edit_message_id, 'reply_to', reply_to_id) order by id), '[]') from upd;
$$;
select pg_temp.patch_fn('app.tg_outbox_done(bigint,boolean,bigint,text)', $o$error = left(p_error, 300)$o$, $n$error = left(p_error, 300), claimed_at = null$n$);

-- The code behind a bot link (a sign-in, a visit) is used once and tells the team nothing: the conversation keeps "/start" only.
select pg_temp.patch_fn('app.tg_inbound(jsonb)', $o$values (v_chat, 'in', v_text, v_update,$o$, $n$values (v_chat, 'in', case when v_text ~ '^/start\s' then '/start' else v_text end, v_update,$n$);
update pb.tg_message set body = '/start' where direction = 'in' and body ~ '^/start\s';

-- The three lists of emails the database asks for (cards, team, notices): the same rule. The outbox has a dedupe key, so a second try sends nothing twice.
alter table pb.comms_mail add column claimed_at timestamptz;
alter table pb.card_mail add column claimed_at timestamptz;
alter table pb.staff_mail add column claimed_at timestamptz;
create or replace function app.comms_mail_due(p_limit integer default 50) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select id from pb.comms_mail where sent_at is null and (claimed_at is null or claimed_at < now() - interval '10 minutes') order by claimed_at nulls first, id limit least(greatest(p_limit, 1), 100) for update skip locked),
       upd as (update pb.comms_mail m set claimed_at = now() from due where m.id = due.id returning m.*)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'code', code, 'to', to_address, 'vars', vars, 'dedupe', dedupe) order by id), '[]') from upd $$;
create or replace function app.card_mail_due(p_limit integer default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select m.id from pb.card_mail m where m.sent_at is null and (m.claimed_at is null or m.claimed_at < now() - interval '10 minutes') order by m.claimed_at nulls first, m.id limit least(greatest(p_limit, 1), 50) for update skip locked),
       -- a person without an email address read it in the account and the bot: there is nothing to send
       upd as (update pb.card_mail m set claimed_at = now(), sent_at = case when c.email is null then now() end from due, pb.cardholder c where m.id = due.id and c.id = m.cardholder_id returning m.*, c.email as to_address)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'code', u.code, 'to', u.to_address, 'vars', u.vars, 'dedupe', u.dedupe) order by u.id), '[]') from upd u where u.to_address is not null $$;
create or replace function app.staff_mail_due(p_limit integer default 20) returns jsonb language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  with due as (select m.id from pb.staff_mail m where m.sent_at is null and m.send_after <= now() and (m.claimed_at is null or m.claimed_at < now() - interval '10 minutes') order by m.claimed_at nulls first, m.id limit least(greatest(p_limit, 1), 50) for update skip locked),
       upd as (update pb.staff_mail m set claimed_at = now(), sent_at = case when s.status <> 'active' then now() end from due, pb.staff s where m.id = due.id and s.id = m.staff_id returning m.*, s.email as to_address, s.status as staff_status)
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'code', u.code, 'to', u.to_address, 'vars', u.vars, 'dedupe', u.dedupe) order by u.id), '[]') from upd u where u.staff_status = 'active' $$;
create function app.mail_queued(p_list text, p_id bigint) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_list = 'comms' then update pb.comms_mail set sent_at = now() where id = p_id and sent_at is null;
  elsif p_list = 'card' then update pb.card_mail set sent_at = now() where id = p_id and sent_at is null;
  elsif p_list = 'staff' then update pb.staff_mail set sent_at = now() where id = p_id and sent_at is null;
  else raise exception 'No such list.' using errcode = '22023'; end if;
  return found;
end $$;
revoke all on function app.mail_queued(text, bigint) from public, anon, authenticated;
grant execute on function app.mail_queued(text, bigint) to service_role;

-- ---------------------------------------------------------------- deletion
select pg_temp.patch_fn('app._delete_blockers(uuid)', $o$union all select 3, 'A top-up is still$o$,
  $n$union all select 2, app._usd(app._held(p_holder)) || ' is still held for a payment.' where app._held(p_holder) <> 0 and not exists (select 1 from pb.card_tx where cardholder_id = p_holder and status = 'pending')
    union all select 3, 'A top-up is still$n$);
-- What the role agents wrote down about the person goes with the account: the item, every call of it, and the to-dos of their chats.
select pg_temp.patch_fn('app.deletion_erase(uuid)', $o$  -- the staff side: alerts, to-dos, activity, phone notices and emails that point at this person$o$,
$n$  -- the person's conversations, named by their number: in the inbox, on the to-do list, and in what the agents read
  declare v_talk text[]; begin
    select coalesce(array_agg('%' || k.id || '%'), '{}') into v_talk from pb.chat k where k.visitor = any (v_vis);
    v_talk := v_talk || v_links;
    if c.telegram_user_id is not null then
      v_talk := v_talk || array['tg:' || c.telegram_user_id, 'tg:' || c.telegram_user_id || '@%', '/staff/inbox/' || c.telegram_user_id, '%"' || c.telegram_user_id || '"%', '%Telegram chat ' || c.telegram_user_id || '.%'];
    end if;
    delete from pb.alert where url like any (v_talk) or dedupe like any (v_talk);
    delete from pb.todo where url like any (v_talk) or dedupe like any (v_talk);
    delete from pb.activity where url like any (v_talk);
    delete from app.agent_item i where i.source_ref like any (v_talk) or i.title like any (v_talk) or i.detail like any (v_talk) or i.outcome like any (v_talk)
      or exists (select 1 from app.agent_call k where k.item_id = i.id and (k.args::text like any (v_talk) or k.answer like any (v_talk)));
  end;

  -- the staff side: alerts, to-dos, activity, phone notices and emails that point at this person$n$);

update app.schema_marker set version = 84, applied_at = now();
