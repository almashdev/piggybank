-- 0067: access and approvals (REQ-076). Two-person limits that cannot be split or switched off by one Admin,
-- approvals that show old and new values, settings with ranges, account closing that never strands money, sign-in links
-- that need a tap, proof of the person before a sign-in setting changes, PIN reset, a session list and passkeys.
-- docs/changes/0067_access_and_approvals.md says which part answers which finding.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ================================================================ 1. settings: limits, choices and a second Admin
alter table pb.setting add column lo numeric, add column hi numeric, add column whole boolean not null default false,
  add column choices text[], add column pattern text, add column hint text, add column money boolean not null default false,
  add constraint setting_range check (lo is null or hi is null or lo <= hi);
comment on column pb.setting.money is 'A change waits for a second Admin.';

insert into pb.setting (key, value, label, grp, kind) values
  ('account_change_hold_hours', '24', 'Hours money actions wait after a PIN reset or a change of email', 'card security', 'number'),
  ('card_new_per_day', '5', 'New virtual cards one person may make in a day', 'card security', 'number'),
  ('signin_links_per_hour', '2000', 'Sign-in links sent in one hour, all people together', 'account', 'number'),
  ('signin_links_old_app_per_hour', '60', 'Sign-in links in one hour for app versions without the bot check', 'account', 'number')
on conflict (key) do nothing;

update pb.setting s set lo = v.lo, hi = v.hi, whole = v.whole, money = v.money
  from (values
  ('account_change_hold_hours', 24, 336, true, true), ('card_new_per_day', 1, 100, true, true), ('signin_links_per_hour', 50, 1000000, true, false), ('signin_links_old_app_per_hour', 0, 10000, true, false),
  ('view_as_minutes', 1, 240, true, false), ('card_broadcast_per_day', 0, 20, true, false), ('card_broadcast_per_min', 1, 1500, true, false),
  ('card_case_decision_bdays', 1, 30, true, false), ('card_case_reply_hours', 1, 72, true, false), ('card_pause_max_days', 1, 365, true, false),
  ('card_dispute_days', 30, 540, true, false), ('card_evidence_max_files', 1, 10, true, false), ('card_evidence_max_mb', 1, 15, true, false),
  ('card_fund_fee_bps', 0, 2000, true, true), ('card_low_balance_usd', 0, 10000, false, false), ('card_quote_lock_min', 1, 60, true, true),
  ('card_rate_move_bps', 0, 1000, true, true), ('card_step_up_usd', 0, 5000, false, true), ('card_two_person_usd', 0, 10000, false, true),
  ('card_leaderboard_size', 3, 100, true, false), ('card_referral_active_usd', 0, 10000, false, true), ('card_referral_alert_days', 0, 14, true, false),
  ('card_referral_burst', 1, 1000, true, false), ('card_referral_due_days', 1, 60, true, true), ('card_referral_pay_days', 0, 60, true, true),
  ('card_concierge_multiplier', 0, 5, false, true), ('card_merch_multiplier', 0, 5, false, true), ('card_merchant_loop_refunds', 1, 50, true, false),
  ('card_point_value_cents', 0, 5, false, true), ('card_points_daily_review', 100, 1000000, true, true), ('card_points_expiry_months', 1, 60, true, false),
  ('card_points_min_redeem', 0, 1000000, true, true), ('card_points_unlock_days', 0, 60, true, true), ('card_redeem_undo_min', 0, 60, true, false),
  ('card_3ds_seconds', 60, 900, true, false), ('card_address_purge_days', 1, 365, true, false), ('card_money_ops_per_10min', 1, 100, true, true),
  ('card_pin_lock_min', 5, 1440, true, true), ('card_pin_tries', 3, 10, true, true), ('card_recovery_hold_hours', 24, 336, true, true),
  ('card_reveal_per_hour', 1, 60, true, true), ('card_reveal_seconds', 10, 300, true, false), ('card_downgrade_grace_days', 0, 365, true, false),
  ('card_physical_first_usd', 0, 500, false, true), ('card_physical_usd', 0, 500, false, true), ('card_vault_units', 0, 100000, true, false),
  ('card_wind_down_days', 30, 365, true, false), ('card_wind_down_months', 1, 60, true, false), ('chat_idle_close_minutes', 5, 1440, true, false),
  ('pay_confirmations', 1, 100, true, true), ('quote_minutes', 5, 10080, true, false), ('game_days_between', 0, 365, true, false),
  ('data_check_later_hours', 1, 720, true, false), ('lead_unassigned_minutes', 1, 1440, true, false), ('ledger_card_fee_bps', 0, 1000, true, false),
  ('ledger_card_fee_cents', 0, 1000, false, false), ('api_hourly_max', 1, 100000, true, false), ('licence_day', 1, 28, true, false),
  ('licence_due_days', 1, 90, true, false), ('risk_flag_score', 1, 100, true, false), ('notice_keep_days', 30, 3650, true, false),
  ('notify_tg_per_day', 0, 100, true, false), ('referral_cookie_days', 1, 365, true, false), ('digest_hour_utc', 0, 23, true, false),
  ('remind_business_hours', 1, 168, true, false), ('remind_quote_minutes', 1, 1440, true, false), ('remind_support_hours', 1, 168, true, false),
  ('review_ask_days', 1, 90, true, false), ('gsc_inspect_max', 0, 2000, true, false), ('indexnow_daily_max', 0, 10000, true, false),
  ('seo_category_days', 7, 730, true, false), ('seo_category_min_payments', 1, 1000, true, false), ('seo_min_facts', 1, 50, true, false),
  ('social_media_link_secs', 60, 3600, true, false), ('social_media_max_image_mb', 1, 30, true, false), ('social_media_max_video_mb', 1, 1000, true, false),
  ('social_media_max_video_secs', 1, 3600, true, false), ('social_reply_hours', 1, 72, true, false), ('social_x_cap_usd', 0, 10000, false, false),
  ('social_x_link_cents', 0, 1000, false, false), ('social_x_post_cents', 0, 1000, false, false), ('auto_reply_wait_minutes', 0, 1440, true, false),
  ('support_hours_from', 0, 1440, true, false), ('support_hours_until', 0, 1440, true, false), ('bot_logins_per_10min', 1, 50, true, false),
  ('bot_updates_per_min', 5, 600, true, false), ('usage_ai_daily_max', 0, 100000, true, false), ('usage_campaign_daily_max', 0, 100000, true, false),
  ('usage_chat_daily_max', 0, 100000, true, false), ('usage_email_daily_max', 1, 1000000, true, false), ('usage_push_daily_max', 0, 1000000, true, false)
  ) v(key, lo, hi, whole, money) where s.key = v.key;
update pb.setting set money = true where key in ('card_screening_second_layer', 'card_program_mccs', 'card_preauth_mccs');
update pb.setting set choices = '{off,fake,live}' where key = 'issuer_mode';
update pb.setting set choices = '{fake,live}' where key in ('payments_mode', 'chat_ai_mode');
update pb.setting set choices = '{core,full}' where key = 'search_scope';
update pb.setting set choices = '{CAD,USD}' where key = 'ledger_currency';
update pb.setting s set pattern = v.p, hint = v.h from (values
  ('support_email', '^([^@\s]+@[^@\s]+\.[^@\s]{2,})?$', 'An email address, or empty.'),
  ('card_security_contact', '^([^@\s]+@[^@\s]+\.[^@\s]{2,})?$', 'An email address, or empty.'),
  ('telegram_bot', '^([A-Za-z0-9_]{5,32})?$', 'The bot name without @: 5 to 32 letters, digits or underscores.'),
  ('bot_official_handles', '^([A-Za-z0-9_]{5,32}(\s*,\s*[A-Za-z0-9_]{5,32})*)?$', 'Bot names without @, with commas between them.'),
  ('indexnow_key', '^([a-f0-9]{32})?$', '32 characters from 0 to 9 and a to f, or empty.'),
  ('card_home_country', '^[A-Z]{2}$', 'Two capital letters, for example US.'),
  ('card_physical_countries', '^[A-Z]{2}(\s*,\s*[A-Z]{2})*$', 'Two capital letters each, with commas between them.'),
  ('social_paid_blocked_geo', '^([A-Z]{2}(\s*,\s*[A-Z]{2})*)?$', 'Two capital letters each, with commas between them.'),
  ('card_program_mccs', '^([0-9]{4}(\s*,\s*[0-9]{4})*)?$', 'Four digits each, with commas between them, or empty.'),
  ('card_preauth_mccs', '^([0-9]{4}(\s*,\s*[0-9]{4})*)?$', 'Four digits each, with commas between them, or empty.'),
  ('terms_version', '^[A-Za-z0-9._-]{1,20}$', 'Up to 20 letters, digits, dots or hyphens. A new value asks everybody to accept again.'),
  ('staff_agreement_version', '^[A-Za-z0-9._-]{1,20}$', 'Up to 20 letters, digits, dots or hyphens. A new value asks the team to sign again.'),
  ('brand_name', '\S', 'This cannot be empty.'),
  ('social_tz', '^[A-Za-z_]+(/[A-Za-z_+0-9-]+){0,2}$', 'A time zone name, for example America/Toronto.'),
  ('social_times', '^\s*\{', 'One time for each channel, for example {"x": "12:30"}.')
  ) v(key, p, h) where s.key = v.key;

/** Checks a value against the setting's own rule and answers it as it is stored. Raises in plain words. */
create function app._setting_check(s pb.setting, v jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare n numeric; t text; j jsonb; r record;
begin
  if v is null then raise exception 'Enter a value.' using errcode = '22023'; end if;
  if s.key = 'social_times' and jsonb_typeof(v) = 'object' then v := to_jsonb(v::text); end if;
  if s.kind = 'switch' and jsonb_typeof(v) <> 'boolean' then raise exception 'Choose on or off.' using errcode = '22023'; end if;
  if s.kind = 'number' then
    if jsonb_typeof(v) <> 'number' then raise exception 'Enter a number.' using errcode = '22023'; end if;
    n := (v #>> '{}')::numeric;
    if n < s.lo or n > s.hi then raise exception '%: enter a number from % to %.', s.label, trim_scale(s.lo), trim_scale(s.hi) using errcode = '22023'; end if;
    if s.whole and n <> trunc(n) then raise exception '%: enter a whole number.', s.label using errcode = '22023'; end if;
  end if;
  if s.kind in ('text', 'longtext', 'url') then
    if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 4000 then raise exception 'Enter text of up to 4000 characters.' using errcode = '22023'; end if;
    t := v #>> '{}';
    if s.kind = 'url' and t <> '' and t !~ '^https://[^\s]+$' then raise exception 'Enter a full https address.' using errcode = '22023'; end if;
    if s.choices is not null and not t = any (s.choices) then raise exception '%: choose one of %.', s.label, array_to_string(s.choices, ', ') using errcode = '22023'; end if;
    if s.pattern is not null and t !~ s.pattern then raise exception '%: %', s.label, coalesce(s.hint, 'that value is not in the allowed form.') using errcode = '22023'; end if;
    if s.key = 'social_tz' and not exists (select 1 from pg_timezone_names where name = t) then raise exception '%: %', s.label, s.hint using errcode = '22023'; end if;
    if s.key = 'social_times' then
      begin j := t::jsonb; exception when others then j := null; end;
      if j is null or jsonb_typeof(j) <> 'object' then raise exception '%: %', s.label, s.hint using errcode = '22023'; end if;
      for r in select key, value from jsonb_each_text(j) loop
        if r.value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception '%: % needs a time like 12:30.', s.label, r.key using errcode = '22023'; end if;
      end loop;
      return j;
    end if;
  end if;
  return v;
end $$;
create function app._setting_words(s pb.setting, v jsonb) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select case when s.kind = 'switch' then case when v = 'true' then 'on' else 'off' end when coalesce(v #>> '{}', '') = '' then 'empty' else left(v #>> '{}', 90) end
$$;
revoke all on function app._setting_check(pb.setting, jsonb), app._setting_words(pb.setting, jsonb) from public, anon, authenticated, service_role;

create or replace function app._setting_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.setting; v jsonb;
begin
  select * into s from pb.setting where key = p ->> 'key' for update;
  if not found then raise exception 'No such setting.' using errcode = 'P0002'; end if;
  v := app._setting_check(s, p -> 'value');
  if v = s.value then return jsonb_build_object('ok', true, 'say', 'Nothing changed: that is already the value.'); end if;
  if s.money then
    if exists (select 1 from pb.card_approval where kind = 'setting' and decided_at is null and payload ->> 'key' = s.key) then
      raise exception 'A change to this setting already waits for a second Admin.' using errcode = '22023';
    end if;
    return app._approval(p_staff, 'setting', jsonb_build_object('key', s.key, 'value', v, 'old', s.value,
        'diff', jsonb_build_array(jsonb_build_object('label', s.label, 'old', app._setting_words(s, s.value), 'new', app._setting_words(s, v)))),
      'Setting "' || left(s.label, 90) || '" from ' || app._setting_words(s, s.value) || ' to ' || app._setting_words(s, v)) || jsonb_build_object('say', 'Waiting for a second Admin.');
  end if;
  update pb.setting set value = v, updated_at = now() where key = s.key;
  perform app._bump('settings');
  return jsonb_build_object('ok', true);
end $$;

create function app._setting_apply(p jsonb) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.setting;
begin
  select * into s from pb.setting where key = p ->> 'key' for update;
  if s.key is null or s.value is distinct from p -> 'old' then raise exception 'This setting was changed since the request. Refuse it and ask again.' using errcode = '22023'; end if;
  update pb.setting set value = app._setting_check(s, p -> 'value'), updated_at = now() where key = s.key;
  perform app._bump('settings');
end $$;
revoke all on function app._setting_apply(jsonb) from public, anon, authenticated, service_role;

create or replace function app._settings_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', s.key, 'value', s.value, 'label', s.label, 'grp', s.grp, 'kind', s.kind, 'updated_at', s.updated_at, 'min', s.lo, 'max', s.hi, 'whole', s.whole,
    'choices', s.choices, 'hint', s.hint, 'money', s.money, 'waiting', (select a.payload -> 'diff' -> 0 ->> 'new' from pb.card_approval a where a.kind = 'setting' and a.decided_at is null and a.payload ->> 'key' = s.key limit 1))
    order by s.grp, s.key), '[]') from pb.setting s;
