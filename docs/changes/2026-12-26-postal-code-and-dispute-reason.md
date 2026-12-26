# A card goes only to a real postal code, and a dispute starts on no reason

REQ-084 (platform REQ-135), found by using every page by hand on a phone. No migration.

- A physical card could be ordered and paid for with the postal code "XXXX". Canada, the USA, the UK and eight more countries now check how the code is written, on the site and in the app. Countries without a fixed form are not checked.
- The dispute form started on "I did not make this payment", which freezes the card at once. A person with a late parcel could freeze their card by not looking. It now starts on nothing and asks what happened.
- A business that types a price above 1,000,000 reads that it is too high, in place of "Enter an amount above zero".

Test: src/features/card/address.test.ts.
