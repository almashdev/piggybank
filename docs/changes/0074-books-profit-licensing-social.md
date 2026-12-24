# 0074: books in the right currency, bills, profit, licensing and social files (REQ-081)

- Every amount in the books is now in the books' own currency at a stored daily rate (`pb.fx_rate`). Before, 1 USDT was booked as 1 CAD. The rate is typed in by an Admin or, when an Admin chooses it, read from the Bank of Canada's free public service. A missing rate raises one to-do and the entries wait: nothing is guessed. A weekend uses the last rate of up to five days before.
- Entries booked by the old rule stay as they are; each gets one entry with the difference (`app.ledger_fix`), posted when the rate of its day is stored.
- The card business is in the books: one entry a day (Toronto days, after the day is over) from the card ledger: cardholder balances, funding and card fees, tiers, concierge orders paid from a balance, rewards, referral rewards and corrections. Test accounts are left out. Paid licence invoices are booked too.
- Account 1000 no longer names a card processor and is switched off.
- Supplier bills and receipts: a file, the amount, the tax, an approval by another Admin, then the payment. Reconciliation: what waits, the card ledger beside the books, the issuer's last check, and statements compared with the books.
- Profit and margin per cardholder, overall and by sign-up month, from the card ledger's own rows only.
- Social: up to 10 files on a post, threads on X and Threads, a stored Threads token that renews itself. The approval covers every file and every post of a thread. The rewards terms link is a full address.
- Patched functions: `_licence_seen`, `job_licence_invoices`, `_social_variant_lint`, `_social_render`, `_adm_social_media_set`, `_adm_social_media_clear`, `_adm_social_media_file`, `_adm_social_queue`, `_adm_social_edit`, `social_due`. Replaced: `ledger_base`, `ledger_extra_due`, `ledger_extra_post`.
- Backward compatible: the previous image runs on this schema.
- Tests: db/tests/74_books.sql; db/tests/21_ledger.sql now stores the rate it assumes. Schema marker 0074.

## For staff
- **Books**: bills and receipts, daily rates and reconciliation. A to-do appears when a rate is missing.
- **Profit** shows what each cardholder and each sign-up month earns.
- **Licensing** has each licensee, its plan, keys, invoices and domain.
- Also patched: `social_done` (a thread that stopped half way is posted once and staff are told what is missing), `_whoami` (adds `social_approver`), and the Instagram check that a picture is a JPEG.
