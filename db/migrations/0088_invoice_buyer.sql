-- 0088 REQ-050: an invoice of an account without an email showed the word "null" as its buyer. It says so in words, on the site, in the PDF and in the app.
-- Test: db/tests/88_invoice_buyer.sql.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;
select pg_temp.patch_fn('app._invoice_json(pb.invoice, boolean)'::regprocedure, $o$'buyer', case when p_mask$o$, $n$'buyer', case when i.buyer_email is null then 'Cardholder (no email)' when p_mask$n$);
update app.schema_marker set version = 88, applied_at = now();
