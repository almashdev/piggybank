# The points of a holiday greeting go only to a country an Admin allows (REQ-088, 0141)

- Everybody who agreed to news gets the greeting in words. The points go only to a cardholder whose place is known and on the list `greeting_points_countries` (Canada at first; an Admin changes it under Campaigns, Holiday greetings).
- The place comes from what we already hold: the country the newest physical card was sent to, and the countries of the sign-ins used in the last 90 days. Each of them must be known and on the list. Nothing new is collected. The privacy notice names this use.
- Anybody else gets an email that does not name points. An email that is tried again checks the place again. The words of a holiday may not name points or rewards, because everybody reads them.
- The Admin page and the growth desk, on the website and in the app, count who would get points and who gets words only, before the switch is on.
- The points terms say "in some countries".
- Still off. An Admin switches it on after go-live, once the postal address is set.
- Table: `pb.country` (two letters and the name a sign-in keeps). Backward compatible: yes.
- Test: db/tests/99_holiday_greetings.sql, src/features/growth/greetings.test.ts.
