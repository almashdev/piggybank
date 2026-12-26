# Google Play data safety answers

Type these in Play Console, App content, Data safety.

- Is all data encrypted in transit? **Yes.**
- Can people ask for deletion? **Yes**: in the app (More, Settings, Request deletion) and at https://piggybank.cards/contact.
- Is data shared with third parties? **Yes, only to run the service**: the card issuer (card and payment data) and the delivery company (name and address of a physical card). Google counts these as service providers, so the answer in the form is **No sharing**.

| Data type | Collected | Optional | Why |
|---|---|---|---|
| Email address | Yes | No | Account management, app functionality |
| Name | Yes | Yes | App functionality (physical card parcel) |
| Address | Yes | Yes | App functionality (physical card parcel) |
| User IDs | Yes | No | Account management |
| Purchase history | Yes | No | App functionality |
| Other financial info | Yes | No | App functionality (balance, top-ups) |
| Photos | Yes | Yes | App functionality (dispute evidence you pick) |
| Files and docs | Yes | Yes | App functionality (dispute evidence you pick) |
| Other in-app messages | Yes | Yes | Customer support |
| Voice or sound recordings | Yes, processed ephemerally | Yes | App functionality (only when a signed-in person presses Speak instead of typing or Fill by voice; Cloudflare's speech service turns the clip into words and it is not kept) |
| App interactions | Yes | Yes | Analytics, only after Accept |
| Device or other IDs | Yes | Yes | Alerts, analytics only after Accept |

Not collected: location, contacts, calendar, SMS, call log, health, web history, installed apps, crash logs, full card numbers.

## Other Play answers

- Financial features declaration: a card account. Not a loan app, not an exchange, not a software wallet. The person who submits confirms this against the issuer agreement.
- Ads: none. Target age: 18 and over. Government app: no.
- Prize game (Android and web only, off until the team switches it on): free to enter, one try, every entry shows its rules, no purchase. Leave the game off until the rules page has been approved.
