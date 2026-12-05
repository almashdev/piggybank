-- 0051 REQ-068 notification gaps: a cardholder is told when a concierge request closes without a payment (cancelled,
-- declined by the business, or the quote ran out) and when a payment arrived that does not match the quote (the payment
-- problem notice). Both use the same path as every card event: portal update, push, email.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('concierge_closed', false, 'concierge', 'Your concierge request is closed', '{offer}: {why}', '/account/concierge', null, true, false, false),
  ('concierge_payment_problem', false, 'concierge', 'Your concierge payment needs a look', 'A payment for {offer} does not match the quote, so the order is not paid yet. Our team is checking it.', '/account/concierge', null, true, true, false);

-- the cardholder cancels a request
select pg_temp.patch_fn('app.cg_cancel(uuid, uuid)'::regprocedure, $o$return found;$o$,
  $n$if found then
    perform app._cev(c.id, 'concierge_closed', jsonb_build_object('offer', coalesce((select o.title from pb.concierge_request q join pb.offer o on o.id = q.offer_id where q.id = p_request), 'Your request'), 'why', 'you cancelled it. Nothing was charged.'), 'cgclosed:' || p_request);
    return true;
  end if;
  return false;$n$);
-- the business declines
select pg_temp.patch_fn('app.biz_decline(uuid, uuid)'::regprocedure, $o$return found;$o$,
  $n$if found then
    perform app._cev(q.cardholder_id, 'concierge_closed', jsonb_build_object('offer', coalesce((select o.title from pb.offer o where o.id = q.offer_id), 'Your request'), 'why', 'the business could not take it. Nothing was charged.'), 'cgclosed:' || p_request)
      from pb.concierge_request q where q.id = p_request;
    return true;
  end if;
  return false;$n$);
-- a quote runs out with no payment seen
select pg_temp.patch_fn('app.pay_watch()'::regprocedure, $o$update pb.concierge_request set status = 'expired'$o$,
  $n$perform app._cev(q.cardholder_id, 'concierge_closed', jsonb_build_object('offer', coalesce((select o.title from pb.offer o where o.id = q.offer_id), 'Your request'), 'why', 'the price ran out before a payment arrived. Ask for a new price any time.'), 'cgclosed:' || q.id)
    from pb.concierge_request q where q.status = 'quoted' and q.expires_at < now() and not exists (select 1 from pb.payment p where p.request_id = q.id);
  update pb.concierge_request set status = 'expired'$n$);
-- a payment arrives with the wrong amount
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure,
  $o$perform app._todo('A concierge payment has the wrong amount', '/admin/concierge', 'payments', 'paymismatch:' || p_txid);$o$,
  $n$perform app._todo('A concierge payment has the wrong amount', '/admin/concierge', 'payments', 'paymismatch:' || p_txid);
    perform app._cev(r.cardholder_id, 'concierge_payment_problem', jsonb_build_object('offer', coalesce((select title from pb.offer where id = r.offer_id), 'your request')), 'cgprob:' || p_txid);$n$);

update app.schema_marker set version = 51, applied_at = now();
