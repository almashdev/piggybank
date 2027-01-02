# PiggyBank app: store listing

The listing lives in `apps/piggybank-native/store`, one text file per field, in English (`en-US`) and French (`fr-CA`). Change
the words there and nowhere else. `node node_modules/@almash/kit/bin/native-store-check.mjs` checks the length of each field,
the icons, the pictures and the review notes.

| What | File |
|---|---|
| App Store words | `store/ios/<language>/*.txt` |
| Google Play words | `store/android/<language>/*.txt` |
| Icons and the Play banner | `store/ios/app-icon-1024.png`, `store/android/play-icon-512.png`, `store/android/feature-graphic.png` |
| Pictures: iPhone 6.9 inch, iPhone Duo (folded and open), iPad 13 inch, Android phone, Android tablets (7 inch and large) | `store/screenshots/<device>/` (list and captions in `store/screenshots.json`) |
| Notes for the store reviewer | `store/review_notes.txt` |
| Privacy answers | `store/privacy-labels.md` (Apple), `store/data-safety.md` (Google) |
| The prize game | `store/prize-game.md` |

The pictures are the app's real screens, drawn by the render tool with the demo account: `apps/piggybank-native/scripts/render/README.md`.
The words are a draft until the owner and a lawyer have checked them against the issuer agreement. Category: Finance.

Name, subtitle and keywords: people in Canada who want this type "crypto card", "virtual card" or "USDT card", so the name says crypto card and the subtitle says virtual card and USDT top-up. The keywords add the other coins and card words without repeating those.
