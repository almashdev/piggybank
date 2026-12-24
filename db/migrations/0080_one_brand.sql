-- 0080: the last pieces between the features of REQ-080 to REQ-084, now that they share one database.
-- No other system reads this database, so the numbers written for a shared hub go.
drop function app.hub_summary();

-- every number an Admin can type has a range (the rule of 0067), also the ones that came after it
update pb.setting s set lo = v.lo, hi = v.hi, whole = true, money = v.money
  from (values ('card_topup_max_usd', 0, 1000000, true), ('card_hold_days', 1, 60, true), ('card_auth_days', 1, 90, true), ('card_allow_once_min', 1, 60, true),
    ('bot_receipt_gap_min', 1, 1440, false), ('bot_digest_hour', 0, 23, false), ('tg_file_days', 1, 3650, false), ('lead_half_life_hours', 1, 720, false),
    ('account_delete_hold_days', 1, 90, false), ('terms_notice_days', 1, 365, false)) v(key, lo, hi, money) where s.key = v.key;
update app.schema_marker set version = 80, applied_at = now();
