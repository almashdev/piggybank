# 0015 automatic answers wait for a person (release 44 port)

Release: R4 (part 1). Migration `db/migrations/0015_r44_auto_reply_wait.sql`, DB test `db/tests/15_r44_auto_reply_wait.sql`. Kit 0.1.4 re-vendored.

What: when a staff member replied to the same customer in the last 30 minutes (setting `auto_reply_wait_minutes`), on the Telegram inbox or the website chat, matched by the customer's lead and their visit, the Telegram out-of-hours reply is not sent and the website chat's AI hands the chat to a person instead of answering. A staff reply in a website chat already hands that chat to a person. Also: on a phone the portal menu is a Menu button that opens over the page and always closes (Esc too).

Source: the reference platform's release 43 (the AI waits 30 minutes after a person replied) and release 44 (2814: matched by address, person, account and booking; a staff message in the live chat hands it to the person), and its release 44 phone menu fix. Not ported, and why: the shared phone line, browser calls, hub leads and hiring (PiggyBank is separate from the platform backend), Sales own leads (no Sales role here), owner statements, availability and insurer documents (none here).
