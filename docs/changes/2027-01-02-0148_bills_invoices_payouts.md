# Change record: 0148 bills that repeat, invoices to anyone, partner payouts in one list, a payment corrected

Requirement: REQ-003 (four lines of docs/port/catalog.md that were open). Roles: Admin and super admin, website and app alike.

- **Repeating bills** (`pb.bill_plan`): approved once by another Admin, then `app.books_tick()` puts each bill in the books on its day, once (one row for each plan and day), also the days a stopped server missed. The day is counted from the first one, so the 31st comes back after February. Each bill makes a to do to pay it; its receipt is added later.
- **Invoice to anyone** (`pb.sent_invoice`): draft, then a number without gaps (the counter row is locked and moves only with the invoice), email `invoice_sent` with the PDF, the payer's page `/invoice/<key>`. Frozen after it has a number. Tax from `pb.tax_rule`, rounded once on the total. Paid by hand with a reference, or by the watcher when the exact crypto amount arrives. The receiving address stands on the page only, never in an email or a PDF. New account 1250, Invoices to be paid. An invoice that does not say how to pay (no coin and no words) is not sent.
- **Partner payouts** (`pb.payout_run`, `pb.payout_statement`): everything owed up to a day, one statement for each partner and coin. Above `card_two_person_usd` in 24 hours, and always when a currency has no rate that day, a second Admin approves. Marked as paid with a reference; the system sends no money. A commission that is on a list cannot be paid on its own.
- **Corrected payment** (`pb.hand_payment`, append only): every recorded payment has a row; a correction writes a reversing entry and a new one in the same ledger, with the reason, in the audit log. A payment matched on the chain is not changed by hand.
- New setting `tax_number`, printed on our invoices.
- New code: `src/features/books/paper.ts` (the two PDFs), `src/server/sent-invoice.ts`, `src/features/books/`. The reference platform's invoice editor is tied to its own bookings, so the editor is written here.
- Rollback: the previous image runs on this schema. It sends `invoice_sent` without the PDF and makes no repeating bill until the new image is back; missed days are made then.
- Tests: db/tests/99_zzzzzzzzzzb_bills_invoices_payouts.sql, src/features/books/paper.test.ts.
