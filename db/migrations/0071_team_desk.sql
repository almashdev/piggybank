-- REQ-080: the team's desk. One waiting list behind Today, the inbox and the menu counts; lead heat that cools with time
-- and says why; saved replies, saved views, bulk actions, notes on a cardholder; interviews; townhalls; documents to sign.
-- Tables are closed (RLS, no policy, no grants): the door and the listed functions are the only way in.

create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

-- ---- lead heat: the newest three signals of each kind count, and every signal is worth half after the half-life
insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('lead_half_life_hours', '48', 'Hours after which something a lead did counts half', 'leads', 'number', false)
on conflict (key) do nothing;

create function app._lead_heat(p_visitor text) returns table (score int, why text, last_at timestamptz)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with g as (
    select s.kind, s.at, count(*) over (partition by s.kind) as n, row_number() over (partition by s.kind order by s.at desc) as rn
      from pb.visitor_signal s where s.visitor = p_visitor and s.at > now() - interval '14 days'),
  k as (
    select w.label, max(g.n)::int as n, max(g.at) as at,
           sum(w.points * power(0.5, greatest(extract(epoch from now() - g.at), 0) / 3600 / greatest(app._setting_num('lead_half_life_hours', 48), 1))) as pts
      from g join pb.signal_weight w on w.kind = g.kind where g.rn <= 3 group by w.kind, w.label)
  select coalesce(round(sum(k.pts)), 0)::int,
         (select string_agg(t.label || case when t.n > 1 then ' (' || t.n || ' times)' else '' end, ', ' order by t.pts desc) from (select * from k order by k.pts desc limit 2) t),
         max(k.at) from k;
$$;
select pg_temp.patch_fn('app._lead_rescore(uuid)',
  $o$select coalesce(sum(w.points * least(c.n, 3)), 0) into v_score
    from (select kind, count(*) as n from pb.visitor_signal where visitor = l.visitor and at > now() - interval '7 days' group by kind) c
    join pb.signal_weight w on w.kind = c.kind;$o$,
  $n$select h.score into v_score from app._lead_heat(l.visitor) h;$n$);
-- a lead that went quiet cools down without a new signal
create function app._leads_cool() returns int language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare r record; n int := 0;
begin
  for r in select id from pb.lead where level <> 'cold' and status in ('new', 'contacted', 'qualified') and visitor is not null order by updated_at limit 500 loop
    perform app._lead_rescore(r.id); n := n + 1;
  end loop;
  return n;
end $$;
select pg_temp.patch_fn('app.job_leads_unassigned()', $o$  return n;$o$, $n$  if extract(minute from now())::int % 15 = 0 then perform app._leads_cool(); end if;
  return n;$n$);
select pg_temp.patch_fn('app._lead_json(pb.lead)', $o$'score', l.score,$o$, $n$'why', (select h.why from app._lead_heat(l.visitor) h), 'last_signal_at', (select max(g.at) from pb.visitor_signal g where g.visitor = l.visitor), 'score', l.score,$n$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)', $o$l.status = p ->> 'status')$o$, $n$l.status = p ->> 'status' or (p ->> 'status' = 'hot' and l.level = 'hot' and l.status in ('new', 'contacted', 'qualified')))$n$);
select pg_temp.patch_fn('app._lead_get(uuid,jsonb)', $o$jsonb_build_object('lead', app._lead_json(l),$o$, $n$jsonb_build_object('lead', app._lead_json(l), 'chat', (select c.chat_id::text from pb.tg_chat c where c.lead_id = l.id order by c.last_in_at desc nulls last limit 1),$n$);
select pg_temp.patch_fn('app._leads_list(uuid,jsonb)', 'limit 300', 'limit 2000');
select pg_temp.patch_fn('app._cardholders(uuid,jsonb)', 'limit 300', 'limit 2000');
select pg_temp.patch_fn('app._cardholders(uuid,jsonb)', 'c.is_test,', $n$c.is_test, c.telegram_username as telegram, c.tier, app._bal(c.id) as balance_cents, c.restricted_case is not null as restricted,$n$);
select pg_temp.patch_fn('app._todos(uuid,jsonb)', 'limit 300', 'limit 2000');
select pg_temp.patch_fn('app._adm_card_shipments(uuid,jsonb)', 'limit 200', 'limit 2000');
select pg_temp.patch_fn('app._todo_add(uuid,jsonb)', $o$  insert into pb.todo$o$, $n$  if nullif(p ->> 'due', '')::date < (now() at time zone 'America/Toronto')::date then raise exception 'Choose today or a later date.' using errcode = '22023'; end if;
  insert into pb.todo$n$);
-- the three limits of a social file are not a secret: a writer sees the queue, and the approval itself stays with approvers
select pg_temp.patch_fn('app._adm_social_media_rules(uuid,jsonb)', $o$  perform app._social_staff(p_staff);
$o$, '');
select pg_temp.patch_fn('app._whoami(uuid,jsonb)', $o$'role', role)$o$, $n$'role', role, 'social', role in ('admin', 'super_admin') or social_approver, 'compliance', role = 'super_admin' or compliance)$n$);

-- ---- who waits for a person: one reader for Today, the inbox, Unanswered and the menu counts
create function app._holder_name(p_id uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(email::text, '@' || telegram_username, 'Telegram cardholder') from pb.cardholder where id = p_id $$;

create function app._desk_threads(p_staff uuid, p_all boolean) returns table (channel text, ref text, who text, line text, last_at timestamptz, since timestamptz, due timestamptz, status text, owner_id uuid, holder uuid)
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  -- Telegram: open, and nobody of the team wrote after the person's last message
  (select 'telegram', c.chat_id::text, coalesce('@' || c.username, nullif(c.first_name, ''), 'Telegram user'),
         (select left(m.body, 160) from pb.tg_message m where m.chat_id = c.chat_id and m.direction = 'in' order by m.id desc limit 1),
         greatest(c.last_in_at, c.last_out_at), case when w.waiting then c.last_in_at end, null::timestamptz, c.status, (select l.owner_id from pb.lead l where l.id = c.lead_id),
         (select h.id from pb.cardholder h where h.telegram_user_id = c.chat_id limit 1)
    from pb.tg_chat c cross join lateral (select c.status = 'open' and c.last_in_at is not null and not exists (
         select 1 from pb.tg_message m where m.chat_id = c.chat_id and m.direction = 'out' and not m.auto and m.at > c.last_in_at) as waiting) w
   where c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- website chat: the visitor wrote last and the assistant is out of it (or did not answer within two minutes)
  (select 'chat', c.id::text, coalesce((select coalesce(l.name, l.email::text) from pb.lead l where l.visitor = c.visitor order by l.created_at desc limit 1), 'Website visitor'),
         (select left(m.body, 160) from pb.chat_message m where m.chat_id = c.id and m.sender = 'visitor' order by m.id desc limit 1),
         greatest(c.last_in_at, c.last_out_at), case when w.waiting then c.last_in_at end, null, c.status, c.staff_id, null
    from pb.chat c cross join lateral (select c.status = 'open' and (not c.ai or c.last_in_at < now() - interval '2 minutes')
         and coalesce((select m.sender from pb.chat_message m where m.chat_id = c.id and m.sender <> 'system' order by m.id desc limit 1), case when c.last_in_at > coalesce(c.last_out_at, '-infinity') then 'visitor' else '' end) = 'visitor' as waiting) w
   where c.last_in_at is not null and (p_all or w.waiting) order by c.last_in_at desc limit 500)
  union all
  -- a cardholder's messages to support
  (select 'support', x.cardholder_id::text, app._holder_name(x.cardholder_id), left(x.body, 160), x.at, case when x.direction = 'in' then x.at end, null,
         case when x.direction = 'in' then 'open' else 'answered' end, (select o.staff_id from pb.support_message o where o.cardholder_id = x.cardholder_id and o.direction = 'out' order by o.id desc limit 1), x.cardholder_id
    from (select distinct on (m.cardholder_id) m.cardholder_id, m.body, m.at, m.direction from pb.support_message m order by m.cardholder_id, m.id desc) x
   where p_all or x.direction = 'in' order by x.at desc limit 500)
  union all
  -- cases: ours to answer until they are decided or wait on the person
  (select 'case', k.id::text, app._holder_name(k.cardholder_id), app._case_no(k.number) || ' · ' || coalesce((select left(m.body, 140) from pb.card_case_message m where m.case_id = k.id order by m.id desc limit 1), k.needs),
         k.updated_at, case when k.status = 'open' then coalesce((select max(m.at) from pb.card_case_message m where m.case_id = k.id and m.author = 'user'), k.created_at) end,
         case when k.status in ('open', 'waiting_on_you') then case when k.first_reply_at is null then k.first_reply_due else k.decision_due end end, k.status, k.assignee, k.cardholder_id
    from pb.card_case k where p_all or k.status = 'open' order by k.updated_at desc limit 500)
  union all
  (select 'social', i.id::text, i.author, left(i.body, 160), i.received_at, case when i.status = 'open' then i.received_at end, case when i.status = 'open' then i.due_at end, i.status, i.reply_by, null
    from pb.social_inbox i where exists (select 1 from pb.staff s where s.id = p_staff and (s.role in ('admin', 'super_admin') or s.social_approver))
     and i.received_at > now() - interval '45 days' and (p_all or i.status = 'open') order by i.received_at desc limit 500);
$$;

-- the inbox list. p: show waiting|mine|all, channel
create function app._inbox_all(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('channel', t.channel, 'ref', t.ref, 'who', t.who, 'line', t.line, 'last_at', t.last_at, 'since', t.since, 'due', t.due, 'status', t.status,
      'owner', (select name from pb.staff where id = t.owner_id), 'mine', t.owner_id is not distinct from p_staff) order by (t.due < now()) desc nulls last, t.since nulls last, t.last_at desc), '[]')
    from (select * from app._desk_threads(p_staff, coalesce(p ->> 'show', 'waiting') <> 'waiting') d
           where (nullif(p ->> 'channel', '') is null or d.channel = p ->> 'channel') and (p ->> 'show' is distinct from 'mine' or d.owner_id = p_staff)
           order by (d.due < now()) desc nulls last, d.since nulls last, d.last_at desc limit 500) t;
$$;

create or replace function app._d_unanswered(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'href', x.href, 'label', x.label, 'line', x.line, 'since', x.since,
      'waiting_min', round(extract(epoch from now() - x.since) / 60)::int) order by x.since), '[]') from (
    select t.channel as kind, t.ref, '/staff/inbox?open=' || t.channel || ':' || t.ref as href, t.who as label, t.line, t.since from app._desk_threads(p_staff, false) t where t.since is not null
    union all
    select 'dispute', d.id::text, '/staff/disputes?id=' || d.id, app._holder_name(d.cardholder_id), 'Dispute ' || d.number || ' is not sent to the network yet', d.created_at from pb.dispute d where d.status = 'submitted'
    union all
    select 'lead', l.id::text, '/staff/leads/' || l.id, coalesce(l.name, l.email::text, '@' || l.telegram_username, 'New lead'), left(l.message, 160), l.created_at
      from pb.lead l where l.status = 'new' and l.owner_id is null and not l.is_test) x;
