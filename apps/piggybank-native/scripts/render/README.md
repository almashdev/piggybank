# The app in a browser: look, layout, taps, crashes

Renders the whole app (every portal, every screen) with react-native-web against a local PiggyBank server with sample data. It
is a test tool: nothing here goes into a build. It cannot show the status bar, the real keyboard, VoiceOver, Face ID, a
real alert or a widget.

1. Start a seeded server from the site's root: `PB_SMOKE_HOLD=/tmp/pb-sessions.json PORT=3140 node --experimental-strip-types tests/lint/smoke.mjs` (see that file for its database settings). It stays up while the sessions file exists.
2. `scripts/render/build.sh /tmp/pb-render` copies the app there, adds the web parts and exports it.
3. `PB_SESSIONS=/tmp/pb-sessions.json RENDER_DIR=/tmp/pb-render node scripts/render/run.mjs look` opens every screen at each size, takes a screenshot and checks the layout: text over text, text cut off, text off the side, a word broken in two, a tap target under 40 points.
   Sizes: `--size=se,phone,ipad,large` (375x667, 393x852, 1024x1366, 393x852 with text at 150%), and `land` (1366x1024). One screen: `--only=AccountTopup`.
4. `... run.mjs tap` presses every button, link, tab, chip and switch on every screen and reports a screen that fails, a page error, or a tap that does nothing.
5. `... run.mjs crash` opens every screen with empty lists, missing answers, failed answers and no signal.
6. `... run.mjs shots` makes the store pictures (`store/screenshots`) with the demo account.
7. `python3 scripts/render/sheet.py out.png 6 260 shots/*.png` makes one contact sheet.

`fixtures.mjs` adds an investor, a partner link and older payments to the sample database, so every screen has something to show.
