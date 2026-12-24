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

## If a store says no

If a store refuses a card app without identity checks, Android ships as a direct download from the site and iPhone keeps the
website on the home screen (OPEN_QUESTIONS 6).
