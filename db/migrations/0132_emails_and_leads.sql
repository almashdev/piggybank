-- Emails and leads: the messages that were missing, and what may never go wrong with them (REQ-150).
--  1. a welcome when an account is first opened
--  2. one reminder for what was started and left: the card, a top-up, a question of the concierge business
--  3. the business can ask a question or give a reason when it declines; the cardholder answers
--  4. a new request or lead nobody answered is brought up again: by day, three times, each wait longer
--  5. the website chat can take an email or a Telegram name, and the answer goes there when the person has left
--  6. a referral partner hears about a payout
--  7. leads that went quiet: one short message, when a person of the team presses the button
--  8. two leads of one person become one
--  9. addresses nobody has proven share a small daily number of emails
-- 10. a bounce report counts only for an address we wrote to
-- Nothing old is sent on the first run: every rule below looks back a few days at most.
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

insert into pb.setting (key, value, label, grp, kind, lo, hi, whole) values
  ('remind_unfinished_hours', '24', 'Remind a cardholder once about a card, top-up or question left unfinished after this many hours (0 is off)', 'reminders', 'number', 0, 168, true),
  ('lead_repeat_minutes', '30', 'Alert again about a lead without an owner after this many minutes, then twice as long, up to three times by day (0 is off)', 'leads', 'number', 0, 1440, true),
  ('lead_quiet_days', '5', 'Days without contact before a lead shows under Gone quiet', 'leads', 'number', 1, 60, true),
  ('unproven_mail_per_day', '200', 'Most emails a day to addresses typed in a form that nobody has proven yet', 'usage', 'number', 10, 2000, true);

create function app._by_day(p_now timestamptz) returns boolean language sql immutable set search_path = pg_catalog, public, pg_temp as $$
  select extract(hour from p_now at time zone 'America/Toronto') between 9 and 19 $$;

-- ------------------------------------------------------------------------------------------------ the new words
insert into pb.notice_kind (code, urgent, topic, title, body, link, tg_body, push, locked, bot, can_wait) values
  ('account_welcome', false, 'account', 'Welcome to PiggyBank', 'Your account is open. Accept the terms and your first card is made.', '/account', null, false, false, false, true),
  ('card_unfinished', false, 'card', 'Your card is one step away', 'Your account is open and your card is not made yet. Accept the terms to finish.', '/account',
    'Your PiggyBank account is open and your card is not made yet. Accept the terms to finish. It takes a minute.', true, false, true, true),
  ('topup_unfinished', false, 'funding', 'Your top-up is not finished', 'You asked for a top-up of {amount} and we have seen no payment. Already sent it? It shows here when the network confirms it.', '/account/topup',
    'You asked for a top-up of {amount} and we have seen no payment. Get a new price to finish it. Already sent it? It shows here when the network confirms it.', true, false, true, false),
  ('concierge_question', false, 'concierge', 'A question about your request', '{offer}: {business} asks: {question}', '/account/concierge',
    E'🛎 {business} has a question about {offer}: {question}\nYour answer brings the price.', true, false, true, false),
  ('concierge_question_reminder', false, 'concierge', 'Your answer is still needed', '{offer}: {business} waits for your answer before it can send a price.', '/account/concierge',
    '⏳ {business} waits for your answer about {offer} before it can send a price.', true, false, true, true);
-- a request that closes is told in Telegram too, except when the person closed it there
update pb.notice_kind set bot = true, tg_body = '🛎 {offer}: {why}' where code = 'concierge_closed';
select pg_temp.patch_fn('app._bot_quiet(text)'::regprocedure, $a$'concierge_paid', $a$, $a$'concierge_paid', 'concierge_closed', $a$);

-- ------------------------------------------------------------------------------------------------ 1. welcome
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, 'v_sid uuid;', 'v_sid uuid; v_opened uuid;');
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, 'on conflict (email) do nothing;', 'on conflict (email) do nothing returning id into v_opened;');
select pg_temp.patch_fn('app.ch_login_finish(text)'::regprocedure, '  return v_sid;', $a$  if v_opened is not null then perform app._cev(v_opened, 'account_welcome', '{}', 'welcome:' || v_opened); end if;
  return v_sid;$a$);

-- ------------------------------------------------------------------------------------------------ 3. ask, answer, decline with a reason
alter table pb.concierge_request add column decline_reason text check (length(decline_reason) <= 200);
create table pb.concierge_ask (
  id bigint generated always as identity primary key, request_id uuid not null references pb.concierge_request on delete cascade,
  question text not null check (length(question) between 5 and 500), asked_by uuid references pb.cardholder on delete set null, asked_at timestamptz not null default now(),
  answer text check (length(answer) between 1 and 1000), answered_at timestamptz, check ((answer is null) = (answered_at is null)));
create index concierge_ask_request on pb.concierge_ask (request_id, id);
create index concierge_ask_by on pb.concierge_ask (asked_by);
create unique index concierge_ask_open on pb.concierge_ask (request_id) where answer is null;
alter table pb.concierge_ask enable row level security;
revoke all on pb.concierge_ask from public, anon, authenticated, service_role;

/* What a business may write to a cardholder. Streets, file names and order numbers are fine; a link, a wallet address or a request
   for a secret is not. A handle and a bare web address count as a link; "list.pdf", "12.50" and "Friday.The" do not. */