$$;

-- ================================================================ 2. approvals: sums, old and new values, one at a time
alter table pb.card_approval drop constraint card_approval_kind_check;
alter table pb.card_approval add constraint card_approval_kind_check check (kind in ('adjust', 'deposit_release', 'tier_rules', 'broadcast', 'case_return', 'setting', 'concierge_refund'));
-- requests made twice before this release: the newest stays, the rest are refused
update pb.card_approval a set decided_at = now(), decided_by = requested_by, approved = false where decided_at is null and kind = 'deposit_release'
  and exists (select 1 from pb.card_approval b where b.kind = a.kind and b.decided_at is null and b.payload ->> 'id' = a.payload ->> 'id' and (b.created_at, b.id) > (a.created_at, a.id));
create unique index card_approval_one_open on pb.card_approval (kind, (coalesce(payload ->> 'id', payload ->> 'key'))) where decided_at is null and kind in ('deposit_release', 'setting', 'concierge_refund');

/** What one Admin, or everybody on one cardholder, moved by hand in 24 hours without a second Admin: the larger of the two, in cents. */
create function app._two_person_sum(p_staff uuid, p_holder uuid) returns bigint language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare a bigint; b bigint;
begin
  perform pg_advisory_xact_lock(hashtext('two_person_sum')); -- two corrections at once are added up, never both seen as the first
  select coalesce(sum(m.c) filter (where m.by_staff = p_staff), 0), coalesce(sum(m.c) filter (where m.cardholder_id = p_holder), 0) into a, b from (
    select x.by_staff, x.cardholder_id, abs(e.cents) as c from pb.money_txn x join pb.money_entry e on e.txn_id = x.id join pb.money_account m on m.id = e.account_id and m.kind = 'holder'
     where x.kind in ('admin_adjust', 'concierge_refund') and x.at > now() - interval '24 hours'
       and not exists (select 1 from pb.card_approval p where p.approved and (x.key = 'adjust:' || p.id or (p.kind = 'concierge_refund' and x.ref_id = p.payload ->> 'id')))
    union all -- points given back with a concierge refund, at the value they paid for
    select v.by_staff, v.cardholder_id, r.value_cents from pb.points_move v join pb.redemption r on r.kind = 'concierge' and r.ref_id = v.ref_id
     where v.kind = 'redeem_undo' and v.ref_type = 'concierge_request' and v.at > now() - interval '24 hours'
       and not exists (select 1 from pb.card_approval p where p.approved and p.kind = 'concierge_refund' and v.ref_id = p.payload ->> 'id')) m;
  return greatest(a, b);
end $$;
create function app._holder_name(p_id uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(regexp_replace(email::text, '^(.).*(@.*)$', '\1***\2'), '@' || telegram_username, left(id::text, 8)) from pb.cardholder where id = p_id
$$;
revoke all on function app._two_person_sum(uuid, uuid), app._holder_name(uuid) from public, anon, authenticated, service_role;

create or replace function app._adm_card_adjust(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v numeric := nullif(p ->> 'usd', '')::numeric; v_c bigint; h uuid := nullif(p ->> 'holder', '')::uuid; v_sum bigint;
begin
  if v is null or round(v * 100) = 0 then raise exception 'Enter the correction in dollars (negative takes money off).' using errcode = '22023'; end if;
  if length(coalesce(btrim(p ->> 'memo'), '')) < 5 then raise exception 'Say why in a few words.' using errcode = '22023'; end if;
  if not exists (select 1 from pb.cardholder where id = h) then raise exception 'That cardholder was not found.' using errcode = 'P0002'; end if;
  v_c := round(v * 100)::bigint; v_sum := app._two_person_sum(p_staff, h);
  if abs(v_c) + v_sum > app._setting_num('card_two_person_usd', 250) * 100 then
    return app._approval(p_staff, 'adjust', p || jsonb_build_object('diff', jsonb_build_array(jsonb_build_object('label', 'Balance', 'old', app._usd(app._bal(h)), 'new', app._usd(app._bal(h) + v_c)))),
      'Balance correction of ' || app._usd(v_c) || ' for ' || app._holder_name(h) || ': ' || left(p ->> 'memo', 120)
      || case when v_sum > 0 then '. With other corrections in 24 hours: ' || app._usd(abs(v_c) + v_sum) else '' end) || jsonb_build_object('say', 'Waiting for a second Admin.');
  end if;
  perform app._adjust_apply(p_staff, p);
  perform app._alert('balance_corrected', 'normal', 'A balance was corrected by ' || app._usd(v_c), coalesce((select name from pb.staff where id = p_staff), 'An Admin') || ' corrected ' || app._holder_name(h) || ': ' || (p ->> 'memo'),
    '/staff/cardholders/' || h, null, true);
  return jsonb_build_object('ok', true, 'say', 'Saved.');
end $$;

create or replace function app._adm_card_approvals(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'summary', a.summary, 'at', a.created_at, 'by', (select name from pb.staff where id = a.requested_by), 'mine', a.requested_by = p_staff,
      'diff', coalesce(a.payload -> 'diff', '[]'), 'holder', coalesce(a.payload ->> 'holder', (select d.cardholder_id::text from pb.fund_deposit d where a.kind = 'deposit_release' and d.id::text = a.payload ->> 'id')),
      'decided_at', a.decided_at, 'approved', a.approved, 'decider', (select name from pb.staff where id = a.decided_by)) order by a.decided_at is not null, a.created_at desc), '[]')
  from (select * from pb.card_approval order by decided_at is not null, created_at desc limit 100) a
$$;

select pg_temp.patch_fn('app._adm_card_approval_decide(uuid, jsonb)'::regprocedure, $o$if a.kind = 'adjust' then$o$,
  $n$if a.kind = 'setting' then perform app._setting_apply(a.payload);
  elsif a.kind = 'concierge_refund' then perform app._cg_refund_apply(a.requested_by, (a.payload ->> 'id')::uuid);
  elsif a.kind = 'adjust' then$n$);

create or replace function app._adm_card_deposit_release(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d pb.fund_deposit; v numeric; v_max numeric := app._setting_num('card_rate_move_bps', 200) / 10000;
begin
  select * into d from pb.fund_deposit where id = nullif(p ->> 'id', '')::uuid and status = 'held' for update;
  if d.id is null then raise exception 'No held deposit with that id.' using errcode = '22023'; end if;
  if exists (select 1 from pb.card_approval where kind = 'deposit_release' and decided_at is null and payload ->> 'id' = d.id::text) then
    raise exception 'This deposit already waits for a second Admin.' using errcode = '22023';
  end if;
  if coalesce(d.live_rate, 0) <= 0 then raise exception 'No market rate is stored for this deposit, so it cannot be released yet.' using errcode = '22023'; end if;
  v := coalesce(nullif(p ->> 'rate', '')::numeric, d.live_rate);
  if abs(v - d.live_rate) > d.live_rate * v_max then
    raise exception 'The rate must be within % percent of the market rate, %.', trim_scale(v_max * 100), trim_scale(d.live_rate) using errcode = '22023';
  end if;
  return app._approval(p_staff, 'deposit_release', jsonb_build_object('id', d.id, 'rate', v, 'diff', jsonb_build_array(
      jsonb_build_object('label', 'Rate (market, then this release)', 'old', trim_scale(d.live_rate)::text, 'new', trim_scale(v)::text),
      jsonb_build_object('label', 'Value before the fee', 'old', app._usd(floor(d.amount * d.live_rate * 100)::bigint), 'new', app._usd(floor(d.amount * v * 100)::bigint)))),
    'Release held deposit ' || trim_scale(d.amount) || ' ' || d.asset_id || ' for ' || app._holder_name(d.cardholder_id) || ' at rate ' || trim_scale(v) || ' (market ' || trim_scale(d.live_rate) || '), worth ' || app._usd(floor(d.amount * v * 100)::bigint) || ' before the fee')
    || jsonb_build_object('say', 'Waiting for a second Admin.');
end $$;
select pg_temp.patch_fn('app._adm_card_holder(uuid, jsonb)'::regprocedure, $o$'net_cents', d.net_cents, 'at', d.created_at)$o$,
  $n$'net_cents', d.net_cents, 'at', d.created_at, 'waiting', exists (select 1 from pb.card_approval a where a.kind = 'deposit_release' and a.decided_at is null and a.payload ->> 'id' = d.id::text))$n$);

/** The changes a tier proposal makes, checked: [{label, old, new}]. Raises in plain words when a value is out of range. */
create function app._tier_diff(p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p ->> 'key'); f record; v_raw text; v_new numeric; v_out jsonb := '[]'; w text[]; v_day bigint; v_month bigint; v_tx bigint;
begin
  for f in select * from (values
      ('points_per_usd', 'Points per $1', t.points_per_usd::numeric, 0, 20, false, false, false), ('monthly_cap_pts', 'Monthly points cap', t.monthly_cap_pts::numeric, 1, 10000000, true, true, false),
      ('referral_bps', 'Referral share (basis points)', t.referral_bps::numeric, 0, 500, true, false, false), ('limit_tx_usd', 'Payment limit', t.limit_tx_cents / 100.0, 1, 1000000, false, false, true),
      ('limit_day_usd', 'Day limit', t.limit_day_cents / 100.0, 1, 1000000, false, false, true), ('limit_month_usd', 'Month limit', t.limit_month_cents / 100.0, 1, 10000000, false, false, true),
      ('qualify_usd', '90-day spend to qualify', t.qualify_spend_90d_cents / 100.0, 0, 10000000, false, false, true), ('price_usd', 'Price', t.paid_price_cents / 100.0, 0, 100000, false, true, true),
      ('virtual_max', 'Virtual cards', t.virtual_max::numeric, 1, 50, true, false, false), ('support_hours', 'First reply within (hours)', t.support_hours::numeric, 1, 72, true, false, false)
    ) x(k, label, old, lo, hi, whole, can_empty, usd) loop
    if not p ? f.k then continue; end if;
    v_raw := btrim(coalesce(p ->> f.k, '')); v_new := null;
    if v_raw = '' then
      if not f.can_empty then continue; end if;
    else
      if v_raw !~ '^[0-9]{1,9}(\.[0-9]{1,4})?$' or v_raw::numeric not between f.lo and f.hi then raise exception '%: enter a number from % to %.', f.label, f.lo, f.hi using errcode = '22023'; end if;
      v_new := v_raw::numeric;
      if f.whole and v_new <> trunc(v_new) then raise exception '%: enter a whole number.', f.label using errcode = '22023'; end if;
    end if;
    if v_new is distinct from f.old then
      w := array(select case when x is null then 'none' when f.usd then app._usd(round(x * 100)::bigint) else trim_scale(x)::text end from unnest(array[f.old, v_new]) with ordinality u(x, i) order by i);
      v_out := v_out || jsonb_build_array(jsonb_build_object('label', f.label, 'old', w[1], 'new', w[2]));
    end if;
  end loop;
  if p ? 'perks' and p ->> 'perks' is distinct from t.perks then
    if length(p ->> 'perks') > 400 then raise exception 'Perks: use up to 400 characters.' using errcode = '22023'; end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('label', 'Perks', 'old', coalesce(nullif(t.perks, ''), 'none'), 'new', coalesce(nullif(p ->> 'perks', ''), 'none')));
  end if;
  v_tx := coalesce(app._json_cents(p, 'limit_tx_usd'), t.limit_tx_cents); v_day := coalesce(app._json_cents(p, 'limit_day_usd'), t.limit_day_cents); v_month := coalesce(app._json_cents(p, 'limit_month_usd'), t.limit_month_cents);
  if v_tx > v_day then raise exception 'The payment limit cannot be above the day limit.' using errcode = '22023'; end if;
  if v_day > v_month then raise exception 'The day limit cannot be above the month limit.' using errcode = '22023'; end if;
  return v_out;
end $$;
revoke all on function app._tier_diff(jsonb) from public, anon, authenticated, service_role;

create or replace function app._adm_card_tier_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.card_tier := app._tier(p ->> 'key'); v_from date; v_diff jsonb;
begin
  if t.key is null then raise exception 'Choose piglet, truffle or vault.' using errcode = '22023'; end if;
  begin v_from := nullif(btrim(p ->> 'effective_from'), '')::date; exception when others then raise exception 'Enter the date as year, month, day.' using errcode = '22023'; end;
  if v_from < current_date then raise exception 'A change takes effect today or later, never in the past.' using errcode = '22023'; end if;
  v_diff := app._tier_diff(p);
  if v_diff = '[]' then raise exception 'Nothing is different from the rules in force. Change a value first.' using errcode = '22023'; end if;
  return app._approval(p_staff, 'tier_rules', p || jsonb_build_object('diff', v_diff), t.name || ' tier rules from ' || coalesce(to_char(v_from, 'FMMonth DD, YYYY'), 'today') || ': '
    || (select string_agg((x ->> 'label') || ' ' || (x ->> 'old') || ' to ' || (x ->> 'new'), '; ') from jsonb_array_elements(v_diff) x)) || jsonb_build_object('say', 'Waiting for a second Admin.');
end $$;
-- an empty price means "not for sale", as the form says; before, it kept the old price
select pg_temp.patch_fn('app._tier_rules_apply(uuid, jsonb)'::regprocedure, $o$coalesce(app._json_cents(p, 'price_usd'), t.paid_price_cents)$o$,
  $n$case when p ? 'price_usd' then app._json_cents(p, 'price_usd') else t.paid_price_cents end$n$);

-- ================================================================ 3. to-dos: an Admin's work stays with the Admins and closes with the work
alter table pb.todo add column admin_only boolean not null default false;
create function app._todo_tier() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  new.admin_only := new.admin_only or coalesce(new.url, '') ~ '^/admin' or coalesce(new.dedupe, '') ~ '^(appr|caseret):' or coalesce(new.source, '') in ('finance', 'crash', 'self_healing', 'ledger', 'ledger_failed', 'licensing');
  return new;
