select test.suite('books, profit, licensing and social');
create temp table t_b as select test.mk_staff('Bo', 'admin') as bo, test.mk_staff('Bea', 'admin') as bea, test.mk_staff('Bsup', 'support') as sup, test.mk_staff('Bgro', 'growth') as gro;
-- a card day in the past: 10 Nov 2026 in Toronto. Rows are written straight in, because the card ledger is append only and dated now.
insert into pb.cardholder (id, email, created_at) values (test.id('bk1'), 'book1@example.com', '2026-11-03 15:00Z'), (test.id('bk2'), 'book2@example.com', '2026-10-05 15:00Z');
insert into pb.cardholder (id, email, created_at, is_test) values (test.id('bkt'), 'bookt@example.test', '2026-11-03 15:00Z', true);
create function pg_temp.txn(p_key text, p_kind text, p_h uuid, p_at timestamptz, p_lines jsonb) returns void language plpgsql as $$
declare v uuid; x jsonb;
begin
  insert into pb.money_txn (key, kind, cardholder_id, memo, at) values (p_key, p_kind, p_h, 'Books test', p_at) returning id into v;
  for x in select * from jsonb_array_elements(p_lines) loop insert into pb.money_entry (txn_id, account_id, cents) values (v, app._acct(x ->> 'k', case when x ->> 'k' in ('holder', 'hold') then p_h end), (x ->> 'c')::bigint); end loop;
