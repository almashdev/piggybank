# Moving to PiggyBank's own GitHub organisation

The shared kit (`@almash/kit`) is the one thing fetched from another repository, at `npm ci`. In PiggyBank's own organisation it travels as a file in this repository, so no token to another company's code is needed.

1. Put the kit inside, on a branch: `npm ci`, `scripts/vendor-kit.sh`, then `cd apps/piggybank-native && npm ci && cd - && scripts/vendor-kit.sh apps/piggybank-native`. It writes `vendor/almash-kit-<version>.tgz` (about 9 MB) and points `package.json` and the lock file at it. Then `npm ci` and `scripts/check.sh`, and merge.
2. Owner: GitHub, the repository, Settings, General, Transfer ownership, to the new organisation.
3. Make the environments and variables again (docs/handoff/GO_LIVE.md, "GitHub"): secrets do not move. In `production` allow only the branch `main`.
4. Protect `main`: pull requests only, and the checks `check`, `server` and `native` must pass.
5. Run `ci` once by hand. Check: green, with no access to the old organisation.

A newer kit later: install its tag from a machine that can read it, run `scripts/vendor-kit.sh` again, commit.

The server does not change: it only trusts the deploy key.
