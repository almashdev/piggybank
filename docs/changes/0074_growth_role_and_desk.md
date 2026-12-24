# 0074: the growth role and its desk (REQ-081)

- A new staff role, `growth`. The door has an allow-list for it (`app.role_door`): what is not listed is refused, whatever the page shows. Alerts about people no longer reach this role; the ones that open a growth, social or visitors page do.
- The growth desk: this week's jobs (made each Monday from `pb.growth_routine`), a backlinks and listings tracker whose live pages are looked at every 7 days, a log for the business profile and the ChatGPT profile, a log of where AI answer engines name us, community posts that an Admin approves, channel codes and sign-ups by channel, and the Search Console summary.
- Channel codes: `/r/ref_x` on the site, `start=ref_tg` in the bot. The first channel stays with the visitor, the lead and the account. Email sign-ups now carry the visit's tags too (before, only Telegram sign-ups did).
- Campaigns have a send date, an approval and a test email to yourself. Holiday drafts are made 21 days ahead. An approved campaign starts on its day from 10:00 Toronto; one that missed its day goes back to a draft with a to-do.
- Visitors carry a two-letter country. No address is stored.
- Patched functions: `door`, `_staff_alert`, `_push`, `_staff_phone`, `_staff_invite`, `_staff_set_role`, `_adm_social_media_rules`, `_campaign_save`, `_campaign_set`, `_campaigns`, `_lead_first_touch`, `_holder_first_touch`, `tg_inbound`, `track`, `_visitors`.
- Backward compatible: new columns are nullable and the previous image runs on this schema.
- Tests: db/tests/74_growth.sql. Schema marker 0074.

## For staff
- **Growth desk**: jobs of the week, links, profiles, AI answers, community posts, channels, search and campaigns in one place.
- **Visitors** shows a map of the countries visits come from.
- **Campaigns** can be planned for a day, tested on yourself and approved ahead.