create function app._biz_words(p_text text, p_max integer) returns text language plpgsql immutable set search_path = pg_catalog, public, pg_temp as $$
declare v text := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')); m text[]; v_end text;
begin
  if length(v) < 5 or length(v) > p_max then raise exception 'Write 5 to % letters.', p_max using errcode = '22023'; end if;
  if v ~* '(https?://|\mwww\.|\mt\.me/|telegram\.me/)' then raise exception 'Write it without a link. The person answers on the PiggyBank page.' using errcode = '22023'; end if;
  if v ~ '(@[A-Za-z_][A-Za-z0-9_.]{2,}|[[:alnum:]]@[[:alpha:]])' then raise exception 'Write it without a name to write to elsewhere, like @name or an email address. The person answers on the PiggyBank page.' using errcode = '22023'; end if;
  for m in select regexp_matches(v, '([[:alnum:]_-]+(?:\.[[:alnum:]_-]+)+)(/?)', 'g') loop
    v_end := substring(m[1] from '[^.]+$');
    if v_end ~* '^(com|net|org|io|app|co|xyz|shop|store|site|online|info|biz|ca|dev|link|page|gg|cc|ai|eu|uk|de)$' or (v_end ~ '^([a-z]{2,24}|[A-Z]{2,24})$' and (m[2] = '/' or v_end !~* '^(pdf|docx?|xlsx?|csv|txt|rtf|odt|pptx?|ics|jpe?g|png|gif|heic|webp|zip|mp4|pages|numbers|key)$')) then
      raise exception 'Write it without a web address. The person answers on the PiggyBank page.' using errcode = '22023'; end if;
  end loop;
  if v ~ '\m(0x[0-9a-fA-F]{40}|bc1[a-z0-9]{25,62}|T[1-9A-HJ-NP-Za-km-z]{33}|[13][1-9A-HJ-NP-Za-km-z]{25,34})\M' then raise exception 'Leave the wallet address out. The price page shows the person where to pay.' using errcode = '22023'; end if;
  if v ~* '\m(cvv2?|cvc2?|seed phrase|recovery phrase|private key|password|passcode|security code|card number|pin (code|number)|(your|card) pin)\M' then raise exception 'Never ask a cardholder for a card number, a PIN, a password or a wallet secret.' using errcode = '22023'; end if;
  if v ~* '\m(passport|driver''?s? licen[cs]e|identity (card|document)|photo id|id (card|photo)|selfie)\M' then raise exception 'PiggyBank does not collect identity documents. Ask for what you need without one.' using errcode = '22023'; end if;
  return v;
end $$;

create function app._biz_decline(p_sid uuid, p_request uuid, p_reason text) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); v_why text := nullif(rtrim(p_reason, '. '), '');
begin
  update pb.concierge_request set status = 'declined', decline_reason = v_why where id = p_request and business_id = any (v) and status = 'requested';
  if not found then return false; end if;
  -- a request without a price was never paid, so this is sure
  perform app._cev(q.cardholder_id, 'concierge_closed', jsonb_build_object('offer', coalesce((select o.title from pb.offer o where o.id = q.offer_id), 'Your request'),
      'why', 'the business could not take it' || coalesce(': ' || v_why, '') || '. Nothing was charged.'), 'cgclosed:' || p_request, '[[{"t":"See other offers","url":"/account/concierge"}]]')
    from pb.concierge_request q where q.id = p_request;
  perform app._bump('concierge');
  return true;
end $$;
create or replace function app.biz_decline(p_sid uuid, p_request uuid) returns boolean language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  select app._biz_decline(p_sid, p_request, null) $$;

create function app.biz_answer(p_sid uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v uuid[] := app._biz_of(p_sid); r pb.concierge_request; v_text text; v_id bigint;
begin
  select * into r from pb.concierge_request where id = nullif(p ->> 'request', '')::uuid and business_id = any (v) for update;
  if r.id is null then raise exception 'That request is not yours.' using errcode = '42501'; end if;
  if r.status <> 'requested' then raise exception 'This request already has an answer.' using errcode = '22023'; end if;
  if p ->> 'kind' = 'decline' then
    v_text := case when btrim(coalesce(p ->> 'text', '')) <> '' then app._biz_words(p ->> 'text', 200) end;
    perform app._biz_decline(p_sid, r.id, v_text);
    return jsonb_build_object('ok', true);
  end if;
  if p ->> 'kind' is distinct from 'ask' then raise exception 'That action is not available.' using errcode = '22023'; end if;
  v_text := app._biz_words(p ->> 'text', 500);
  if exists (select 1 from pb.concierge_ask where request_id = r.id and answer is null) then raise exception 'You already asked. The person has not answered yet.' using errcode = '22023'; end if;
  if (select count(*) from pb.concierge_ask where request_id = r.id) >= 3 then raise exception 'You asked three times. Send a price now, or decline.' using errcode = '22023'; end if;
  insert into pb.concierge_ask (request_id, question, asked_by) values (r.id, v_text, (app._ch_need(p_sid)).id) returning id into v_id;
  perform app._cev(r.cardholder_id, 'concierge_question', app._ask_vars(v_id), 'cgask:' || v_id, '[[{"t":"Answer","url":"/account/concierge"}]]');
  perform app._bump('concierge');
  return jsonb_build_object('ok', true);
end $$;
create function app._ask_vars(p_ask bigint) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('offer', o.title, 'business', b.name, 'question', a.question) from pb.concierge_ask a join pb.concierge_request q on q.id = a.request_id
    join pb.offer o on o.id = q.offer_id join pb.business b on b.id = q.business_id where a.id = p_ask $$;

create function app._op_concierge_answer(c pb.cardholder, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r pb.concierge_request; a pb.concierge_ask; v text := btrim(coalesce(app._mask_cards(p ->> 'text'), ''));
begin
  if length(v) < 1 or length(v) > 1000 then raise exception 'Write an answer of up to 1000 letters.' using errcode = '22023'; end if;
  select * into r from pb.concierge_request where id = nullif(p ->> 'id', '')::uuid and cardholder_id = c.id for update;
  if r.id is null then raise exception 'That request was not found.' using errcode = 'P0002'; end if;
  select * into a from pb.concierge_ask where request_id = r.id and answer is null;
  if r.status <> 'requested' or a.id is null then raise exception 'There is no open question on this request.' using errcode = '22023'; end if;
  update pb.concierge_ask set answer = v, answered_at = now() where id = a.id;
  insert into pb.comms_mail (code, to_address, vars, dedupe)
    select 'business_request_answered', h.email::text, jsonb_build_object('offer', o.title, 'business', b.name), 'cganswer:' || a.id || ':' || h.id
      from pb.business_member m join pb.cardholder h on h.id = m.cardholder_id join pb.business b on b.id = m.business_id join pb.offer o on o.id = r.offer_id
     where m.business_id = r.business_id and b.status = 'active' and h.status = 'active' and h.email is not null and app.email_may_send(h.email::text, 'transactional')
  on conflict (dedupe) do nothing;
  perform app._bump('concierge');
  return jsonb_build_object('ok', true, 'id', r.id, 'say', '✅ Sent. The business answers with a price.');
end $$;
insert into app.holder_op select 'concierge_answer', '_op_concierge_answer', 'write', true, true, false, false;

select pg_temp.patch_fn('app._cg_json(pb.concierge_request,boolean)'::regprocedure, $a$'paid_at', r.paid_at,$a$, $a$'paid_at', r.paid_at, 'decline_reason', r.decline_reason,
    'asks', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'question', a.question, 'asked_at', a.asked_at, 'answer', a.answer, 'answered_at', a.answered_at) order by a.id) from pb.concierge_ask a where a.request_id = r.id), '[]'),$a$);
