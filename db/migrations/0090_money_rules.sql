-- 0090: one rule for every dollar moved by hand, and one command at the issuer for every dollar we move (REQ-075, REQ-076).
-- docs/changes/0090_money_rules.md
-- Test: db/tests/90_money_rules.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ================================================================ 1. a correction: only an approval sets the approval id
select pg_temp.patch_fn('app._adm_card_adjust(uuid, jsonb)'::regprocedure, $o$begin
  if v is null$o$, $n$begin
  p := p - 'approval';   -- never a value from the form: app._adm_card_approval_decide sets it
  if v is null$n$);
create or replace function app._adjust_apply(p_staff uuid, p jsonb) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v bigint := round((p ->> 'usd')::numeric * 100)::bigint; h uuid := (p ->> 'holder')::uuid; v_ref text := coalesce(p ->> 'approval', gen_random_uuid()::text);
begin
  if v < 0 and app._bal_lock(h) < -v then raise exception 'The balance is lower than that correction.' using errcode = '22023'; end if;
  if app._post('adjust:' || v_ref, 'admin_adjust', h, 'staff', p_staff::text, left('Correction: ' || (p ->> 'memo'), 200),
    jsonb_build_array(jsonb_build_object('k', 'adjust', 'c', -v), jsonb_build_object('k', 'holder', 'h', h, 'c', v)), p_staff) is null then
    raise exception 'This correction is already on the balance.' using errcode = '22023';
  end if;
  perform app._icmd('adj:' || v_ref, case when v > 0 then 'credit' else 'debit' end, h, null, jsonb_build_object('cents', abs(v), 'memo', 'Correction'));
