# 0052 Crawler watch (REQ-074, CarmaCars REQ-785)

Owner, Dec 6: "Monitoring google bigquery is very important so that u can make sure that the Google bots r never hitting server errors so that their bot traffic for our sites increases"

Search Console's BigQuery export holds only clicks and impressions, and its Crawl stats report has no API, so what Googlebot met comes from the server.

- **The count.** `pb crawl` (`infra/lib/crawl.sh`, `pb-crawl.timer`, every minute) reads Caddy's access log, keeps the answers to Googlebot and Bingbot whose address passes reverse and forward DNS, counts them per minute and stores them with `app._crawl_store` (as the cluster superuser, a psql variable, never spliced into SQL). Answers Cloudflare served from its cache never reach Caddy and are not counted.
- **The incidents.** `pb.crawler_minute` keeps 35 days. The self-healing engine reads the problems of the last 10 minutes as signals: `crawler_down` (3 or more answers 502 to 504), `crawler_slow` (5 or more answers of 5 s or more, or an average over 3 s on 20 pages), `crawler_app_error` (any other 5xx). PiggyBank's self-healing has database fixes only and no server agent, so none has a fix: each is escalated at once (urgent Admin alert, one To do, one bug report with the pages). The incident and fix sources now allow `server`.
- **Admin > Self-healing** shows "Search engine crawlers (24 hours)" (kit `heal` UI) from `app._heal_status`.
- Tables in `pb` with no grant to any role; the crawl functions have no grant to any role.
- Tests: `db/tests/42_crawl_watch.sql`, `infra/tests/crawl.test.sh`.
- Server step: `infra/bootstrap.sh` installs `pb-crawl.timer` on the next bootstrap run (it is in the enable list).
