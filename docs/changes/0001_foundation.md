# 0001 foundation

Release: R1.

What: Schemas pb and app, applied migrations, schema marker, hash-chained append-only audit log, rate limits, settings, live topics, the door registry.

Ported from: Platform hub 0001 (audit chain, rate limits, lock and grant helpers); kit platform.sql.tmpl and door.sql.tmpl.

Tests: db/tests/01_rls.sql, 02_security.sql

Undo: a new migration; this file is never edited once it is on main.