$$;
select pg_temp.patch_fn('app._dashboard(uuid,jsonb)', $o$(select count(*) from pb.todo where source = 'inbox' and done_at is null)$o$, $n$(select count(*) from app._desk_threads(p_staff, false) t where t.since is not null)$n$);

-- ---- Today: one ordered list of the work. Overdue first, then money, then hot leads, then the longest wait.
create function app._work_list(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with me as (select current_setting('app.staff_role', true) in ('admin', 'super_admin') as admin),
  w as (
    select t.channel as kind, t.ref, t.who, t.line, t.since, t.due, '/staff/inbox?open=' || t.channel || ':' || t.ref as href, 'Reply' as action, false as money, false as hot
      from app._desk_threads(p_staff, false) t where t.since is not null
    union all select 'dispute', d.id::text, app._holder_name(d.cardholder_id), 'Dispute ' || d.number || ': send it to the network', d.created_at, d.deadline_at, '/staff/disputes?id=' || d.id, 'Open', true, false
      from pb.dispute d where d.status = 'submitted'
    union all select 'lead', l.id::text, coalesce(l.name, l.email::text, '@' || l.telegram_username, 'Telegram lead'), coalesce(h.why, left(l.message, 160), 'A new lead without an owner'), l.created_at, null, '/staff/leads/' || l.id, 'Claim', false, l.level = 'hot'
      from pb.lead l left join lateral app._lead_heat(l.visitor) h on true where l.owner_id is null and not l.is_test and (l.status = 'new' or (l.level = 'hot' and l.status in ('contacted', 'qualified')))
    union all select 'deposit', d.id::text, app._holder_name(d.cardholder_id), trim_scale(d.amount) || ' ' || d.asset_id || ' is held for a check', d.created_at, null, '/staff/cardholders/' || d.cardholder_id || '?tab=money', 'Open', true, false
      from pb.fund_deposit d, me where me.admin and d.status = 'held' and not exists (select 1 from pb.card_approval a where a.decided_at is null and a.kind = 'deposit_release' and a.payload ->> 'id' = d.id::text)
    union all select 'return', k.id::text, app._holder_name(k.cardholder_id), app._case_no(k.number) || ': send the balance back', coalesce(k.decided_at, k.created_at), null, '/staff/cases?id=' || k.id, 'Open', true, false
      from pb.card_case k, me where me.admin and k.return_status = 'pending'
    union all select 'approval', a.id::text, coalesce((select name from pb.staff where id = a.requested_by), 'The site'), a.summary, a.created_at, null, '/admin/cards?view=approvals', 'Decide', true, false
      from pb.card_approval a, me where me.admin and a.decided_at is null and a.requested_by is distinct from p_staff
    union all select 'shipment', s.id::text, app._holder_name(k.cardholder_id), 'Physical card to send' || coalesce(' to ' || s.country, ''), s.created_at, null, '/admin/cards?view=shipments', 'Ship', false, false
      from pb.card_shipment s join pb.card k on k.id = s.card_id, me where me.admin and s.status in ('ordered', 'engraving')
    -- a to-do shows here when no row above already stands for its work; to-dos that lead to an Admin page are for Admins
    union all select 'todo', t.id::text, 'To-do', t.title, t.created_at, case when t.due is not null then (t.due + 1)::timestamp at time zone 'America/Toronto' end, coalesce(t.url, '/staff/todos'), 'Done', false, false
      from pb.todo t, me where t.done_at is null and (t.snoozed_until is null or t.snoozed_until < now()) and (me.admin or coalesce(t.url, '') not like '/admin%')
       and coalesce(t.dedupe, '') !~ '^(tg|chat|support|lead|appr|case|dispute|soc)' and coalesce(t.source, '') not in ('inbox', 'lead')
       and (t.due is null or t.due <= (now() at time zone 'America/Toronto')::date + 1))
  select jsonb_build_object('total', (select count(*) from w), 'rows', (select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'who', x.who, 'line', x.line, 'since', x.since, 'due', x.due,
      'late', coalesce(x.due < now(), false), 'hot', x.hot, 'money', x.money, 'href', x.href, 'action', x.action) order by x.o, x.due nulls last, x.since), '[]')
    from (select w.*, case when w.due < now() then 0 when w.money then 1 when w.hot then 2 else 3 end as o from w order by 11, w.due nulls last, w.since limit 200) x));
$$;

