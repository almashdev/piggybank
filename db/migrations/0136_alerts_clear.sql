-- 0136_alerts_clear: every alert opens the page it is about and reads clearly (platform REQ-156). See docs/changes/2027-01-01-0136_alerts_clear.md.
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

-- every date and time a person reads: "January 2, 2:05 pm", never "Jan 02 14:05"
select pg_temp.patch_fn('app._case_open(uuid,text,text,text,text,uuid,boolean,text)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._case_open(uuid,text,text,text,text,uuid,boolean,text)'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._pin_gate(pb.cardholder,jsonb,text,bigint)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._referral_pay()'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._tier_review()'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._op_pause_set(pb.cardholder,jsonb)'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._op_dispute_open(pb.cardholder,jsonb)'::regprocedure, $o$'Mon DD YYYY'$o$, $n$'FMMonth FMDD, YYYY'$n$);
select pg_temp.patch_fn('app.card_tick()'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._adm_card_tier_save(uuid,jsonb)'::regprocedure, $o$'FMMonth DD, YYYY'$o$, $n$'FMMonth FMDD, YYYY'$n$);
select pg_temp.patch_fn('app.bot_admin(bigint,text,text)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app.social_due(integer)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app.social_channel_state(jsonb)'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._heal_signals(timestamp with time zone)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._heal_escalate(uuid,text,timestamp with time zone)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app.ch_session_seen(uuid,text,text,text)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._op_tier_renew(pb.cardholder,jsonb)'::regprocedure, $o$'Mon DD'$o$, $n$'FMMonth FMDD'$n$);
select pg_temp.patch_fn('app._op_tier_renew(pb.cardholder,jsonb)'::regprocedure, $o$'Mon DD, YYYY'$o$, $n$'FMMonth FMDD, YYYY'$n$);
select pg_temp.patch_fn('app.bot_receipt(bigint)'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._cg_quoted_bot()'::regprocedure, $o$'Mon DD HH24:MI'$o$, $n$'FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._townhall_save(uuid,jsonb)'::regprocedure, $o$'FMDay FMMonth FMDD, HH24:MI'$o$, $n$'FMDay FMMonth FMDD, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._status_post(uuid)'::regprocedure, $o$'FMMonth FMDD, YYYY, HH24:MI'$o$, $n$'FMMonth FMDD, YYYY, FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._pin_gate(pb.cardholder,jsonb,text,bigint)'::regprocedure, $o$'HH24:MI'$o$, $n$'FMHH12:MI am'$n$);
select pg_temp.patch_fn('app._op_reveal(pb.cardholder,jsonb)'::regprocedure, $o$'HH24:MI'$o$, $n$'FMHH12:MI am'$n$);

update app.schema_marker set version = 136, applied_at = now();
