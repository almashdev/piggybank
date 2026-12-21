-- 0062: the welcome prize game shows the kit's cookie jar (almash REQ-111, kit 0.45). The default title said "Spin";
-- a title still at the old default becomes "Guess the cookies for a welcome prize". A title an Admin changed is left alone.
-- Prizes and chances are untouched: the database draws the prize, the jar is for show. Backward compatible: only a setting changes.
update pb.setting set value = '"Guess the cookies for a welcome prize"' where key = 'game_title' and value = '"Spin for a welcome prize"';

update app.schema_marker set version = 62, applied_at = now();
