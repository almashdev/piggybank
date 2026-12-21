# 0062: cookie jar welcome prize game (almash REQ-111, CarmaCars REQ-1250)

- The `/play` welcome prize now reveals the prize through the kit's cookie jar (kit 0.45.1 `games/Jar`): the server draws the prize as before, then the visitor picks one of three guesses and the jar counts up. Every play still wins the prize the database drew. No new prizes, discounts or chances.
- A game title still at the old default ("Spin for a welcome prize") becomes "Guess the cookies for a welcome prize"; a title an Admin changed is left alone.
- Code: `src/features/play/PlayReveal.tsx`, `ActionForm` `reveal`, `playAction` returns the prize.
- Test: db/tests/07_careers_games.sql (the title). Schema marker 0062.

## For cardholders
- The welcome prize game is now "Guess the cookies": guess how many are in the jar and your prize shows. The prize and the emailed code are the same as before.
