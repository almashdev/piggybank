# 0059 Social plan from the shared kit (REQ-008, REQ-078)

The monthly social calendar now uses the kit's plan (`sql/social-plan.sql.tmpl`, kit 0.43.0; `@almash/kit/social` 0.43.1). Built once, configured here.

- Hooks: the cadence (X and Threads every day, Instagram, Facebook, TikTok and the Telegram channel four days a week, written in two passes), the pillar mix tuned by last month's results, the ideas, the posting time per channel (`social_times`), the staff name beside a decision, and the calendar's reasons.
- An approved plan post becomes a post in the approval queue (status review), so the linter, the disclaimers and the approval of the exact text (with a second approval where needed) still come before publishing. The channels of one idea on one day share one post. The queue moves the plan back: a text approved there approves the plan post with the approver's name, sent back makes it a draft, published marks it posted with its link, missed sets it aside. A caption edited in the queue becomes the plan's caption. A missed slot is not approved again.
- Only a post to post by hand (or a failed one) offers Mark as posted, and it needs the link; every other post goes out by itself.
- Copy: every 0033 calendar post, with its id and state (a draft or a post sent back is a draft, missed is set aside, published is posted, the rest approved). The migration stops if one is missing. Hand-written posts stay outside the plan.
- Door: `social_plan` (staff read), `social_plan_decide` (save and write again for every staff member; approve, set aside, mark posted and approve all for Admins and social approvers). The kit's tables and functions have no grant to the server role.
- Pages: Admin and staff Social get a Monthly plan tab (web: `SocialPlanView`; app: the kit's words and actions). The Calendar button moved there.
- Next release drops `app._social_generate(date, uuid)`.

Test: `db/tests/33_social.sql` (the plan, cadence, times, roles, the move to the queue and back, posted only after approval, no direct call).
