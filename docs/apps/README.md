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
| The real app on Simulators, signed in as every person | the workflow `apps-native-look`, `apps/piggybank-native/scripts/sim` |
| Pictures of the sample build on Simulators and an emulator | the workflow `apps-native-shots`, `apps/piggybank-native/scripts/shots` |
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

The server setting `APP_ANDROID_ALERT_BUTTONS=1` adds buttons to Android alerts; leave it off until
a signed Android build has shown them.

## Outside the app

The kit's `glance` parts (`apps/piggybank-native/src/glance.ts`, `src/widgets`) draw them; the words come from `src/server/glance-view.ts` and the facts from `app.glance_facts` (migration 0093).

| Part | What it shows |
|---|---|
| Widget: iPhone Home and Lock Screen, Android Home Screen | A cardholder: what waits for them, then a top-up, a card in the post or in the making. Support and Admins: people who wait, to-dos, leads, approvals. Growth: posts that need work. A chip in the corner counts what a cardholder must answer elsewhere, and for Admins the approvals. |
| Edit Widget > Show (iPhone) | Automatic, or one subject. A cardholder: Top-ups, New cards, Cases, Concierge. The team: To do, New leads, and Approvals for Admins. Growth has one subject. |
| Card: Lock Screen and Dynamic Island (iPhone, iOS 17.2 to start it with the app closed) | One top-up, from the first confirmation to credited, on hold, or going back. The minute tick sends each change. |
| Menu on the app icon | Four pages by role (`src/quick.ts`) |
| Alerts | Every event and the page it opens: `docs/notifications/map.json`, checked by `scripts/check.sh` |

Never a balance, an amount, a name, a coin or an address: the site has no such words to send, and a test proves it. A physical card
in the post has no Lock Screen card: its steps take days and Apple ends such a card after 8 hours. A phone where somebody else signs
in, or where the person signs out, loses the widget's words, the card and the waiting alerts. A session ended from another device
clears the card within a minute and the widget at the next moment the app wakes.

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

It fails when the app stopped, a link did not open or a picture is missing; `result.json` in each folder says which. The Macs
are the same as below.

## Looking at the real app, signed in

The workflow `apps-native-look` runs the real app against a real copy of the site on the same Mac, with the made-up people of
the smoke test. It never talks to the live site and holds no secret. Start it by hand from `main`:

```
gh workflow run apps-native-look.yml --ref main -f devices=all -f only=
```

`devices=widgets` puts the widget on the Home Screen and the Lock Screen of an iPhone, starts a top-up and takes pictures of the Lock Screen card, the Dynamic Island and the icon menu (`scripts/sim/widgets.mjs`; artifact `look-widgets`).

- `devices`: `all`, `iphone and ipad` or `duo`. iPhone and iPad run on `macos-26`, or with `-f mac=macos-26-intel` on the other kind when none is free: that one is slow, loses its taps and shows "No connection" pages, so its pictures help and its videos do not. The iPhone Duo needs Xcode 27.1 or newer: the
  repository variable `APPLE_RUNNER`, or the label `xcode-27`. That Mac is scarce, and a job that waits about 15 minutes for it is
  dropped: start the Duo again alone with `devices=duo`. The other devices do not wait for it.
- `only`: people with commas, empty for all: `visitor`, `partner`, `cardholder`, `business`, `investor`, `owner`, `admin`,
  `support`, `growth`, `by-hand`, `proofs`.

A Linux job builds the site, fills it with the smoke test's people and keeps the database as a file (`demo-site`). Each Mac
starts Postgres and that site (`stack.mjs`). For each person the app starts signed in, a finger moves the page, presses every tab
and changes the portal, and the inner pages open by their links. `by-hand` signs in the way a person does: a cardholder with a
one-time link, a team member by typing email, password and a recovery code. `proofs` types in the lowest field and in the chat and
checks that they stand above the keyboard and, on the iPhone, sends a photo that the site must keep and opens pages again without a
signal. The two pictures ending in `not-kept` say "No connection" on purpose: card details and security are never kept on the phone.

What comes back, one artifact for each device (`look-iphone`, `look-ipad`, `look-duo`): `<person>-<shape>-<page>.png`,
`<person>-video.mp4` and `result.json` with every fault. A run fails when the app stopped, a page shows an error, a tab was not
found or a picture is missing; the pictures come back all the same. The tool that touches the iPhone and iPad (AXe) is pinned by
its hash. When it does not work on a Mac, the run says so once and still opens the pages by link.

Only the Mac that builds for the Simulator changes the app's start page and server address (`prepare.mjs`, which refuses to run
in a store build). `src/sim.test.ts` checks that. Before a change to these scripts goes to `main`, rehearse it on Linux:
`scripts/sim/rehearse.mjs` runs the same `look.mjs` against the browser render, with stand-ins for Apple's tools.

## If a store says no

If a store refuses a card app without identity checks, Android ships as a direct download from the site and iPhone keeps the
website on the home screen (OPEN_QUESTIONS 6).
