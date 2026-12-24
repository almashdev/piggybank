# PiggyBank app (Expo, React Native)

One app for iPhone, iPad and Android and for every role: visitors, cardholders, the team, Admins, investors and referral
partners. Bundle and package id `cards.piggybank.app`. Real native screens that talk to the site's mobile API, `/api/m/v1`.

- `App.tsx` starts the app, holds the sign-ins, and opens every link, tapped alert and shortcut in one place (`src/links.ts`).
- `src/shell.tsx` and `src/portals/` draw the tab bar (a side bar on a tablet) for each role. `src/nav.tsx` is the page stack.
- `src/screens/` has one screen per site page (`parity.json`). `src/ui/` holds this app's own copies of the shared parts.
- `src/load.tsx` is how every screen loads: skeleton, error with Try again, "Updated at", and a copy kept on the phone, sealed with a key in the Keychain or Keystore (`src/offline.ts`, `src/seal.ts`).
- `modules/issuer-frame` is the only web view: the card issuer's own page for card details. The number never reaches our code.
- `widget/`, `targets/`, `plugins/withCardWidget.js`: the home screen widget, only in a build with `PB_WIDGET=1`.
- `store/` is the store pack. `scripts/demo-account.mjs` makes the demo account on staging.

## Work on it

`npm ci` here, then `npm run typecheck` and `npm test`. To see it without a phone, use `scripts/render/README.md`. Building and
sending it to the stores: `docs/apps/native-publish.md`. Switches and what is off: `docs/apps/README.md`.
