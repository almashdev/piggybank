# App Store privacy answers

Type these in App Store Connect, App Privacy. They match `ios.privacyManifests` in `app.json`; change both together.

Does the app track people? **No.** Do you or your partners collect data? **Yes.**

| Data type | Why | Linked to the person | Tracking |
|---|---|---|---|
| Email address | App functionality (sign-in, receipts) | Yes | No |
| Name | App functionality (the parcel of a physical card) | Yes | No |
| Physical address | App functionality (the parcel of a physical card, deleted 90 days after delivery) | Yes | No |
| Other financial info | App functionality (card balance, top-ups, limits) | Yes | No |
| Purchase history | App functionality (card payments, statements) | Yes | No |
| Customer support | App functionality (messages to support) | Yes | No |
| Photos or videos | App functionality (only a picture you pick as dispute evidence) | Yes | No |
| Other user content | App functionality (dispute words, reviews) | Yes | No |
| Audio data | App functionality (only when a signed-in person presses Speak instead of typing or Fill by voice; the clip becomes words and is not kept) | No | No |
| User ID | App functionality | Yes | No |
| Device ID | App functionality, analytics (the alert address of the phone; a visitor number only after Accept) | Yes | No |
| Product interaction | Analytics (public pages opened, only after Accept) | No | No |

Not collected: location, contacts, health, browsing history, search history, identity documents, and card numbers (they stay in the card issuer's own page).

## Age rating and category

Category: Finance. Unrestricted web access: no. Gambling: no. Contests: no on iPhone and iPad (the prize game is not in the iOS app). The rating questions are answered by the person who submits.
