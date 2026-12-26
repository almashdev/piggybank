-- A security notice said its first sentence twice: once as the title, where a phone cuts it after 80 letters, and once as the text.
update pb.notice_kind set title = 'Security notice' where code = 'card_security';

update app.schema_marker set version = 118, applied_at = now();
