-- 0079 The words of the "Top-up seen" notice (REQ-084). A coin's usual time already starts with "about" ("about 2 minutes"), so
-- the notice read "About about 2 minutes" in the portal, the app, the email and the bot. Only the shipped words change: a text
-- an Admin has rewritten stays as it is.
update pb.notice_kind set body = '{confirmations} of {needed} confirmations. Usual time: {eta}.'
 where code = 'fund_detected' and body = '{confirmations} of {needed} confirmations. About {eta}.';
update pb.notice_kind set tg_body = '⏳ Top-up seen: {sent}. {confirmations}/{needed} confirmations. Usual time: {eta}.'
 where code = 'fund_detected' and tg_body = '⏳ Top-up seen: {sent}. {confirmations}/{needed} confirmations, about {eta}.';
update app.schema_marker set version = 79, applied_at = now();
