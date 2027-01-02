-- 0140 (REQ-088): the gift of points goes only to a place an Admin allows; everybody else gets the words. See docs/changes/2027-01-02-0140_greeting_places.md.
-- Promotion rules for crypto differ by country. Nothing new is collected: the place comes from the country a physical card was sent to
-- (pb.card_shipment) and the countries of the sign-ins of the last 90 days (pb.cardholder_session.place, the name the session list shows).
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public, pattern, hint) values
  ('greeting_points_countries', '"CA"', 'Countries where a holiday greeting may carry points', 'greetings', 'text', false, '^([A-Z]{2}(\s*,\s*[A-Z]{2})*)?$',
   'Two capital letters each, with commas between them. Empty: words only for everybody. Check the promotion rules of a country before you add it.');

-- a sign-in keeps the country's name, a shipment its two letters: this joins them (the names of src/lib/device.ts placeName; a test compares them)
create table pb.country (code text primary key check (code ~ '^[A-Z]{2}$'), name text not null unique);
insert into pb.country (code, name) values
  ('AD', 'Andorra'), ('AE', 'United Arab Emirates'), ('AF', 'Afghanistan'), ('AG', 'Antigua & Barbuda'), ('AI', 'Anguilla'), ('AL', 'Albania'),
  ('AM', 'Armenia'), ('AO', 'Angola'), ('AQ', 'Antarctica'), ('AR', 'Argentina'), ('AS', 'American Samoa'), ('AT', 'Austria'),
  ('AU', 'Australia'), ('AW', 'Aruba'), ('AX', 'Åland Islands'), ('AZ', 'Azerbaijan'), ('BA', 'Bosnia & Herzegovina'), ('BB', 'Barbados'),
  ('BD', 'Bangladesh'), ('BE', 'Belgium'), ('BF', 'Burkina Faso'), ('BG', 'Bulgaria'), ('BH', 'Bahrain'), ('BI', 'Burundi'),
  ('BJ', 'Benin'), ('BL', 'St. Barthélemy'), ('BM', 'Bermuda'), ('BN', 'Brunei'), ('BO', 'Bolivia'), ('BQ', 'Caribbean Netherlands'),
  ('BR', 'Brazil'), ('BS', 'Bahamas'), ('BT', 'Bhutan'), ('BV', 'Bouvet Island'), ('BW', 'Botswana'), ('BY', 'Belarus'),
  ('BZ', 'Belize'), ('CA', 'Canada'), ('CC', 'Cocos (Keeling) Islands'), ('CD', 'Congo - Kinshasa'), ('CF', 'Central African Republic'), ('CG', 'Congo - Brazzaville'),
  ('CH', 'Switzerland'), ('CI', 'Côte d’Ivoire'), ('CK', 'Cook Islands'), ('CL', 'Chile'), ('CM', 'Cameroon'), ('CN', 'China'),
  ('CO', 'Colombia'), ('CR', 'Costa Rica'), ('CU', 'Cuba'), ('CV', 'Cape Verde'), ('CW', 'Curaçao'), ('CX', 'Christmas Island'),
  ('CY', 'Cyprus'), ('CZ', 'Czechia'), ('DE', 'Germany'), ('DJ', 'Djibouti'), ('DK', 'Denmark'), ('DM', 'Dominica'),
  ('DO', 'Dominican Republic'), ('DZ', 'Algeria'), ('EC', 'Ecuador'), ('EE', 'Estonia'), ('EG', 'Egypt'), ('EH', 'Western Sahara'),
  ('ER', 'Eritrea'), ('ES', 'Spain'), ('ET', 'Ethiopia'), ('FI', 'Finland'), ('FJ', 'Fiji'), ('FK', 'Falkland Islands'),
  ('FM', 'Micronesia'), ('FO', 'Faroe Islands'), ('FR', 'France'), ('GA', 'Gabon'), ('GB', 'United Kingdom'), ('GD', 'Grenada'),
  ('GE', 'Georgia'), ('GF', 'French Guiana'), ('GG', 'Guernsey'), ('GH', 'Ghana'), ('GI', 'Gibraltar'), ('GL', 'Greenland'),
  ('GM', 'Gambia'), ('GN', 'Guinea'), ('GP', 'Guadeloupe'), ('GQ', 'Equatorial Guinea'), ('GR', 'Greece'), ('GS', 'South Georgia & South Sandwich Islands'),
  ('GT', 'Guatemala'), ('GU', 'Guam'), ('GW', 'Guinea-Bissau'), ('GY', 'Guyana'), ('HK', 'Hong Kong SAR China'), ('HM', 'Heard & McDonald Islands'),
  ('HN', 'Honduras'), ('HR', 'Croatia'), ('HT', 'Haiti'), ('HU', 'Hungary'), ('ID', 'Indonesia'), ('IE', 'Ireland'),
  ('IL', 'Israel'), ('IM', 'Isle of Man'), ('IN', 'India'), ('IO', 'British Indian Ocean Territory'), ('IQ', 'Iraq'), ('IR', 'Iran'),
  ('IS', 'Iceland'), ('IT', 'Italy'), ('JE', 'Jersey'), ('JM', 'Jamaica'), ('JO', 'Jordan'), ('JP', 'Japan'),
  ('KE', 'Kenya'), ('KG', 'Kyrgyzstan'), ('KH', 'Cambodia'), ('KI', 'Kiribati'), ('KM', 'Comoros'), ('KN', 'St. Kitts & Nevis'),
  ('KP', 'North Korea'), ('KR', 'South Korea'), ('KW', 'Kuwait'), ('KY', 'Cayman Islands'), ('KZ', 'Kazakhstan'), ('LA', 'Laos'),
  ('LB', 'Lebanon'), ('LC', 'St. Lucia'), ('LI', 'Liechtenstein'), ('LK', 'Sri Lanka'), ('LR', 'Liberia'), ('LS', 'Lesotho'),
  ('LT', 'Lithuania'), ('LU', 'Luxembourg'), ('LV', 'Latvia'), ('LY', 'Libya'), ('MA', 'Morocco'), ('MC', 'Monaco'),
  ('MD', 'Moldova'), ('ME', 'Montenegro'), ('MF', 'St. Martin'), ('MG', 'Madagascar'), ('MH', 'Marshall Islands'), ('MK', 'North Macedonia'),
  ('ML', 'Mali'), ('MM', 'Myanmar (Burma)'), ('MN', 'Mongolia'), ('MO', 'Macao SAR China'), ('MP', 'Northern Mariana Islands'), ('MQ', 'Martinique'),
  ('MR', 'Mauritania'), ('MS', 'Montserrat'), ('MT', 'Malta'), ('MU', 'Mauritius'), ('MV', 'Maldives'), ('MW', 'Malawi'),
  ('MX', 'Mexico'), ('MY', 'Malaysia'), ('MZ', 'Mozambique'), ('NA', 'Namibia'), ('NC', 'New Caledonia'), ('NE', 'Niger'),
  ('NF', 'Norfolk Island'), ('NG', 'Nigeria'), ('NI', 'Nicaragua'), ('NL', 'Netherlands'), ('NO', 'Norway'), ('NP', 'Nepal'),
  ('NR', 'Nauru'), ('NU', 'Niue'), ('NZ', 'New Zealand'), ('OM', 'Oman'), ('PA', 'Panama'), ('PE', 'Peru'),
  ('PF', 'French Polynesia'), ('PG', 'Papua New Guinea'), ('PH', 'Philippines'), ('PK', 'Pakistan'), ('PL', 'Poland'), ('PM', 'St. Pierre & Miquelon'),
  ('PN', 'Pitcairn Islands'), ('PR', 'Puerto Rico'), ('PS', 'Palestinian Territories'), ('PT', 'Portugal'), ('PW', 'Palau'), ('PY', 'Paraguay'),
  ('QA', 'Qatar'), ('RE', 'Réunion'), ('RO', 'Romania'), ('RS', 'Serbia'), ('RU', 'Russia'), ('RW', 'Rwanda'),
  ('SA', 'Saudi Arabia'), ('SB', 'Solomon Islands'), ('SC', 'Seychelles'), ('SD', 'Sudan'), ('SE', 'Sweden'), ('SG', 'Singapore'),
  ('SH', 'St. Helena'), ('SI', 'Slovenia'), ('SJ', 'Svalbard & Jan Mayen'), ('SK', 'Slovakia'), ('SL', 'Sierra Leone'), ('SM', 'San Marino'),
  ('SN', 'Senegal'), ('SO', 'Somalia'), ('SR', 'Suriname'), ('SS', 'South Sudan'), ('ST', 'São Tomé & Príncipe'), ('SV', 'El Salvador'),
  ('SX', 'Sint Maarten'), ('SY', 'Syria'), ('SZ', 'Eswatini'), ('TC', 'Turks & Caicos Islands'), ('TD', 'Chad'), ('TF', 'French Southern Territories'),
  ('TG', 'Togo'), ('TH', 'Thailand'), ('TJ', 'Tajikistan'), ('TK', 'Tokelau'), ('TL', 'Timor-Leste'), ('TM', 'Turkmenistan'),
  ('TN', 'Tunisia'), ('TO', 'Tonga'), ('TR', 'Türkiye'), ('TT', 'Trinidad & Tobago'), ('TV', 'Tuvalu'), ('TW', 'Taiwan'),
  ('TZ', 'Tanzania'), ('UA', 'Ukraine'), ('UG', 'Uganda'), ('UM', 'U.S. Outlying Islands'), ('US', 'United States'), ('UY', 'Uruguay'),
  ('UZ', 'Uzbekistan'), ('VA', 'Vatican City'), ('VC', 'St. Vincent & Grenadines'), ('VE', 'Venezuela'), ('VG', 'British Virgin Islands'), ('VI', 'U.S. Virgin Islands'),
  ('VN', 'Vietnam'), ('VU', 'Vanuatu'), ('WF', 'Wallis & Futuna'), ('WS', 'Samoa'), ('XK', 'Kosovo'), ('YE', 'Yemen'),
  ('YT', 'Mayotte'), ('ZA', 'South Africa'), ('ZM', 'Zambia'), ('ZW', 'Zimbabwe');