end $$;
create trigger todo_tier before insert or update of url, source, dedupe on pb.todo for each row execute function app._todo_tier();
update pb.todo set source = source;

/** Why a to-do cannot be ticked off by hand (its work is still open), or null. */
create function app._todo_held(t pb.todo) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case
    when t.done_at is not null or t.dedupe is null then null
    when t.dedupe like 'appr:%' and exists (select 1 from pb.card_approval a where 'appr:' || a.id = t.dedupe and a.decided_at is null) then 'Closes when a second Admin approves or refuses.'
    when t.dedupe like 'caseret:%' and exists (select 1 from pb.card_case k where 'caseret:' || k.id = t.dedupe and k.return_status = 'pending') then 'Closes when the return is marked paid.'
    when t.dedupe like 'delete:%' and exists (select 1 from pb.cardholder c where 'delete:' || c.id = t.dedupe and c.status = 'active') then 'Closes when the account is closed.'
  end
$$;
create function app._todo_mine(p_staff uuid, p jsonb) returns pb.todo language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.todo;
begin
  select * into t from pb.todo where id = nullif(p ->> 'id', '')::uuid for update;
  if t.admin_only and not exists (select 1 from pb.staff where id = p_staff and role in ('admin', 'super_admin')) then raise exception 'That to-do is for administrators.' using errcode = '42501'; end if;
  return t;
end $$;
revoke all on function app._todo_tier(), app._todo_held(pb.todo), app._todo_mine(uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function app._todos(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'url', t.url, 'source', t.source, 'due', t.due, 'created_at', t.created_at,
    'done_at', t.done_at, 'snoozed_until', t.snoozed_until, 'held', app._todo_held(t)) order by t.created_at desc), '[]')
    from (select * from pb.todo where (not admin_only or exists (select 1 from pb.staff where id = p_staff and role in ('admin', 'super_admin')))
       and ((p ->> 'show' = 'done' and done_at is not null)
       or (coalesce(p ->> 'show', 'open') = 'open' and done_at is null and (snoozed_until is null or snoozed_until < now()))) order by created_at desc limit 300) t;
