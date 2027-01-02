# A staff form in the app gets the keys its field asks for (REQ-093, kit 0.124.1)

- The forms of the team pass "default" for every plain field, and that beat the keys the label asks for: a phone number or an email address opened the letter keyboard. The label decides now when a field names no keyboard of its own.
- A long box, a password and a field that names its keyboard keep theirs.
- Kit 0.124.1 in the site and the app.
- Test: apps/piggybank-native/src/sim.test.ts.
