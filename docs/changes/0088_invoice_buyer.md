# 0088: an invoice always names its buyer (REQ-050)

- An account that came from Telegram, or one that was deleted, has no email. Its invoice showed "null" to the partner business. It now reads "Cardholder (no email)" on the page, in the PDF and in the app.

Test: db/tests/88_invoice_buyer.sql.