create function app._menu_counts(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object(
    'inbox', (select count(*) from app._desk_threads(p_staff, false) t where t.since is not null),
    'cases', (select count(*) from pb.card_case where status = 'open'),
    'disputes', (select count(*) from pb.dispute where status = 'submitted'),
    'leads', (select count(*) from pb.lead where status = 'new' and owner_id is null and not is_test),
    'todos', (select count(*) from pb.todo where done_at is null and (snoozed_until is null or snoozed_until < now()) and (current_setting('app.staff_role', true) in ('admin', 'super_admin') or coalesce(url, '') not like '/admin%')),
    'approvals', case when current_setting('app.staff_role', true) in ('admin', 'super_admin') then (select count(*) from pb.card_approval where decided_at is null and requested_by is distinct from p_staff) else 0 end);
$$;

-- the person beside a conversation: their lead and their cardholder account, with the open case. p: channel, ref
create function app._desk_person(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_ch text := p ->> 'channel'; v_ref text := p ->> 'ref'; h pb.cardholder; l pb.lead;
begin
  if v_ch = 'telegram' then
    select * into l from pb.lead where id = (select lead_id from pb.tg_chat where chat_id = v_ref::bigint);
    select * into h from pb.cardholder where telegram_user_id = v_ref::bigint limit 1;
  elsif v_ch = 'chat' then
    select * into l from pb.lead where visitor = (select visitor from pb.chat where id = v_ref::uuid) order by created_at desc limit 1;
  elsif v_ch = 'support' then select * into h from pb.cardholder where id = v_ref::uuid;
  elsif v_ch = 'case' then select * into h from pb.cardholder where id = (select cardholder_id from pb.card_case where id = v_ref::uuid);
  end if;
  if h.id is null and l.email is not null then select * into h from pb.cardholder where email = l.email; end if;
  if l.id is null and h.id is not null then select * into l from pb.lead where (h.email is not null and email = h.email) or (h.telegram_user_id is not null and telegram_user_id = h.telegram_user_id) order by created_at desc limit 1; end if;
  return jsonb_build_object(
    'lead', case when l.id is null then null else app._lead_json(l) end,
    'holder', case when h.id is null then null else jsonb_build_object('id', h.id, 'name', app._holder_name(h.id), 'status', h.status, 'tier', h.tier, 'balance_cents', app._bal(h.id), 'joined', h.created_at,
      'cards', (select count(*) from pb.card where cardholder_id = h.id and status in ('active', 'frozen')),
      'cases', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'number', app._case_no(k.number), 'type', k.type, 'status', k.status) order by k.created_at desc), '[]') from (select * from pb.card_case where cardholder_id = h.id order by created_at desc limit 5) k)) end);
end $$;

-- ---- search from anywhere: case and dispute numbers, transaction hashes, the last four digits of a card, a Telegram name
select pg_temp.patch_fn('app._staff_search(uuid,jsonb)', $o$    union all (select 'Chat', left(m.body, 80)$o$,
  $n$    union all (select 'Case', app._case_no(k.number) || ' · ' || app._holder_name(k.cardholder_id), k.status, '/staff/cases?id=' || k.id from pb.card_case k where lower(app._case_no(k.number)) like v_like order by k.created_at desc limit 10)
    union all (select 'Dispute', 'Dispute ' || d.number || ' · ' || app._holder_name(d.cardholder_id), d.status, '/staff/disputes?id=' || d.id from pb.dispute d where v_q ~ '^#?[0-9]{1,9}$' and d.number = ltrim(v_q, '#')::bigint limit 5)
    union all (select 'Top-up', trim_scale(d.amount) || ' ' || d.asset_id || ' · ' || app._holder_name(d.cardholder_id), d.status, '/staff/cardholders/' || d.cardholder_id || '?tab=money' from pb.fund_deposit d where length(v_q) >= 6 and lower(d.tx_hash) like v_like order by d.created_at desc limit 10)
    union all (select 'Concierge payment', trim_scale(y.amount) || ' ' || y.token, y.status, '/staff/cardholders/' || q.cardholder_id from pb.payment y join pb.concierge_request q on q.id = y.request_id where length(v_q) >= 6 and lower(y.txid) like v_like order by y.id desc limit 10)
    union all (select 'Card', 'Card ending ' || k.last4 || ' · ' || app._holder_name(k.cardholder_id), k.status, '/staff/cardholders/' || k.cardholder_id || '?tab=cards' from pb.card k where v_q ~ '^[0-9]{4}$' and k.last4 = v_q order by k.created_at desc limit 10)
    union all (select 'Telegram', coalesce('@' || c.username, c.first_name, 'Telegram user'), c.status, '/staff/inbox?open=telegram:' || c.chat_id from pb.tg_chat c where lower(coalesce(c.username, '')) like replace(v_like, '@', '') or lower(coalesce(c.first_name, '')) like v_like or c.chat_id::text = v_q order by c.last_in_at desc nulls last limit 10)
    union all (select 'Chat', left(m.body, 80)$n$);

-- ---- saved replies, saved views, notes
create table pb.saved_reply (
  id uuid primary key default gen_random_uuid(), topic text not null check (length(topic) between 2 and 60), body text not null check (length(body) between 2 and 2000),
  active boolean not null default true, updated_by uuid references pb.staff (id), updated_at timestamptz not null default now());
create unique index saved_reply_topic on pb.saved_reply (lower(topic)) where active;
create index saved_reply_by on pb.saved_reply (updated_by);
insert into pb.saved_reply (topic, body) values
  ('Top-up not seen', E'Hi {name}, thanks for writing. Please send the transaction hash of your transfer, the coin and the network. The hash is public on the chain, so it is safe to share. We look it up and tell you where it is.'),
  ('Card payment declined', E'Hi {name}, sorry about that. Please tell us the shop, the amount and the time. Open the card in your account to see the reason we recorded, and check that the card is not frozen and the limit covers the amount.'),
  ('Lost or stolen card', E'Hi {name}, freeze the card in your account now: open Cards, choose the card and press Freeze. Then tell us here and we help you replace it.'),
  ('Case received', E'Hi {name}, we have your case {case}. A person is reading it now. You see every step in your account, and we write here when there is news.'),
  ('How to reach a person', E'Hi {name}, you are talking to one. Tell us what happened in your own words and we take it from there. We never ask for your card number, PIN or recovery phrase.');
create function app._saved_replies(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'topic', topic, 'body', body, 'updated_at', updated_at) order by topic), '[]') from pb.saved_reply where active $$;
create function app._saved_reply_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_topic text := btrim(coalesce(p ->> 'topic', '')); v_body text := btrim(coalesce(p ->> 'body', ''));
begin
  if coalesce((p ->> 'remove')::boolean, false) then update pb.saved_reply set active = false, updated_by = p_staff, updated_at = now() where id = v_id; return jsonb_build_object('ok', found); end if;
  if length(v_topic) not between 2 and 60 or length(v_body) not between 2 and 2000 then raise exception 'Give the reply a topic and a text of up to 2000 characters.' using errcode = '22023'; end if;
  if v_id is null then insert into pb.saved_reply (topic, body, updated_by) values (v_topic, v_body, p_staff);
  else update pb.saved_reply set topic = v_topic, body = v_body, updated_by = p_staff, updated_at = now() where id = v_id and active;
    if not found then raise exception 'That reply is not there any more.' using errcode = 'P0002'; end if; end if;
  return jsonb_build_object('ok', true);
end $$;

create table pb.staff_view (
  id uuid primary key default gen_random_uuid(), staff_id uuid not null references pb.staff (id) on delete cascade, list text not null check (list ~ '^[a-z][a-z_]{1,30}$'),
  name text not null check (length(name) between 1 and 40), query text not null check (length(query) <= 500 and query !~ '[<>"\s]'), created_at timestamptz not null default now(), unique (staff_id, list, name));
create function app._views(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'query', query) order by name), '[]') from pb.staff_view where staff_id = p_staff and list = p ->> 'list' $$;
create function app._view_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p ? 'id' then delete from pb.staff_view where id = (p ->> 'id')::uuid and staff_id = p_staff; return jsonb_build_object('ok', found); end if;
  if (select count(*) from pb.staff_view where staff_id = p_staff and list = p ->> 'list') >= 20 then raise exception 'You have 20 saved views here. Remove one first.' using errcode = '22023'; end if;
  insert into pb.staff_view (staff_id, list, name, query) values (p_staff, p ->> 'list', left(btrim(coalesce(p ->> 'name', '')), 40), coalesce(p ->> 'query', ''))
  on conflict (staff_id, list, name) do update set query = excluded.query;
  return jsonb_build_object('ok', true);
end $$;

create table pb.holder_note (id bigint generated always as identity primary key, cardholder_id uuid not null references pb.cardholder (id) on delete cascade, at timestamptz not null default now(),
  staff_id uuid references pb.staff (id), body text not null check (length(body) between 1 and 2000));
