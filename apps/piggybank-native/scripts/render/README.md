# The app in a browser: look, layout, taps, crashes

Renders the whole app (every portal, every screen) with react-native-web against a local PiggyBank server with sample data. It
is a test tool: nothing here goes into a build. It cannot show the status bar, the real keyboard, VoiceOver, Face ID, a
real alert or a widget.

1. Start a seeded server from the site's root: `PB_SMOKE_HOLD=/tmp/pb-sessions.json PORT=3140 node --experimental-strip-types tests/lint/smoke.mjs` (see that file for its database settings). It stays up while the sessions file exists.
2. `scripts/render/build.sh /tmp/pb-render` copies the app there, adds the web parts and exports it.
3. `PB_SESSIONS=/tmp/pb-sessions.json RENDER_DIR=/tmp/pb-render node scripts/render/run.mjs look` opens every screen at each size, takes a screenshot and checks the layout: text over text, text cut off, text off the side, a word broken in two, a tap target under 40 points.
   Sizes, each with the edges that phone keeps free: `se`, `phone`, `pro`, `max`, `side` and `sidese` (on its side), `large` (text at 150%); iPhone Duo `duo` (folded), `duoopen`, `duotall`, `duobeside` (beside another app), and `duolarge`, `duoopenlarge`, `duotalllarge`; `ipad`, `land`, `split`, `slide`, `ipadlarge`; `fold` (a folding Android phone). `first/` holds what a person sees before scrolling. One screen: `--only=AccountTopup`.
4. `... run.mjs tap` presses every button, link, tab, chip and switch on every screen and reports a screen that fails, a page error, or a tap that does nothing.
5. `... run.mjs crash` opens every screen with empty lists, missing answers, failed answers and no signal.
6. `... run.mjs fold` folds, opens and turns the phone while a message is typed, a list is scrolled, a sheet is open or a top-up is half done, and checks that nothing is lost.
7. `... run.mjs touch` uses real touches: a pull refreshes only from the top of a list and never under a sheet, and a conversation opens at its newest message and never moves someone who reads older ones.
8. `... run.mjs record` writes the answers of the sample build and its list of links. Build with `PB_DEMO=1 scripts/render/build.sh /tmp/pb-demo`, then `RENDER_DIR=/tmp/pb-demo ... run.mjs links` opens every link with no server at all. CI does this for every pull request of the app (app-opens.yml): an app that stops at its start never merges.
9. `... run.mjs shots` captures the screens with the demo account and frames them with the kit tool into `store/screenshots`, the folded and open iPhone Duo too. Run `npm ci` in the site root first.
10. `python3 scripts/render/sheet.py out.png 6 260 shots/*.png` makes one contact sheet.

`fixtures.mjs` adds an investor, a partner link and older payments to the sample database, so every screen has something to show.
