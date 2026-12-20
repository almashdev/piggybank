# 0058: crash To do race (REQ-001)

`app.site_error_log` (0042) looked for the open crash To do and inserted one when it found none. Two reports of the same error at the same moment both found none; the second insert failed on `todo_open_dedupe`, so that report was lost with a database error.

- The To do insert gives way on its dedupe key (`on conflict ... do update`) and takes the open To do's id.
- The crash group insert gives way on its key (`on conflict (todo_id) do nothing`).

Test: `db/tests/47_crash_todo_race.sql` (a report that meets the open To do it did not find is logged, one open To do, its group counts the report).
