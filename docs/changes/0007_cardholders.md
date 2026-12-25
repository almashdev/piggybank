# 0007 cardholders

Release: R2.

What: Cardholder accounts with magic-link sign-in, sessions, the masked last good copy of card data, support messages, terms acceptance, deletion requests, staff views. The issuer connection is a setting (off, fake, live).

Ported from: the reference platform 0036, 0045, 0721, 0812, 2411 in shape.

Tests: db/tests/08_cardholders.sql, src/integrations/issuer/issuer.test.ts, the cardholder section of tests/lint/smoke.mjs.

Undo: a new migration; this file is never edited once it is on main.
