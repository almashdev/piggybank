# The first app shell (R2A), replaced

The app that goes to the stores is `apps/piggybank-native`: docs/apps/native-publish.md. This page describes the older web shell in `apps/piggybank`, kept for its icons until the first store build is approved. Do not build it.

One app for iPhone and Android, a Capacitor shell that opens `piggybank.cards/app`. Bundle and package id
`cards.piggybank.app`. Published only from PiggyBank's own Apple and Google developer accounts.

## Prepared in this repository

| Piece | Where |
|---|---|
| App config (id, name, dark colours, status bar, splash, push presentation, allowed navigation) | `apps/piggybank/capacitor.config.ts` |
| Plugins list (push, biometric unlock, app links, share, haptics, network, preferences, splash, status bar) | `apps/piggybank/package.json` |
| The bundled fallback and offline screens | `apps/piggybank/www/` |
| Store listing drafts for both stores, written for PiggyBank | `apps/piggybank/store/` |
| `/app`: sends a signed-in cardholder to the account, a team member to the portal, others to the home page | `src/app/app/route.ts` |
| Universal links and app links files, served once the ids exist | `src/app/.well-known/*`, `src/lib/native/shell.ts` |
| The site recognises the app by its user agent token | `src/lib/native/shell.ts` (unit tested against the app config) |

Decision: no camera and no location permission. This brand never asks for a document or a photo, and a permission
the app does not use is a common reason for a store rejection.

## Left to do (needs accounts, a Mac runner or devices)

1. Icons, splash and store graphics from the brand mark (the final logo is not in this repository yet).
2. `npm install` in `apps/piggybank`, `npx cap add ios`, `npx cap add android`, then the native setup script (entitlements for push and universal links, Android manifest app links, the alert icon and channel). The platform's script was not copied yet: its permission texts are written for another business and must be rewritten, not renamed.
3. Push: a Firebase project in a PiggyBank Google account, the APNs key, a `push_token` table and the five topics (card status, transaction, top-up received, concierge order, support reply), and the senders in the tick.
4. Biometric unlock in the account pages (the plugin is listed; the gate in the site is not written).
5. The `apps.yml` workflow: signed builds to TestFlight and the Play internal track (needs the signing keys as GitHub secrets).
6. Set `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` on the server so the two link files are served.
7. Review of the listing against the issuer agreement and Apple guidelines 3.1.5 and 5.1, then submit.

## Owner steps

D-U-N-S number for the PiggyBank company; Apple Developer Program (organisation) and Google Play Console
(organisation) in PiggyBank's own name; an App Store Connect API key and a Play service account; a PiggyBank Google
account for Firebase. If a store refuses a card app without identity checks, Android ships as a direct download from
the site and iPhone stays the installable web app (OPEN_QUESTIONS 6).