-- with a price on it the person may have sent a payment that is not seen yet
select pg_temp.patch_fn('app.cg_cancel(uuid,uuid)'::regprocedure, $a$'why', 'you cancelled it. Nothing was charged.'$a$,
  $a$'why', case when (select q.quoted_at is null from pb.concierge_request q where q.id = p_request) then 'you cancelled it. Nothing was charged.' else 'you cancelled it. Please do not pay the price you had. Already sent a payment? Write to us.' end$a$);
select pg_temp.patch_fn('app._op_concierge_cancel(pb.cardholder,jsonb)'::regprocedure, $a$'Request cancelled. Nothing was charged.'$a$,
  $a$case when (select q.quoted_at is null from pb.concierge_request q where q.id = (p ->> 'id')::uuid) then 'Request cancelled. Nothing was charged.' else 'Request cancelled. Please do not pay the price you had. Already sent a payment? Write to us here.' end$a$);

-- ------------------------------------------------------------------------------------------------ 2. started and left
create function app._unfinished_due(p_now timestamptz default now()) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; n int := 0; h int := app._setting_num('remind_unfinished_hours', 24)::int; v_to timestamptz; v_from timestamptz;
begin
  if h = 0 or not app._setting_on('reminders_on') or not app._by_day(p_now) then return 0; end if;
  v_to := p_now - make_interval(hours => h); v_from := v_to - interval '3 days';
  -- the account is open, the terms are not accepted, so there is no card
  if app._setting_text('issuer_mode', 'off') <> 'off' then
    for r in select c.id from pb.cardholder c where c.status = 'active' and c.created_at between v_from and v_to and c.terms_accepted is null and c.last_sign_in_at is not null and c.deletion_requested_at is null
               and not exists (select 1 from pb.holder_notice x where x.dedupe = 'unfinished:card:' || c.id) and not exists (select 1 from pb.card k where k.cardholder_id = c.id) and not exists (select 1 from pb.business_member m where m.cardholder_id = c.id)
               and not app._person_only(c.id, c.email, c.telegram_user_id, null) order by c.created_at limit 100 loop
      if app._cev(r.id, 'card_unfinished', '{}', 'unfinished:card:' || r.id, '[[{"t":"Finish my card","url":"/account"}]]') then n := n + 1; end if;
    end loop;
  end if;
  -- a top-up with a price that ran out, and no deposit since. One in a week at most
  for r in select distinct on (f.cardholder_id) f.id, f.cardholder_id, f.gross_cents from pb.fund_quote f join pb.cardholder c on c.id = f.cardholder_id
            where f.purpose = 'topup' and f.status in ('confirmed', 'expired') and f.confirmed_at is not null and f.expires_at between v_from and v_to and c.status = 'active' and c.deletion_requested_at is null
              and not exists (select 1 from pb.fund_deposit d where d.cardholder_id = f.cardholder_id and d.created_at > f.created_at)
              and not exists (select 1 from pb.fund_quote q where q.cardholder_id = f.cardholder_id and q.created_at > f.created_at)
              and not exists (select 1 from pb.holder_notice x where x.cardholder_id = f.cardholder_id and x.code = 'topup_unfinished' and x.created_at > p_now - interval '7 days')
              and not app._person_only(c.id, c.email, c.telegram_user_id, null)
            order by f.cardholder_id, f.created_at desc limit 100 loop
    if app._cev(r.cardholder_id, 'topup_unfinished', jsonb_build_object('amount', app._usd(r.gross_cents)), 'unfinished:topup:' || r.id, '[[{"t":"Get a new price","url":"/account/topup"}]]') then n := n + 1; end if;
  end loop;
  -- a question of the business without an answer
  for r in select a.id, q.cardholder_id from pb.concierge_ask a join pb.concierge_request q on q.id = a.request_id join pb.cardholder c on c.id = q.cardholder_id
            where a.answer is null and q.status = 'requested' and a.asked_at between v_from and v_to and c.status = 'active' and not app._person_only(c.id, c.email, c.telegram_user_id, null)
              and not exists (select 1 from pb.holder_notice x where x.dedupe = 'cgask2:' || a.id) order by a.asked_at limit 100 loop
    if app._cev(r.cardholder_id, 'concierge_question_reminder', app._ask_vars(r.id), 'cgask2:' || r.id, '[[{"t":"Answer","url":"/account/concierge"}]]') then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------------------------------------------ 4. nobody answered
/* The business hears about a waiting request at once as before, then twice more by day, each wait longer. Then the Admins hear it once.
   A question to the cardholder stops the clock; the answer starts it again. */
