#!/usr/bin/env bash
# The mail records of piggybank.cards after a deploy (REQ-112): SPF on the MAIL FROM host, DMARC, and the three DKIM names of
# this brand's own SES account in $SES_DKIM (the repository variable SES_DKIM, separated by spaces).
# Always exits 0: a missing record is a warning on the run page, because the release itself is good.
set -euo pipefail
domain=piggybank.cards
read -ra dkim <<< "${SES_DKIM:-}"
[ "${#dkim[@]}" -eq 3 ] || echo "::warning title=DKIM not checked::set the repository variable SES_DKIM to the three DKIM names of $domain (SES, Identities, Authentication)."
for try in 1 2 3; do # a DNS answer can be lost: only what is missing three times counts
  if out=$(node "${MAIL_AUTH_BIN:-node_modules/@almash/kit/bin/check-mail-auth.mjs}" "$domain" --mail-from "mail.$domain" ${dkim[@]+"${dkim[@]}"} 2>&1); then echo "$out"; exit 0; fi
  [ "$try" = 3 ] || sleep "${MAIL_AUTH_WAIT:-10}"
done
echo "$out"
echo "::warning title=Mail records missing for $domain::${out//$'\n'/; }. Mail from this brand can land in spam. Add the records in Cloudflare DNS (docs/handoff/SETUP.md, the SES row)."
