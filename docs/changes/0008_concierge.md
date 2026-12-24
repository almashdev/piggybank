# 0008 concierge

Release: R3.

What: Partner businesses and their admins, offers, requests, one quote per request with a unique amount, the payment ledger, the test chain for fake payments, allowed embed origins.

Ported from: the reference platform 0016, 0129, 0164, 0177, 0260, 0502 in shape. The crypto flow and the widget are new.

Tests: db/tests/09_concierge.sql, src/features/concierge/widget.test.ts, the concierge section of tests/lint/smoke.mjs.

Undo: a new migration; this file is never edited once it is on main.