create function app._business_waiting(p_now timestamptz default now()) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; v_out jsonb := '[]'; v_key text; v_n int; v_last timestamptz; h interval := make_interval(hours => app._setting_num('remind_business_hours', 4)::int);
begin
  for r in select w.*, c.email from (select q.id, q.business_id, o.title, b.name, coalesce(a.at, q.created_at) as since, coalesce('@' || extract(epoch from a.at)::bigint, '') as turn
             from pb.concierge_request q join pb.offer o on o.id = q.offer_id join pb.business b on b.id = q.business_id
             left join lateral (select max(x.answered_at) as at from pb.concierge_ask x where x.request_id = q.id) a on true
            where q.status = 'requested' and b.status = 'active' and not exists (select 1 from pb.concierge_ask x where x.request_id = q.id and x.answer is null)) w
             join pb.business_member m on m.business_id = w.business_id join pb.cardholder c on c.id = m.cardholder_id
            where c.status = 'active' and c.email is not null and w.since < p_now - h and w.since > p_now - interval '30 days' order by w.since loop
    v_key := r.id || ':' || r.email || r.turn;
    select count(*), max(x.at) into v_n, v_last from pb.reminder x where x.kind = 'business_waiting' and x.key in (v_key, v_key || '#2', v_key || '#3');
    continue when v_n >= 3;
    continue when v_n > 0 and (not app._by_day(p_now) or r.since < p_now - interval '5 days' or v_last > p_now - h * (3 * v_n));
    if v_n > 0 then v_key := v_key || '#' || v_n + 1; end if;
    insert into pb.reminder (kind, key, at) values ('business_waiting', v_key, p_now) on conflict do nothing;
    if found then v_out := v_out || jsonb_build_object('code', 'business_request_waiting', 'to', r.email, 'vars', jsonb_build_object('offer', r.title, 'business', r.name), 'dedupe', 'remind:biz:' || v_key); end if;
  end loop;
  -- three emails and still nothing: an Admin calls the business or declines for it
  if app._by_day(p_now) then
    for r in select q.id, o.title, b.name from pb.concierge_request q join pb.offer o on o.id = q.offer_id join pb.business b on b.id = q.business_id
              where q.status = 'requested' and q.created_at > p_now - interval '30 days' and not exists (select 1 from pb.concierge_ask x where x.request_id = q.id and x.answer is null)
                and exists (select 1 from pb.reminder x where x.kind = 'business_waiting' and x.key like q.id || ':%#3' and x.at < p_now - h * 6 and x.at > p_now - h * 6 - interval '3 days') loop
      insert into pb.reminder (kind, key, at) values ('business_silent', r.id::text, p_now) on conflict do nothing;
      if found then perform app._staff_alert('A concierge request has no answer', r.name || ' has not answered a request for ' || r.title || ' after three reminders.', '/admin/concierge', 'cgsilent:' || r.id, 'admins'); end if;
    end loop;
  end if;
  return v_out;
end $$;
do $do$
declare d text := pg_get_functiondef('app.reminders_due()'::regprocedure); a int; b int;
begin
  a := position('  -- a request a business has not answered' in d); b := position('  -- the daily team summary' in d);
  if a = 0 or b < a then raise exception 'reminders_due is not as expected'; end if;
  execute left(d, a - 1) || $x$  v_out := v_out || app._business_waiting(now());
$x$ || substr(d, b);
end $do$;

alter table pb.lead add column unassigned_times smallint not null default 0, add column unassigned_last_at timestamptz, add column followed_up_at timestamptz;
/* A lead from a form without a question (a question is followed by waiting_sweep): one alert for all that wait. */
create function app._lead_alerts(p_now timestamptz default now()) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_every int := app._setting_num('lead_repeat_minutes', 30)::int; n int; v_wait int; v_old timestamptz;
begin
  select count(*), min(created_at) into v_wait, v_old from pb.lead where status = 'new' and owner_id is null and source = 'form' and form is distinct from 'chat' and not is_test
     and btrim(coalesce(message, '')) = '' and unassigned_alerted_at is not null and created_at > p_now - interval '3 days';
  if v_wait = 0 then update pb.todo set done_at = p_now where dedupe like 'lead_repeat:%' and done_at is null; return 0; end if;
  if v_every = 0 or not app._by_day(p_now) or exists (select 1 from pb.reminder where kind = 'lead_repeat' and at > p_now - make_interval(mins => v_every)) then return 0; end if;
  update pb.lead set unassigned_times = unassigned_times + 1, unassigned_last_at = p_now where status = 'new' and owner_id is null and source = 'form' and form is distinct from 'chat' and not is_test
     and btrim(coalesce(message, '')) = '' and unassigned_alerted_at is not null and created_at > p_now - interval '3 days'
     and unassigned_times < 3 and greatest(unassigned_alerted_at, unassigned_last_at) < p_now - make_interval(mins => v_every * (2 ^ unassigned_times)::int);
  get diagnostics n = row_count;
  if n = 0 then return 0; end if;
  insert into pb.reminder (kind, key, at) values ('lead_repeat', to_char(p_now, 'YYYYMMDDHH24MISS'), p_now) on conflict do nothing;
  update pb.todo set done_at = p_now where dedupe like 'lead_repeat:%' and done_at is null;
  perform app._staff_alert(case when v_wait = 1 then '1 new lead has no owner yet' else v_wait || ' new leads have no owner yet' end,
    'The oldest waits ' || case when p_now - v_old < interval '2 hours' then (extract(epoch from p_now - v_old) / 60)::int || ' minutes' else (extract(epoch from p_now - v_old) / 3600)::int || ' hours' end || '. Claim one to answer it.',
    '/staff/leads', 'lead_repeat:' || to_char(p_now, 'YYYYMMDDHH24MISS'), 'staff');
  return n;
end $$;
select pg_temp.patch_fn('app._lead_release(uuid,jsonb)'::regprocedure, 'claimed_at = null, updated_at = now()', 'claimed_at = null, updated_at = now(), unassigned_times = 0, unassigned_last_at = now()');

-- ------------------------------------------------------------------------------------------------ 5. the chat asks how to reach the person
alter table pb.chat add column contact_email citext, add column contact_telegram text check (contact_telegram ~ '^[A-Za-z0-9_]{5,32}$'),
  add column lead_id uuid references pb.lead on delete set null, add column seen_id bigint not null default 0, add column mailed_id bigint not null default 0;
