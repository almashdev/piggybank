# 0002 staff_door

Release: R1.

What: Staff, sessions, password lockout, TOTP with recovery codes, the door, team and settings management, audit list.

Ported from: Platform hub 0002 and 0003, without memberships or SSO.

Tests: db/tests/03_signin.sql

Undo: a new migration; this file is never edited once it is on main.
