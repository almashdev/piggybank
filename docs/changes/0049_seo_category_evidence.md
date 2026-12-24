# 0049: merchant category pages open by evidence (REQ-086)

Migration `db/migrations/0049_seo_category_evidence.sql`, DB test `db/tests/41_seo_category_evidence.sql`.

- A category page may be indexed once the card has enough settled purchases in it: settings `seo_category_min_payments` (3) and `seo_category_days` (90).
- The function returns category names only: never an amount, a merchant or a person. The page never says a category is accepted. Record written December 24, 2026.
