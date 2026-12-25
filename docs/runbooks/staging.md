# The test copy

A second copy of the app with its own database, files, keys and address. It is closed to search engines three times over: Caddy and the app both send `noindex`, and its robots.txt refuses everything. Only there does the test card issuer run (`PB_STAGE=staging`).

On the live server (8 GB memory or more), or on a second server after docs/runbooks/bootstrap.md:

```
pb db create staging
pb up staging --domain staging.piggybank.cards
pb secret set staging/TELEGRAM_BOT_TOKEN     # a second bot, never the live one
pb env staging
pb deploy-key staging --host <address>
```

GitHub: an environment `staging` with the three printed secrets and the variable `SITE_URL` = `https://staging.piggybank.cards`; the repository variable `STAGING_READY` = `true`. DNS: a record `staging` to the server.

Deploy any branch: Actions, `ci`, Run workflow, choose the branch, target `staging`. All checks run first. The last step fails when the site does not send `noindex`.

It has no real people in it: never copy the live database there. Email: leave the SES keys out and every message waits in the outbox, where /admin/emails shows it. Take it away again: `docker rm -f staging-web-blue staging-web-green`, remove `/opt/pb/caddy/sites/staging.caddy`, `docker exec caddy caddy reload --config /etc/caddy/Caddyfile`.
