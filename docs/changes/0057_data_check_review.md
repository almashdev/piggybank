# 0057: data check review fixes (REQ-029)

Review fixes on 0056.

- `app._data_check_remind` keyed the notice dedupe with a minute stamp, so the dedupe never held a repeat back. The key is now the person and the day (`dc:<cardholder>:<YYYYMMDD>`, UTC), for a cardholder and for each business admin of a business.
- A bad id in a reminder (`_data_check_remind`) or an answer (`_data_check_answer`) is refused in plain words ("That record was not found.") instead of a cast error.

Test: `db/tests/45_data_checks.sql` (the key is the person and the day, a second reminder that day sends nothing and leaves one portal update, a bad id is refused in both).
