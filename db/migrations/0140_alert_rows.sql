-- 0140_alert_rows: every alert, To do and notice opens the exact row it is about (platform REQ-156). See docs/changes.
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

select pg_temp.patch_fn('app.signin_finish(uuid,boolean,text,text)'::regprocedure, $o$'/admin/staff'$o$, $n$'/admin/staff?on=' || p_staff$n$);
select pg_temp.patch_fn('app.totp_fail(uuid)'::regprocedure, $o$'/admin/staff'$o$, $n$'/admin/staff?on=' || s.staff_id$n$);
select pg_temp.patch_fn('app._bug_report(uuid,jsonb)'::regprocedure, $o$'/admin/health'$o$, $n$'/staff/bug-reports?on=' || v$n$);
select pg_temp.patch_fn('app.job_apply(jsonb)'::regprocedure, $o$'/admin/careers'$o$, $n$'/admin/careers?on=' || v_id$n$);
select pg_temp.patch_fn('app._cardholder_reply(uuid,jsonb)'::regprocedure, $o$'/account'$o$, $n$'/account/updates'$n$);
select pg_temp.patch_fn('app.biz_quote(uuid,uuid,numeric,text,text)'::regprocedure, $o$'/account/concierge'$o$, $n$'/account/concierge?on=' || r.id$n$);
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$'/admin/concierge', 'payextra:$o$, $n$'/admin/concierge' || coalesce('?on=' || (select y.id from pb.payment y where y.txid = p_txid limit 1), ''), 'payextra:$n$);
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$'/admin/concierge', 'payments'$o$, $n$'/admin/concierge' || coalesce('?on=' || (select y.id from pb.payment y where y.txid = p_txid limit 1), ''), 'payments'$n$);
select pg_temp.patch_fn('app.pay_seen(uuid,text,numeric,integer,numeric)'::regprocedure, $o$'/account/concierge'$o$, $n$'/account/concierge?on=' || r.id$n$);
select pg_temp.patch_fn('app.ch_review_save(uuid,uuid,integer,text)'::regprocedure, $o$'/staff/reviews'$o$, $n$'/staff/reviews?on=' || v$n$);
select pg_temp.patch_fn('app.job_licence_invoices()'::regprocedure, $o$'/admin/licensing', 'licensing$o$, $n$'/admin/licensing?view=invoices&on=' || r.id, 'licensing$n$);
select pg_temp.patch_fn('app._licence_seen(uuid,text,numeric,integer)'::regprocedure, $o$'/admin/licensing', 'licensing$o$, $n$'/admin/licensing?view=invoices&on=' || l.id, 'licensing$n$);
select pg_temp.patch_fn('app.pay_match(text,text,text,numeric,integer,numeric,timestamp with time zone)'::regprocedure, $o$'/admin/concierge'$o$, $n$'/admin/concierge' || coalesce('?on=' || (select y.id from pb.payment y where y.txid = p_txid limit 1), '')$n$);
select pg_temp.patch_fn('app._referral_pay()'::regprocedure, $o$'/admin/cards?view=referrals'$o$, $n$'/admin/cards?view=referrals&on=' || e.id$n$);
select pg_temp.patch_fn('app._op_redeem_merch(pb.cardholder,jsonb)'::regprocedure, $o$'/admin/cards?view=redemptions'$o$, $n$'/admin/cards?view=redemptions&on=' || r.id$n$);
select pg_temp.patch_fn('app.card_tick()'::regprocedure, $o$'/staff/cases'$o$, $n$'/staff/cases?id=' || r.id$n$);
select pg_temp.patch_fn('app._approval(uuid,text,jsonb,text)'::regprocedure, $o$'/admin/cards?view=approvals'$o$, $n$'/admin/cards?view=approvals&on=' || v$n$);
select pg_temp.patch_fn('app._adm_card_concierge_refund(uuid,jsonb)'::regprocedure, $o$'/admin/concierge'$o$, $n$'/admin/concierge?on=' || r.id$n$);
select pg_temp.patch_fn('app._ref_hold(pb.referral_earning,text)'::regprocedure, $o$'/admin/cards?view=referrals'$o$, $n$'/admin/cards?view=referrals&on=' || e.id$n$);
select pg_temp.patch_fn('app._broadcast_new(uuid,text,text,text)'::regprocedure, $o$'/admin/cards?view=approvals'$o$, $n$'/admin/cards?view=approvals&on=' || (v_appr ->> 'approval')$n$);
select pg_temp.patch_fn('app._broadcast_tick()'::regprocedure, $o$'/account'$o$, $n$'/account/updates'$n$);
select pg_temp.patch_fn('app._broadcast_tick()'::regprocedure, $o$'/admin/cards?view=broadcasts'$o$, $n$'/admin/cards?view=broadcasts&on=' || b.id$n$);
select pg_temp.patch_fn('app._op_physical_order(pb.cardholder,jsonb)'::regprocedure, $o$'/admin/cards?view=shipments'$o$, $n$'/admin/cards?view=shipments&on=' || k.id$n$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $o$'/admin/social?view=queue&status=missed'$o$, $n$'/admin/social?view=queue&id=' || v.id$n$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $o$'/admin/social?view=queue&status=manual_task'$o$, $n$'/admin/social?view=queue&id=' || v.id$n$);
select pg_temp.patch_fn('app.social_done(uuid,boolean,text,text,text)'::regprocedure, $o$'/admin/social?view=queue&status=published'$o$, $n$'/admin/social?view=queue&id=' || v.id$n$);
select pg_temp.patch_fn('app.social_done(uuid,boolean,text,text,text)'::regprocedure, $o$'/admin/social?view=channels', 'socfail:'$o$, $n$'/admin/social?view=channels&on=' || v.channel_id, 'socfail:'$n$);
select pg_temp.patch_fn('app.social_channel_state(jsonb)'::regprocedure, $o$'/admin/social?view=channels'$o$, $n$'/admin/social?view=channels&on=' || (p ->> 'id')$n$);
select pg_temp.patch_fn('app._cg_refund_apply(uuid,uuid)'::regprocedure, $o$'/admin/referrals'$o$, $n$'/admin/referrals?on=' || m.id$n$);
select pg_temp.patch_fn('app._cg_quoted_bot()'::regprocedure, $o$'/account/concierge'$o$, $n$'/account/concierge?on=' || new.id$n$);
select pg_temp.patch_fn('app._townhall_save(uuid,jsonb)'::regprocedure, $o$'/staff/townhall'$o$, $n$'/staff/townhall?on=' || v_id$n$);
select pg_temp.patch_fn('app._growth_post_save(uuid,jsonb)'::regprocedure, $o$'/staff/growth?view=community'$o$, $n$'/staff/growth?view=community&on=' || v_id$n$);
select pg_temp.patch_fn('app._growth_campaign_save(uuid,jsonb)'::regprocedure, $o$'/admin/campaigns'$o$, $n$'/admin/campaigns?on=' || (v ->> 'id')$n$);
select pg_temp.patch_fn('app.growth_tick(jsonb)'::regprocedure, $o$Mon FMDD'), '/admin/campaigns', 'growth', $o$, $n$Mon FMDD'), '/admin/campaigns?on=' || v_id, 'growth', $n$);
select pg_temp.patch_fn('app.growth_tick(jsonb)'::regprocedure, $o$ || r.name, '/admin/campaigns', 'growth', $o$, $n$ || r.name, '/admin/campaigns?on=' || r.id, 'growth', $n$);
select pg_temp.patch_fn('app.fx_state()'::regprocedure, $o$'/admin/books?view=rates'$o$, $n$'/admin/books?view=rates&on=' || m.base$n$);
select pg_temp.patch_fn('app._bill_save(uuid,jsonb)'::regprocedure, $o$'/admin/books?view=bills'$o$, $n$'/admin/books?view=bills&on=' || v_id$n$);
select pg_temp.patch_fn('app._business_waiting(timestamp with time zone)'::regprocedure, $o$'/admin/concierge'$o$, $n$'/admin/concierge?on=' || r.id$n$);
update pb.todo set url = '/admin/licensing?view=invoices&on=' || split_part(dedupe, ':', 2)
 where done_at is null and url = '/admin/licensing' and split_part(dedupe, ':', 1) = 'licoverdue' and split_part(dedupe, ':', 2) <> '';

-- what is still open from before: the same rule, where the To do says which row it was made for
update pb.todo t set url = split_part(t.url, '#', 1) || case when t.url like '%?%' then '&' else '?' end || 'on=' || split_part(t.dedupe, ':', 2) || coalesce('#' || nullif(split_part(t.url, '#', 2), ''), '')
  from (values ('apply', '/admin/careers'), ('review', '/staff/reviews'), ('refdue', '/admin/cards?view=referrals'), ('merch', '/admin/cards?view=redemptions'), ('appr', '/admin/cards?view=approvals'), ('commback', '/admin/referrals'), ('growthpost', '/staff/growth?view=community'), ('campaign', '/admin/campaigns'), ('fxrate', '/admin/books?view=rates'), ('bill', '/admin/books?view=bills'), ('cgsilent', '/admin/concierge')) v(made_for, page)
 where t.done_at is null and t.url = v.page and split_part(t.dedupe, ':', 1) = v.made_for and split_part(t.dedupe, ':', 2) not in ('', 'unproven');

update app.schema_marker set version = 140, applied_at = now();