end $$;
-- what a second Admin approved leaves the sum of one Admin; only that approval's own correction does
select pg_temp.patch_fn('app._two_person_sum(uuid, uuid)'::regprocedure, $o$(x.key = 'adjust:' || p.id or ($o$, $n$((p.kind = 'adjust' and x.key = 'adjust:' || p.id) or ($n$);

-- ================================================================ 2. leaderboard prizes: under the same limit, and the amounts are a money setting
update pb.setting set money = true where key = 'card_leaderboard_prizes_usd';
alter table pb.card_approval drop constraint card_approval_kind_check;
alter table pb.card_approval add constraint card_approval_kind_check check (kind in ('adjust', 'deposit_release', 'tier_rules', 'broadcast', 'case_return', 'setting', 'concierge_refund', 'prize'));
drop index pb.card_approval_one_open;
create unique index card_approval_one_open on pb.card_approval (kind, (coalesce(payload ->> 'id', payload ->> 'key'))) where decided_at is null and kind in ('deposit_release', 'setting', 'concierge_refund', 'case_return', 'prize');
select pg_temp.patch_fn('app._two_person_sum(uuid, uuid)'::regprocedure, $o$    union all -- points given back$o$, $n$    union all -- leaderboard prizes, from the decision on: the money follows within a minute
    select z.decided_by, z.cardholder_id, z.cents from pb.leaderboard_prize z where z.status in ('approved', 'paid') and z.decided_at > now() - interval '24 hours'
       and not exists (select 1 from pb.card_approval p where p.approved and p.kind = 'prize' and p.payload ->> 'id' = z.id::text)
    union all -- points given back$n$);

create function app._prize_set(p_staff uuid, p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.leaderboard_prize;
begin
  update pb.leaderboard_prize set status = case when p_ok then 'approved' else 'declined' end, decided_by = p_staff, decided_at = now() where id = p_id and status = 'waiting' returning * into r;
  if r.id is null then raise exception 'This prize is already decided.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.leaderboard_prize where month = r.month and status = 'waiting') then perform app._todo_close('lbprize:' || to_char(r.month, 'YYYY-MM')); end if;
end $$;
revoke all on function app._prize_set(uuid, uuid, boolean) from public, anon, authenticated, service_role;
create or replace function app._adm_card_prize_decide(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.leaderboard_prize; v_ok boolean := (p ->> 'approve')::boolean; v_sum bigint;
begin
  if v_ok is null then raise exception 'Choose approve or decline.' using errcode = '22023'; end if;
  select * into r from pb.leaderboard_prize where id = nullif(p ->> 'id', '')::uuid for update;
  if r.id is null then raise exception 'That prize was not found.' using errcode = 'P0002'; end if;
  if r.status <> 'waiting' then raise exception 'This prize is already decided.' using errcode = '22023'; end if;
  if exists (select 1 from pb.card_approval where kind = 'prize' and decided_at is null and payload ->> 'id' = r.id::text) then
    raise exception 'This prize already waits for a second Admin.' using errcode = '22023';
  end if;
  if v_ok then
    v_sum := app._two_person_sum(p_staff, r.cardholder_id);
    if r.cents + v_sum > app._setting_num('card_two_person_usd', 250) * 100 then
      return app._approval(p_staff, 'prize', jsonb_build_object('id', r.id, 'holder', r.cardholder_id, 'cents', r.cents,
          'diff', jsonb_build_array(jsonb_build_object('label', 'Balance', 'old', app._usd(app._bal(r.cardholder_id)), 'new', app._usd(app._bal(r.cardholder_id) + r.cents)))),
        'Leaderboard prize of ' || app._usd(r.cents) || ' for ' || app._holder_name(r.cardholder_id) || ', place ' || r.place || ', ' || to_char(r.month, 'FMMonth YYYY')
        || case when v_sum > 0 then '. With other money moved in 24 hours: ' || app._usd(r.cents + v_sum) else '' end || coalesce('. ' || r.flag, '')) || jsonb_build_object('say', 'Waiting for a second Admin.');
    end if;
  end if;
  perform app._prize_set(p_staff, r.id, v_ok);
  return jsonb_build_object('ok', true);
end $$;
select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure, $o$  elsif a.kind = 'adjust' then$o$, $n$  elsif a.kind = 'prize' then perform app._prize_set(a.requested_by, (a.payload ->> 'id')::uuid, true);
  elsif a.kind = 'adjust' then$n$);
select pg_temp.patch_fn('app._adm_card_prizes(uuid, jsonb)'::regprocedure, $o$'flag', z.flag,$o$,
  $n$'flag', z.flag, 'waiting', exists (select 1 from pb.card_approval a where a.kind = 'prize' and a.decided_at is null and a.payload ->> 'id' = z.id::text),$n$);

-- ================================================================ 3. every dollar we move on a balance is one command at the issuer
select pg_temp.patch_fn('app._cg_refund_apply(uuid, uuid)'::regprocedure, $o$'h', r.cardholder_id, 'c', r.paid_cents)), p_staff); end if;$o$,
  $n$'h', r.cardholder_id, 'c', r.paid_cents)), p_staff);
    perform app._icmd('credit:cgref:' || r.id, 'credit', r.cardholder_id, null, jsonb_build_object('cents', r.paid_cents, 'memo', 'Concierge refund')); end if;$n$);
select pg_temp.patch_fn('app._tier_buy_from_balance(uuid, text, text)'::regprocedure, $o$u int; e text;$o$, $n$u int; e text; v_tx uuid;$n$);
select pg_temp.patch_fn('app._tier_buy_from_balance(uuid, text, text)'::regprocedure, $o$  perform app._post('tier:'$o$, $n$  v_tx := app._post('tier:'$n$);
select pg_temp.patch_fn('app._tier_buy_from_balance(uuid, text, text)'::regprocedure, $o$  perform app._tier_set($o$,
  $n$  perform app._icmd('debit:tier:' || v_tx, 'debit', p_holder, null, jsonb_build_object('cents', t.paid_price_cents, 'memo', t.name || ' upgrade'));
  perform app._tier_set($n$);
select pg_temp.patch_fn('app._op_physical_order(pb.cardholder, jsonb)'::regprocedure, $o$jsonb_build_object('k', 'fees', 'c', v_fee))); end if;$o$,
  $n$jsonb_build_object('k', 'fees', 'c', v_fee)));
    perform app._icmd('debit:phys:' || k.id, 'debit', c.id, null, jsonb_build_object('cents', v_fee, 'memo', 'Physical card')); end if;$n$);