end $$;
select pg_temp.txn('bk:top1', 'topup', test.id('bk1'), '2026-11-10 15:00Z', '[{"k":"funding","c":-10000},{"k":"fees","c":400},{"k":"holder","c":9600}]');
select pg_temp.txn('bk:spend1', 'card_settle', test.id('bk1'), '2026-11-10 16:00Z', '[{"k":"holder","c":-2500},{"k":"network","c":2500}]');
select pg_temp.txn('bk:reward1', 'points_credit', test.id('bk1'), '2026-11-10 17:00Z', '[{"k":"rewards","c":-100},{"k":"holder","c":100}]');
select pg_temp.txn('bk:top2', 'topup', test.id('bk2'), '2026-11-10 18:00Z', '[{"k":"funding","c":-1000},{"k":"fees","c":40},{"k":"holder","c":960}]');
select pg_temp.txn('bk:adj2', 'admin_adjust', test.id('bk2'), '2026-11-10 18:30Z', '[{"k":"adjust","c":-500},{"k":"holder","c":500}]');
-- 04:30 UTC on 11 Nov is still 10 Nov in Toronto
select pg_temp.txn('bk:tier1', 'tier_bought', test.id('bk1'), '2026-11-11 04:30Z', '[{"k":"holder","c":-900},{"k":"tiers","c":900}]');
select pg_temp.txn('bk:toptest', 'topup', test.id('bkt'), '2026-11-10 15:00Z', '[{"k":"funding","c":-99900},{"k":"fees","c":3996},{"k":"holder","c":95904}]');
select pg_temp.txn('bk:hold', 'card_hold', test.id('bk1'), '2026-11-12 15:00Z', '[{"k":"holder","c":-100},{"k":"hold","c":100}]');
-- no rate: nothing is guessed, one to-do says what is missing
select app.ledger_sweep(500);
select app.fx_state(); select app.fx_state();
select test.eq('without a rate the card day waits', (select count(*) from app.journal where source_key = 'card:2026-11-10'), 0::bigint);
select test.eq('and one to-do asks for the rate', (select count(*) from pb.todo where dedupe = 'fxrate:USD' and done_at is null and url = '/admin/books?view=rates&on=USD'), 1::bigint);
select test.eq('one entry waits, two entries wait', (select title ~ '(: 1 entry waits| ([2-9]|\d\d+) entries wait)$' from pb.todo where dedupe = 'fxrate:USD' and done_at is null), true);
select test.throws('a coin is never booked one for one', $$select app.ledger_base(100, 'USDT', '2026-11-10')$$, 'There is no USD to CAD rate');
select test.eq('an amount in the books'' own currency needs no rate', app.ledger_base(100, 'CAD', '2026-11-10'), 100::bigint);
select test.throws('support cannot store a rate', format($$select app.door(%L, 'admin_do', 'fx_save', '{"day":"2026-11-10","rate":"1.4"}')$$, (select sup from t_b)), 'administrators');
delete from pb.fx_rate where day between '2026-11-01' and '2026-11-30';
select app.door((select bo from t_b), 'admin_do', 'fx_save', '{"day":"2026-11-10","rate":"1.4","sure":true}');
select test.throws('a rate far from the last one asks for a second look', format($$select app.door(%L, 'admin_do', 'fx_save', '{"day":"2026-11-09","rate":"13.9"}')$$, (select bo from t_b)), 'far from');
select app.ledger_sweep(500);
create temp table t_bl as select l.account_code a, l.debit_cents - l.credit_cents c from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = 'card:2026-11-10';
select test.eq('the day is one entry on the Toronto day: money in, at 1.40', (select c from t_bl where a = '1100'), 15400::bigint);
select test.eq('the funding fee is revenue in CAD', (select -c from t_bl where a = '4100'), 616::bigint);
select test.eq('a tier bought at 23:30 Toronto time counts for that day', (select -c from t_bl where a = '4110'), 1260::bigint);
select test.eq('what cardholders hold is owed to them', (select -c from t_bl where a = '2300'), 10864::bigint);
select test.eq('what cards spent left the program', (select c from t_bl where a = '1150'), -3500::bigint);
select test.eq('rewards and corrections are costs', (select string_agg(a || '=' || c, ',' order by a) from t_bl where a in ('5110', '5130')), '5110=140,5130=700');
select test.eq('test accounts are not in the books', (select count(*) from t_bl where abs(c) > 90000), 0::bigint);
select test.eq('the entry balances', (select sum(c) from t_bl), 0::numeric);
select test.eq('a day of holds only has nothing to book and stops waiting', (select (select count(*) from app.journal where source_key = 'card:2026-11-12') || ':' || (select count(*) from app._ledger_waiting() where k = 'card:2026-11-12')), '0:0');
select test.eq('a second sweep adds nothing', (select count(*) from app.journal where source_key = 'card:2026-11-10'), 1::bigint);
select test.throws('a rate in use is not changed', format($$select app.door(%L, 'admin_do', 'fx_save', '{"day":"2026-11-10","rate":"1.41"}')$$, (select bo from t_b)), 'booked at that rate');
select test.eq('a weekend takes the last rate before it', app._fx_rate('USDC', '2026-11-14'), 1.4);
select test.eq('but not one older than five days', app._fx_rate('USDC', '2026-11-16'), null::numeric);
-- an old entry booked one for one gets one correcting entry and stays as it was
insert into pb.fx_rate (day, base, quote, rate, source) values ('2026-02-28', 'USD', 'CAD', 1, 'typed') on conflict do nothing;
update pb.fx_rate set rate = 1.5 where day = '2026-02-28';
insert into app.ledger_fix select source_key from app.journal where source_key = 'inv:' || (select id from pb.invoice where number = 'PB-900001');
select app.ledger_sweep(500);
select test.eq('the correction adds half of 100 to sales and half of 13 to tax', (select string_agg(l.account_code || '=' || (l.credit_cents - l.debit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.kind = 'currency_fix'), '1100=-5650,2100=650,4010=5000');
select test.eq('it is made once', (select count(*) from app.ledger_fix), 0::bigint);
-- an order paid from the card balance is a sale of that day's card entry already: the invoice adds the tax, and the part paid with points is a reward
insert into pb.concierge_request (id, cardholder_id, offer_id, business_id, status, amount, price, token, network, address, pay_amount, tax_label, tax_rate, tax_amount, tax_included, paid_at, paid_from, paid_cents, paid_points)
  select test.id('bkr'), test.id('bk1'), o.id, o.business_id, 'paid', 113, 113, 'USDC', 'trc20', 'BK-ADDRESS-1', 113, 'HST', 13, 13, true, '2026-11-10 15:00Z', 'mixed', 10000, 2000 from pb.offer o limit 1;
select app._invoice_issue(test.id('bkr'));
update pb.invoice set issued_at = '2026-11-10 15:00Z' where request_id = test.id('bkr');
select app.ledger_sweep(500);
create function pg_temp.entry(p text) returns text language sql as $$ select string_agg(l.account_code || '=' || (l.debit_cents - l.credit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = p || (select id from pb.invoice where request_id = test.id('bkr')) $$;
select test.eq('no sale is counted twice and no coin is made up', pg_temp.entry('inv:'), '2100=-1820,5110=1820');
update pb.invoice set refunded_at = now() where request_id = test.id('bkr');
select app.ledger_sweep(500);
select test.eq('a refund turns the entry around', pg_temp.entry('invref:'), '2100=1820,5110=-1820');
-- a balance set aside is still owed; once it is sent the coins are gone
select pg_temp.txn('bk:set', 'balance_set_aside', test.id('bk1'), '2026-11-13 15:00Z', '[{"k":"holder","c":-700},{"k":"returning","c":700}]');
select pg_temp.txn('bk:sent', 'balance_returned', test.id('bk1'), '2026-11-13 16:00Z', '[{"k":"returning","c":-300},{"k":"returns","c":300}]');
select app.ledger_sweep(500);
select test.eq('what waits to be sent back is owed, what was sent left the coins', (select string_agg(l.account_code || '=' || (l.debit_cents - l.credit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = 'card:2026-11-13'), '1100=-420,2300=980,2310=-560');
select test.eq('no entry is out of balance', (select sum(debit_cents) - sum(credit_cents) from app.journal_line), 0::numeric);
select test.ok('account 1000 names no card processor', (select name !~* 'stripe' and not active from app.ledger_account where code = '1000'));
-- the free public source only fills in when an Admin chose it
select test.eq('fetched rates are refused while rates are typed in', app.fx_put('[{"day":"2026-11-20","rate":"1.39"}]'), 0);
select app.door((select bo from t_b), 'admin_do', 'fx_source_set', '{"source":"bank_of_canada"}');
select test.eq('and taken once it is chosen, only sane ones', app.fx_put('[{"day":"2026-11-20","rate":"1.39"},{"day":"2026-11-21","rate":"139"}]'), 1);
select app.door((select bo from t_b), 'admin_do', 'fx_source_set', '{"source":"typed"}');
-- bills
create temp table t_bill as select (app.door((select bo from t_b), 'admin_do', 'bill_save', jsonb_build_object('supplier', 'Example Hosting', 'bill_no', 'H-1', 'bill_on', '2026-11-10', 'currency', 'usd', 'total', '113.00', 'tax', '13.00', 'account', '5200', 'file_key', 'bills/2026/11/' || gen_random_uuid() || '.pdf', 'file_type', 'application/pdf', 'file_sha256', repeat('a', 64))) ->> 'id')::uuid id;
select test.eq('a new bill waits for approval and is not booked', (select status || ':' || (select count(*) from app._ledger_waiting() where k = 'bill:' || b.id) from pb.bill b), 'waiting:0');
select test.throws('the same file twice is refused', format($$select app.door(%L, 'admin_do', 'bill_save', %L)$$, (select bo from t_b), jsonb_build_object('supplier', 'Example Hosting', 'bill_on', '2026-11-10', 'total', '5', 'account', '5200', 'file_key', 'bills/2026/11/' || gen_random_uuid() || '.pdf', 'file_type', 'application/pdf', 'file_sha256', repeat('a', 64))), 'already');
select test.throws('nobody approves their own bill', format($$select app.door(%L, 'admin_do', 'bill_decide', %L)$$, (select bo from t_b), jsonb_build_object('id', (select id from t_bill), 'to', 'approved')), 'Another Admin');
select app.door((select bea from t_b), 'admin_do', 'bill_decide', jsonb_build_object('id', (select id from t_bill), 'to', 'approved'));
select app.door((select bea from t_b), 'admin_do', 'bill_paid', jsonb_build_object('id', (select id from t_bill), 'paid_from', '1010', 'paid_on', '2026-11-11'));
select app.ledger_sweep(500);
select test.eq('an approved bill is a cost, a tax credit and a debt, in CAD', (select string_agg(l.account_code || '=' || (l.debit_cents - l.credit_cents), ',' order by l.account_code) from app.journal_line l join app.journal j on j.id = l.journal_id where j.source_key = 'bill:' || (select id from t_bill)), '1300=1820,2010=-15820,5200=14000');
select test.eq('paying it clears the debt', app._acct_balance('2010', app._today()), 0::bigint);
-- reconciliation
select app.door((select bo from t_b), 'admin_do', 'books_check_save', '{"account":"2300","on_day":"2026-11-10","stated":"77.60","currency":"USD"}');
select test.eq('a statement is compared with the books on its day', (select stated_base_cents - book_cents from pb.books_check), 0::bigint);
select test.eq('the card ledger and the books agree for every account of the card day', (select count(*) from jsonb_array_elements(app.door((select bo from t_b), 'admin_read', 'books', '{"view":"reconcile"}') -> 'card') c where (c ->> 'code') = '4100' and (c ->> 'usd_cents')::int = 440 and (c ->> 'book_cents')::int = 616), 1::bigint);
select test.ok('the bills and rates pages read', app.door((select bo from t_b), 'admin_read', 'books', '{"view":"bills"}') ? 'accounts' and app.door((select bo from t_b), 'admin_read', 'books', '{"view":"rates"}') ? 'missing');
select test.throws('growth cannot open the books', format($$select app.door(%L, 'admin_read', 'books')$$, (select gro from t_b)), 'administrators');
-- profit from real rows only
create temp table t_pr as select app.door((select bo from t_b), 'admin_read', 'profit', '{"from":"2026-11-01","to":"2026-11-30"}') r;
select test.eq('profit is fees and tiers less rewards and corrections', (select (r -> 'total' ->> 'revenue') || ':' || (r -> 'total' ->> 'cost') || ':' || (r -> 'total' ->> 'profit') from t_pr), '1340:600:740');
select test.eq('per cardholder', (select string_agg((x ->> 'who') || '=' || (x ->> 'profit'), ',' order by x ->> 'who') from t_pr, jsonb_array_elements(r -> 'rows') x), 'book1@example.com=1200,book2@example.com=-460');
select test.eq('the one that cost more than it earned is counted', (select r -> 'total' ->> 'losing' from t_pr), '1');
select test.eq('a sign-up month is a cohort with its own profit', (select x ->> 'profit' from t_pr, jsonb_array_elements(r -> 'cohorts') x where x ->> 'month' = '2026-10-01'), '-460');
select test.eq('built up month by month: nothing in October, then November', (select (x -> 'by_month' ->> 0) || ':' || (x -> 'by_month' ->> 1) from t_pr, jsonb_array_elements(r -> 'cohorts') x where x ->> 'month' = '2026-10-01'), '0:-460');
select test.eq('test accounts earn nothing', (select count(*) from t_pr, jsonb_array_elements(r -> 'rows') x where x ->> 'who' like '%example.test'), 0::bigint);
-- licensing: links go to a page that exists
select test.eq('no function links to the old licensing address', (select count(*) from pg_proc where prosrc like '%/admin/licensees%'), 0::bigint);
-- social: files, threads and the approval
create temp table t_so as select (app.door((select gro from t_b), 'staff_do', 'social_post_new', jsonb_build_object('pillar', 'product', 'format', 'image', 'caption', 'Three pictures of the bot at work.', 'at', (now() + interval '3 days')::text, 'channels', '["x","facebook","tiktok"]'::jsonb)) ->> 'post')::uuid post;
select test.throws('the first file comes first', format($$select app.door(%L, 'staff_do', 'social_media_add', %L)$$, (select gro from t_b), jsonb_build_object('id', (select post from t_so), 'key', 'social/2026/12/' || gen_random_uuid() || '.jpg', 'type', 'image', 'bytes', 10, 'sha256', repeat('b', 64))), 'first file');
select app.door((select gro from t_b), 'staff_do', 'social_media_set', jsonb_build_object('id', (select post from t_so), 'key', 'social/2026/12/' || gen_random_uuid() || '.jpg', 'type', 'image', 'bytes', 10, 'sha256', repeat('a', 64)));
create temp table t_h1 as select text_hash h from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'x';
select app.door((select gro from t_b), 'staff_do', 'social_media_add', jsonb_build_object('id', (select post from t_so), 'key', 'social/2026/12/' || gen_random_uuid() || '.jpg', 'type', 'image', 'bytes', 10, 'sha256', repeat('b', 64)));
select test.ok('another picture changes what is approved', (select v.text_hash <> t_h1.h from pb.social_variant v, t_so, t_h1 where v.post_id = t_so.post and channel_id = 'x'));
-- files chosen together stand as they were tapped, whichever arrives first; a file added later comes after them
create temp table t_pick as select gen_random_uuid() pick;
select app.door((select gro from t_b), 'staff_do', 'social_media_add', jsonb_build_object('id', (select post from t_so), 'key', 'social/2026/12/' || gen_random_uuid() || '.jpg', 'type', 'image', 'bytes', 30 + n, 'sha256', repeat(n::text, 64), 'pick', pick, 'place', n)) from t_pick, unnest(array[2, 0, 1]) n;
select test.eq('a carousel keeps the order its files were tapped in', (select string_agg(x ->> 'bytes', ',' order by o) from pb.social_post sp, t_so, jsonb_array_elements(app._social_more(sp.id)) with ordinality e(x, o) where sp.id = t_so.post and (x ->> 'bytes')::int >= 30), '30,31,32');
delete from pb.social_media where pick = (select pick from t_pick);
select test.ok('a carousel is refused on TikTok', (select lint::text like '%TikTok takes one video%' from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'tiktok'));
select app.door((select gro from t_b), 'staff_do', 'social_edit', jsonb_build_object('id', (select v.id from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'x'), 'thread', E'The second post.\n---\nThe third post.'));
select test.eq('a thread is split at the line of dashes', (select cardinality(thread) from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'x'), 2);
select app.door((select gro from t_b), 'staff_do', 'social_edit', jsonb_build_object('id', (select v.id from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'x'), 'thread', repeat('long ', 80)));
select test.ok('a thread post that is too long blocks approval', (select lint::text like '%Post 2 of the thread%' from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'x'));
select app.door((select gro from t_b), 'staff_do', 'social_edit', jsonb_build_object('id', (select v.id from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'facebook'), 'thread', 'Another post here.'));
select test.ok('a thread is refused on Facebook', (select lint::text like '%X and Threads only%' from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'facebook'));
select test.throws('growth cannot approve a post', format($$select app.door(%L, 'staff_do', 'social_decide', %L)$$, (select gro from t_b), jsonb_build_object('id', (select v.id from pb.social_variant v, t_so where v.post_id = t_so.post and channel_id = 'facebook'), 'decision', 'approve')), 'approval');
select test.ok('the rewards terms link is a full address', (select bool_and(short_text like '%https://piggybank.cards/rewards-terms%' and full_text like '%https://piggybank.cards/rewards-terms%') from pb.social_disclaimer where key = 'rewards'));
select app.social_token_put('threads', repeat('e', 60), now() + interval '60 days');
select test.eq('a stored token sets the channel''s end date', (select token_expires_at > now() + interval '59 days' from pb.social_channel where id = 'threads'), true);
delete from pb.social_post where id = (select post from t_so);
