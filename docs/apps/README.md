# The PiggyBank app

One app for iPhone, iPad and Android: `apps/piggybank-native` (Expo, React Native). Bundle and package id
`cards.piggybank.app`. It is published only from PiggyBank's own Apple and Google developer accounts.

| Piece | Where |
|---|---|
| The app, its screens and its tests | `apps/piggybank-native` (README there) |
| The server side the app talks to (`/api/m/v1`) | `src/server/mobile*.ts`, `src/app/api/m` |
| Every site page and its app screen | `apps/piggybank-native/parity.json`, checked in CI |
| Link files for the two stores | `src/app/.well-known/*`, `src/lib/native/shell.ts` |
| Pictures of every screen, the tap test and the crash test | `apps/piggybank-native/scripts/render` (README there) |
| Pictures of the real app on Simulators and an emulator | the workflow `apps-native-shots`, `apps/piggybank-native/scripts/shots` |
| The store pack: words in English and French, icons, pictures, review notes, privacy answers | `apps/piggybank-native/store` |
| The demo account for the store review | `apps/piggybank-native/scripts/demo-account.mjs` |
| How to build and send it, and what the owner does first | `docs/apps/native-publish.md` |
| Retired first shell | `apps/piggybank` (README there) |

## Switches

`extra.flags` in `apps/piggybank-native/app.json`:

| Flag | Now | What it does |
|---|---|---|
| `tier_buy_ios` | off | Buying a tier on iPhone and iPad. Apple may ask for its own payment system for this, so people buy it on the website or in the bot. |
| `game_ios` | off | The prize game on iPhone and iPad. It needs official rules first (`store/prize-game.md`). |
| `telegram_sign_in_ios` | on | Sign in with Telegram on iPhone and iPad, beside email. |
| `widget` | off | The home screen widget. It is added only by a build with `PB_WIDGET=1`. |

The widget stays out of store builds until a signed build on a real phone has shown it with data, signed out, and with the
balance hidden. It is written so that every state has words: it never shows an empty box, and it never says "sign in" to a
person who is signed in. The server setting `APP_ANDROID_ALERT_BUTTONS=1` adds buttons to Android alerts; leave it off until
a signed Android build has shown them.

## Every window size

The app reads the size of its window and the edges the phone keeps for itself, never the kind of device (`src/ui/frame.ts`):

| Window | Tabs | Pages |
|---|---|---|
| Phones, a folded iPhone Duo, an open one held tall, an app beside another | a bar at the bottom | one column |
| An open iPhone Duo held wide, an iPad | a column of icons at the left | a list, and what was chosen beside it |
| A phone on its side | a column of icons at the left | one column |
| An iPad held wide | a side bar with names | a list, and what was chosen beside it |

On an open iPhone Duo the line between the two halves lies on the fold, and sheets and sign-in stand in the right half.
Folding, opening or turning the phone keeps the page, the place in it, typed words and an open sheet. One limit: a page that
was opened while the phone was folded keeps the full width when the phone opens, so that nothing on it is lost.

## The sample build

`PB_DEMO=1` makes a build that needs no server and no account: it is signed in to every portal, answers from
`src/demo/answers.json` (made-up people, recorded from the sample database) and refuses every change in words. It is for
pictures only. `metro.config.js` leaves the answers out of every other build and stops a store build that asks for them, and
`src/demo.test.ts` checks both. Record the answers again after a screen asks for something new: `run.mjs record`, then
`run.mjs links` (`scripts/render/README.md`).

The workflow `apps-native-shots` (started by hand, no secrets, read only) builds it and takes pictures:

- `shots-duo`: folded, scrolled, opened with the same page up, open wide, half open, open tall, large text.
- `shots-iphone`, `shots-ipad`: tall and large text. Apple's tools cannot turn these Simulators, so their wide layouts are checked in the browser render.
- `shots-android`: a phone, an open folding phone and a tablet, from a release build, which also proves the Android shrinker rules.

It fails when the app stopped, a link did not open or a picture is missing; `result.json` in each folder says which. The Mac is
the repository variable `APPLE_RUNNER`, or the label `xcode-27`. The iPhone Duo Simulator needs Xcode 27.1 or newer; the run
prints the version it used.

## If a store says no

If a store refuses a card app without identity checks, Android ships as a direct download from the site and iPhone keeps the
website on the home screen (OPEN_QUESTIONS 6).
