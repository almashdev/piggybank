# 0035: social media files, sign-up attribution and the engagement inbox

Migration `db/migrations/0035_social_media_attribution_inbox.sql`, DB test `db/tests/35_social_growth.sql`, code tests `src/integrations/social/media.test.ts` and `social.test.ts`. New code (CARD_SPEC 7.1, 7.4, 7.5): no reference platform row covers it.

| Part | What changed |
|---|---|
| Media | `social_post.media_type, media_bytes, media_secs, media_sha256`; door `social_media_set`, `social_media_clear`, `social_media_rules`, `social_media_file`; the linter blocks an image or video post with no file or the wrong kind; the file hash is part of the text hash, so a new file sends an approved post back to review; `social_due` skips a post with no file and hands the publisher the key, type and link life |
| Settings | `social_media_max_image_mb` 8, `social_media_max_video_mb` 64, `social_media_max_video_secs` 90, `social_media_link_secs` 900, `social_auto_reply_on` true, `social_reply_hours` 4 |
| Attribution | `utm_content` on every post link; `app.track` keeps the first tagged visit; `lead.first_utm`, `cardholder.first_utm`, `cardholder.signup_post` (triggers); the report and the queue count sign-ups and first top-ups per post; the nightly pull stores the live count |
| Inbox | `social_inbox`, `social_faq`; `_social_route` decides auto or staff; `social_inbox_put`, `social_inbox_due`, `social_inbox_done` (server); door `social_inbox`, `social_inbox_reply`, `social_inbox_close` |
| Door | 7 new entries (153 in all) |

Server and app: `/staff/social/media` (upload, remove), `/staff/social/media/[id]` (preview), `/api/social-media/[token]` (signed link, ranges), adapters send the file (X upload steps, Instagram image or Reel, Facebook photo or video, TikTok pull from URL), `pullInbox` job. `next.config.ts` raises the proxy body limit to 72 MB and `infra/site.caddy` lets `/staff/social/media` take 70 MB.

Open: the live inbox clients (Instagram, Facebook, X, TikTok) are not written, only the fakes; X media upload and TikTok URL pulling are unverified against the live APIs until the first keys.
