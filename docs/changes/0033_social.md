# 0033: social publishing

Migration `db/migrations/0033_social.sql`, DB test `db/tests/33_social.sql`, code test `src/integrations/social/social.test.ts`. New code (CARD_SPEC 7): no reference platform row covers it.

| Part | What changed |
|---|---|
| Model | `social_channel`, `social_pillar` (mix and second-approval pillars), `social_disclaimer`, `social_phrase`, `social_calendar`, `social_idea`, `social_post`, `social_variant`, `social_approval`, `social_paid`, `social_metric`, `social_spend` |
| Linter | `_social_render`: the exact text per channel (UTM links, hashtags, disclaimers the writer cannot remove), length, blocked phrases, "no fees" without the 4%, made-up scarcity, X link cost, Meta paid without permission, Telegram quiet hours, TikTok disclosure |
| Calendar | `_social_generate` on the 20th (`social_tick`): cadence slots, pillars by share, last month's results move each pillar by up to 10 points, with the reason |
| Approval | Per post and per channel, for the exact text hash; a second approval (owner or compliance, another person) for fees, rewards, promotions, giveaways, paid and overridden phrases; an edit after approval goes back to review |
| Publishing | `social_due` (never without the approval record; missed slots; kill switch and automatic pause on a major outage; manual tasks for TikTok before its audit), `social_done` (post id kept once, backoff, X spend and cap alert, expired tokens), `social_channel_state`, metrics, report |
| Paid | Boost, ad or partnership requests: a second Admin, never the UK, EU or Australia, Meta only with written permission |
| Door | 13 entries; `/a_social_pause` in the bot |
