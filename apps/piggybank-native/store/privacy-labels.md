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
| Photos or videos | App functionality (only a picture or video you pick: dispute evidence; for the team also social posts and bug reports) | Yes | No |
| Other user content | App functionality (dispute words, reviews) | Yes | No |
| Audio data | App functionality (only when a signed-in person presses Speak instead of typing or Fill by voice; the clip becomes words and is not kept) | No | No |
| User ID | App functionality | Yes | No |
| Device ID | App functionality, analytics (the alert address of the phone; a visitor number only after Accept) | Yes | No |
| Product interaction | Analytics (public pages opened; without Accept they are counted under a number that changes daily) | No | No |
| Crash data | App functionality (the error words, the screen, the phone system and the app version, with addresses and long numbers masked) | No | No |

Not collected: location, contacts, health, browsing history, search history, identity documents, precise location, and card numbers (they stay in the card issuer's own page).

## Age rating and category

Category: Finance. No second category. Unrestricted web access: no. Gambling: no. Contests: no on iPhone and iPad (the prize game is not in the iOS app). Advertising: none. In-app purchases: none. The questionnaire gives a low rating; set the higher rating 18+ by hand, because the cardholder terms ask for an adult.

## Permissions (the words the phone shows, from `app.json`)

| Permission | Words |
|---|---|
| Camera | PiggyBank uses the camera only when you take a photo as dispute evidence. |
| Photos | PiggyBank reads a photo or video only when you pick one, for a social post, a bug report or dispute evidence. |
| Microphone | PiggyBank uses the microphone when you press Speak instead of typing or Fill by voice. |
| Face ID | PiggyBank uses Face ID to unlock your account on this phone. |
| Location (string only, the app never asks) | PiggyBank never asks where you are. The team's map shows only where visits to the website come from. |
| Notifications | Asked only when alerts are switched on |

## Other answers

- Export compliance: no non-exempt encryption (`ITSAppUsesNonExemptEncryption` is false).
- Account deletion: in the app (More, Delete account) and at https://piggybank.cards/delete-account.
- Sign-in for the reviewer: make a cardholder account on the live site with an email address the company controls, set a password in Settings, and type both only into the sign-in fields. Give it a card and a few made-up payments if the issuer allows.
- Who sends it: the store account of the company that runs the card programme (Apple guidelines 3.1.5 and 5.1.1 ask that of money and crypto apps). The listing claims no licence. If a store asks for one, the answer comes from that company and the issuer agreement.

Messages to support may be read by AI services run by Cloudflare and Anthropic, to write answers. They act for the company: no tracking, no use of their own.