create index chat_lead on pb.chat (lead_id);
create index chat_contact on pb.chat (contact_email) where contact_email is not null;
create function app.chat_contact(p_key_hash text, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.chat; v_email text := app._email_norm(p ->> 'email'); v_tg text := ltrim(btrim(coalesce(p ->> 'telegram', '')), '@'); r jsonb;
begin
  if btrim(coalesce(p ->> 'email', '')) <> '' and v_email is null then raise exception 'Enter a valid email address.' using errcode = '22023'; end if;
  if v_tg <> '' and v_tg !~ '^[A-Za-z0-9_]{5,32}$' then raise exception 'Enter your Telegram name, for example @yourname.' using errcode = '22023'; end if;
  if v_email is null and v_tg = '' then raise exception 'Enter an email address or a Telegram name.' using errcode = '22023'; end if;
  if not app._rate('chatct-ip:' || coalesce(p ->> 'ip_key', '-'), 10, interval '1 hour') then raise exception 'Too many tries. Wait a little.' using errcode = '22023'; end if;
  select * into c from pb.chat where key_hash = p_key_hash for update;
  if c.id is null then raise exception 'Write your message first.' using errcode = '22023'; end if;
  if v_email is not null and c.contact_email is distinct from v_email::citext then
    r := app.lead_capture(jsonb_build_object('email', v_email, 'form', 'chat', 'source', 'form', 'path', coalesce(c.path, '/'), 'vid', c.visitor, 'ip_key', p ->> 'ip_key'));
    -- the chat itself is already waiting on the team's list: no second alert for the same person
    update pb.lead set unassigned_alerted_at = coalesce(unassigned_alerted_at, now()) where id = (r ->> 'lead_id')::uuid;
  end if;
  update pb.chat set contact_email = coalesce(v_email::citext, contact_email), contact_telegram = coalesce(nullif(v_tg, ''), contact_telegram), lead_id = coalesce((r ->> 'lead_id')::uuid, lead_id) where id = c.id;
  perform app._bump('chat');
  return jsonb_build_object('ok', true);
end $$;
/* Reading is also the sign that the person saw the answer, so it is not sent by email as well. */
create or replace function app.chat_read(p_key_hash text, p_after bigint default 0) returns jsonb language plpgsql volatile security definer set search_path = pg_catalog, public, pg_temp as $$
declare c pb.chat; v jsonb; v_last bigint;
begin
  select * into c from pb.chat where key_hash = p_key_hash;
  if c.id is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'at', m.at, 'sender', m.sender, 'body', m.body) order by m.id), '[]'), max(m.id) into v, v_last from pb.chat_message m where m.chat_id = c.id and m.id > coalesce(p_after, 0);
  if v_last > c.seen_id then update pb.chat set seen_id = v_last where id = c.id; end if;
  return jsonb_build_object('status', c.status, 'contact', c.contact_email is not null or c.contact_telegram is not null, 'messages', v);
end $$;
create function app._chat_replies_due(p_now timestamptz default now()) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; n int := 0;
begin
  for r in select c.id, c.contact_email::text as email, x.last, x.body from pb.chat c
             cross join lateral (select max(m.id) as last, max(m.at) as at, string_agg(m.body, E'\n\n' order by m.id) as body from pb.chat_message m where m.chat_id = c.id and m.sender = 'staff' and m.id > greatest(c.seen_id, c.mailed_id)) x
            where c.contact_email is not null and c.last_out_at > p_now - interval '1 day' and x.at < p_now - interval '5 minutes' and x.at > p_now - interval '1 day' for update of c skip locked loop
    -- over four a day: the answers stay unsent and go together in the next email
    continue when not app.email_may_send(r.email, 'transactional') or not app._rate('chatmail:' || r.id, 4, interval '1 day');
    update pb.chat set mailed_id = r.last where id = r.id;
    insert into pb.comms_mail (code, to_address, vars, dedupe) values ('chat_reply', r.email, jsonb_build_object('reply', left(r.body, 3000)), 'chatreply:' || r.id || ':' || r.last) on conflict (dedupe) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;
select pg_temp.patch_fn('app._chat_thread(uuid,jsonb)'::regprocedure, $a$'lead_id', (select l.id from pb.lead l where l.visitor = c.visitor order by l.created_at desc limit 1)),$a$, $a$'contact_email', c.contact_email, 'contact_telegram', c.contact_telegram,
      'lead_id', coalesce(c.lead_id, (select l.id from pb.lead l where l.visitor = c.visitor order by l.created_at desc limit 1))),$a$);
-- an address typed in a form or the chat proves nothing: it never opens the cardholder behind it for the team. Only Telegram or a signed-in account does
select pg_temp.patch_fn('app._desk_person(uuid,jsonb)'::regprocedure, $a$select * into l from pb.lead where visitor = (select visitor from pb.chat where id = v_ref::uuid) order by created_at desc limit 1;$a$,
  $a$select x.* into l from pb.chat c join pb.lead x on x.id = c.lead_id or (c.lead_id is null and x.visitor = c.visitor) where c.id = v_ref::uuid order by x.created_at desc limit 1;$a$);
select pg_temp.patch_fn('app._desk_person(uuid,jsonb)'::regprocedure, $a$  if h.id is null and l.email is not null then select * into h from pb.cardholder where email = l.email; end if;
$a$, '');
select pg_temp.patch_fn('app._desk_person(uuid,jsonb)'::regprocedure, $a$  return jsonb_build_object($a$, $a$  return jsonb_build_object('unconfirmed', l.email is not null and l.email is distinct from h.email,$a$);

-- what a deleted account leaves behind in the new places
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, 'where k.visitor = any (v_vis);', 'where k.visitor = any (v_vis) or k.contact_email = c.email or lower(k.contact_telegram) = lower(c.telegram_username);');
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, 'delete from pb.chat where visitor = any (v_vis);', 'delete from pb.chat where visitor = any (v_vis) or contact_email = c.email or lower(contact_telegram) = lower(c.telegram_username);');
select pg_temp.patch_fn('app.deletion_erase(uuid)'::regprocedure, 'update pb.concierge_request set note = null where cardholder_id = c.id;', $a$update pb.concierge_request set note = null, decline_reason = null where cardholder_id = c.id;
  delete from pb.concierge_ask a using pb.concierge_request q where q.id = a.request_id and q.cardholder_id = c.id;$a$);

