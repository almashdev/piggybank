-- 0043: the staff agreement is signed with a drawn signature, and a new version is one tap (Almash REQ-049, REQ-056, REQ-046;
-- CarmaCars REQ-178, REQ-186, REQ-671). ported from carmacars 5322 (one-tap new terms), 5420_req186_drawn_signatures and its Nov 28 rule.
-- REQ-186: the signer draws a signature and types the full name in a separate field; a typed name alone is refused. The drawing
-- (a PNG data address, at most about 100 KB) is kept with the signature row. The name and the drawing travel in one form post (REQ-671).
-- REQ-178: a person who signed an earlier version sees one screen at their next sign-in with one Accept new terms button; the
-- acceptance is stored with the version, the time and the person, and carries the signature already on file.
-- Cardholders already have one tap: the terms gate on the account home.
alter table pb.staff_agreement add column drawn_png text check (drawn_png is null or (drawn_png like 'data:image/png;base64,%' and length(drawn_png) <= 140000));

create function app._drawn_ok(p_drawn text) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select p_drawn is not null and p_drawn ~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' and length(p_drawn) between 200 and 140000 $$;

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- the state says whether the person signed an earlier version, whether one tap is enough (a drawing is on file) and shows the drawing
select pg_temp.patch_fn('app._agreement_state(uuid, jsonb)'::regprocedure,
  $o$'engagement', s.engagement,$o$,
  $n$'engagement', s.engagement, 'signed_before', exists (select 1 from pb.staff_agreement b where b.staff_id = s.id and b.version <> app._setting_text('staff_agreement_version', '1')),
    'can_tap', exists (select 1 from pb.staff_agreement b where b.staff_id = s.id and b.drawn_png is not null),
    'drawn_png', (select a.drawn_png from pb.staff_agreement a where a.staff_id = s.id and a.version = app._setting_text('staff_agreement_version', '1')),$n$);

-- again = true: sign the new version in one tap, as the name and with the drawing already on file
select pg_temp.patch_fn('app._agreement_sign(uuid, jsonb)'::regprocedure,
  $o$declare s pb.staff; v_name text := btrim(coalesce(p ->> 'typed_name', ''));$o$,
  $n$declare s pb.staff; v_name text := btrim(coalesce(p ->> 'typed_name', '')); v_drawn text := p ->> 'drawn';$n$);
select pg_temp.patch_fn('app._agreement_sign(uuid, jsonb)'::regprocedure,
  $o$  if length(v_name) < 2 then$o$,
  $n$  if coalesce(p ->> 'again', '') = 'true' then
    select a.drawn_png into v_drawn from pb.staff_agreement a where a.staff_id = s.id and a.drawn_png is not null order by a.signed_at desc limit 1;
    if v_drawn is null then raise exception 'Draw your signature in the box to sign.' using errcode = '22023'; end if;
    v_name := s.name;
    p := coalesce(p, '{}'::jsonb) || '{"agree": "true"}'::jsonb;
  end if;
  if length(v_name) < 2 then$n$);
select pg_temp.patch_fn('app._agreement_sign(uuid, jsonb)'::regprocedure,
  $o$  insert into pb.staff_agreement (staff_id, version, engagement, typed_name, ip_hash) values (s.id, app._setting_text('staff_agreement_version', '1'), s.engagement, v_name, nullif(p ->> 'ip_hash', ''))$o$,
  $n$  if not app._drawn_ok(v_drawn) then raise exception 'Draw your signature in the box to sign.' using errcode = '22023'; end if;
  insert into pb.staff_agreement (staff_id, version, engagement, typed_name, drawn_png, ip_hash) values (s.id, app._setting_text('staff_agreement_version', '1'), s.engagement, v_name, v_drawn, nullif(p ->> 'ip_hash', ''))$n$);

update app.schema_marker set version = 43, applied_at = now();
