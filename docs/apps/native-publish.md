# PiggyBank app: publish steps

The app is `apps/piggybank-native`. CI type-checks it, runs its tests and checks its contract with the site on every run
(`native` job). The workflows that build it are started by hand only: `apps-native-check` (proves it compiles, no keys),
`apps-native-shots` (pictures of every screen on Simulators and an emulator, no keys) and `apps-native` (store build).

## What is ready

- The app for every role, the mobile API, phone alerts, links that open the app, and the store pack (`apps/piggybank-native/store`).
- Alerts leave the server from the minute tick through Firebase (`FCM_SERVICE_ACCOUNT`). Until that is set the queue waits.
- `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` answer 404 until `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` are set, then serve the file.

## What the owner does (accounts and keys)

Every account is PiggyBank's own, in the name of the company that holds the card agreement. Never publish this app from
another company's account. Claude never types a password, a key or a code: paste secrets yourself.

1. **D-U-N-S number** for the PiggyBank company (free, about 5 business days).
2. **Apple Developer Program**, organisation, 99 USD a year. Then App Store Connect: make the app record `PiggyBank: Crypto Card`, bundle id `cards.piggybank.app`. Note the 10 character Team ID, and the Apple ID number of the app record (App Information).
3. **Google Play Console**, organisation, 25 USD once. Make the app, package `cards.piggybank.app`. After the first signed build, copy the app signing SHA-256 fingerprint (Setup, App signing).
4. **Expo** (free): make an account and a project named `piggybank`. Copy the project id (Project settings) and make an access token (Account settings, Access tokens).
5. **Firebase**, in a PiggyBank Google account: a project with the Android app and the iPhone app, both `cards.piggybank.app`. Upload the Apple push key (Project settings, Cloud Messaging). Download `google-services.json`, `GoogleService-Info.plist` and the service account JSON.
6. **Server settings**, pasted into PiggyBank's own server env file: `FCM_SERVICE_ACCOUNT` (the service account JSON on one line), `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` (comma separated if several). The next deploy picks them up.
7. **GitHub, repository variables** (not secret): `EAS_PROJECT_ID`, `EXPO_OWNER` (the Expo account name), `ASC_APP_ID` (the number from step 2).
8. **GitHub, repository secrets**: `EXPO_TOKEN`; `GOOGLE_SERVICES_JSON` and `GOOGLE_SERVICE_INFO_PLIST` (base64 of each file); to submit, `APP_STORE_CONNECT_API_KEY` (base64 of the .p8 file), `ASC_KEY_ID`, `ASC_ISSUER_ID` and `PLAY_SERVICE_ACCOUNT_JSON` (base64).
9. **The wording**: the owner and a lawyer check `store/ios/en-US/description.txt` and `store/review_notes.txt` against the issuer agreement and Apple guidelines 3.1.1, 3.1.5 and 5.1 before the app is sent.

## Build and submit (Claude, once the steps above are done)

1. Run the workflow `apps-native-check`. Both jobs must be green. Run `apps-native-shots` and look at the pictures, the iPhone Duo first.
2. Run the workflow `apps-native` with platform `all`. It makes signed builds; the build service counts the build number up by itself.
3. On a real iPhone and a real Android phone from TestFlight and the Play internal track: sign in, turn alerts on (one arrives at once and shows the pig icon), open a link from an email, freeze from the icon's shortcut with the app closed and with it open, see card details, leave the app and come back (the cover, then Face ID), and use the phone at its largest text size.
4. On the same two phones add the widget (iPhone: the Lock Screen too) and look at it signed in, signed out and after a restart: it has words in each. Send a small top-up and follow it on the iPhone Lock Screen with the app closed. The widget is an extension with an app id of its own, `cards.piggybank.app.ExpoWidgetsTarget`, and its own signing profile: let the build service make both at the first signed iPhone build.
5. Make the demo account (`apps/piggybank-native/scripts/demo-account.mjs`, staging only). The store build talks to the live site, so the review account on the live site is made by the owner: sign in once with an email address you own, set a password in Settings, and type both into the sign-in fields of the two consoles.
6. Copy the words and pictures from `apps/piggybank-native/store`. The privacy answers are in `privacy-labels.md` and `data-safety.md`. Check the pack with `node node_modules/@almash/kit/bin/native-store-check.mjs`.
7. Run `apps-native` again with Submit ticked. Sending the build to review and releasing it stay a click in each console.
