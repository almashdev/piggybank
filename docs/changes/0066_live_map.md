# 0066: the live map (REQ-112)

- Visitors opens on a map of the world: who is on the site now, today and in the last 7 days, with the week's leads and new customers, and a list beside it that says the same. The whole team may open it, through the door like every other read.
- A page says it is still open every 45 seconds, so a reader stays on the map; closing it takes the person off. Visitors, Live now and the count on Today use the same rule. Staff, bots and private links are never on it.
- `pb.visit_live` keeps the page, the source, the device and the place, rounded to about 10 km, for 8 days. No name, email, Telegram name or address, and nothing more is stored in the visitor's browser. The privacy notice and the home page say so.
- The map's files come with the build from our own server (`almash-live-map-assets public`). Without street tiles at `/live-map/tiles/` the bundled map of the world is drawn.
- Places come from Cloudflare's visitor location headers: turn on the free managed transform "Add visitor location headers". Until then visits are counted and listed, not placed.
- The team's side menu had blocks inside paragraphs, so every portal page was drawn twice on load (a hydration error); they are plain blocks now.
- Phone app: Visitors has the same data; it draws a dot a place until the app has the native map part (Expo 58).

Kit 0.54.0. Migrations: 0066_live_map.sql, 0067_learn_content.sql (guide). Backward compatible: new table and functions, and the older site runs on this schema (its live counts read 0 until the new site is out).
Test: db/tests/67_live_map.sql, tests/lint/smoke.mjs, apps/piggybank-native/src/staff.test.ts.

## For staff
- Visitors is a live map of who is on the site now and this week, with new leads.