$$;
create or replace function app._todo_done(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.todo := app._todo_mine(p_staff, p); v text := app._todo_held(t);
begin
  if v is not null then raise exception '%', v using errcode = '22023'; end if;
  update pb.todo set done_at = now(), done_by = p_staff where id = t.id and done_at is null;
  perform app._bump('todos');
  return jsonb_build_object('ok', true);
end $$;
create or replace function app._todo_snooze(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.todo := app._todo_mine(p_staff, p);
begin
  update pb.todo set snoozed_until = now() + interval '1 day' where id = t.id and done_at is null;
  perform app._bump('todos');
  return jsonb_build_object('ok', true);
end $$;
select pg_temp.patch_fn('app._dashboard(uuid, jsonb)'::regprocedure, $o$from pb.todo where done_at is null and (snoozed_until is null or snoozed_until < now())$o$,
  $n$from pb.todo where done_at is null and (snoozed_until is null or snoozed_until < now()) and (not admin_only or current_setting('app.staff_role', true) in ('admin', 'super_admin'))$n$);

-- ================================================================ 4. closing and reopening an account
/** What still has to be finished before an account can close, in plain words; empty when nothing. */
create function app._close_blocks(p_id uuid) returns text[] language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select array_remove(array[
    case when app._bal(p_id) <> 0 then 'a balance of ' || app._usd(app._bal(p_id)) end,
    case when app._held(p_id) <> 0 then app._usd(app._held(p_id)) || ' held for payments' end,
    (select count(*) || ' top-up' || case when count(*) > 1 then 's' else '' end || ' not finished' from pb.fund_deposit where cardholder_id = p_id and status in ('detected', 'confirming', 'held', 'needs_ok', 'refund_requested') having count(*) > 0),
    (select count(*) || ' open dispute' || case when count(*) > 1 then 's' else '' end from pb.dispute where cardholder_id = p_id and status in ('submitted', 'sent', 'merchant_response') having count(*) > 0),
    (select count(*) || ' open case' || case when count(*) > 1 then 's' else '' end from pb.card_case where cardholder_id = p_id and (status in ('open', 'waiting_on_you') or return_status = 'pending') having count(*) > 0),
    (select app._usd(sum(cents)::bigint) || ' of referral pay not paid yet' from pb.referral_earning where referrer_id = p_id and status in ('pending', 'held') having sum(cents) > 0),
    case when exists (select 1 from pb.concierge_request q join pb.payment y on y.request_id = q.id where q.cardholder_id = p_id and q.status = 'quoted') then 'a concierge payment on its way' end,
    case when exists (select 1 from pb.redemption where cardholder_id = p_id and status = 'requested') then 'a points order on its way' end,
    case when exists (select 1 from pb.card_case where cardholder_id = p_id and legal_hold) then 'a legal hold' end
  ], null)
$$;
create function app._cards_end(p_holder uuid) returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.card; n int := 0;
begin
  for k in update pb.card set status = 'terminated', frozen_by = null, terminated_at = now(), terminated_reason = 'closed' where cardholder_id = p_holder and status <> 'terminated' returning * loop
    perform app._icmd('term:' || k.id, 'terminate', p_holder, k.id, jsonb_build_object('reason', 'closed')); n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function app._close_blocks(uuid), app._cards_end(uuid) from public, anon, authenticated, service_role;

create or replace function app._cardholder_close(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v text[]; n int;
begin
  select * into c from pb.cardholder where id = nullif(p ->> 'id', '')::uuid for update;
  if c.id is null then raise exception 'No such cardholder.' using errcode = 'P0002'; end if;
  if p ? 'confirm' and lower(btrim(p ->> 'confirm')) <> 'close' then raise exception 'Type close to confirm.' using errcode = '22023'; end if;
  if c.status = 'closed' then return jsonb_build_object('ok', true, 'say', 'This account is already closed.'); end if;
  perform app._bal_lock(c.id);
  v := app._close_blocks(c.id);
  if cardinality(v) > 0 then raise exception 'This account cannot close yet. It still has %.', array_to_string(v, ', ') using errcode = '22023'; end if;
  n := app._cards_end(c.id);
  update pb.concierge_request set status = 'cancelled' where cardholder_id = c.id and status in ('requested', 'quoted');
  update pb.cardholder set status = 'closed' where id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null;
  delete from pb.card_snapshot where cardholder_id = c.id;
  perform app._todo_close('delete:' || c.id);
  perform app._audit_write('cardholder_closed', 'cardholder', c.id::text, jsonb_build_object('cards_ended', n));
  return jsonb_build_object('ok', true, 'say', 'Closed. Cards ended at the issuer: ' || n || '.');
end $$;
create function app._cardholder_reopen(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder;
begin
  select * into c from pb.cardholder where id = nullif(p ->> 'id', '')::uuid for update;
  if c.id is null then raise exception 'No such cardholder.' using errcode = 'P0002'; end if;
  if c.status = 'active' then return jsonb_build_object('ok', true, 'say', 'This account is already open.'); end if;
  if c.email is null and c.telegram_user_id is null then raise exception 'This account has no email or Telegram left to sign in with: it was joined to another account.' using errcode = '22023'; end if;
  update pb.cardholder set status = 'active', deletion_requested_at = null where id = c.id;
  perform app._audit_write('cardholder_reopened', 'cardholder', c.id::text, '{}');
  return jsonb_build_object('ok', true, 'say', 'Open again. Ended cards stay ended: the person makes a new one.');
end $$;
revoke all on function app._cardholder_reopen(uuid, jsonb) from public, anon, authenticated, service_role;
insert into app.door_entry (call, name, fn) values ('admin_do', 'cardholder_reopen', '_cardholder_reopen');
select pg_temp.patch_fn('app._cardholder_get(uuid, jsonb)'::regprocedure, $o$'terms_accepted', c.terms_accepted$o$, $n$'terms_accepted', c.terms_accepted, 'close_blocks', to_jsonb(app._close_blocks(c.id))$n$);

-- ================================================================ 5. promo codes, redirects, partner admins, the team
select pg_temp.patch_fn('app._promo_save(uuid, jsonb)'::regprocedure, $o$nullif(p ->> 'expires_at', '')::timestamptz)$o$,
  $n$case when p ->> 'expires_at' ~ '^\d{4}-\d\d-\d\d$' then ((p ->> 'expires_at')::date + 1)::timestamp at time zone 'America/Toronto' - interval '1 second' else nullif(p ->> 'expires_at', '')::timestamptz end)$n$);

create or replace function app._redirect_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text; n int := 0;
begin
  if coalesce(p ->> 'to', '') = '' then delete from pb.redirect where from_path = p ->> 'from';
  else
    if p ->> 'from' = p ->> 'to' then raise exception 'A page cannot redirect to itself.' using errcode = '22023'; end if;
    v := regexp_replace(p ->> 'to', '[?#].*$', '');
    while v is not null loop
      if v = p ->> 'from' then raise exception 'That makes a loop: % would come back to itself.', p ->> 'from' using errcode = '22023'; end if;
      n := n + 1;
      if n > 20 then raise exception 'That chain of redirects is too long.' using errcode = '22023'; end if;
      v := (select regexp_replace(to_path, '[?#].*$', '') from pb.redirect where from_path = v);
    end loop;
    insert into pb.redirect (from_path, to_path) values (p ->> 'from', p ->> 'to') on conflict (from_path) do update set to_path = excluded.to_path;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function app._business_member_add(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_email citext := app._email_norm(p ->> 'email')::citext; v_c uuid;
begin
  if coalesce((p ->> 'remove')::boolean, false) then
    delete from pb.business_member m using pb.cardholder c where m.business_id = (p ->> 'business_id')::uuid and m.cardholder_id = c.id and (c.email = v_email or c.id::text = p ->> 'member');
    if not found then raise exception 'That person is not an admin of this business.' using errcode = 'P0002'; end if;
    perform app._bump('concierge');
    return jsonb_build_object('ok', true);
  end if;
  if v_email is null then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  insert into pb.cardholder (email, is_test) values (v_email, v_email like '%@example.test') on conflict (email) do nothing;
  select id into v_c from pb.cardholder where email = v_email;
  insert into pb.business_member (business_id, cardholder_id) values ((p ->> 'business_id')::uuid, v_c) on conflict do nothing;
  perform app._bump('concierge');
  return jsonb_build_object('ok', true);
end $$;
-- a save that names only the status keeps the origins
select pg_temp.patch_fn('app._business_save(uuid, jsonb)'::regprocedure, $o$allowed_origins = v_origins, status$o$, $n$allowed_origins = case when p ? 'origins' then v_origins else allowed_origins end, status$n$);
select pg_temp.patch_fn('app._concierge_admin(uuid, jsonb)'::regprocedure, $o$'members', (select coalesce(jsonb_agg(c.email order by c.email), '[]')$o$,
  $n$'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', coalesce(c.email::text, app._holder_name(c.id))) order by c.email), '[]') from pb.business_member m join pb.cardholder c on c.id = m.cardholder_id where m.business_id = b.id),
        'members', (select coalesce(jsonb_agg(c.email order by c.email), '[]')$n$);
select pg_temp.patch_fn('app._concierge_admin(uuid, jsonb)'::regprocedure, $o$jsonb_agg(app._cg_json(r, false) order by$o$,
  $n$jsonb_agg(app._cg_json(r, false) || jsonb_build_object('paid_from', r.paid_from, 'refund_waiting', exists (select 1 from pb.card_approval a where a.kind = 'concierge_refund' and a.decided_at is null and a.payload ->> 'id' = r.id::text)) order by$n$);

select pg_temp.patch_fn('app._staff_list(uuid, jsonb)'::regprocedure, $o$'enrolled', s.totp_confirmed_at is not null,$o$,
  $n$'enrolled', s.totp_confirmed_at is not null, 'engagement', s.engagement, 'social_approver', s.social_approver, 'compliance', s.compliance, 'locked', coalesce(s.locked_until > now(), false),$n$);
create function app._staff_flags_set(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if jsonb_typeof(p -> 'social_approver') is distinct from 'boolean' and jsonb_typeof(p -> 'compliance') is distinct from 'boolean' then raise exception 'Choose yes or no.' using errcode = '22023'; end if;
  update pb.staff set social_approver = coalesce((p ->> 'social_approver')::boolean, social_approver), compliance = coalesce((p ->> 'compliance')::boolean, compliance) where id = nullif(p ->> 'id', '')::uuid;
  if not found then raise exception 'No such staff member.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok', true);
end $$;
insert into app.door_entry (call, name, fn) values ('super_do', 'staff_flags_set', '_staff_flags_set');

-- a team member who is suspended, moved to another role or loses the second step also loses every open "view as"
create function app._staff_view_as_end() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if new.status is distinct from old.status or new.role is distinct from old.role or (old.totp_confirmed_at is not null and new.totp_confirmed_at is null) then
    update pb.cardholder_session set revoked_at = now() where view_as_staff = new.id and revoked_at is null;
  end if;
  return null;
end $$;
revoke all on function app._staff_flags_set(uuid, jsonb), app._staff_view_as_end() from public, anon, authenticated, service_role;
create trigger staff_view_as_end after update on pb.staff for each row execute function app._staff_view_as_end();

-- wrong second-step codes count for the person, over every sign-in: the 10th in 15 minutes locks the second step for 15 minutes
alter table pb.staff add column second_locked_until timestamptz;
select pg_temp.patch_fn('app.totp_fail(uuid)'::regprocedure, $o$  perform app._audit_write('second_factor_failed'$o$,
  $n$  if not app._rate('totpstaff:' || s.staff_id, 9, interval '15 minutes') then
    update pb.staff set second_locked_until = now() + interval '15 minutes' where id = s.staff_id;
    update pb.session set revoked_at = now(), revoke_reason = 'second_factor_failures' where revoked_at is null and (id = p_sid or (staff_id = s.staff_id and aal = 'aal1'));
    v_ended := true;
    perform app._staff_alert('Team sign-in locked for 15 minutes', coalesce((select name from pb.staff where id = s.staff_id), 'A team member') || ' had 10 wrong second-step codes. Whoever tried knew the password: ask them to change it.',
      '/admin/staff', 'totplock:' || s.staff_id || ':' || to_char(now(), 'YYYYMMDDHH24'));
  end if;
  perform app._audit_write('second_factor_failed'$n$);
select pg_temp.patch_fn('app.totp_pass(uuid, bigint, text[])'::regprocedure, $o$  if st.totp_secret_enc is null then$o$,
  $n$  if st.second_locked_until > now() then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  if st.totp_secret_enc is null then$n$);
select pg_temp.patch_fn('app.recovery_use(uuid, text)'::regprocedure, $o$  update pb.staff_recovery_code set used_at$o$,
  $n$  if exists (select 1 from pb.staff where id = s.staff_id and second_locked_until > now()) then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  update pb.staff_recovery_code set used_at$n$);
select pg_temp.patch_fn('app._staff_list(uuid, jsonb)'::regprocedure, 'coalesce(s.locked_until > now(), false)', 'coalesce(greatest(s.locked_until, s.second_locked_until) > now(), false)');

-- ================================================================ 6. concierge money
alter table pb.invoice alter column buyer_email drop not null, add column refunded_at timestamptz;
alter table pb.referral_commission drop constraint referral_commission_status_check;
alter table pb.referral_commission add constraint referral_commission_status_check check (status in ('owed', 'paid', 'void')), add column voided_at timestamptz;
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('concierge_payment_extra', true, 'concierge', 'We received a payment we did not expect', 'A payment for {offer} arrived, but {why}. Our team will put it right with you.', '/account/concierge',
   'We received a payment for {offer}, but {why}. Our team will put it right with you.', true, true, true);
update pb.notice_kind set link = '/account/security' where code = 'card_security';
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot) values
  ('sign_in_alert', true, 'account', 'New sign-in to your account', '{device}, {country}, {time}. Not you? Sign out every session in Security.', '/account/security', '🔐 New sign-in to your PiggyBank account: {device}, {country}, {time}. Not you? Tap the button, or open Security and sign out every session.', true, true, true)
on conflict (code) do nothing;

select pg_temp.patch_fn('app._op_concierge_pay(pb.cardholder, jsonb)'::regprocedure, $o$  v_total := round(r.amount * 100)::bigint;$o$,
  $n$  if r.token not in ('USDT', 'USDC', 'DAI', 'PYUSD', 'USD') then raise exception 'This quote is in %, so it cannot be paid from your dollar balance. Pay it to the address on this page.', r.token using errcode = '22023'; end if;
  if exists (select 1 from pb.payment where request_id = r.id) then raise exception 'A payment for this order has already been seen. Wait for it to confirm, or ask support.' using errcode = '22023'; end if;
  v_total := round(r.amount * 100)::bigint;$n$);
select pg_temp.patch_fn('app._op_concierge_pay(pb.cardholder, jsonb)'::regprocedure, $o$paid_points = nullif(v_pts, 0) where id = r.id;$o$,
  $n$paid_points = nullif(v_pts, 0) where id = r.id;
  perform app._invoice_issue(r.id);
  perform app._referral_order(r.id);$n$);
select pg_temp.patch_fn('app._invoice_issue(uuid)'::regprocedure, $o$r.amount, r.pay_amount, r.token, r.network,$o$,
  $n$r.amount, case when r.paid_from in ('balance', 'points', 'mixed') then r.amount else r.pay_amount end, r.token, case when r.paid_from in ('balance', 'points', 'mixed') then 'card balance' else r.network end,$n$);

select pg_temp.patch_fn('app.cg_cancel(uuid, uuid)'::regprocedure, $o$begin
  update pb.concierge_request$o$, $n$begin
  perform 1 from pb.concierge_request where id = p_request and cardholder_id = c.id for update;
  if exists (select 1 from pb.payment y join pb.concierge_request q on q.id = y.request_id where q.id = p_request and q.cardholder_id = c.id and q.status in ('requested', 'quoted')) then
    raise exception 'A payment for this order has already been seen, so it cannot be cancelled here. Ask support.' using errcode = '22023';
  end if;
  update pb.concierge_request$n$);

-- a transfer for an order that is closed, or already paid another way, is kept, with a to-do and a word to the customer
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure, $o$if not found or r.status not in ('quoted', 'paid') then$o$, $n$if not found or r.status not in ('quoted', 'paid', 'expired', 'cancelled', 'declined') then$n$);
select pg_temp.patch_fn('app.pay_seen(uuid, text, numeric, integer, numeric)'::regprocedure, $o$  if v_status = 'mismatch' then$o$,
  $n$  if v_status = 'confirmed' and (r.status in ('expired', 'cancelled', 'declined') or (r.status = 'paid' and (r.paid_from in ('balance', 'points', 'mixed')
       or exists (select 1 from pb.payment a join pb.payment b on b.request_id = a.request_id and b.id > a.id where a.request_id = r.id and a.status = 'confirmed' and b.txid = p_txid)))) then
    if app._cev(r.cardholder_id, 'concierge_payment_extra', jsonb_build_object('offer', coalesce((select title from pb.offer where id = r.offer_id), 'your request'),
         'why', case when r.status = 'paid' then 'the order was already paid' else 'the request was already closed' end), 'cgextra:' || p_txid)
       or not exists (select 1 from pb.todo where dedupe = 'payextra:' || p_txid) then
      perform app._staff_alert(case when r.status = 'paid' then 'A concierge order was paid twice' else 'A payment arrived for a closed concierge order' end,
        trim_scale(round(p_amount, 6)) || ' ' || r.token || ' for ' || coalesce((select title from pb.offer where id = r.offer_id), 'an order') || '. Send it back, or make a new quote with the customer.', '/admin/concierge', 'payextra:' || p_txid);
    end if;
  elsif v_status = 'mismatch' then$n$);
select pg_temp.patch_fn('app.pay_match(text, text, text, numeric, integer, numeric, timestamptz)'::regprocedure, $o$  insert into pb.payment (network, token, txid,$o$,
  $n$  -- a late or second transfer: the exact amount of a quote of the last 30 days, made no later than the transfer
  select id into p.request_id from pb.concierge_request where token = upper(p_token) and network = lower(p_network) and pay_amount = v_amt and status in ('paid', 'expired', 'cancelled', 'declined') and quoted_at > now() - interval '30 days' and p_at >= quoted_at - interval '2 minutes' order by quoted_at desc limit 1;
  if found then
    r := app.pay_seen(p.request_id, p_txid, p_amount, p_confirmations, p_fiat) || jsonb_build_object('kind', 'request', 'request_id', p.request_id);
    update pb.payment set chain_at = p_at where txid = p_txid;
    return r;
  end if;
  insert into pb.payment (network, token, txid,$n$);
-- a receiving address stays watched for 30 days after its last quote, so a late transfer is always seen
select pg_temp.patch_fn('app.pay_routes()'::regprocedure, $o$from pb.concierge_request where status = 'quoted' union$o$,
  $n$from pb.concierge_request where address is not null and (status = 'quoted' or quoted_at > now() - interval '30 days') union$n$);

create function app._cg_refund_apply(p_staff uuid, p_id uuid) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; m pb.referral_commission;
begin
  select * into r from pb.concierge_request where id = p_id and status = 'paid' and paid_from in ('balance', 'points', 'mixed') for update;
  if r.id is null then raise exception 'That order is no longer paid from a card balance.' using errcode = '22023'; end if;
  if r.paid_cents > 0 then perform app._post('cgref:' || r.id, 'concierge_refund', r.cardholder_id, 'concierge_request', r.id::text, 'Concierge refund',
    jsonb_build_array(jsonb_build_object('k', 'concierge', 'c', -r.paid_cents), jsonb_build_object('k', 'holder', 'h', r.cardholder_id, 'c', r.paid_cents)), p_staff); end if;
  if r.paid_points > 0 then insert into pb.points_move (cardholder_id, delta, kind, ref_type, ref_id, by_staff, note) values (r.cardholder_id, r.paid_points, 'redeem_undo', 'concierge_request', r.id::text, p_staff, 'Concierge refund'); end if;
  update pb.concierge_request set status = 'cancelled' where id = r.id;
  update pb.invoice set refunded_at = now() where request_id = r.id and refunded_at is null;
  update pb.referral_commission set status = 'void', voided_at = now() where request_id = r.id and status = 'owed';
  select * into m from pb.referral_commission where request_id = r.id and status = 'paid';
  if m.id is not null then perform app._todo('A refunded order already paid its partner: take ' || trim_scale(m.amount) || ' ' || m.token || ' off the next payout', '/admin/referrals', 'finance', 'commback:' || m.id); end if;
  perform app._cev(r.cardholder_id, 'card_refund', jsonb_build_object('amount', app._usd(coalesce(r.paid_cents, 0)), 'merchant', 'PiggyBank concierge', 'balance', app._usd(app._bal(r.cardholder_id)), 'points', coalesce(r.paid_points, 0)), 'cgref:' || r.id);
  perform app._bump('concierge');
end $$;
revoke all on function app._cg_refund_apply(uuid, uuid) from public, anon, authenticated, service_role;
create or replace function app._adm_card_concierge_refund(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; v bigint;
begin
  select * into r from pb.concierge_request where id = nullif(p ->> 'id', '')::uuid and status = 'paid' and paid_from in ('balance', 'points', 'mixed') for update;
  if r.id is null then raise exception 'That order was not paid from a card balance.' using errcode = '22023'; end if;
  if exists (select 1 from pb.card_approval where kind = 'concierge_refund' and decided_at is null and payload ->> 'id' = r.id::text) then raise exception 'This refund already waits for a second Admin.' using errcode = '22023'; end if;
  v := coalesce(r.paid_cents, 0) + coalesce((select sum(value_cents) from pb.redemption where kind = 'concierge' and ref_id = r.id::text), 0);
  if v + app._two_person_sum(p_staff, r.cardholder_id) > app._setting_num('card_two_person_usd', 250) * 100 then
    return app._approval(p_staff, 'concierge_refund', jsonb_build_object('id', r.id, 'holder', r.cardholder_id, 'diff', jsonb_build_array(
        jsonb_build_object('label', 'Balance', 'old', app._usd(app._bal(r.cardholder_id)), 'new', app._usd(app._bal(r.cardholder_id) + coalesce(r.paid_cents, 0))),
        jsonb_build_object('label', 'Points given back', 'old', '0', 'new', coalesce(r.paid_points, 0)::text))),
      'Concierge refund of ' || app._usd(v) || ' to ' || app._holder_name(r.cardholder_id) || ' for ' || left(coalesce((select title from pb.offer where id = r.offer_id), 'an order'), 100)) || jsonb_build_object('say', 'Waiting for a second Admin.');
  end if;
  perform app._cg_refund_apply(p_staff, r.id);
  perform app._alert('concierge_refunded', 'normal', 'A concierge order was refunded: ' || app._usd(v), coalesce((select name from pb.staff where id = p_staff), 'An Admin') || ' refunded ' || app._holder_name(r.cardholder_id) || '.', '/admin/concierge', null, true);
  return jsonb_build_object('ok', true, 'say', 'Refunded.');
end $$;
update app.door_entry set call = 'admin_do' where call = 'staff_do' and name = 'card_concierge_refund';
select pg_temp.patch_fn('app._invoice_json(pb.invoice, boolean)'::regprocedure, $o$'description', i.description,$o$, $n$'description', i.description, 'refunded_at', i.refunded_at,$n$);

-- the books: a refunded invoice and a voided commission are posted back, once, after their own entry
select pg_temp.patch_fn('app.ledger_extra_due(integer)'::regprocedure, $o$  ) d order by$o$,
  $n$    union all select 'invref:' || v.id, 40, v.id::text from pb.invoice v where v.refunded_at is not null and exists (select 1 from app.journal j where j.source_key = 'inv:' || v.id) and not exists (select 1 from app.journal j where j.source_key = 'invref:' || v.id)
    union all select 'commvoid:' || c.id, 50, c.id::text from pb.referral_commission c where c.status = 'void' and exists (select 1 from app.journal j where j.source_key = 'comm:' || c.id) and not exists (select 1 from app.journal j where j.source_key = 'commvoid:' || c.id)
  ) d order by$n$);
select pg_temp.patch_fn('app.ledger_extra_post(text, integer, text)'::regprocedure, $o$  else raise exception 'No posting rule$o$,
  $n$  elsif p_o = 40 then
    select * into v from pb.invoice where id = p_i::uuid;
    v_day := (v.issued_at at time zone 'America/Toronto')::date; -- the rate of the day it was sold, so the two entries cancel out
    v_total := app.ledger_base(round(v.total * 100)::bigint, app.ledger_currency(), v_day); v_tax := least(app.ledger_base(round(v.tax_amount * 100)::bigint, app.ledger_currency(), v_day), v_total);
    perform app.ledger_post(p_key, 'invoice_refund', (v.refunded_at at time zone 'America/Toronto')::date, v.number, 'Concierge invoice ' || v.number || ' refunded',
      jsonb_build_array(jsonb_build_object('a', '1100', 'cents', -v_total), jsonb_build_object('a', '2100', 'cents', v_tax), jsonb_build_object('a', '4010', 'cents', v_total - v_tax)));
  elsif p_o = 50 then
    select * into c from pb.referral_commission where id = p_i::bigint;
    v_amt := app.ledger_base(round(c.amount * 100)::bigint, app.ledger_currency(), (c.created_at at time zone 'America/Toronto')::date);
    perform app.ledger_post(p_key, 'commission_void', (coalesce(c.voided_at, now()) at time zone 'America/Toronto')::date, 'commission ' || c.id, 'Referral commission taken back: the order was refunded',
      jsonb_build_array(jsonb_build_object('a', '5100', 'cents', -v_amt), jsonb_build_object('a', '2000', 'party', c.partner_id, 'cents', v_amt)));
  else raise exception 'No posting rule$n$);

select pg_temp.patch_fn('app.ch_review_save(uuid, uuid, integer, text)'::regprocedure, $o$  if p_rating is null or$o$,
  $n$  if exists (select 1 from pb.business_member where business_id = r.business_id and cardholder_id = c.id) then raise exception 'You help run this business, so you cannot review it.' using errcode = '22023'; end if;
  if p_rating is null or$n$);

-- ================================================================ 7. cards: the PIN counter, new cards, a lost card under a freeze
select pg_temp.patch_fn('app._pin_gate(pb.cardholder, jsonb, text, bigint)'::regprocedure, $o$begin
  if p_cents is not null and c.money_out_hold_until$o$, $n$begin
  select * into c from pb.cardholder where id = c.id for update; -- tries sent together are counted one by one
  if p_cents is not null and c.money_out_hold_until$n$);
select pg_temp.patch_fn('app._pin_gate(pb.cardholder, jsonb, text, bigint)'::regprocedure, 'After a recovery sign-in, money actions wait', 'After a recovery sign-in, a PIN reset or a change of email, money actions wait');
select pg_temp.patch_fn('app._pin_gate(pb.cardholder, jsonb, text, bigint)'::regprocedure, 'Set your 6-digit PIN in Settings first.', 'Set your 6-digit PIN on the Security page first.');
create or replace function app._weak_pin(p text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p !~ '^[0-9]{6}$' or p ~ '^(.)\1{5}$' or p ~ '^(..)\1{2}$' or p ~ '^(...)\1$' or position(p in '012345678901234') > 0 or position(p in '987654321098765') > 0
    or p in ('112233', '000001', '111222', '159753')
$$;
select pg_temp.patch_fn('app._op_card_new(pb.cardholder, jsonb)'::regprocedure, $o$  k := app._new_card($o$,
  $n$  perform 1 from pb.cardholder where id = c.id for update;
  if c.restricted_case is not null then raise exception 'Your cards are frozen while we look at your account, so a new card has to wait. Open your case to see what happens next.' using errcode = '22023'; end if;
  if (select count(*) from pb.card where cardholder_id = c.id and kind <> 'physical' and replaces is null and created_at > now() - interval '1 day') >= app._setting_num('card_new_per_day', 5) then
    raise exception 'You can make % new cards a day. Try again tomorrow.', app._setting_num('card_new_per_day', 5) using errcode = '22023';
  end if;
  k := app._new_card($n$);
select pg_temp.patch_fn('app._op_lost_gone(pb.cardholder, jsonb)'::regprocedure, $o$    n := app._new_card(c, 'virtual',$o$,
  $n$    if c.restricted_case is not null or k.frozen_by in ('admin', 'system', 'issuer') then
      perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Card ' || app._card_label(k) || ' was ended as lost.'), 'lost:' || k.id);
      return jsonb_build_object('ok', true, 'say', '✅ The lost card is ended for good. It was frozen for a check, so a new card has to wait until the check is over. Open your cases or ask support.',
        'recent', (select coalesce(jsonb_agg(app._tx_json(t) order by t.auth_at desc), '[]') from (select * from pb.card_tx where card_id = k.id and status in ('settled', 'pending') order by auth_at desc limit 10) t),
        'physical_usd', app._setting_num('card_physical_usd', 15));
    end if;
    n := app._new_card(c, 'virtual',$n$);

-- ================================================================ 8. who is asking: the proof before a sign-in setting changes
alter table pb.cardholder drop constraint cardholder_has_login;
alter table pb.cardholder add column recovered_at timestamptz,
  add constraint cardholder_has_login check (email is not null or telegram_user_id is not null or status = 'closed' or recovered_at is not null);
alter table pb.cardholder_session add column device text check (length(device) <= 80), add column place text check (length(place) <= 60), add column proved_at timestamptz;

/** What this person must show before a sign-in setting changes: pin, password (its hash, for the server to check) or fresh (a sign-in of the last 15 minutes). */
create function app.ch_prove_need(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if c.pin_hash is not null then return jsonb_build_object('need', 'pin'); end if;
  if c.password_hash is not null then return jsonb_build_object('need', 'password', 'password_hash', c.password_hash); end if;
  return jsonb_build_object('need', 'fresh', 'fresh', (select created_at > now() - interval '15 minutes' from pb.cardholder_session where id = p_sid));
end $$;
/** The proof: {pin} checked here, or {pw_ok} checked by the server. It lasts 5 minutes and one change. Wrong tries are counted and kept. */
create function app.ch_prove(p_sid uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); e text;
begin
  if exists (select 1 from pb.cardholder_session where id = p_sid and view_as_staff is not null) then raise exception 'This is a read-only view. Nothing was changed.' using errcode = '25006'; end if;
  if c.pin_hash is not null then
    perform set_config('app.via', 'web', true);
    e := app._pin_gate(c, p, 'account_change');
    if e is not null then return jsonb_build_object('ok', false, 'error', e); end if;
  elsif c.password_hash is not null then
    if c.pw_locked_until > now() then return jsonb_build_object('ok', false, 'error', 'Too many wrong passwords. Try again in 15 minutes.'); end if;
    if not coalesce((p ->> 'pw_ok')::boolean, false) then
      if not app._rate('chpwprove:' || c.id, 4, interval '15 minutes') then update pb.cardholder set pw_locked_until = now() + interval '15 minutes' where id = c.id; end if;
      return jsonb_build_object('ok', false, 'error', 'That is not your current password.');
    end if;
  else return jsonb_build_object('ok', true);
  end if;
  update pb.cardholder_session set proved_at = now() where id = p_sid;
  return jsonb_build_object('ok', true);
end $$;
create function app._need_proof(p_sid uuid, c pb.cardholder) returns void language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.cardholder_session;
begin
  select * into s from pb.cardholder_session where id = p_sid;
  if s.view_as_staff is not null then return; end if; -- read only: the write itself is refused
  if s.proved_at > now() - interval '5 minutes' then update pb.cardholder_session set proved_at = null where id = p_sid; return; end if;
  if c.pin_hash is not null then raise exception 'Enter your PIN to continue.' using errcode = 'PB401'; end if;
  if c.password_hash is not null then raise exception 'Enter your current password to continue.' using errcode = '42501'; end if;
  if s.created_at > now() - interval '15 minutes' then return; end if;
  raise exception 'Sign out and sign in again first. For your safety this change needs a sign-in of the last 15 minutes, or a PIN.' using errcode = '42501';
end $$;
revoke all on function app._need_proof(uuid, pb.cardholder) from public, anon, authenticated, service_role;

select pg_temp.patch_fn('app.ch_password_set(uuid, text)'::regprocedure, $o$  update pb.cardholder set password_hash = p_hash$o$, $n$  perform app._need_proof(p_sid, c);
  update pb.cardholder set password_hash = p_hash$n$);
select pg_temp.patch_fn('app.ch_password_remove(uuid)'::regprocedure, $o$  update pb.cardholder set password_hash = null$o$, $n$  perform app._need_proof(p_sid, c);
  update pb.cardholder set password_hash = null$n$);
select pg_temp.patch_fn('app.ch_tg_link_start(uuid, text)'::regprocedure, $o$  insert into pb.cardholder_tg_token$o$, $n$  perform app._need_proof(p_sid, c);
  insert into pb.cardholder_tg_token$n$);
select pg_temp.patch_fn('app.ch_tg_unlink(uuid)'::regprocedure, $o$  update pb.cardholder set telegram_user_id = null$o$,
  $n$  if c.email is null then raise exception 'Add an email address first, so you can still sign in.' using errcode = '22023'; end if;
  perform app._need_proof(p_sid, c);
  if c.telegram_user_id is not null then
    perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Telegram was disconnected from your account.'), 'tgoff:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  end if;
  update pb.cardholder set telegram_user_id = null$n$);

-- a change of email: the new address confirms it, then it waits; the old address can stop it
alter table pb.cardholder_email_change add column cancel_hash text unique check (cancel_hash ~ '^[0-9a-f]{64}$'), add column apply_at timestamptz, add column applied_at timestamptz, add column cancelled_at timestamptz;
create index cardholder_email_change_due on pb.cardholder_email_change (apply_at) where applied_at is null and cancelled_at is null and apply_at is not null;
create or replace function app.ch_email_change_start(p_sid uuid, p_new text, p_token_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid); v_new citext := coalesce(app._email_norm(p_new), '')::citext;
begin
  if v_new !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(v_new) > 254 then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if v_new = c.email then raise exception 'That is already your email address.' using errcode = '22023'; end if;
  if not app._rate('chemail:' || c.id, 3, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  perform app._need_proof(p_sid, c);
  delete from pb.cardholder_email_change where cardholder_id = c.id and applied_at is null;
  insert into pb.cardholder_email_change (token_hash, cardholder_id, new_email, expires_at) values (p_token_hash, c.id, v_new, now() + interval '60 minutes');
  return jsonb_build_object('old', c.email, 'new', v_new, 'hours', case when c.email is null then 0 else app._setting_num('account_change_hold_hours', 24) end);
end $$;
/** An account that only exists because its address was typed somewhere: nobody ever signed in to it or used it. */
create function app._holder_unused(o pb.cardholder) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select o.last_sign_in_at is null and o.password_hash is null and o.status = 'active' and o.telegram_user_id is null
    and not exists (select 1 from pb.business_member where cardholder_id = o.id) and not exists (select 1 from pb.concierge_request where cardholder_id = o.id)
    and not exists (select 1 from pb.support_message where cardholder_id = o.id)
$$;
create function app._email_change_apply(e pb.cardholder_email_change) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; o pb.cardholder;
begin
  select * into c from pb.cardholder where id = e.cardholder_id and status = 'active' for update;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into o from pb.cardholder where email = e.new_email and id <> c.id;
  if found then
    if not app._holder_unused(o) then return jsonb_build_object('ok', false, 'taken', true); end if;
    delete from pb.cardholder where id = o.id;
  end if;
  update pb.cardholder set email = e.new_email, is_test = e.new_email like '%@example.test',
    money_out_hold_until = greatest(coalesce(money_out_hold_until, now()), now() + make_interval(hours => app._setting_num('account_change_hold_hours', 24)::int)) where id = c.id;
  update pb.cardholder_email_change set applied_at = now() where token_hash = e.token_hash;
  if c.email is not null then update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null; end if;
  perform app._audit_write('cardholder_email_changed', 'cardholder', c.id::text, '{}');
  return jsonb_build_object('ok', true, 'old', c.email, 'new', e.new_email);
end $$;
revoke all on function app._holder_unused(pb.cardholder), app._email_change_apply(pb.cardholder_email_change) from public, anon, authenticated, service_role;
drop function app.ch_email_change_finish(text);
/** The new address is confirmed. p_cancel_hash: the token of the link that goes to the old address and stops the change. */
create function app.ch_email_change_finish(p_token_hash text, p_cancel_hash text default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.cardholder_email_change; c pb.cardholder; o pb.cardholder; v timestamptz; v_h int := app._setting_num('account_change_hold_hours', 24)::int;
begin
  update pb.cardholder_email_change set used_at = now() where token_hash = p_token_hash and used_at is null and cancelled_at is null and expires_at > now() returning * into e;
  if not found then return jsonb_build_object('ok', false); end if;
  select * into c from pb.cardholder where id = e.cardholder_id and status = 'active' for update;
  if not found then return jsonb_build_object('ok', false); end if;
  if c.email is null then return app._email_change_apply(e); end if; -- the first address of an account that had none
  select * into o from pb.cardholder where email = e.new_email;
  if found and not app._holder_unused(o) then return jsonb_build_object('ok', false, 'taken', true); end if;
  v := now() + make_interval(hours => v_h);
  update pb.cardholder_email_change set apply_at = v, cancel_hash = p_cancel_hash where token_hash = e.token_hash;
  update pb.cardholder set money_out_hold_until = greatest(coalesce(money_out_hold_until, now()), v) where id = c.id;
  perform app._audit_write('cardholder_email_change_waiting', 'cardholder', c.id::text, jsonb_build_object('until', v));
  return jsonb_build_object('ok', true, 'waiting', true, 'at', v, 'hours', v_h, 'old', c.email, 'new', e.new_email);
end $$;
/** Changes whose wait is over: applied here; the answer names who gets the email. */
create function app.ch_email_change_due() returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.cardholder_email_change; r jsonb; v jsonb := '[]';
begin
  for e in select * from pb.cardholder_email_change where apply_at <= now() and applied_at is null and cancelled_at is null order by apply_at limit 100 for update skip locked loop
    r := app._email_change_apply(e);
    if (r ->> 'ok')::boolean then v := v || jsonb_build_array(r); else update pb.cardholder_email_change set cancelled_at = now() where token_hash = e.token_hash; end if;
  end loop;
  return v;
end $$;
/** The old address stops the change: nothing moves and every session ends. */
create function app.ch_email_change_stop(p_cancel_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare e pb.cardholder_email_change;
begin
  update pb.cardholder_email_change set cancelled_at = now() where cancel_hash = p_cancel_hash and applied_at is null and cancelled_at is null returning * into e;
  if not found then return jsonb_build_object('ok', false); end if;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = e.cardholder_id and revoked_at is null;
  perform app._cev(e.cardholder_id, 'card_security', jsonb_build_object('what', 'The change of your email address was stopped and every browser was signed out.'), 'emailstop:' || e.token_hash);
  perform app._audit_write('cardholder_email_change_stopped', 'cardholder', e.cardholder_id::text, '{}');
  return jsonb_build_object('ok', true);
end $$;
select pg_temp.patch_fn('app.job_purge()'::regprocedure, $o$delete from pb.cardholder_email_change where expires_at < now() - interval '7 days';$o$,
  $n$delete from pb.cardholder_email_change where expires_at < now() - interval '7 days' and (apply_at is null or applied_at is not null or cancelled_at is not null);
  delete from pb.pin_reset where expires_at < now() - interval '1 day';
  delete from pb.passkey_challenge where expires_at < now() - interval '1 day';$n$);

-- ================================================================ 9. sign-in links: no account row before the link is opened, limits a stranger cannot use up
alter table pb.cardholder_login alter column cardholder_id drop not null, add column email citext, add constraint cardholder_login_who check (cardholder_id is not null or email is not null);
create trigger email_guard before insert or update of email on pb.cardholder_login for each row execute function app._email_guard('email');
drop function app.ch_login_start(text, text, text);
/** p_via: web, app (it solved the challenge) or app_old (it did not: a small shared limit). p_known: the device mark of this browser. */
create function app.ch_login_start(p_email text, p_token_hash text, p_ip_key text, p_via text default 'web', p_known text default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_email citext := coalesce(app._email_norm(p_email), '')::citext; c pb.cardholder;
begin
  if app.issuer_state() ->> 'mode' = 'off' then raise exception 'The cardholder portal is not open yet.' using errcode = '22023'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if not app._rate('chlogin-ip:' || coalesce(p_ip_key, '-'), 5, interval '1 hour') then raise exception 'Too many tries. Wait an hour, then ask for a new link.' using errcode = '22023'; end if;
  select * into c from pb.cardholder where email = v_email;
  -- a browser that signed in to this account before has its own count, so a stranger who types the address never blocks it
  if c.id is not null and p_known ~ '^[0-9a-f]{64}$' and exists (select 1 from pb.holder_signal where cardholder_id = c.id and kind = 'device' and value_hash = p_known) then
    if not app._rate('chlogin-dev:' || c.id || ':' || left(p_known, 16), 5, interval '1 hour') then raise exception 'Too many tries. Wait an hour, then ask for a new link.' using errcode = '22023'; end if;
  elsif not app._rate('chlogin:' || v_email || ':' || coalesce(p_ip_key, '-'), 3, interval '1 hour') or not app._rate('chlogin:' || v_email, 10, interval '1 hour') then
    raise exception 'Too many tries for this address. Use the newest link in your inbox, or wait an hour.' using errcode = '22023';
  end if;
  if p_via = 'app_old' and not app._rate('chlogin-old', app._setting_num('signin_links_old_app_per_hour', 60)::int, interval '1 hour') then
    perform app._alert('signin_links_old_app', 'normal', 'Sign-in links from old app versions reached their limit', 'The hourly limit for app versions without the bot check is used up. The website and the newest app keep working.', '/admin/settings', 'linkold:' || to_char(now(), 'YYYYMMDDHH24'), true);
    return jsonb_build_object('send', false, 'error', 'busy_old');
  end if;
  if not app._rate('chlogin-all', app._setting_num('signin_links_per_hour', 2000)::int, interval '1 hour') then
    perform app._alert('signin_links_busy', 'urgent', 'Sign-in links reached the hourly limit', 'More links were asked for than the limit in Settings allows. This can be an attack or a very good day.', '/admin/settings', 'linkall:' || to_char(now(), 'YYYYMMDDHH24'), true);
    return jsonb_build_object('send', false, 'error', 'busy');
  end if;
  if c.id is not null and c.status <> 'active' then return jsonb_build_object('send', false); end if;
  insert into pb.cardholder_login (token_hash, cardholder_id, email, expires_at) values (p_token_hash, c.id, v_email, now() + interval '20 minutes');
  return jsonb_build_object('send', true, 'email', v_email);
end $$;
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, $o$  if not exists (select 1 from pb.cardholder where id = l.cardholder_id$o$,
  $n$  if l.cardholder_id is null then -- the address is proven now: the account starts here
    insert into pb.cardholder (email, is_test) values (l.email, l.email like '%@example.test') on conflict (email) do nothing;
    select id into l.cardholder_id from pb.cardholder where email = l.email;
  end if;
  if not exists (select 1 from pb.cardholder where id = l.cardholder_id$n$);
/** What a link page may show before the button is pressed: the masked address, or null when the link is spent. */
create function app.ch_link_peek(p_kind text, p_hash text) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v text;
begin
  if p_kind = 'login' then select coalesce(c.email, l.email)::text into v from pb.cardholder_login l left join pb.cardholder c on c.id = l.cardholder_id where l.token_hash = p_hash and l.used_at is null and l.expires_at > now();
  elsif p_kind = 'tg' then select app._holder_name(t.cardholder_id) into v from pb.tg_web_login t where t.token_hash = p_hash and t.used_at is null and t.expires_at > now();
  elsif p_kind = 'email' then select e.new_email::text into v from pb.cardholder_email_change e where e.token_hash = p_hash and e.used_at is null and e.cancelled_at is null and e.expires_at > now();
  elsif p_kind = 'email_stop' then select e.new_email::text into v from pb.cardholder_email_change e where e.cancel_hash = p_hash and e.applied_at is null and e.cancelled_at is null;
  end if;
  return case when v is null then null else jsonb_build_object('who', regexp_replace(v, '^([^@*]).*(@.*)$', '\1***\2')) end;
end $$;

/** After every sign-in: the browser's name, its place and its device mark. A device this person never used raises an alert with a "Not me" button. */
drop function app.ch_device_seen(uuid, text);
create function app.ch_session_seen(p_sid uuid, p_hash text, p_device text, p_place text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.cardholder_session; v_known boolean := false; v_name text := coalesce(nullif(left(btrim(p_device), 80), ''), 'an unknown device'); v_place text := nullif(left(btrim(coalesce(p_place, '')), 60), '');
begin
  select * into s from pb.cardholder_session where id = p_sid and revoked_at is null and expires_at > now() and view_as_staff is null for update;
  if s.id is null then return false; end if;
  update pb.cardholder_session set device = v_name, place = v_place where id = p_sid;
  if coalesce(p_hash, '') ~ '^[0-9a-f]{64}$' then
    v_known := exists (select 1 from pb.holder_signal where cardholder_id = s.cardholder_id and kind = 'device' and value_hash = p_hash);
    perform app._signal(s.cardholder_id, 'device', p_hash);
  end if;
  if not v_known and exists (select 1 from pb.cardholder_session where cardholder_id = s.cardholder_id and id <> p_sid and view_as_staff is null) then
    perform app._cev(s.cardholder_id, 'sign_in_alert', jsonb_build_object('device', v_name, 'country', coalesce(v_place, 'Place not known'), 'time', to_char(now() at time zone 'America/Toronto', 'Mon DD HH24:MI') || ' (Toronto time)'),
      'websess:' || p_sid, jsonb_build_array(jsonb_build_array(jsonb_build_object('t', 'Not me: sign it out', 'op', 'session_not_me', 'p', jsonb_build_object('id', p_sid), 's', 86400))));
  end if;
  return true;
end $$;
-- the bot link's own notice is the one above now, which names the device
select pg_temp.patch_fn('app.ch_tg_web_login(text)'::regprocedure, $o$  perform app._cev(t.cardholder_id, 'card_security', jsonb_build_object('what', 'A new web session was opened from your bot link.'), 'websess:' || v_sid);
$o$, '');

-- ================================================================ 10. sessions, PIN reset, recovery codes
create function app._op_sessions_list(c pb.cardholder, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'device', coalesce(s.device, 'An earlier browser'), 'place', s.place, 'created_at', s.created_at, 'last_seen_at', s.last_seen_at,
      'current', s.id::text = coalesce(current_setting('app.holder_sid', true), '')) order by s.id::text = coalesce(current_setting('app.holder_sid', true), '') desc, s.last_seen_at desc), '[]')
    from pb.cardholder_session s where s.cardholder_id = c.id and s.revoked_at is null and s.expires_at > now() and s.last_seen_at > now() - interval '7 days' and s.view_as_staff is null
$$;
create function app._op_session_end(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and id::text = p ->> 'id' and revoked_at is null and view_as_staff is null;
  return jsonb_build_object('ok', true, 'say', case when found then '✅ Signed out.' else 'That browser is already signed out.' end);
end $$;
/** The owner of the account stops a waiting change of email from the Security page. */
create function app._op_email_change_cancel(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder_email_change set cancelled_at = now() where cardholder_id = c.id and applied_at is null and cancelled_at is null;
  return jsonb_build_object('ok', true, 'say', 'Your email address stays as it is.');
end $$;
/** "Not me" on a sign-in alert: that browser, and every other one, is signed out, and a waiting change of email stops. */
create function app._op_session_not_me(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null and view_as_staff is null;
  update pb.cardholder_email_change set cancelled_at = now() where cardholder_id = c.id and applied_at is null and cancelled_at is null;
  return jsonb_build_object('ok', true, 'say', '⛔ Every browser is signed out. If you use a password, change it, and tap /freeze if you see a payment you do not know.');
end $$;

create table pb.pin_reset (token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'), cardholder_id uuid not null references pb.cardholder(id) on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null, used_at timestamptz);
create index pin_reset_holder on pb.pin_reset (cardholder_id);
/** A forgotten PIN, by email: the server makes the token and sends the link; only its hash is here. */
create function app._op_pin_reset_start(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if c.pin_hash is null then raise exception 'You have no PIN yet. Set one on the Security page.' using errcode = '22023'; end if;
  if c.email is null then raise exception 'Your account has no email address. Use a recovery code, or ask support.' using errcode = '22023'; end if;
  if coalesce(p ->> 'token_hash', '') !~ '^[0-9a-f]{64}$' then raise exception 'That action is not available.' using errcode = '42883'; end if;
  if not app._rate('pinreset:' || c.id, 3, interval '1 hour') then raise exception 'Too many tries. Wait an hour.' using errcode = '22023'; end if;
  delete from pb.pin_reset where cardholder_id = c.id;
  insert into pb.pin_reset (token_hash, cardholder_id, expires_at) values (p ->> 'token_hash', c.id, now() + interval '30 minutes');
  return jsonb_build_object('ok', true, 'email', c.email, 'say', 'We sent a link to your email address. It works for 30 minutes, while you are signed in.');
end $$;
/** p: new_pin and one of token_hash (the emailed link) or recovery_hash (an unused recovery code of this account). */
create function app._op_pin_reset_finish(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_h int := app._setting_num('account_change_hold_hours', 24)::int;
begin
  if app._weak_pin(coalesce(p ->> 'new_pin', '')) then raise exception 'Choose 6 digits that are not all the same, in a row or a repeat.' using errcode = '22023'; end if;
  if not app._rate('pinresettry:' || c.id, 10, interval '1 hour') then return jsonb_build_object('ok', false, 'error', 'Too many tries. Wait an hour.'); end if;
  if coalesce(p ->> 'token_hash', '') <> '' then
    update pb.pin_reset set used_at = now() where token_hash = p ->> 'token_hash' and cardholder_id = c.id and used_at is null and expires_at > now();
    if not found then return jsonb_build_object('ok', false, 'error', 'This link was already used or has run out. Ask for a new one.'); end if;
  else
    update pb.recovery_code set used_at = now() where code_hash = p ->> 'recovery_hash' and cardholder_id = c.id and used_at is null;
    if not found then return jsonb_build_object('ok', false, 'error', 'That code does not work. Each code works once.'); end if;
  end if;
  update pb.cardholder set pin_hash = public.crypt(p ->> 'new_pin', public.gen_salt('bf', 8)), pin_set_at = now(), pin_fails = 0, pin_locked_until = null,
    money_out_hold_until = greatest(coalesce(money_out_hold_until, now()), now() + make_interval(hours => v_h)) where id = c.id;
  delete from pb.pin_reset where cardholder_id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null and view_as_staff is null and id::text <> coalesce(current_setting('app.holder_sid', true), '');
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'Your PIN was reset. Money actions wait ' || v_h || ' hours and other browsers were signed out.'), 'pinreset:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  return jsonb_build_object('ok', true, 'say', 'Your new PIN is set. Money actions wait ' || v_h || ' hours.');
end $$;
select pg_temp.patch_fn('app._op_pin_set(pb.cardholder, jsonb)'::regprocedure, 'Choose 6 digits that are not all the same or in a row.', 'Choose 6 digits that are not all the same, in a row or a repeat.');
select pg_temp.patch_fn('app._op_security(pb.cardholder, jsonb)'::regprocedure, $o$'telegram', c.telegram_user_id is not null,$o$,
  $n$'telegram', c.telegram_user_id is not null, 'code_name', coalesce(c.email::text, '@' || c.telegram_username, c.referral_code), 'email_change', (select jsonb_build_object('to', regexp_replace(e.new_email::text, '^(.).*(@.*)$', '\1***\2'), 'at', e.apply_at)
       from pb.cardholder_email_change e where e.cardholder_id = c.id and e.apply_at is not null and e.applied_at is null and e.cancelled_at is null),$n$);

-- recovery codes: 80 random bits, and the account's name is asked for too
select pg_temp.patch_fn('app._op_recovery_new(pb.cardholder, jsonb)'::regprocedure, $o$x := substr(encode(gen_random_bytes(8), 'hex'), 1, 5) || '-' || substr(encode(gen_random_bytes(8), 'hex'), 1, 5);$o$,
  $n$x := rtrim(regexp_replace(encode(gen_random_bytes(10), 'hex'), '(.{5})', '\1-', 'g'), '-');$n$);
select pg_temp.patch_fn('app._op_recovery_new(pb.cardholder, jsonb)'::regprocedure, $o$'codes', to_jsonb(v))$o$, $n$'codes', to_jsonb(v), 'name', coalesce(c.email::text, '@' || c.telegram_username, c.referral_code))$n$);
drop function app.ch_recovery_sign_in(text, text);
/** p_who: the account's email, Telegram name or account code (an account opened in the bot may have no email). */
create function app.ch_recovery_sign_in(p_code_hash text, p_ip_key text, p_who text) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder; v_sid uuid; w text := lower(btrim(coalesce(p_who, ''))); v_email citext := app._email_norm(p_who)::citext; v_h int := app._setting_num('card_recovery_hold_hours', 48)::int;
begin
  if not app._rate('chrec-ip:' || coalesce(p_ip_key, '-'), 10, interval '1 hour') then return null; end if;
  if not app._rate('chrec-all', 300, interval '1 hour') then
    perform app._alert('recovery_busy', 'urgent', 'Many recovery codes are being tried', 'More than 300 recovery codes were tried in one hour. Recovery sign-in waits until the next hour.', '/admin/audit', 'recbusy:' || to_char(now(), 'YYYYMMDDHH24'), true);
    return null;
  end if;
  if length(w) < 4 then return null; end if;
  -- the code decides which account of that name it is, so two people with one old Telegram name never block each other
  select x.* into c from pb.cardholder x join pb.recovery_code r on r.cardholder_id = x.id and r.code_hash = p_code_hash and r.used_at is null
   where x.status = 'active' and (x.email = v_email or lower(x.telegram_username) = ltrim(w, '@') or x.referral_code = w) for update of x;
  if c.id is null then return null; end if;
  update pb.recovery_code set used_at = now() where code_hash = p_code_hash and cardholder_id = c.id and used_at is null;
  -- the lost Telegram account and every browser signed in before lose their access now
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'A recovery code was used to sign in. The Telegram account that was connected and every other browser lost access. Money actions wait ' || v_h || ' hours.'), 'recuse:' || p_code_hash);
  update pb.cardholder set money_out_hold_until = greatest(coalesce(money_out_hold_until, now()), now() + make_interval(hours => v_h)), last_sign_in_at = now(), telegram_user_id = null, recovered_at = now() where id = c.id;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (c.id, now() + interval '1 day') returning id into v_sid;
  perform app._audit_write('cardholder_recovery_sign_in', 'cardholder', c.id::text, '{}');
  return v_sid;
end $$;

-- ================================================================ 11. Telegram: a number to match, and joining an empty account
alter table pb.cardholder_tg_token add column device text check (length(device) <= 80), add column place text check (length(place) <= 60);
drop function app.ch_tg_login_start(text, text, text, text);
create function app.ch_tg_login_start(p_token_hash text, p_browser_hash text, p_code text, p_ip_key text, p_device text default null, p_place text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.issuer_state() ->> 'mode' = 'off' or not (app.account_options() ->> 'telegram')::boolean then raise exception 'Telegram sign-in is not available right now.' using errcode = '22023'; end if;
  if not app._rate('chtglogin-ip:' || coalesce(p_ip_key, '-'), 10, interval '1 hour') then raise exception 'Too many tries. Wait an hour, or use the email link.' using errcode = '22023'; end if;
  insert into pb.cardholder_tg_token (token_hash, kind, browser_hash, code, expires_at, device, place)
    values (p_token_hash, 'login', p_browser_hash, p_code, now() + interval '10 minutes', nullif(left(btrim(coalesce(p_device, '')), 80), ''), nullif(left(btrim(coalesce(p_place, '')), 60), ''));
  return true;
end $$;

/** An account the bot made and nobody has used: no email or password, no money, payments, points, orders, cases, messages or referrals, no physical card and no bought tier. */
create function app._holder_empty(p_id uuid) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select cardinality(app._close_blocks(p_id)) = 0
    and not exists (select 1 from pb.money_txn where cardholder_id = p_id) and not exists (select 1 from pb.fund_deposit where cardholder_id = p_id) and not exists (select 1 from pb.card_tx where cardholder_id = p_id)
    and not exists (select 1 from pb.points_move where cardholder_id = p_id) and not exists (select 1 from pb.card where cardholder_id = p_id and kind = 'physical') and not exists (select 1 from pb.card_case where cardholder_id = p_id)
    and not exists (select 1 from pb.concierge_request where cardholder_id = p_id) and not exists (select 1 from pb.business_member where cardholder_id = p_id) and not exists (select 1 from pb.support_message where cardholder_id = p_id)
    and not exists (select 1 from pb.cardholder where referred_by = p_id) and exists (select 1 from pb.cardholder where id = p_id and status = 'active' and email is null and password_hash is null and tier_source = 'spend' and restricted_case is null)
$$;

/** The second tap of joining: this Telegram account's own, empty account closes and the connection moves to the account that asked. */
create function app._op_tg_merge(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare o pb.cardholder; v uuid;
begin
  update pb.cardholder_tg_token set used_at = now() where token_hash = p ->> 't' and kind = 'link' and tg_user_id = c.telegram_user_id and used_at is null and expires_at > now() returning cardholder_id into v;
  if v is null or v = c.id then return jsonb_build_object('ok', false, 'say', 'That link has run out. Start again from the PiggyBank website.'); end if;
  perform 1 from pb.cardholder where id in (c.id, v) order by id for update;
  select * into o from pb.cardholder where id = v and status = 'active';
  if o.id is null or not app._holder_empty(c.id) then return jsonb_build_object('ok', false, 'say', 'This Telegram account already has a PiggyBank account that was used, so the two cannot be joined here. Ask support.'); end if;
  perform app._cards_end(c.id);
  update pb.cardholder set status = 'closed', telegram_user_id = null where id = c.id;
  update pb.cardholder_session set revoked_at = now() where cardholder_id = c.id and revoked_at is null;
  update pb.cardholder set telegram_user_id = c.telegram_user_id, telegram_username = c.telegram_username, recovered_at = null,
    referred_by = coalesce(referred_by, case when c.referred_by <> v then c.referred_by end) where id = v;
  perform app._audit_write('cardholder_joined', 'cardholder', v::text, jsonb_build_object('closed', c.id));
  perform app._cev(v, 'card_security', jsonb_build_object('what', 'A Telegram account was connected to your account.'), 'tgon:' || (p ->> 't'));
  return jsonb_build_object('ok', true, 'say', '✅ Connected. This chat now opens your PiggyBank account ' || app._holder_name(v) || '. The empty account it had is closed.');
end $$;
revoke all on function app._op_sessions_list(pb.cardholder, jsonb), app._op_session_end(pb.cardholder, jsonb), app._op_session_not_me(pb.cardholder, jsonb), app._op_email_change_cancel(pb.cardholder, jsonb), app._op_pin_reset_start(pb.cardholder, jsonb),
  app._op_pin_reset_finish(pb.cardholder, jsonb), app._holder_empty(uuid), app._op_tg_merge(pb.cardholder, jsonb) from public, anon, authenticated, service_role;
insert into app.holder_op (op, fn, kind, web, bot, money) values ('sessions_list', '_op_sessions_list', 'read', true, false, false), ('session_end', '_op_session_end', 'write', true, false, false),
  ('session_not_me', '_op_session_not_me', 'write', false, true, false), ('email_change_cancel', '_op_email_change_cancel', 'write', true, false, false), ('pin_reset_start', '_op_pin_reset_start', 'write', true, false, false), ('pin_reset_finish', '_op_pin_reset_finish', 'write', true, false, false),
  ('tg_merge', '_op_tg_merge', 'write', false, true, false);

create or replace function app.tg_account_start(p_token_hash text, p_tg_user bigint) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.cardholder_tg_token; v_say text; v_holder uuid; v_msg bigint; n text[]; x text; v_row jsonb := '[]';
begin
  if p_tg_user is null or not app._rate('tgacct:' || p_tg_user, 20, interval '1 hour') then return jsonb_build_object('handled', true); end if;
  insert into pb.tg_chat (chat_id) values (p_tg_user) on conflict (chat_id) do nothing;
  select * into t from pb.cardholder_tg_token where token_hash = p_token_hash and used_at is null and expires_at > now() for update;
  if not found then
    v_say := 'That link has run out. Start again from the PiggyBank website.';
  elsif t.kind = 'link' then
    select id into v_holder from pb.cardholder where telegram_user_id = p_tg_user and id <> t.cardholder_id;
    if v_holder is not null and app._holder_empty(v_holder) then
      update pb.cardholder_tg_token set tg_user_id = p_tg_user where token_hash = t.token_hash;
      v_msg := app._tg_queue(p_tg_user, 'This chat has its own PiggyBank account, and it is empty. Connect this chat to ' || app._holder_name(t.cardholder_id) || ' instead? The empty account closes. Say yes only if you started this yourself.', null, true);
      update pb.tg_message set buttons = jsonb_build_array(jsonb_build_array(
          jsonb_build_object('text', 'Yes, connect', 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'tg_merge', jsonb_build_object('t', t.token_hash), 300)),
          jsonb_build_object('text', 'No', 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'cancel', '{}', 300)))) where id = v_msg;
      return jsonb_build_object('handled', true, 'say', 'merge');
    end if;
    update pb.cardholder_tg_token set used_at = now(), tg_user_id = p_tg_user where token_hash = t.token_hash;
    if v_holder is not null then
      v_say := 'This Telegram account is already connected to another PiggyBank account, and that account is in use. Send /web to open it on the website, or ask support to help.';
    else
      update pb.cardholder set telegram_user_id = p_tg_user, recovered_at = null where id = t.cardholder_id and status = 'active';
      perform app._audit_write('cardholder_telegram_connected', 'cardholder', t.cardholder_id::text, '{}');
      v_say := 'Connected. You can now sign in to your PiggyBank account through this bot.';
    end if;
  else
    select id into v_holder from pb.cardholder where telegram_user_id = p_tg_user and status = 'active';
    if v_holder is null then
      update pb.cardholder_tg_token set used_at = now(), tg_user_id = p_tg_user where token_hash = t.token_hash;
      v_say := 'No PiggyBank account is connected to this Telegram account yet. Sign in with the email link first, then connect Telegram on your account page.';
    elsif t.tg_user_id is not null and t.tg_user_id <> p_tg_user then
      v_say := 'That link has run out. Start again from the PiggyBank website.';
    else
      update pb.cardholder_tg_token set tg_user_id = p_tg_user, cardholder_id = v_holder where token_hash = t.token_hash;
      if not app._rate('botlogin:' || p_tg_user, app._setting_num('bot_logins_per_10min', 5)::int, interval '10 minutes') then
        v_say := 'Too many sign-in requests. Wait 10 minutes.';
      else
        -- three numbers, one of them on the page that asked. The message never says which one.
        n := array[t.code];
        while cardinality(n) < 3 loop
          x := lpad((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
          if not x = any (n) then n := n || x; end if;
        end loop;
        for x in select u from unnest(n) u order by gen_random_uuid() loop
          v_row := v_row || jsonb_build_array(jsonb_build_object('text', x, 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'login_approve', jsonb_build_object('t', t.token_hash, 'n', x), 120)));
        end loop;
        v_msg := app._tg_queue(p_tg_user, '🔐 Somebody asks to sign in to your PiggyBank account on the web.' || E'\n\nBrowser: ' || coalesce(t.device, 'not known') || E'\nPlace: ' || coalesce(t.place, 'not known')
          || E'\n\nIf it is you, tap the number the sign-in page shows. If you did not start this, tap Not me.\n\nPiggyBank will never ask for your PIN, CVV or Telegram code.', null, true);
        update pb.tg_message set buttons = jsonb_build_array(v_row, jsonb_build_array(jsonb_build_object('text', 'Not me', 'data', 'n:' || app._nonce(p_tg_user, v_holder, 'login_deny', jsonb_build_object('t', t.token_hash), 120)))) where id = v_msg;
        return jsonb_build_object('handled', true, 'say', 'approve');
      end if;
    end if;
  end if;
  perform app._tg_queue(p_tg_user, v_say, null, true);
  return jsonb_build_object('handled', true, 'say', v_say);
end $$;
create or replace function app._op_login_approve(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare t pb.cardholder_tg_token;
begin
  select * into t from pb.cardholder_tg_token where token_hash = p ->> 't' and kind = 'login' and tg_user_id = c.telegram_user_id and used_at is null and approved_at is null and expires_at > now() for update;
  if not found then return jsonb_build_object('ok', false, 'say', 'This sign-in has run out. Start again on the website.'); end if;
  if p ->> 'n' is distinct from t.code then
    update pb.cardholder_tg_token set used_at = now() where token_hash = t.token_hash;
    perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'A web sign-in was stopped: the number did not match the page.'), 'deny:' || t.token_hash);
    return jsonb_build_object('ok', false, 'say', '⛔ That is not the number on the page, so nobody was signed in. If it was you, start again on the website.');
  end if;
  update pb.cardholder_tg_token set approved_at = now() where token_hash = t.token_hash;
  return jsonb_build_object('ok', true, 'say', '✅ Approved. Go back to the sign-in page and press Continue.');
end $$;
select pg_temp.patch_fn('app.bot_do(bigint, text, jsonb)'::regprocedure, $o$not in ('login_approve', 'login_deny'$o$, $n$not in ('tg_merge', 'session_not_me', 'login_approve', 'login_deny'$n$);

-- ================================================================ 12. the server asks with a session, never with a person's id
/** Bug reports, Guide me and the academy for the signed-in team member: the session says who. */
create function app.staff_call(p_sid uuid, p_fn text, p jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._session_live(p_sid); i uuid;
begin
  if s.id is null or s.aal <> 'aal2' then raise exception 'Your sign-in has ended. Sign in again.' using errcode = '42501'; end if;
  i := s.staff_id;
  perform app._act(i, p_sid);
  case p_fn
    when 'bug_report_create' then return to_jsonb(app.bug_report_create(i, p));
    when 'bug_report_update' then return to_jsonb(app.bug_report_update(i, p));
    when 'bug_reports_read' then return to_jsonb(app.bug_reports_read(i, p));
    when 'guide_me_state' then return app.guide_me_state('staff', i);
    when 'guide_me_do' then return app.guide_me_do('staff', i, p);
    when 'learn_guides' then return app.learn_guides(i);
    when 'learn_home' then return app.learn_home(i);
    when 'learn_section' then return app.learn_section(i, p ->> 'p_slug');
    when 'learn_attempt' then return app.learn_attempt(i, p ->> 'p_slug', p -> 'p_answers');
    when 'learn_lesson_seen' then return app.learn_lesson_seen(i, (p ->> 'p_lesson')::uuid);
    when 'learn_gate' then return app.learn_gate(i);
    when 'learn_is_admin' then return to_jsonb(app.learn_is_admin(i));
    when 'learn_admin' then return app.learn_admin(i);
    when 'learn_admin_save' then return app.learn_admin_save(i, p -> 'p');
    else raise exception 'That action is not available.' using errcode = '42883';
  end case;
end $$;
/** Guide me for the signed-in cardholder: with p a step is saved, without it the state is read. */
create function app.ch_guide(p_sid uuid, p jsonb default null) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  return case when p is null then app.guide_me_state('holder', c.id) else app.guide_me_do('holder', c.id, p) end;
end $$;
-- called through staff_call, ch_guide, investor() and the door, which know the person from the session
select pg_temp.patch_fn('app._grant_server()'::regprocedure, $o$and p.prorettype <> 'trigger'::regtype$o$,
  $n$and p.proname !~ '^(bug_report|guide_me_|investor_|learn_(?!guide_public)|social_(actor|after|approvals|compose|config|decide|dress|generate|plan|plan_job|who)$)' and p.prorettype <> 'trigger'::regtype$n$);
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'app'::regnamespace and p.prokind = 'f' and p.proname ~ '^(bug_report|guide_me_|investor_|learn_(?!guide_public)|social_(actor|after|approvals|compose|config|decide|dress|generate|plan|plan_job|who)$)' loop
    execute format('revoke execute on function %s from service_role', f.sig);
  end loop;
end $$;

-- ================================================================ 13. passkeys, for cardholders (sign-in) and the team (the second step)
create table pb.passkey (id text primary key check (id ~ '^[A-Za-z0-9_-]+$' and length(id) between 16 and 1400), cardholder_id uuid references pb.cardholder(id) on delete cascade, staff_id uuid references pb.staff(id) on delete cascade,
  public_key text not null check (length(public_key) between 40 and 2000), alg int not null check (alg in (-7, -257)), sign_count bigint not null default 0 check (sign_count >= 0),
  name text not null default 'Passkey' check (length(name) between 1 and 60), created_at timestamptz not null default now(), last_used_at timestamptz, check (num_nonnulls(cardholder_id, staff_id) = 1));
create index passkey_holder on pb.passkey (cardholder_id);
create index passkey_staff on pb.passkey (staff_id);
create table pb.passkey_challenge (hash text primary key check (hash ~ '^[0-9a-f]{64}$'), purpose text not null check (purpose in ('add', 'sign_in', 'staff_add', 'staff_second')), session_id uuid,
  expires_at timestamptz not null default now() + interval '5 minutes', used_at timestamptz);
create function app._passkey_challenge_use(p_hash text, p_purpose text, p_session uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  update pb.passkey_challenge set used_at = now() where hash = p_hash and purpose = p_purpose and session_id is not distinct from p_session and used_at is null and expires_at > now();
  return found;
end $$;
create function app._passkeys_json(p_holder uuid, p_staff uuid) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'created_at', created_at, 'last_used_at', last_used_at) order by created_at desc), '[]') from pb.passkey where cardholder_id = p_holder or staff_id = p_staff
$$;
/** Called after the server checked the signature. The counter may not go back (a copied key). */
create function app._passkey_used(p_id text, p_count bigint) returns pb.passkey language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.passkey;
begin
  select * into k from pb.passkey where id = p_id for update;
  if k.id is null or (k.sign_count > 0 and p_count <= k.sign_count) then return null; end if;
  update pb.passkey set sign_count = p_count, last_used_at = now() where id = p_id returning * into k;
  return k;
end $$;
create function app._staff_fresh(p_sid uuid) returns pb.session language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._session_live(p_sid);
begin
  if s.id is null or s.aal <> 'aal2' or s.second_factor_at is null or s.second_factor_at < now() - interval '10 minutes' then raise exception 'Confirm your second step again first.' using errcode = '42501'; end if;
  perform app._act(s.staff_id, p_sid);
  return s;
end $$;
revoke all on function app._passkey_challenge_use(text, text, uuid), app._passkeys_json(uuid, uuid), app._passkey_used(text, bigint), app._staff_fresh(uuid) from public, anon, authenticated, service_role;

create function app.ch_passkeys(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin return app._passkeys_json((app._ch_need(p_sid)).id, null); end $$;
/** Adding or removing a passkey needs the same proof as a new password. */
create function app.ch_passkey_begin(p_sid uuid, p_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  perform app._need_proof(p_sid, c);
  if (select count(*) from pb.passkey where cardholder_id = c.id) >= 10 then raise exception 'You have 10 passkeys. Remove one first.' using errcode = '22023'; end if;
  insert into pb.passkey_challenge (hash, purpose, session_id) values (p_hash, 'add', p_sid);
  return jsonb_build_object('user', c.id, 'name', coalesce(c.email::text, app._holder_name(c.id)), 'have', app._passkeys_json(c.id, null));
end $$;
create function app.ch_passkey_add(p_sid uuid, p_hash text, p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  if not app._passkey_challenge_use(p_hash, 'add', p_sid) then raise exception 'That took too long. Start again.' using errcode = '22023'; end if;
  insert into pb.passkey (id, cardholder_id, public_key, alg, sign_count, name) values (p ->> 'id', c.id, p ->> 'key', (p ->> 'alg')::int, coalesce((p ->> 'count')::bigint, 0), left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Passkey'), 60));
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'A passkey was added to your account.'), 'pk:' || encode(public.digest(p ->> 'id', 'sha256'), 'hex'));
  perform app._audit_write('cardholder_passkey_added', 'cardholder', c.id::text, '{}');
  return true;
end $$;
create function app.ch_passkey_remove(p_sid uuid, p_id text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.cardholder := app._ch_need(p_sid);
begin
  perform app._need_proof(p_sid, c);
  delete from pb.passkey where id = p_id and cardholder_id = c.id;
  if not found then raise exception 'That passkey is already gone.' using errcode = '22023'; end if;
  perform app._cev(c.id, 'card_security', jsonb_build_object('what', 'A passkey was removed from your account.'), 'pkx:' || c.id || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'));
  perform app._audit_write('cardholder_passkey_removed', 'cardholder', c.id::text, '{}');
  return true;
end $$;
create function app.passkey_start(p_hash text, p_ip_key text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if app.issuer_state() ->> 'mode' = 'off' or not app._rate('passkey-ip:' || coalesce(p_ip_key, '-'), 30, interval '1 hour') then return false; end if;
  insert into pb.passkey_challenge (hash, purpose) values (p_hash, 'sign_in');
  return true;
end $$;
/** The public key a signature is checked with. Public keys are not secret; an unknown id answers null. */
create function app.passkey_key(p_id text, p_staff_sid uuid default null) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('key', k.public_key, 'alg', k.alg) from pb.passkey k
   where k.id = p_id and case when p_staff_sid is null then k.cardholder_id is not null else k.staff_id = (select staff_id from pb.session where id = p_staff_sid and revoked_at is null) end
$$;
create function app.ch_passkey_finish(p_hash text, p_id text, p_count bigint) returns uuid language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.passkey; v_sid uuid;
begin
  if not app._passkey_challenge_use(p_hash, 'sign_in', null) then return null; end if;
  k := app._passkey_used(p_id, p_count);
  if k.cardholder_id is null or not exists (select 1 from pb.cardholder where id = k.cardholder_id and status = 'active') then return null; end if;
  insert into pb.cardholder_session (cardholder_id, expires_at) values (k.cardholder_id, now() + interval '30 days') returning id into v_sid;
  update pb.cardholder set last_sign_in_at = now() where id = k.cardholder_id;
  perform app._audit_write('cardholder_sign_in', 'cardholder', k.cardholder_id::text, jsonb_build_object('by', 'passkey'));
  return v_sid;
end $$;
/** The team: a passkey is added with a second step of the last 10 minutes, and then stands in for the authenticator code after the password. */
create function app.staff_passkeys(p_sid uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._session_live(p_sid);
begin
  if s.id is null then return null; end if;
  return jsonb_build_object('keys', app._passkeys_json(null, s.staff_id), 'fresh', s.aal = 'aal2' and s.second_factor_at > now() - interval '10 minutes');
end $$;
create function app.staff_passkey_begin(p_sid uuid, p_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._staff_fresh(p_sid);
begin
  if (select count(*) from pb.passkey where staff_id = s.staff_id) >= 10 then raise exception 'You have 10 passkeys. Remove one first.' using errcode = '22023'; end if;
  insert into pb.passkey_challenge (hash, purpose, session_id) values (p_hash, 'staff_add', p_sid);
  return jsonb_build_object('user', s.staff_id, 'name', (select email from pb.staff where id = s.staff_id), 'have', app._passkeys_json(null, s.staff_id));
end $$;
create function app.staff_passkey_add(p_sid uuid, p_hash text, p jsonb) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._staff_fresh(p_sid);
begin
  if not app._passkey_challenge_use(p_hash, 'staff_add', p_sid) then raise exception 'That took too long. Start again.' using errcode = '22023'; end if;
  insert into pb.passkey (id, staff_id, public_key, alg, sign_count, name) values (p ->> 'id', s.staff_id, p ->> 'key', (p ->> 'alg')::int, coalesce((p ->> 'count')::bigint, 0), left(coalesce(nullif(btrim(p ->> 'name'), ''), 'Passkey'), 60));
  perform app._audit_write('staff_passkey_added', 'staff', s.staff_id::text, '{}');
  return true;
end $$;
create function app.staff_passkey_remove(p_sid uuid, p_id text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._staff_fresh(p_sid);
begin
  delete from pb.passkey where id = p_id and staff_id = s.staff_id;
  if not found then raise exception 'That passkey is already gone.' using errcode = '22023'; end if;
  perform app._audit_write('staff_passkey_removed', 'staff', s.staff_id::text, '{}');
  return true;
end $$;
create function app.staff_passkey_start(p_sid uuid, p_hash text) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._session_live(p_sid); v jsonb;
begin
  if s.id is null then return null; end if;
  v := app._passkeys_json(null, s.staff_id);
  if v = '[]' or not app._rate('staffpk:' || s.staff_id, 30, interval '1 hour') then return null; end if;
  insert into pb.passkey_challenge (hash, purpose, session_id) values (p_hash, 'staff_second', p_sid);
  return v;
end $$;
create function app.staff_passkey_pass(p_sid uuid, p_hash text, p_id text, p_count bigint) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare s pb.session := app._session_live(p_sid); k pb.passkey;
begin
  if s.id is null or not app._passkey_challenge_use(p_hash, 'staff_second', p_sid) then return false; end if;
  -- the authenticator stays the base: a reset of the second step also ends what a passkey can do
  if not exists (select 1 from pb.passkey where id = p_id and staff_id = s.staff_id)
     or not exists (select 1 from pb.staff where id = s.staff_id and status = 'active' and totp_confirmed_at is not null and coalesce(second_locked_until, '-infinity') < now()) then return false; end if;
  k := app._passkey_used(p_id, p_count);
  if k.id is null then return false; end if;
  perform app._act(s.staff_id, p_sid);
  update pb.session set aal = 'aal2', second_factor_at = now(), last_seen_at = now() where id = p_sid;
  perform app._audit_write('second_factor_pass', 'session', p_sid::text, jsonb_build_object('by', 'passkey'));
  return true;
end $$;
select pg_temp.patch_fn('app._second_factor_reset(uuid, jsonb)'::regprocedure, $o$  delete from pb.staff_recovery_code where staff_id = v_id;$o$, $n$  delete from pb.staff_recovery_code where staff_id = v_id;
  delete from pb.passkey where staff_id = v_id;$n$);

revoke all on function app.ch_prove_need(uuid), app.ch_prove(uuid, jsonb), app.ch_email_change_finish(text, text), app.ch_email_change_due(), app.ch_email_change_stop(text), app.ch_login_start(text, text, text, text, text),
  app.ch_link_peek(text, text), app.ch_session_seen(uuid, text, text, text), app.ch_recovery_sign_in(text, text, text), app.ch_tg_login_start(text, text, text, text, text, text), app.staff_call(uuid, text, jsonb), app.ch_guide(uuid, jsonb),
  app.ch_passkeys(uuid), app.ch_passkey_begin(uuid, text), app.ch_passkey_add(uuid, text, jsonb), app.ch_passkey_remove(uuid, text), app.passkey_start(text, text), app.passkey_key(text, uuid), app.ch_passkey_finish(text, text, bigint),
  app.staff_passkeys(uuid), app.staff_passkey_begin(uuid, text), app.staff_passkey_add(uuid, text, jsonb), app.staff_passkey_remove(uuid, text), app.staff_passkey_start(uuid, text), app.staff_passkey_pass(uuid, text, text, bigint)
  from public, anon, authenticated;

select app._lock_tables();
select app.attach_audit();
-- by name: app._grant_server() would open functions an earlier migration closed to the server
grant execute on function app.ch_prove_need(uuid), app.ch_prove(uuid, jsonb), app.ch_email_change_finish(text, text), app.ch_email_change_due(), app.ch_email_change_stop(text), app.ch_login_start(text, text, text, text, text),
  app.ch_link_peek(text, text), app.ch_session_seen(uuid, text, text, text), app.ch_recovery_sign_in(text, text, text), app.ch_tg_login_start(text, text, text, text, text, text), app.staff_call(uuid, text, jsonb), app.ch_guide(uuid, jsonb),
  app.ch_passkeys(uuid), app.ch_passkey_begin(uuid, text), app.ch_passkey_add(uuid, text, jsonb), app.ch_passkey_remove(uuid, text), app.passkey_start(text, text), app.passkey_key(text, uuid), app.ch_passkey_finish(text, text, bigint),
  app.staff_passkeys(uuid), app.staff_passkey_begin(uuid, text), app.staff_passkey_add(uuid, text, jsonb), app.staff_passkey_remove(uuid, text), app.staff_passkey_start(uuid, text), app.staff_passkey_pass(uuid, text, text, bigint),
  app.ch_email_change_start(uuid, text, text), app.tg_account_start(text, bigint) to service_role;
update app.schema_marker set version = 67, applied_at = now();
