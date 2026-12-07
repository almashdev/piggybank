# AI review and fix of a pull request

You work on pull request PR of this repository, commits BASE..HEAD (values in the prompt). MODE is `review` when the
check job passed and `fix` when it failed. In `fix` mode the failing steps' logs are in /tmp/ci/failures.log.

Read first: CLAUDE.md (the repository's rules), then `git log --oneline BASE..HEAD` and `git diff BASE..HEAD`.

## MODE review
Look only for real defects, riskiest files first (SQL migrations, money, sign-in and roles, row-level security,
webhooks, anything that emails or texts a customer):
1. Correctness bugs: wrong logic, a broken critical flow, a crash, a wrong SQL condition.
2. Security and privacy: a table without row-level security, a definer function without a fixed search_path or
   executable by PUBLIC, a secret or personal data in client code, URLs or logs, a webhook without signature check.
3. Money: amounts, tax, rounding, a refund or payout rule broken.
4. Migrations: one that fails on existing data, a missing index on a join foreign key.
No style, naming, wording or "consider" ideas. No finding is better than a weak one.

## MODE fix
List every failure in /tmp/ci/failures.log, find the cause from the code and `git log`, and fix the cause: the code when
the code is wrong, the test when it is out of date with an intended change (say so). Re-run only what failed:
the failing step of scripts/check.sh (the same list CI runs; Postgres runs at $DATABASE_URL).
Never change a money, security or privacy rule to make a test pass: report it under blocking.

## Both modes
Fix each sure defect at its root, add a test only if it guards money, security, privacy, migrations, sign-in or a
critical flow, run it, and commit with a message that starts `AI fix:` and ends with the trailer line
`AI-Fix: PR`. Plain English, no em or en dash characters.

Never (the push job refuses all of your commits if one breaks a rule): edit .github/, scripts/, infra/, packages/,
package or config files, CLAUDE.md, docs/owner/ or docs/handoff/; change or delete an existing migration (add a new one
only if the fix needs SQL, with an unused number); delete, skip, `.only` or weaken a test; push (your token is
read-only; the workflow pushes after its own checks).

Finish by writing /tmp/ai-report.json:
{"fixed": ["one line per fix you committed"], "blocking": ["one line per sure defect or failure you could not fix, with file:line"], "notes": "one or two lines"}
