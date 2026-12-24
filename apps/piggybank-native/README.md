# PiggyBank native app (Expo, React Native)

The store app for iOS and Android, bundle and package id `cards.piggybank.app`. Real native screens (not a web wrapper) that talk
to the site's mobile API, `/api/m/v1` (`src/server/mobile.ts`): Card (masked, last good copy when the issuer is down), Updates,
Support, and Settings (notification choices per topic and channel with locked types, quiet hours, instant/daily/weekly, phone
alerts, Face ID or fingerprint unlock, account deletion link, sign out). Sign-in is the emailed link; the link opens the app
(universal links and app links for `piggybank.cards/account`). The token lives in the Keychain or Keystore only.

It replaces the Capacitor shell in `apps/piggybank` for the stores (that folder stays until the first Expo build is approved).
Published under PiggyBank's own Apple and Google accounts, never another brand's.

Not in version 1: phone-alert delivery (tokens are collected; sending needs the APNs and FCM keys, see docs/handoff/GO_LIVE.md), the
concierge screens (they open on the site).

## Build

`npm install` here, then `npx expo prebuild` and `eas build --profile production` (EAS needs the Expo account and the store keys:
`docs/handoff/GO_LIVE.md`). `npm test` runs the API client tests without installing anything. CI type-checks the app
(`native` job in `.github/workflows/ci.yml`).
