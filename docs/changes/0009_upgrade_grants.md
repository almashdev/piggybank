# 0009 upgrade_grants

Release: kit 0.1.1 security update.

What: Grants re-asserted after the kit update: nothing for browser roles, no table privilege for the server role, fixed search_path on every function, server function grants made on purpose, audit log and foreign key index checks. The kit template is adapted, not applied word for word, because it would give the server role table privileges this database does not allow.

Ported from: kit upgrade-grants.sql.tmpl.

Tests: db/tests/01_rls.sql, 02_security.sql.

Undo: a new migration; this file is never edited once it is on main.