-- ------------------------------------------------------------------------------------------------ 6. a partner hears about a payout
select pg_temp.patch_fn('app._referral_commission_paid(uuid,jsonb)'::regprocedure, $a$  return jsonb_build_object('ok', true);$a$, $a$  insert into pb.comms_mail (code, to_address, vars, dedupe)
    select 'partner_payout_sent', t.email::text, jsonb_build_object('amount', k.amount::text || ' ' || k.token, 'ref', k.paid_ref), 'refpaid:' || k.id from pb.referral_commission k join pb.referral_partner t on t.id = k.partner_id
     where k.id = (p ->> 'id')::bigint and t.email is not null and app.email_may_send(t.email::text, 'transactional')
  on conflict (dedupe) do nothing;
  return jsonb_build_object('ok', true);$a$);

-- ------------------------------------------------------------------------------------------------ 7. gone quiet
-- a form sent again is a word from them
alter table pb.lead add column last_in_at timestamptz;
select pg_temp.patch_fn('app.lead_capture(jsonb)'::regprocedure, 'update pb.lead set updated_at = now(), visitor = coalesce(visitor, v_vid),', 'update pb.lead set updated_at = now(), last_in_at = now(), visitor = coalesce(visitor, v_vid),');
-- STOP in Telegram ends the follow-up there; the message says so
select pg_temp.patch_fn('app.tg_inbound(jsonb)'::regprocedure, $a$  if v_text ~ '^/start(\s|$)' then
    if c.visitor$a$, $a$  if v_text ~* '^\s*/?stop[.!]?\s*$' then insert into pb.consent (subject, channel, status, source) values (v_user::text, 'telegram', 'withdrawn', 'stop'); end if;
  if v_text ~ '^/start(\s|$)' then
    if c.visitor$a$);
create function app._lead_way(l pb.lead) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when l.email is not null and app.lead_quiet(l.email::text, null) then null
              when l.telegram_user_id is not null and exists (select 1 from pb.tg_chat t where t.chat_id = l.telegram_user_id and t.status = 'open' and t.last_in_at is not null) and not coalesce((select k.status = 'withdrawn' from pb.consent k where k.subject = l.telegram_user_id::text and k.channel = 'telegram' order by k.at desc, k.id desc limit 1), false) then 'telegram'
              when l.email is not null then 'email' end $$;
/* Quiet: we wrote last, some days ago (a real message of ours, not a claim or a note; nothing from them since, by any way). Or: a form left unsent a day ago that nobody took up. One message per lead, ever. */
create function app._lead_gone_quiet(l pb.lead, p_now timestamptz default now()) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select l.followed_up_at is null and l.source <> 'game' and l.created_at > p_now - interval '180 days'
    and case when l.status in ('contacted', 'qualified') then (select x.ours < p_now - make_interval(days => app._setting_num('lead_quiet_days', 5)::int) and x.theirs < x.ours from (select
                 greatest((select max(e.sent_at) from pb.lead_email_sent e where e.lead_id = l.id::text), (select max(t.at) from pb.tg_message t where t.chat_id = l.telegram_user_id and t.direction = 'out' and t.staff_id is not null and not t.auto and t.send_status is distinct from 'failed'),
                   (select max(m.at) from pb.chat c join pb.chat_message m on m.chat_id = c.id and m.sender = 'staff' where c.lead_id = l.id or c.visitor = l.visitor)) as ours,
                 greatest(l.created_at, l.last_in_at, (select max(t.last_in_at) from pb.tg_chat t where t.chat_id = l.telegram_user_id), (select max(c.last_in_at) from pb.chat c where c.lead_id = l.id or c.visitor = l.visitor)) as theirs) x)
             when l.status = 'new' and l.source = 'unfinished_form' then l.email is not null and l.created_at < p_now - interval '1 day' else false end
    and not exists (select 1 from pb.cardholder c where (c.email = l.email or c.telegram_user_id = l.telegram_user_id) and c.terms_accepted is not null)
    and app._lead_way(l) is not null $$;