select app._lock_tables();

-- Why this person gets no points with a greeting, or null when they do. Every place we hold must be known and on the list: one that is not
-- known, or one outside, means words only.
create function app._greeting_no_points(c pb.cardholder) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with place as (
    (select s.country as code from pb.card_shipment s join pb.card k on k.id = s.card_id where k.cardholder_id = c.id and s.country is not null order by s.created_at desc limit 1)
    union all
    select case when s.place is null then null else coalesce((select k.code from pb.country k where k.name = s.place), '') end
      from pb.cardholder_session s where s.cardholder_id = c.id and s.view_as_staff is null and s.last_seen_at > now() - interval '90 days')
  select case
    when exists (select 1 from place where code is not null and not code = any (string_to_array(replace(app._setting_text('greeting_points_countries', ''), ' ', ''), ','))) then 'outside'
    when not exists (select 1 from place) or exists (select 1 from place where code is null) then 'unknown'
    when c.points_hold_reason is not null or c.last_spend_at is null
      or c.last_spend_at <= now() - make_interval(months => app._setting_num('card_points_expiry_months', 12)::int) + interval '30 days' then 'unused' end
$$;
revoke all on function app._greeting_no_points(pb.cardholder) from public, anon, authenticated, service_role;

select pg_temp.patch_fn('app._greeting_points(citext, integer, text, text)'::regprocedure, $o$   where p_points > 0 and c.points_hold_reason is null
     and c.last_spend_at > now() - make_interval(months => app._setting_num('card_points_expiry_months', 12)::int) + interval '30 days'$o$,
  $n$   where p_points > 0 and app._greeting_no_points(c) is null$n$);
