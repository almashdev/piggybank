-- An invoice names its buyer even when the account has no email (0088).
select test.suite('0088: an invoice always names its buyer');
select test.eq('an account without an email is named in words', app._invoice_json(jsonb_populate_record(null::pb.invoice, '{"number":"PB-000001"}'), true) ->> 'buyer', 'Cardholder (no email)');
select test.eq('the cardholder reads the same words', app._invoice_json(jsonb_populate_record(null::pb.invoice, '{"number":"PB-000001"}'), false) ->> 'buyer', 'Cardholder (no email)');
select test.eq('an email is still masked for the business', app._invoice_json(jsonb_populate_record(null::pb.invoice, '{"buyer_email":"eve@example.test"}'), true) ->> 'buyer', 'e***@example.test');