create function app._lead_follow_up(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare l pb.lead; v_way text; v_from text; v_form boolean; v_text text;
begin
  if app._agent_is(p_staff) then raise exception 'A person sends this one.' using errcode = '42501'; end if;
  select * into l from pb.lead where id = (p ->> 'id')::uuid for update;
  if l.id is null then raise exception 'No such lead.' using errcode = 'P0002'; end if;
  if not coalesce(app._lead_gone_quiet(l), false) then raise exception 'This lead is not quiet, or already had its one message.' using errcode = '22023'; end if;
  if l.owner_id is not null and l.owner_id <> p_staff and current_setting('app.staff_role', true) not in ('admin', 'super_admin') then raise exception 'This lead has another owner.' using errcode = '42501'; end if;
  if app._setting_text('postal_address') is null then raise exception 'This message needs the postal address. Add it in Settings, Brand.' using errcode = '22023'; end if;
  if not app._rate('leadfu:' || p_staff, 100, interval '1 day') then raise exception 'That is a lot of messages in one day. Continue tomorrow.' using errcode = '22023'; end if;
  v_form := l.source = 'unfinished_form' and l.status = 'new'; v_way := case when v_form then 'email' else app._lead_way(l) end;
  select split_part(btrim(name), ' ', 1) into v_from from pb.staff where id = p_staff;
  if v_way = 'telegram' then
    v_text := 'Hi, this is ' || v_from || ' from PiggyBank. Are you still thinking about the card? Write your question here and I answer it. If not, no reply is needed: I will not ask again.' || E'\n\n' || coalesce(app._setting_text('legal_entity'), 'PiggyBank') || ', ' || app._setting_text('postal_address') || E'\nSend STOP and we do not write like this again.';
    perform app._tg_queue(l.telegram_user_id, v_text, p_staff, false);
    update pb.tg_chat set last_out_at = now() where chat_id = l.telegram_user_id;
    insert into pb.lead_note (lead_id, staff_id, body) values (l.id, p_staff, E'Followed up in Telegram:\n\n' || v_text);
    update pb.lead set updated_at = now(), owner_id = coalesce(owner_id, p_staff), claimed_at = coalesce(claimed_at, now()) where id = l.id;
  else
    insert into pb.comms_mail (code, to_address, vars, dedupe) values (case when v_form then 'form_finish' else 'lead_follow_up' end, l.email::text,
      jsonb_build_object('from', v_from, 'path', case when l.path ~ '^/[a-z0-9][a-z0-9/_-]*$' and l.path !~ '^/(staff|admin|account|api)' then l.path else '/contact' end), 'leadfu:' || l.id) on conflict (dedupe) do nothing;
    perform app.lead_email_done(p_staff, l.id::text, case when v_form then 'Your form is one step away' else 'Still thinking about the card?' end, 'The short follow-up. It goes once.');
  end if;
  update pb.lead set followed_up_at = now() where id = l.id;
  perform app._bump('leads');
  return jsonb_build_object('ok', true, 'way', v_way);
end $$;
insert into app.door_entry (call, name, fn) values ('staff_do', 'lead_follow_up', '_lead_follow_up'), ('staff_do', 'lead_merge', '_lead_merge');
select pg_temp.patch_fn('app._bulk(uuid,jsonb)'::regprocedure, $a$'lead_set_status', $a$, $a$'lead_set_status', 'lead_follow_up', $a$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)'::regprocedure, $a$or l.status = p ->> 'status'$a$, $a$or l.status = p ->> 'status' or (p ->> 'status' = 'quiet' and l.status in ('new', 'contacted', 'qualified') and app._lead_gone_quiet(l))$a$);

-- ------------------------------------------------------------------------------------------------ 8. two leads of one person
create function app._lead_same(l pb.lead) returns setof pb.lead language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select o.* from pb.lead o where o.id <> l.id and o.status <> 'spam'
    and (o.email is null or l.email is null or o.email = l.email) and (o.telegram_user_id is null or l.telegram_user_id is null or o.telegram_user_id = l.telegram_user_id)
    and (o.visitor = l.visitor or o.email = l.email or exists (select 1 from pb.cardholder c where (c.email = l.email or c.telegram_user_id = l.telegram_user_id) and (c.email = o.email or c.telegram_user_id = o.telegram_user_id)))
   order by o.created_at desc limit 5 $$;
create function app._lead_merge(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k pb.lead; o pb.lead; v_status text; v_moved jsonb; v_admin boolean := current_setting('app.staff_role', true) in ('admin', 'super_admin');
begin
  if app._agent_is(p_staff) then raise exception 'A person decides this one.' using errcode = '42501'; end if;
  perform 1 from pb.lead where id in ((p ->> 'id')::uuid, (p ->> 'other')::uuid) order by id for update;
  select * into k from pb.lead where id = (p ->> 'id')::uuid;
  select * into o from app._lead_same(k) x where x.id = (p ->> 'other')::uuid;
  if k.id is null or o.id is null then raise exception 'These two leads do not look like one person, so they stay apart.' using errcode = '22023'; end if;
  if not v_admin and (coalesce(k.owner_id, p_staff) <> p_staff or coalesce(o.owner_id, p_staff) <> p_staff) then raise exception 'One of these leads has another owner. Ask an Admin.' using errcode = '42501'; end if;
  -- the one that got furthest counts
  select x.s into v_status from unnest(array[k.status, o.status]) with ordinality x(s, n) order by array_position(array['won', 'qualified', 'contacted', 'new', 'lost', 'spam'], x.s), x.n limit 1;
  if v_status in ('new', 'contacted', 'qualified') and exists (select 1 from pb.lead x where x.email = coalesce(k.email, o.email) and x.id not in (k.id, o.id) and x.status in ('new', 'contacted', 'qualified')) then
    raise exception 'A third open lead has the same address. Join that one first.' using errcode = '22023'; end if;
  -- enough to take it apart by hand: what moved and what each was. Names, addresses and words stay out of the audit log: they are in the note below
  v_moved := jsonb_build_object('notes', (select jsonb_agg(id) from pb.lead_note where lead_id = o.id), 'forms', (select jsonb_agg(id) from pb.lead_capture where lead_id = o.id), 'games', (select jsonb_agg(id) from pb.game_play where lead_id = o.id),
    'chats', (select jsonb_agg(id) from pb.chat where lead_id = o.id), 'emails', (select jsonb_agg(id) from pb.lead_email_sent where lead_id = o.id::text), 'telegram_chats', (select count(*) from pb.tg_chat where lead_id = o.id));
  update pb.lead_note set lead_id = k.id where lead_id = o.id;
  update pb.tg_chat set lead_id = k.id where lead_id = o.id;
  update pb.lead_capture set lead_id = k.id where lead_id = o.id;
  update pb.game_play set lead_id = k.id where lead_id = o.id;
  update pb.chat set lead_id = k.id where lead_id = o.id;
  update pb.lead_email_sent set lead_id = k.id::text where lead_id = o.id::text;
  perform app._todo_close('lead:' || o.id);
  update pb.todo set done_at = now(), done_by = p_staff where url = '/staff/leads/' || o.id and done_at is null;
  delete from pb.alert where url = '/staff/leads/' || o.id;
  update pb.activity set url = '/staff/leads/' || k.id where url = '/staff/leads/' || o.id;
  delete from pb.lead where id = o.id;
  update pb.lead set name = coalesce(k.name, o.name), email = coalesce(k.email, o.email), telegram_user_id = coalesce(k.telegram_user_id, o.telegram_user_id), telegram_username = coalesce(k.telegram_username, o.telegram_username),
      message = coalesce(k.message, o.message), visitor = coalesce(k.visitor, o.visitor), created_at = least(k.created_at, o.created_at), status = v_status, last_in_at = greatest(k.last_in_at, o.last_in_at, k.created_at, o.created_at),
      owner_id = coalesce(k.owner_id, o.owner_id), claimed_at = coalesce(k.claimed_at, o.claimed_at), person_only = k.person_only or o.person_only, followed_up_at = coalesce(k.followed_up_at, o.followed_up_at),
      unassigned_alerted_at = coalesce(k.unassigned_alerted_at, o.unassigned_alerted_at), consent_marketing = case when k.email is null then o.consent_marketing when o.email is null then k.consent_marketing else k.consent_marketing and o.consent_marketing end,
      referral_partner_id = coalesce(k.referral_partner_id, o.referral_partner_id), updated_at = now() where id = k.id;
  insert into pb.lead_note (lead_id, staff_id, body) values (k.id, p_staff, 'Joined with another lead of the same person, from ' || replace(o.source, '_', ' ') || ', ' || to_char(o.created_at at time zone 'America/Toronto', 'YYYY-MM-DD') || '.'
    || left(coalesce(E'\nIts name: ' || o.name, '') || coalesce(E'\nIts email: ' || o.email, '') || coalesce(E'\nIts Telegram: @' || o.telegram_username, '') || coalesce(E'\nIt wrote: ' || o.message, ''), 1800));
  perform app._audit_write('lead_merge', 'lead', k.id::text, jsonb_build_object('gone', o.id, 'moved', jsonb_strip_nulls(v_moved), 'gone_was', jsonb_strip_nulls(to_jsonb(o) - array['name', 'email', 'message', 'telegram_user_id', 'telegram_username', 'phone']),
    'kept_was', jsonb_strip_nulls(to_jsonb(k) - array['name', 'email', 'message', 'telegram_user_id', 'telegram_username', 'phone']),
    'taken', (select jsonb_agg(f) from unnest(array['name', 'email', 'message', 'telegram_user_id', 'telegram_username', 'visitor']) f where to_jsonb(k) ->> f is null and to_jsonb(o) ->> f is not null)));
  perform app._lead_rescore(k.id);
  perform app._bump('leads');
  return jsonb_build_object('ok', true);
end $$;
select pg_temp.patch_fn('app._lead_get(uuid,jsonb)'::regprocedure, $a$'lead', app._lead_json(l),$a$, $a$'lead', app._lead_json(l), 'quiet', coalesce(app._lead_gone_quiet(l), false), 'way', app._lead_way(l),
    'same', coalesce((select jsonb_agg(app._lead_json(o) order by o.created_at desc) from app._lead_same(l) o), '[]'),$a$);

-- ------------------------------------------------------------------------------------------------ 9. addresses nobody has proven
create function app._mail_proven(p_to citext) returns boolean language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select exists (select 1 from pb.cardholder where email = p_to and last_sign_in_at is not null) or exists (select 1 from pb.staff where email = p_to) $$;
select pg_temp.patch_fn('app.email_queue(jsonb)'::regprocedure, '  insert into pb.notification_outbox (', $a$  -- the sales follow-up stops for a person who said stop, also when they said it after the button was pressed
  if p ->> 'code' in ('lead_follow_up', 'form_finish') and app.lead_quiet(v_to::text, null) then v_status := 'suppressed'; end if;
  -- somebody typed this address in a form, and a form sends by itself: a few a day to one address, a small number a day to all of them together.
  -- What a person of the team wrote or pressed is not counted: it is never lost in silence
  if v_status = 'queued' and p ->> 'code' in ('lead_welcome', 'game_prize', 'job_application_received', 'status_confirm') and not app._mail_proven(v_to)
     and not exists (select 1 from pb.notification_outbox where dedupe = p ->> 'dedupe') then
    if not app._rate('unproven:' || md5(v_to::text), 5, interval '1 day') then v_status := 'suppressed';
    elsif not app._rate('unproven-all', app._setting_num('unproven_mail_per_day', 200)::int, interval '1 day') then
      v_status := 'suppressed';
      perform app._alert('unproven_mail', 'normal', 'Emails to new addresses reached the daily limit', 'Forms on the website asked for more emails to unknown addresses than the limit allows. This can be a robot. The leads, prizes and applications are saved. The automatic emails over the limit are not sent, also not later: open the new leads and write to the real ones yourself.', '/admin/settings', 'unproven:' || to_char(now(), 'YYYY-MM-DD'), true);
    end if;
  end if;
  insert into pb.notification_outbox ($a$);

-- "Stop these emails" also takes back a follow-up that waits in the line
select pg_temp.patch_fn('app.email_suppress(text,text)'::regprocedure, $a$(category = 'marketing' or $a$, $a$(category = 'marketing' or code in ('lead_follow_up', 'form_finish') or $a$);

-- ------------------------------------------------------------------------------------------------ 10. a bounce of our own email only
create function app.email_bounced(p_address text, p_reason text, p_message_id text default null) returns boolean language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_reason not in ('bounce', 'complaint') then return false; end if;
  if not exists (select 1 from pb.notification_outbox o where o.to_address = lower(btrim(p_address))::citext and o.status = 'sent' and (o.message_id = p_message_id or o.sent_at > now() - interval '30 days')) then return false; end if;
  return app.email_suppress(p_address, p_reason);
end $$;

-- ------------------------------------------------------------------------------------------------ the job
create function app.job_follow_ups(p_now timestamptz default now()) returns integer language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('app.job_follow_ups')) then return 0; end if;
  return app._unfinished_due(p_now) + app._lead_alerts(p_now) + app._chat_replies_due(p_now);
end $$;

do $do$
declare f text;
begin
  foreach f in array array['_by_day(timestamptz)', '_biz_words(text,integer)', '_biz_decline(uuid,uuid,text)', '_ask_vars(bigint)', '_op_concierge_answer(pb.cardholder,jsonb)', '_unfinished_due(timestamptz)', '_business_waiting(timestamptz)', '_lead_alerts(timestamptz)',
      '_chat_replies_due(timestamptz)', '_lead_way(pb.lead)', '_lead_gone_quiet(pb.lead,timestamptz)', '_lead_follow_up(uuid,jsonb)', '_lead_same(pb.lead)', '_lead_merge(uuid,jsonb)', '_mail_proven(citext)'] loop
    execute format('revoke all on function app.%s from public, anon, authenticated, service_role', f);
  end loop;
  foreach f in array array['biz_answer(uuid,jsonb)', 'chat_contact(text,jsonb)', 'email_bounced(text,text,text)', 'job_follow_ups(timestamptz)'] loop
    execute format('revoke all on function app.%s from public, anon, authenticated', f);
    execute format('grant execute on function app.%s to service_role', f);
  end loop;
end $do$;

update app.schema_marker set version = 132, applied_at = now();