-- an email tried again names the points only while the person may still have them
select pg_temp.patch_fn('app.greeting_next(integer, timestamptz)'::regprocedure, $o$'points', w.points, 'offer'$o$,
  $n$'points', case when w.points > 0 and exists (select 1 from pb.cardholder c where c.email = w.email and app._greeting_no_points(c) is null) then w.points else 0 end, 'offer'$n$);

-- the Admin and the growth desk see who would get what today, before the switch is on
create function app._greeting_who() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with p as materialized (select app._greeting_no_points(c) as no from app._greeting_people() g join pb.cardholder c on c.id = g.id where app._greeting_may(g.email)),
       s as (select app._setting_num('greeting_points', 0) > 0 as gift)
  select jsonb_build_array(jsonb_build_object('label', 'Get the greeting', 'n', (select count(*) from p)))
      || case when s.gift then jsonb_build_array(
           jsonb_build_object('label', 'Get points with it', 'n', (select count(*) from p where no is null)),
           jsonb_build_object('label', 'Words only: their country is not known', 'n', (select count(*) from p where no = 'unknown')),
           jsonb_build_object('label', 'Words only: their country is not on the list', 'n', (select count(*) from p where no = 'outside')),
           jsonb_build_object('label', 'Words only: no card payment lately, or points on review', 'n', (select count(*) from p where no = 'unused'))) else '[]' end
    from s
