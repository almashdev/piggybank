# Google Play data safety answers

Type these in Play Console, App content, Data safety.

- Is all data encrypted in transit? **Yes.**
- Can people ask for deletion? **Yes**: in the app (More, Delete account) and at https://piggybank.cards/delete-account.
- Is data shared with third parties? **Yes, only to run the service**: the card issuer (card and payment data), the delivery company (name and address of a physical card) and AI services run by Cloudflare and Anthropic (messages you write to us, to write answers). Google counts these as service providers, so the answer in the form is **No sharing**.

| Data type | Collected | Optional | Why |
|---|---|---|---|
| Email address | Yes | No | Account management, app functionality |
| Name | Yes | Yes | App functionality (physical card parcel) |
| Address | Yes | Yes | App functionality (physical card parcel) |
| User IDs | Yes | No | Account management |
| Purchase history | Yes | No | App functionality |
| Other financial info | Yes | No | App functionality (balance, top-ups) |
| Photos | Yes | Yes | App functionality (a picture you pick: dispute evidence; for the team also social posts and bug reports) |
| Videos | Yes | Yes | App functionality (a video you pick, the same uses) |
| Files and docs | Yes | Yes | App functionality (dispute evidence you pick) |
| Other in-app messages | Yes | Yes | Customer support |
| Voice or sound recordings | Yes, processed ephemerally | Yes | App functionality (only when a signed-in person presses Speak instead of typing or Fill by voice; Cloudflare's speech service turns the clip into words and it is not kept) |
| App interactions | Yes | No | Analytics: public pages opened. Without Accept they are counted under a number that changes daily |
| Crash logs | Yes | No | App functionality: error words, screen, phone system and app version, addresses and long numbers masked |
| Device or other IDs | Yes | Yes | Alerts, analytics only after Accept |

Not collected: location, contacts, calendar, SMS, call log, health, web history, installed apps, full card numbers.

## Other Play answers

- Financial features declaration: a card account. Not a loan app, not an exchange, not a software wallet. The person who submits confirms this against the issuer agreement.
- Ads: none. Target age: 18 and over. Government app: no. Category: Finance. Content rating questionnaire: no violence, sexual content or gambling; support chat with the company only.
- Permissions asked at the moment of use: camera, microphone, notifications, fingerprint. Location and photo library permissions are blocked in `app.json`.
- Prize game (Android and web only, off until the team switches it on): free to enter, one try, every entry shows its rules, no purchase. Leave the game off until the rules page has been approved.
