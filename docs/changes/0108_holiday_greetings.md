# 0108: a greeting on every holiday, with a small gift of points (REQ-088)

From the kit's holiday greetings (kit 0.85.0), written for this database. **Off** until an Admin switches it on. It stays off until somebody checked the promotion rules for readers in the UK, the EU and Australia: we do not store a person's country, so they cannot be left out.

- On each of 25 holidays, 10:00 to 18:00 Toronto, one email to every cardholder who ticked the news box. Once a person and holiday, never late. A day of remembrance has the words only.
- Nobody gets one who unsubscribed, bounced or complained, who has an open case or dispute, a restricted account or a balance below zero, or whose account is being deleted. No test account, nobody of the team.
- Nothing goes while the postal address is empty or campaign emails a day are 0, nor on a day a campaign goes. Greetings use at most half of the day's emails (the lower of the two limits in Settings, Usage) and count as campaign emails.
- Points: 100, straight into the account, once for each holiday, to people whose last card payment is recent enough that the points stay longer than 30 days. They change no tier and do not keep other points longer. A change of the number waits for a second Admin. The points terms name the gift.
- No promo code. A code holds a percent, but no limit in dollars and no limit of one use for each person.
- Fixed on the way: a news email sent by SES could not be recorded as sent, so it stayed queued and would go again every minute. It is recorded now. News emails also wait behind sign-in links and receipts.

Tables: `pb.greeting_holiday`, `greeting_date`, `greeting_run`, `greeting_send`; column `pb.points_lot.gift_key`. Settings: `greeting_on`, `greeting_points`. Job: `greetings`. Email: `holiday_greeting`.
Backward compatible: yes. Migration 0109 brings the guides.
Test: db/tests/99_holiday_greetings.sql.

## For staff
- Admin, **Campaigns**, **Holiday greetings**: switch greetings on or off, set the points, and change the words or the day of each holiday.
- The growth desk shows the same list to read.