$$;
revoke all on function app._greeting_who() from public, anon, authenticated, service_role;
select pg_temp.patch_fn('app._greetings(uuid, jsonb)'::regprocedure, $o$    'rows', (select jsonb_agg($o$, $n$    'who', app._greeting_who(), 'countries', app._setting_text('greeting_points_countries', ''),
    'places', (select string_agg(k.name, ', ' order by k.name) from pb.country k where k.code = any (string_to_array(replace(app._setting_text('greeting_points_countries', ''), ' ', ''), ','))),
    'rows', (select jsonb_agg($n$);

select pg_temp.patch_fn('app._greeting_save(uuid, jsonb)'::regprocedure, $o$v_new date := nullif(p ->> 'next_on', '')::date; r jsonb;$o$, $n$v_new date := nullif(p ->> 'next_on', '')::date; r jsonb; v_list text; v_bad text;$n$);
select pg_temp.patch_fn('app._greeting_save(uuid, jsonb)'::regprocedure, $o$    if p ? 'points' and $o$, $n$    if p ? 'countries' then
      select string_agg(x, ', ' order by x), string_agg(x, ', ' order by x) filter (where not exists (select 1 from pb.country k where k.code = x)) into v_list, v_bad
        from (select distinct upper(btrim(t)) as x from unnest(string_to_array(coalesce(p ->> 'countries', ''), ',')) t where btrim(t) <> '') q;
      if v_bad is not null then raise exception 'Not a country code: %. Use two letters each, for example CA.', left(v_bad, 60) using errcode = '22023'; end if;
      perform app._setting_set(p_staff, jsonb_build_object('key', 'greeting_points_countries', 'value', coalesce(v_list, '')));
      if v_list is null then return jsonb_build_object('ok', true, 'say', 'Saved. Nobody gets points: words only.'); end if;
    end if;
    if p ? 'points' and $n$);

-- the same words go to everybody, so they never name the gift: the email adds the points for those who got them
select pg_temp.patch_fn('app._greeting_save(uuid, jsonb)'::regprocedure, $o$  if not app._plain(concat_ws(' ', p ->> 'greeting', p ->> 'message'))$o$, $n$  if concat_ws(' ', p ->> 'greeting', p ->> 'message') ~* '\m(points?|rewards?|bonus(es)?)\M' then
    raise exception 'Leave points and rewards out of the words: people who get no points read them too. The email names the points by itself.' using errcode = '22023';
  end if;
  if not app._plain(concat_ws(' ', p ->> 'greeting', p ->> 'message'))$n$);

update app.schema_marker set version = 140, applied_at = now();