create index holder_note_holder on pb.holder_note (cardholder_id, at desc);
create index holder_note_staff on pb.holder_note (staff_id);
create function app._holder_notes(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'at', n.at, 'body', n.body, 'by', (select name from pb.staff where id = n.staff_id)) order by n.id desc), '[]') from pb.holder_note n where n.cardholder_id = (p ->> 'id')::uuid $$;
create function app._holder_note(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if length(btrim(coalesce(p ->> 'body', ''))) not between 1 and 2000 then raise exception 'Write a note of up to 2000 characters.' using errcode = '22023'; end if;
  insert into pb.holder_note (cardholder_id, staff_id, body) values ((p ->> 'id')::uuid, p_staff, btrim(p ->> 'body'));
  perform app._bump('support');
  return jsonb_build_object('ok', true);
end $$;

-- ---- bulk: the same single actions, one after the other; a refused row says why and the others still go
create function app._bulk(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_act text := p ->> 'act'; v_fn text; r jsonb; v_done int := 0; v_no jsonb := '[]';
begin
  if v_act is null or v_act not in ('lead_claim', 'lead_set_status', 'todo_done', 'todo_snooze', 'chat_close', 'inbox_set_status', 'social_decide') then raise exception 'That cannot be done to many at once.' using errcode = '22023'; end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then raise exception 'Choose at least one row.' using errcode = '22023'; end if;
  if jsonb_array_length(p -> 'items') > 100 then raise exception 'Choose up to 100 rows at a time.' using errcode = '22023'; end if;
  select fn into v_fn from app.door_entry where call = 'staff_do' and name = v_act;
  for r in select * from jsonb_array_elements(p -> 'items') loop
    begin
      if v_act = 'todo_done' and exists (select 1 from pb.todo where id = (r ->> 'id')::uuid and url like '/admin%') and current_setting('app.staff_role', true) not in ('admin', 'super_admin') then raise exception 'This to-do is for an Admin.' using errcode = '42501'; end if;
      execute format('select app.%I($1, $2)', v_fn) using p_staff, r || coalesce(p -> 'with', '{}');
      v_done := v_done + 1;
    exception when others then
      v_no := v_no || jsonb_build_array(jsonb_build_object('id', r ->> 'id', 'why', case when sqlstate in ('42501', '22023', 'P0002', 'P0001') then sqlerrm else 'It was not possible for this one.' end));
    end;
  end loop;
  perform app._audit_write('bulk', 'door', v_act, jsonb_build_object('done', v_done, 'refused', jsonb_array_length(v_no)));
  return jsonb_build_object('done', v_done, 'refused', v_no);
end $$;
-- a CSV export leaves the site: who took which list, with how many rows, is on record
create function app._list_export(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  perform app._audit_write('export', 'list', left(p ->> 'list', 40), jsonb_build_object('rows', (p ->> 'rows')::int));
  return jsonb_build_object('ok', true);
end $$;

-- ---- one Save for the settings page. p: changes {key: value}. Each goes through the single setter with its checks; one refusal saves nothing.
create function app._settings_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare k text; v jsonb; o jsonb; v_done int := 0; v_wait int := 0;
begin
  if jsonb_typeof(p -> 'changes') is distinct from 'object' or p -> 'changes' = '{}' then raise exception 'Nothing was changed.' using errcode = '22023'; end if;
  for k, v in select * from jsonb_each(p -> 'changes') loop
    begin
      o := app._setting_set(p_staff, jsonb_build_object('key', k, 'value', v));
    exception when others then
      if sqlstate in ('42501', '22023', 'P0002', 'P0001') then raise exception '%: %', coalesce((select label from pb.setting where key = k), k), sqlerrm using errcode = '22023'; end if;
      raise;
    end;
    if coalesce((o ->> 'waiting')::boolean, false) then v_wait := v_wait + 1; else v_done := v_done + 1; end if;
  end loop;
  return jsonb_build_object('saved', v_done, 'held', v_wait);
end $$;

-- ---- health at a glance: seven lights, each with the last good time and where to look
create function app._health_strip(p_staff uuid, p jsonb) returns jsonb language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare v jsonb := '[]'; v_mode text := app._setting_text('issuer_mode', 'off'); n int; m int; t timestamptz; r pb.reconciliation;
begin
  select count(*) filter (where status = 'failed'), count(*) filter (where status = 'queued' and created_at < now() - interval '15 minutes'), max(done_at) filter (where status = 'done') into n, m, t from pb.issuer_cmd where created_at > now() - interval '7 days';
  select * into r from pb.reconciliation order by id desc limit 1;
  v := v || jsonb_build_array(jsonb_build_object('key', 'issuer', 'name', 'Card issuer', 'level', case when v_mode = 'off' then 'amber' when n > 0 or coalesce(r.mismatches, 0) > 0 then 'red' when m > 0 then 'amber' else 'green' end,
    'detail', case when v_mode = 'off' then 'Not connected yet' when coalesce(r.mismatches, 0) > 0 then r.mismatches || ' balance differences in the last check' when n > 0 then n || ' commands failed this week' when m > 0 then m || ' commands are slow' else 'Commands and balances agree' end, 'at', coalesce(t, r.at), 'href', '/admin/cards'));
  select count(*) filter (where status = 'held'), count(*) filter (where status in ('detected', 'confirming') and created_at < now() - interval '2 hours'), max(credited_at) into n, m, t from pb.fund_deposit;
  v := v || jsonb_build_array(jsonb_build_object('key', 'topups', 'name', 'Top-ups', 'level', case when m > 0 then 'red' when n > 0 then 'amber' else 'green' end,
    'detail', case when m > 0 then m || ' have waited over 2 hours' when n > 0 then n || ' held for a check' else 'Nothing is stuck' end, 'at', t, 'href', '/admin/cards'));
  select count(*) filter (where send_status = 'failed'), max(at) filter (where send_status = 'sent') into n, t from pb.tg_message where direction = 'out' and at > now() - interval '24 hours';
  select max(at) into t from (select t as at union all select max(last_in_at) from pb.tg_chat) x;
  v := v || jsonb_build_array(jsonb_build_object('key', 'telegram', 'name', 'Telegram', 'level', case when n > 0 then 'red' when app._setting_text('telegram_bot') is null then 'amber' else 'green' end,
    'detail', case when n > 0 then n || ' messages failed today' when app._setting_text('telegram_bot') is null then 'No bot name in Settings' else 'Messages go out' end, 'at', t, 'href', '/staff/inbox?channel=telegram&show=all'));
  select count(*) filter (where status = 'failed' and created_at > now() - interval '24 hours'), count(*) filter (where status = 'queued' and created_at < now() - interval '15 minutes'), max(sent_at) into n, m, t from pb.notification_outbox;
  v := v || jsonb_build_array(jsonb_build_object('key', 'email', 'name', 'Email', 'level', case when n > 0 then 'red' when m > 0 then 'amber' else 'green' end,
    'detail', case when n > 0 then n || ' failed today' when m > 0 then m || ' are waiting to go' else 'Emails go out' end, 'at', t, 'href', '/admin/emails'));
  select count(*) filter (where not j.ok), max(j.at) into n, t from (select distinct on (job) ok, at from pb.job_run where at > now() - interval '2 days' order by job, id desc) j;
  v := v || jsonb_build_array(jsonb_build_object('key', 'jobs', 'name', 'Jobs', 'level', case when n > 0 or t < now() - interval '10 minutes' then 'red' when t is null then 'amber' else 'green' end,
    'detail', case when n > 0 then n || ' failed on their last run' when t is null then 'No run on record yet' when t < now() - interval '10 minutes' then 'No job has run for 10 minutes' else 'All ran well' end, 'at', t, 'href', '/admin/health'));
  select count(*) into n from (select 1 from app.journal_line group by journal_id having sum(debit_cents) <> sum(credit_cents)) x;
  select max(created_at) into t from app.journal;
  select count(*) into m from (select distinct on (job) ok from pb.job_run where job = 'ledger' order by job, id desc) x where not x.ok;
  v := v || jsonb_build_array(jsonb_build_object('key', 'books', 'name', 'Books', 'level', case when n > 0 or m > 0 then 'red' else 'green' end,
    'detail', case when n > 0 then n || ' entries do not balance' when m > 0 then 'The last posting run failed' else 'Every entry balances' end, 'at', t, 'href', '/admin/accounting'));
  select count(*) filter (where status in ('failed', 'missed')), max(published_at) into n, t from pb.social_variant where scheduled_at > now() - interval '7 days';
  v := v || jsonb_build_array(jsonb_build_object('key', 'social', 'name', 'Social', 'level', case when n > 0 then 'amber' else 'green' end,
    'detail', case when n > 0 then n || ' posts were missed this week' else 'No missed post this week' end, 'at', t, 'href', '/admin/social'));
  return v;
end $$;

-- ---- interviews for applicants
create table pb.interview (
  id uuid primary key default gen_random_uuid(), application_id uuid not null references pb.job_application (id) on delete cascade, starts_at timestamptz not null, minutes int not null default 30 check (minutes between 10 and 240),
  place text not null check (length(place) between 3 and 300), with_staff uuid references pb.staff (id), status text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  notes text check (length(notes) <= 4000), result text check (result in ('yes', 'maybe', 'no')), created_by uuid references pb.staff (id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index interview_application on pb.interview (application_id, starts_at desc);
create index interview_with on pb.interview (with_staff);
create index interview_by on pb.interview (created_by);
insert into app.audit_tables (table_name) values ('interview') on conflict do nothing;
create function app._interviews(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'application', i.application_id, 'name', a.name, 'title', j.title, 'starts_at', i.starts_at, 'minutes', i.minutes, 'place', i.place, 'with', (select name from pb.staff where id = i.with_staff),
      'status', i.status, 'notes', i.notes, 'result', i.result) order by i.status <> 'planned', i.starts_at), '[]')
    from pb.interview i join pb.job_application a on a.id = i.application_id join pb.job_posting j on j.id = a.posting_id $$;
-- a new time also moves the application to interview and gives back what the invitation email says
create function app._interview_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_at timestamptz; v_mins int := coalesce(nullif(p ->> 'minutes', '')::int, 30); a record; v_id uuid := nullif(p ->> 'id', '')::uuid; v_place text := btrim(coalesce(p ->> 'place', ''));
begin
  begin v_at := (nullif(p ->> 'at', '')::timestamp) at time zone 'America/Toronto'; exception when others then raise exception 'Choose a day and a time.' using errcode = '22023'; end;
  if v_at is null or v_at < now() then raise exception 'Choose a time that is still ahead.' using errcode = '22023'; end if;
  if v_mins not between 10 and 240 then raise exception 'An interview takes 10 to 240 minutes.' using errcode = '22023'; end if;
  if length(v_place) not between 3 and 300 then raise exception 'Say where: a video link or a place.' using errcode = '22023'; end if;
  if v_id is null then
    insert into pb.interview (application_id, starts_at, minutes, place, with_staff, created_by) values ((p ->> 'application')::uuid, v_at, v_mins, v_place, coalesce(nullif(p ->> 'with', '')::uuid, p_staff), p_staff) returning id into v_id;
  else
    update pb.interview set starts_at = v_at, minutes = v_mins, place = v_place, updated_at = now() where id = v_id and status = 'planned';
    if not found then raise exception 'That interview is not planned any more.' using errcode = '22023'; end if;
  end if;
  select x.id, x.name, x.email, j.title into a from pb.interview i join pb.job_application x on x.id = i.application_id join pb.job_posting j on j.id = x.posting_id where i.id = v_id;
  update pb.job_application set status = 'interview' where id = a.id and status in ('new', 'reviewing');
  perform app._todo_close('apply:' || a.id);
  return jsonb_build_object('id', v_id, 'to', a.email, 'name', a.name, 'title', a.title, 'at', v_at, 'minutes', v_mins, 'place', v_place);
end $$;
create function app._interview_result(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare i pb.interview; a record; v_res text := nullif(p ->> 'result', '');
begin
  select * into i from pb.interview where id = (p ->> 'id')::uuid for update;
  if i.id is null then raise exception 'That interview was not found.' using errcode = 'P0002'; end if;
  if coalesce((p ->> 'cancel')::boolean, false) then update pb.interview set status = 'cancelled', updated_at = now() where id = i.id and status = 'planned';
  else
    if v_res is null or v_res not in ('yes', 'maybe', 'no') then raise exception 'Choose a result: yes, maybe or no.' using errcode = '22023'; end if;
    update pb.interview set status = 'done', result = v_res, notes = nullif(btrim(coalesce(p ->> 'notes', '')), ''), updated_at = now() where id = i.id;
  end if;
  select x.name, x.email, j.title into a from pb.job_application x join pb.job_posting j on j.id = x.posting_id where x.id = i.application_id;
  return jsonb_build_object('ok', true, 'to', a.email, 'name', a.name, 'title', a.title, 'at', i.starts_at, 'cancelled', coalesce((p ->> 'cancel')::boolean, false));
end $$;

-- ---- townhalls: the date, the video link, the agenda and the notes, for the whole team
create table pb.townhall (
  id uuid primary key default gen_random_uuid(), title text not null check (length(title) between 3 and 120), starts_at timestamptz not null, link text check (link ~ '^https://[^\s]+$' and length(link) <= 400),
  agenda text check (length(agenda) <= 6000), notes text check (length(notes) <= 12000), status text not null default 'planned' check (status in ('planned', 'done', 'cancelled')),
  created_by uuid references pb.staff (id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index townhall_starts on pb.townhall (starts_at desc);
create index townhall_by on pb.townhall (created_by);
create function app._townhalls(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'starts_at', starts_at, 'link', link, 'agenda', agenda, 'notes', notes, 'status', status) order by status <> 'planned', case when status = 'planned' then starts_at end, starts_at desc), '[]') from pb.townhall $$;
create function app._townhall_save(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_at timestamptz; v_title text := btrim(coalesce(p ->> 'title', '')); v_link text := nullif(btrim(coalesce(p ->> 'link', '')), ''); v_old pb.townhall; v_st text := coalesce(nullif(p ->> 'status', ''), 'planned');
begin
  begin v_at := (nullif(p ->> 'at', '')::timestamp) at time zone 'America/Toronto'; exception when others then raise exception 'Choose a day and a time.' using errcode = '22023'; end;
  if v_at is null then raise exception 'Choose a day and a time.' using errcode = '22023'; end if;
  if length(v_title) not between 3 and 120 then raise exception 'Give the townhall a title.' using errcode = '22023'; end if;
  if v_link is not null and (v_link !~ '^https://[^\s]+$' or length(v_link) > 400) then raise exception 'Enter a full https address for the video link.' using errcode = '22023'; end if;
  if v_st not in ('planned', 'done', 'cancelled') then raise exception 'Choose planned, done or cancelled.' using errcode = '22023'; end if;
  if v_id is null then
    if v_at < now() then raise exception 'Choose a time that is still ahead.' using errcode = '22023'; end if;
    insert into pb.townhall (title, starts_at, link, agenda, created_by) values (v_title, v_at, v_link, nullif(left(btrim(coalesce(p ->> 'agenda', '')), 6000), ''), p_staff) returning id into v_id;
  else
    select * into v_old from pb.townhall where id = v_id for update;
    if v_old.id is null then raise exception 'That townhall was not found.' using errcode = 'P0002'; end if;
    update pb.townhall set title = v_title, starts_at = v_at, link = v_link, agenda = nullif(left(btrim(coalesce(p ->> 'agenda', '')), 6000), ''), notes = nullif(left(btrim(coalesce(p ->> 'notes', '')), 12000), ''), status = v_st, updated_at = now() where id = v_id;
  end if;
  if v_st = 'cancelled' and v_old.status = 'planned' then perform app._alert('townhall', 'normal', 'Townhall cancelled: ' || v_title, null, '/staff/townhall', 'townhall:' || v_id || ':off');
  elsif v_st = 'planned' and (v_old.id is null or v_old.starts_at <> v_at) then
    perform app._alert('townhall', 'normal', 'Townhall: ' || v_title, to_char(v_at at time zone 'America/Toronto', 'FMDay FMMonth FMDD, HH24:MI') || ', Toronto time', '/staff/townhall', 'townhall:' || v_id || ':' || extract(epoch from v_at)::bigint);
  end if;
  return jsonb_build_object('id', v_id);
end $$;

-- ---- documents to sign (the kit's e-signature tables and functions, sql/esign.sql.tmpl, for this brand's staff table and audit log)
create table app.agreement_version (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind ~ '^[a-z][a-z0-9_]{1,59}$'),
  version      integer not null check (version >= 1),
  title        text not null,
  body         text not null check (length(body) > 0),
  body_sha256  text not null check (body_sha256 ~ '^[0-9a-f]{64}$'),
  published_at timestamptz not null default now(),
  published_by uuid references pb.staff (id),
  unique (kind, version)
);
create index agreement_version_published_by on app.agreement_version (published_by);

create table app.document (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  kind         text not null,
  subject      text not null,
  party_id     uuid,
  storage_key  text not null unique,
  sha256       text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes        bigint not null check (bytes > 0),
  content_type text not null default 'application/pdf',
  filename     text
);
create index document_subject on app.document (subject, created_at desc);
create index document_party on app.document (party_id, created_at desc);
create index document_sha on app.document (sha256);

create table app.sign_request (
  id                   uuid primary key default gen_random_uuid(),
  created_at           timestamptz not null default now(),
  created_by           uuid references pb.staff (id),
  token_sha256         text not null unique check (token_sha256 ~ '^[0-9a-f]{64}$'),
  agreement_version_id uuid not null references app.agreement_version (id),
  subject              text not null,
  party_id             uuid,
  signer_name          text not null check (length(btrim(signer_name)) >= 2),
  signer_email         text,
  -- the values merged into the text for this person, and the hash of the exact content they are shown
  fields               jsonb not null default '{}'::jsonb,
  content_sha256       text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  status               text not null default 'open' check (status in ('open', 'signed', 'declined', 'expired', 'void')),
  expires_at           timestamptz not null,
  opened_at            timestamptz,
  closed_at            timestamptz,
  closed_reason        text,
  document_id          uuid references app.document (id)
);
create index sign_request_subject on app.sign_request (subject, created_at desc);
create index sign_request_version on app.sign_request (agreement_version_id);
create index sign_request_created_by on app.sign_request (created_by);
create index sign_request_document on app.sign_request (document_id);

create table app.signature (
  id              uuid primary key default gen_random_uuid(),
  sign_request_id uuid not null unique references app.sign_request (id),
  signed_at       timestamptz not null default now(),
  method          text not null check (method in ('typed', 'drawn')),
  signed_name     text not null check (length(btrim(signed_name)) >= 2),
  drawn_key       text,
  consent_text    text not null check (length(consent_text) >= 10),
  content_sha256  text not null check (content_sha256 ~ '^[0-9a-f]{64}$'),
  ip              text,
  user_agent      text,
  -- sha256 over the previous signature's evidence hash and this row's facts: a row changed or removed later breaks the chain
  previous_sha256 text,
  evidence_sha256 text not null check (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  check (method <> 'drawn' or drawn_key is not null)
);
create index signature_signed_at on app.signature (signed_at);
create function app.signature_no_change() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$ begin raise exception 'A signature cannot be changed.'; end $$;
revoke all on function app.signature_no_change() from public, anon, authenticated;
create trigger signature_no_update before update or delete on app.signature for each row execute function app.signature_no_change();
create trigger signature_no_truncate before truncate on app.signature for each statement execute function app.signature_no_change();
create function app.agreement_version_no_change() returns trigger language plpgsql set search_path = pg_catalog, public, pg_temp as $$ begin raise exception 'A published agreement cannot be changed. Publish a new version.'; end $$;
revoke all on function app.agreement_version_no_change() from public, anon, authenticated;
create trigger agreement_version_no_update before update or delete on app.agreement_version for each row execute function app.agreement_version_no_change();

create table app.pdf_job (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  kind        text not null,
  ref         text not null,
  payload     jsonb not null default '{}'::jsonb,
  status      text not null default 'queued' check (status in ('queued', 'working', 'done', 'failed')),
  attempts    integer not null default 0,
  run_after   timestamptz not null default now(),
  claimed_at  timestamptz,
  done_at     timestamptz,
  document_id uuid references app.document (id),
  error       text,
  unique (kind, ref)
);
create index pdf_job_due on app.pdf_job (run_after) where status in ('queued', 'working');
create index pdf_job_document on app.pdf_job (document_id);

-- sha256 as lower-case hex, without the pgcrypto extension.
create function app.sha256_hex(p text) returns text language sql immutable set search_path = pg_catalog, public, pg_temp as $$ select encode(sha256(convert_to(p, 'UTF8')), 'hex') $$;

-- Publish the next version of an agreement. p: kind, title, body. The same text as the current version publishes nothing.
create function app.agreement_publish(p_staff uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v app.agreement_version; v_sha text := app.sha256_hex(p ->> 'body'); v_next integer;
begin
  if not exists (select 1 from pb.staff where id = p_staff and status = 'active' and role in ('admin', 'super_admin')) then raise exception 'This is for administrators.' using errcode = '42501'; end if;
  if coalesce(btrim(p ->> 'body'), '') = '' or coalesce(btrim(p ->> 'title'), '') = '' then raise exception 'An agreement needs a title and a text.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('app.agreement:' || (p ->> 'kind'), 0));
  select * into v from app.agreement_version where kind = p ->> 'kind' order by version desc limit 1;
  if found and v.body_sha256 = v_sha and v.title = p ->> 'title' then return jsonb_build_object('id', v.id, 'version', v.version, 'unchanged', true); end if;
  v_next := coalesce(v.version, 0) + 1;
  insert into app.agreement_version (kind, version, title, body, body_sha256, published_by) values (p ->> 'kind', v_next, p ->> 'title', p ->> 'body', v_sha, p_staff) returning * into v;
  perform app._audit_write('agreement_publish', 'agreement', v.id::text, jsonb_build_object('kind', v.kind, 'version', v.version, 'sha256', v_sha));
  return jsonb_build_object('id', v.id, 'version', v.version, 'sha256', v_sha);
end $$;
create function app.agreement_current(p_kind text) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('id', id, 'kind', kind, 'version', version, 'title', title, 'body', body, 'sha256', body_sha256, 'published_at', published_at)
    from app.agreement_version where kind = p_kind order by version desc limit 1 $$;

-- Ask one person to sign. p: token_sha256, kind (the current version is used) or agreement_version_id, subject,
-- party_id, signer_name, signer_email, fields, content_sha256, expires_in (default 14 days). p_staff null: the site
-- itself asks (terms at checkout). An open request of the same subject, kind and signer is voided: one live link.
create function app.sign_request_create(p_staff uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_version uuid := (p ->> 'agreement_version_id')::uuid; v_id uuid; v_kind text;
begin
  if p_staff is not null and not exists (select 1 from pb.staff where id = p_staff and status = 'active' and role in ('admin', 'super_admin')) then raise exception 'You do not have access.' using errcode = '42501'; end if;
  if v_version is null then select id into v_version from app.agreement_version where kind = p ->> 'kind' order by version desc limit 1; end if;
  select kind into v_kind from app.agreement_version where id = v_version;
  if v_kind is null then raise exception 'There is no such agreement.' using errcode = 'P0002'; end if;
  update app.sign_request q set status = 'void', closed_at = now(), closed_reason = 'replaced'
    from app.agreement_version a
   where a.id = q.agreement_version_id and a.kind = v_kind and q.subject = p ->> 'subject' and q.status = 'open'
     and lower(q.signer_name) = lower(btrim(p ->> 'signer_name')) and q.signer_email is not distinct from nullif(lower(p ->> 'signer_email'), '');
  insert into app.sign_request (created_by, token_sha256, agreement_version_id, subject, party_id, signer_name, signer_email, fields, content_sha256, expires_at)
  values (p_staff, p ->> 'token_sha256', v_version, p ->> 'subject', (p ->> 'party_id')::uuid, btrim(p ->> 'signer_name'), nullif(lower(p ->> 'signer_email'), ''), coalesce(p -> 'fields', '{}'::jsonb),
          p ->> 'content_sha256', now() + coalesce(p ->> 'expires_in', '14 days')::interval)
  returning id into v_id;
  perform app._audit_write('sign_request', 'sign_request', v_id::text, jsonb_build_object('kind', v_kind));
  return v_id;
end $$;
-- What the sign page shows for a token (null: no such link). An open request past its time reads as expired.
create function app.sign_request_facts(p_token_sha256 text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare q app.sign_request; a app.agreement_version;
begin
  update app.sign_request set status = 'expired', closed_at = now() where token_sha256 = p_token_sha256 and status = 'open' and expires_at <= now();
  update app.sign_request set opened_at = now() where token_sha256 = p_token_sha256 and opened_at is null and status = 'open';
  select * into q from app.sign_request where token_sha256 = p_token_sha256;
  if not found then return null; end if;
  select * into a from app.agreement_version where id = q.agreement_version_id;
  return jsonb_build_object('id', q.id, 'status', q.status, 'subject', q.subject, 'party_id', q.party_id, 'signer_name', q.signer_name, 'signer_email', q.signer_email, 'fields', q.fields,
    'content_sha256', q.content_sha256, 'expires_at', q.expires_at, 'document_id', q.document_id,
    'agreement', jsonb_build_object('id', a.id, 'kind', a.kind, 'version', a.version, 'title', a.title, 'body', a.body, 'sha256', a.body_sha256));
end $$;
-- The signature. p: method (typed|drawn), signed_name, drawn_key, consent (true), consent_text, content_sha256 (of what
-- the page showed), ip, user_agent. Refused unless the request is open, the hash is the request's own, the person
-- consented, and the name typed is the signer's. Queues the signed copy. Returns {signature_id, evidence_sha256}.
create function app.sign_complete(p_token_sha256 text, p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare q app.sign_request; s app.signature; v_prev text; v_name text := btrim(coalesce(p ->> 'signed_name', '')); v_at timestamptz := clock_timestamp(); v_ev text;
  v_norm constant text := '[^a-z0-9]+';
begin
  select * into q from app.sign_request where token_sha256 = p_token_sha256 for update;
  if not found then raise exception 'This link is not valid.' using errcode = 'P0002'; end if;
  if q.status = 'signed' then
    select * into s from app.signature where sign_request_id = q.id;
    return jsonb_build_object('signature_id', s.id, 'evidence_sha256', s.evidence_sha256, 'repeat', true);
  end if;
  if q.status <> 'open' or q.expires_at <= now() then raise exception 'This link is not open any more. Ask us for a new one.' using errcode = '22023'; end if;
  if coalesce(p ->> 'method', '') not in ('typed', 'drawn') then raise exception 'Sign by typing your name or drawing your signature.' using errcode = '22023'; end if;
  if p ->> 'method' = 'drawn' and coalesce(p ->> 'drawn_key', '') = '' then raise exception 'Draw your signature to continue.' using errcode = '22023'; end if;
  if coalesce((p ->> 'consent')::boolean, false) is not true or length(coalesce(p ->> 'consent_text', '')) < 10 then raise exception 'Tick the box to agree to sign electronically.' using errcode = '22023'; end if;
  if p ->> 'content_sha256' is distinct from q.content_sha256 then raise exception 'This document has changed. Reload the page and read it again before you sign.' using errcode = '40001'; end if;
  if regexp_replace(lower(v_name), v_norm, '', 'g') = '' or regexp_replace(lower(v_name), v_norm, '', 'g') <> regexp_replace(lower(q.signer_name), v_norm, '', 'g') then
    raise exception 'Type your full name as it appears on the document: %.', q.signer_name using errcode = '22023';
  end if;
  -- the chain: one signature at a time, each carrying the hash of the one before
  perform pg_advisory_xact_lock(hashtextextended('app.signature', 0));
  select evidence_sha256 into v_prev from app.signature order by signed_at desc, id desc limit 1;
  v_ev := app.sha256_hex(concat_ws('|', coalesce(v_prev, ''), q.id, q.content_sha256, p ->> 'method', v_name, to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), coalesce(p ->> 'ip', ''), coalesce(p ->> 'user_agent', ''), p ->> 'consent_text'));
  insert into app.signature (sign_request_id, signed_at, method, signed_name, drawn_key, consent_text, content_sha256, ip, user_agent, previous_sha256, evidence_sha256)
  values (q.id, v_at, p ->> 'method', v_name, p ->> 'drawn_key', p ->> 'consent_text', q.content_sha256, left(p ->> 'ip', 64), left(p ->> 'user_agent', 400), v_prev, v_ev)
  returning * into s;
  update app.sign_request set status = 'signed', closed_at = v_at where id = q.id;
  insert into app.pdf_job (kind, ref, payload) values ('signed_copy', q.id::text, jsonb_build_object('sign_request_id', q.id)) on conflict (kind, ref) do nothing;
  perform app._audit_write('esign_signed', 'sign_request', q.id::text, jsonb_build_object('evidence_sha256', v_ev));
  return jsonb_build_object('signature_id', s.id, 'evidence_sha256', v_ev);
end $$;
-- The signer declines (p_staff null), or staff void the request. A signed request cannot be undone.
create function app.sign_request_close(p_staff uuid, p_id uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  if p_staff is not null and not exists (select 1 from pb.staff where id = p_staff and status = 'active' and role in ('admin', 'super_admin')) then raise exception 'You do not have access.' using errcode = '42501'; end if;
  update app.sign_request set status = case when p_staff is null then 'declined' else 'void' end, closed_at = now(), closed_reason = left(p_reason, 300) where id = p_id and status = 'open';
  if not found then raise exception 'This request is not open any more.' using errcode = '22023'; end if;
  perform app._audit_write('sign_request_close', 'sign_request', p_id::text, jsonb_build_object('by', case when p_staff is null then 'signer' else 'staff' end));
end $$;
-- Everything the signed copy and its certificate are made from (the PDF job reads it).
create function app.sign_certificate(p_request uuid) returns jsonb
language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('request_id', q.id, 'subject', q.subject, 'status', q.status, 'signer_name', q.signer_name, 'signer_email', q.signer_email, 'fields', q.fields,
      'content_sha256', q.content_sha256, 'opened_at', q.opened_at, 'created_at', q.created_at,
      'agreement', jsonb_build_object('kind', a.kind, 'version', a.version, 'title', a.title, 'body', a.body, 'sha256', a.body_sha256),
      'signature', case when s.id is null then null else jsonb_build_object('id', s.id, 'signed_at', s.signed_at, 'method', s.method, 'signed_name', s.signed_name, 'drawn_key', s.drawn_key,
        'consent_text', s.consent_text, 'ip', s.ip, 'user_agent', s.user_agent, 'previous_sha256', s.previous_sha256, 'evidence_sha256', s.evidence_sha256) end)
    from app.sign_request q join app.agreement_version a on a.id = q.agreement_version_id left join app.signature s on s.sign_request_id = q.id
   where q.id = p_request $$;
-- Walk the chain: the first signature whose evidence hash does not follow from the one before it (null: the chain holds).
create function app.signature_chain_check() returns uuid
language plpgsql stable security definer set search_path = pg_catalog, public, pg_temp as $$
declare s record; v_prev text := null;
begin
  for s in select g.*, q.content_sha256 as q_sha from app.signature g join app.sign_request q on q.id = g.sign_request_id order by g.signed_at, g.id loop
    if s.previous_sha256 is distinct from v_prev or s.evidence_sha256 <> app.sha256_hex(concat_ws('|', coalesce(v_prev, ''), s.sign_request_id, s.content_sha256, s.method, s.signed_name,
        to_char(s.signed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), coalesce(s.ip, ''), coalesce(s.user_agent, ''), s.consent_text)) then return s.id; end if;
    v_prev := s.evidence_sha256;
  end loop;
  return null;
end $$;

-- ---- documents
-- p: kind, subject, party_id, storage_key, sha256, bytes, content_type, filename, sign_request_id (the signed copy of
-- that request). The same storage key again returns the same document.
create function app.document_add(p jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid;
begin
  insert into app.document (kind, subject, party_id, storage_key, sha256, bytes, content_type, filename)
  values (p ->> 'kind', p ->> 'subject', (p ->> 'party_id')::uuid, p ->> 'storage_key', p ->> 'sha256', (p ->> 'bytes')::bigint, coalesce(p ->> 'content_type', 'application/pdf'), p ->> 'filename')
  on conflict (storage_key) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from app.document where storage_key = p ->> 'storage_key' and sha256 = p ->> 'sha256';
    if v_id is null then raise exception 'Another file is already stored under that key.' using errcode = '23505'; end if;
  end if;
  if (p ->> 'sign_request_id') is not null then update app.sign_request set document_id = v_id where id = (p ->> 'sign_request_id')::uuid and document_id is null; end if;
  return v_id;
end $$;
-- ---- PDF jobs
create function app.pdf_job_enqueue(p_kind text, p_ref text, p_payload jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_id uuid;
begin
  insert into app.pdf_job (kind, ref, payload) values (p_kind, p_ref, coalesce(p_payload, '{}'::jsonb)) on conflict (kind, ref) do nothing returning id into v_id;
  if v_id is null then select id into v_id from app.pdf_job where kind = p_kind and ref = p_ref; end if;
  return v_id;
end $$;
-- Claim due jobs. A job claimed more than 10 minutes ago (a run that died) is claimed again.
create function app.pdf_job_claim(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_out jsonb;
begin
  with due as (
    select id from app.pdf_job
     where (status = 'queued' and run_after <= now()) or (status = 'working' and claimed_at < now() - interval '10 minutes')
     order by run_after limit greatest(1, least(coalesce(p_limit, 5), 50)) for update skip locked
  ), c as (
    update app.pdf_job j set status = 'working', claimed_at = now(), attempts = j.attempts + 1 from due where j.id = due.id returning j.id, j.kind, j.ref, j.payload, j.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'ref', ref, 'payload', payload, 'attempts', attempts)), '[]'::jsonb) into v_out from c;
  return v_out;
end $$;
create function app.pdf_job_done(p_id uuid, p_document uuid default null) returns void
language sql security definer set search_path = pg_catalog, public, pg_temp as $$
  update app.pdf_job set status = 'done', done_at = now(), document_id = p_document, error = null where id = p_id and status = 'working' $$;
-- Retries after 1, 2, 5, 15 and 60 minutes; then failed (an alert for staff: the signature itself is safe).
create function app.pdf_job_failed(p_id uuid, p_error text) returns text
language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_status text;
begin
  update app.pdf_job set status = case when attempts >= 6 then 'failed' else 'queued' end, error = left(p_error, 300), claimed_at = null,
      run_after = now() + ((array[1, 2, 5, 15, 60, 60])[least(attempts, 6)] || ' minutes')::interval
    where id = p_id and status = 'working' returning status into v_status;
  return v_status;
end $$;

create function app._esign(p_staff uuid, p jsonb) returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select jsonb_build_object('chain_ok', app.signature_chain_check() is null,
    'agreements', (select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'version', a.version, 'title', a.title, 'body', a.body, 'published_at', a.published_at) order by a.title), '[]') from (select distinct on (kind) * from app.agreement_version order by kind, version desc) a),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'title', a.title, 'version', a.version, 'subject', q.subject, 'name', q.signer_name, 'email', q.signer_email, 'status', case when q.status = 'open' and q.expires_at <= now() then 'expired' else q.status end,
        'at', q.created_at, 'opened_at', q.opened_at, 'closed_at', q.closed_at, 'expires_at', q.expires_at, 'copy', q.document_id is not null) order by q.created_at desc), '[]')
      from (select * from app.sign_request order by created_at desc limit 300) q join app.agreement_version a on a.id = q.agreement_version_id));
$$;
create function app._esign_publish(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare v_kind text := nullif(btrim(coalesce(p ->> 'kind', '')), '');
begin
  if v_kind is null then v_kind := left(btrim(regexp_replace(lower(coalesce(p ->> 'title', '')), '[^a-z0-9]+', '_', 'g'), '_'), 50); end if;
  if v_kind !~ '^[a-z][a-z0-9_]{1,59}$' then raise exception 'Start the title with a letter.' using errcode = '22023'; end if;
  if length(coalesce(p ->> 'body', '')) > 60000 then raise exception 'The text is longer than 60,000 characters.' using errcode = '22023'; end if;
  return app.agreement_publish(p_staff, jsonb_build_object('kind', v_kind, 'title', btrim(coalesce(p ->> 'title', '')), 'body', p ->> 'body'));
end $$;
create function app._esign_void(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin perform app.sign_request_close(p_staff, (p ->> 'id')::uuid, 'withdrawn by the team'); return jsonb_build_object('ok', true); end $$;
create function app._esign_file(p_staff uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
declare d app.document;
begin
  select x.* into d from app.sign_request q join app.document x on x.id = q.document_id where q.id = (p ->> 'id')::uuid;
  if d.id is null then return null; end if;
  perform app._audit_write('esign_file_open', 'sign_request', p ->> 'id', '{}');
  return jsonb_build_object('key', d.storage_key, 'name', coalesce(d.filename, 'signed.pdf'), 'sha256', d.sha256);
end $$;

-- ---- words on the books and in the owner's steps (no card processor, one email provider)
update app.ledger_account set name = 'Money on its way to the bank', note = 'Money received that has not reached the bank account yet' where code = '1000';
delete from pb.owner_step where n = 9;   -- a second email provider: email goes through Amazon SES only

insert into app.door_entry (call, name, fn) values
  ('staff_read', 'work', '_work_list'), ('staff_read', 'inbox_all', '_inbox_all'), ('staff_read', 'menu_counts', '_menu_counts'), ('staff_read', 'desk_person', '_desk_person'),
  ('staff_read', 'saved_replies', '_saved_replies'), ('admin_do', 'saved_reply_save', '_saved_reply_save'),
  ('staff_read', 'views', '_views'), ('staff_do', 'view_save', '_view_save'),
  ('staff_read', 'holder_notes', '_holder_notes'), ('staff_do', 'holder_note', '_holder_note'),
  ('staff_do', 'bulk', '_bulk'), ('admin_do', 'list_export', '_list_export'),
  ('admin_do', 'settings_save', '_settings_save'), ('admin_read', 'health_strip', '_health_strip'),
  ('admin_read', 'interviews', '_interviews'), ('admin_do', 'interview_save', '_interview_save'), ('admin_do', 'interview_result', '_interview_result'),
  ('staff_read', 'townhalls', '_townhalls'), ('admin_do', 'townhall_save', '_townhall_save'),
  ('admin_read', 'esign', '_esign'), ('admin_do', 'esign_publish', '_esign_publish'), ('admin_do', 'esign_void', '_esign_void'), ('admin_do', 'esign_file', '_esign_file');

-- ---- a referral payout is marked paid with the transfer it went out in
alter table pb.referral_commission add column paid_ref text check (length(paid_ref) between 4 and 120);
select pg_temp.patch_fn('app._referral_commission_paid(uuid,jsonb)', $o$begin
  update pb.referral_commission set status = 'paid', paid_at = now(), paid_by = p_staff where$o$, $n$begin
  if length(btrim(coalesce(p ->> 'ref', ''))) not between 4 and 120 then raise exception 'Enter the reference of the transfer, for example its transaction hash.' using errcode = '22023'; end if;
  update pb.referral_commission set status = 'paid', paid_at = now(), paid_by = p_staff, paid_ref = btrim(p ->> 'ref') where$n$);
select pg_temp.patch_fn('app._referral_stats(uuid)', $o$'paid_at', paid_at)$o$, $n$'paid_at', paid_at, 'ref', paid_ref)$n$);

select app._lock_tables();
select app.attach_audit();
-- the server's list grows by the e-signature functions only (by name: app._grant_server() would open social_decide again, see 0059)
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = any (array['agreement_current', 'sign_request_create', 'sign_request_facts',
      'sign_complete', 'sign_request_close', 'sign_certificate', 'document_add', 'pdf_job_claim', 'pdf_job_done', 'pdf_job_failed']) loop
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
update app.schema_marker set version = 71, applied_at = now();