select pg_temp.patch_fn('app._adm_card_shipment_set(uuid, jsonb)'::regprocedure, $o$'h', k.cardholder_id, 'c', s.fee_cents)), p_staff); end if;$o$,
  $n$'h', k.cardholder_id, 'c', s.fee_cents)), p_staff);
      perform app._icmd('credit:physref:' || k.id, 'credit', k.cardholder_id, null, jsonb_build_object('cents', s.fee_cents, 'memo', 'Physical card refund')); end if;$n$);
-- the issuer took its fee from the card balance there, so what we pay back has to reach it too
select pg_temp.patch_fn('app._iev_apply(pb.issuer_event)'::regprocedure, $o$jsonb_build_array(jsonb_build_object('k', 'fees', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', h.id, 'c', v_amt)));$o$,
  $n$jsonb_build_array(jsonb_build_object('k', 'fees', 'c', -v_amt), jsonb_build_object('k', 'holder', 'h', h.id, 'c', v_amt)));
      if v_amt > 0 then perform app._icmd('credit:feeback:' || e.event_id, 'credit', h.id, null, jsonb_build_object('cents', v_amt, 'memo', 'Issuer fee paid back')); end if;$n$);

-- ================================================================ 4. points in a concierge payment are never below zero
select pg_temp.patch_fn('app._op_concierge_pay(pb.cardholder, jsonb)'::regprocedure, $o$begin
$o$, $n$begin
  if v_pts < 0 then raise exception 'Enter the points to use, zero or more.' using errcode = '22023'; end if;
$n$);
update pb.concierge_request set paid_points = null where paid_points < 0;
alter table pb.concierge_request add constraint concierge_request_paid_points_check check (paid_points >= 0);

-- ================================================================ 5. the issuer's own answer about a deposit stays with the deposit
alter table pb.fund_deposit add column issuer_screening text constraint fund_deposit_issuer_screening_check check (issuer_screening in ('clear', 'review', 'blocked'));
comment on column pb.fund_deposit.issuer_screening is 'The worst answer the issuer gave about this deposit; null when it gave none. Every later look at the deposit starts from it.';
select pg_temp.patch_fn('app.fund_deposit_seen(jsonb)'::regprocedure, $o$amount, confirmations, screening, live_rate, live_rate_at)$o$, $n$amount, confirmations, screening, issuer_screening, live_rate, live_rate_at)$n$);
select pg_temp.patch_fn('app.fund_deposit_seen(jsonb)'::regprocedure, $o$coalesce((p ->> 'confirmations')::int, 0), v_screen, v_live,$o$, $n$coalesce((p ->> 'confirmations')::int, 0), v_screen, nullif(p ->> 'issuer_screening', ''), v_live,$n$);
select pg_temp.patch_fn('app.fund_deposit_seen(jsonb)'::regprocedure, $o$screening = case when v_worse then v_screen else screening end,$o$,
  $n$screening = case when v_worse then v_screen else screening end,
           issuer_screening = case when app._screen_rank(nullif(p ->> 'issuer_screening', '')) > app._screen_rank(issuer_screening) then p ->> 'issuer_screening' else issuer_screening end,$n$);
select pg_temp.patch_fn('app.fund_waiting()'::regprocedure, $o$'output_index', d.output_index)$o$, $n$'output_index', d.output_index, 'issuerScreening', d.issuer_screening)$n$);

update app.schema_marker set version = 90, applied_at = now();
