# 0080: the summary for a shared hub is gone (REQ-080)

- `app.hub_summary` is dropped. Nothing called it: the link to a shared hub was removed with the server work.
- PiggyBank is standalone: its own server, database, backups and sign-in.

Test: db/tests/02_security.sql (the list of functions the server may call no longer names it).
