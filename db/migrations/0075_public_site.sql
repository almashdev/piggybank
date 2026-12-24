-- 0075: the public site reads its figures from the live tables, and has dated guide articles (REQ-004, REQ-070, REQ-073, REQ-082).
-- 1. app.site_public(): one read for every number a public page shows (fee, tiers, points, limits, Vault numbers, coins and networks,
--    decline reasons, promises). No page types a price. 2. The places where the card is not offered are a setting the owner can change.
-- 3. pb.site_guide: written articles with a date that moves only when the content does (the kit's content_touch trigger), read by the
--    guides pages, the sitemap and the Search Console sync (content_dates), so a stale article is found.
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120); end if;
  execute replace(d, p_old, p_new);
end $$;

insert into pb.setting (key, value, label, grp, kind, is_public) values
  ('card_restricted_places', '"cuba,iran,north-korea,syria,ukraine-crimea,ukraine-sevastopol-city,ukraine-donetsk,ukraine-luhansk"',
   'Places where the card is not offered (page names from /in, comma separated). Their pages say so and stay out of search engines.', 'card', 'longtext', true)
on conflict (key) do nothing;

-- the kit's trigger (sql/freshness.sql.tmpl): the date moves only when a named content column changed
create or replace function app.content_touch() returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $$
declare d text := tg_argv[0]; c text; changed boolean := false; j jsonb := to_jsonb(new);
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  for i in 1 .. coalesce(array_length(tg_argv, 1), 0) - 1 loop
    c := tg_argv[i];
    if j -> c is distinct from to_jsonb(old) -> c then changed := true; exit; end if;
  end loop;
  return jsonb_populate_record(new, jsonb_build_object(d, case when changed then to_jsonb(now()) else to_jsonb(old) -> d end));
end $$;
revoke all on function app.content_touch() from public, anon, authenticated;

create table pb.site_guide (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  title text not null check (length(title) between 20 and 60),
  description text not null check (length(description) between 70 and 200),
  sort int not null default 100,
  body_md text not null check (length(body_md) between 400 and 40000),
  published boolean not null default true,
  published_at timestamptz not null default now(),
  content_updated_at timestamptz not null default now()
);
comment on table pb.site_guide is 'Written articles of the public site. A figure in the text is a token in braces, filled from app.site_public() when the page is shown.';
create trigger site_guide_content_touch before insert or update on pb.site_guide
  for each row execute function app.content_touch('content_updated_at', 'title', 'description', 'body_md');
alter table pb.site_guide enable row level security;
insert into app.audit_tables values ('site_guide');

insert into pb.site_guide (slug, title, description, sort, body_md) values
  ('how-the-card-fee-works', 'How the PiggyBank top-up fee works', 'One fee, taken once, when you add money. How the {fee} top-up fee is worked out, what it does not cover, and two examples you can check yourself.', 1, $md$PiggyBank charges one fee: {fee} when you top up. It is shown on the quote before you send anything, and it is not hidden in the exchange rate.

## The two ways to ask for a quote

The bot asks which number you care about.

- **I want an exact amount on the card.** The quote works backwards, so the fee is already inside the amount you send. For $1,000.00 on the card you send crypto worth {send_1000}. The fee is {fee_1000}.
- **I am sending an exact amount.** The fee comes off what you send. Crypto worth $1,000.00 puts {net_1000} on the card. The fee is {fee_of_1000}.

You can try both with your own numbers in the [top-up calculator](/fees#calculator).

## What costs nothing

Paying in a shop or online, a declined payment, a refund and a dispute have no PiggyBank fee. Payments in another currency: {fx}

## What the network charges

Your wallet pays a network fee to move the crypto. The network sets it, your wallet shows it before you confirm, and PiggyBank never receives it. It does not depend on the amount on most networks, so one larger top-up usually costs less in network fees than several small ones.

## When the rate can change

The rate on your quote is held for {lock_min} minutes. If your transfer arrives later, it is credited at the live rate. If that rate moved more than {rate_move} against you, we ask first and you choose to accept it or have the crypto sent back.

> Good to know: the quote always comes before the address. If a message shows you an address without a quote, it is not from us.

Every price is on the [fees page](/fees), next to what each tier costs.$md$),
  ('which-network-to-use', 'Which network to use for a card top-up', 'The coins and networks that top up the PiggyBank card, with the smallest top-up and the usual time for each, and how to pick one for your wallet.', 2, $md$A coin can travel on more than one network. USDT on TRON and USDT on Ethereum have the same name and the same value, but they move on different roads. The network you pick must be the same in your wallet and in the bot.

## The routes open today

{networks_table}

The smallest top-up can be reached in parts: a smaller transfer waits until the total gets there.

## How to pick

1. Open your wallet or exchange and look at the networks it offers when you send that coin.
2. Find the ones that are also in the table above.
3. Compare the fee your wallet shows for each, and the usual time in the table.
4. Choose that network in the bot, confirm the quote and copy the address it shows.

If you have a choice, a stable coin such as USDT or USDC keeps its dollar value while the transfer confirms.

## Before you send

- The coin and the network in your wallet match the quote.
- The first and last characters of the address match.
- You are inside the {lock_min} minutes the rate is held.
- If the route is new to you, send a small top-up first.

Your address belongs to you and to that one coin and network. The bot shows it again on every quote.

See the page for each [coin and network](/spend), or read what happens after a transfer on the [wrong network](/guides/sent-on-the-wrong-network).$md$),
  ('sent-on-the-wrong-network', 'Crypto sent on the wrong network: what to do', 'What happens when a top-up leaves your wallet on a network the address does not use, what to send us, and how to check a transfer before it goes.', 3, $md$A crypto transfer cannot be reversed once the network has confirmed it. If it went out on a network your top-up address does not use, it does not arrive on your card by itself.

## Do this first

1. Stop. Do not send a second transfer to test the first.
2. Open the transfer in your wallet and copy its transaction ID, a long line of letters and numbers.
3. Write down the coin, the network your wallet used and the amount.
4. Send all of it to a person in the bot, with /support.

## What we can do

We look at where the transfer went and tell you what we find. Whether anything can be done depends on the network and on who holds that address there, so we do not promise that a transfer sent on another network comes back.

> Watch out: nobody from PiggyBank asks for your wallet's recovery words. Anyone who offers to get your crypto back in exchange for them wants to empty your wallet.

## If the network was right

A transfer on the right network shows in the bot when the network sees it, and again when it is confirmed. How many confirmations each route needs is in the [network guide](/guides/which-network-to-use). If it is below the smallest top-up for that coin, it waits until the total reaches it.

## How to avoid it next time

- Choose the network in the bot first, then set the same one in your wallet.
- Read the line above the address. It names the only coin and network that address takes.
- Copy the address each time and compare its first and last characters.
- Send a small amount first when the route is new.$md$),
  ('why-a-card-payment-is-declined', 'Why a card payment is declined, and the fix', 'Each reason a PiggyBank card payment can be declined, in plain words, with the step that fixes it. A decline never costs anything.', 4, $md$When a payment is declined, the bot tells you the reason and the next step within seconds. A declined payment has no fee.

## Every reason and its fix

{declines_table}

## Holds: petrol, hotels and car hire

Some places ask for more than the price before they serve you. A petrol pump, a hotel desk or a car hire company places a hold, and later charges the real amount. While the hold is there, that money cannot be spent. If the hold is larger than your balance, the payment is declined even though the price itself would fit.

Pay inside at a petrol station, or keep extra on the card before you check in.

## Online payments that need a yes

An online shop can ask for one more check. The bot shows the shop and the amount with **Approve** and **Decline**. You have a few minutes to answer. If you did not start that payment, tap **Decline**.

## Still declined?

Tap **Support** on the decline message. A person sees the payment you mean, so you do not have to describe it. The [status page](/status) shows whether card payments are working for everyone.$md$),
  ('refunds-and-disputes', 'Card refunds and disputes, step by step', 'How a refund reaches your PiggyBank card, when to dispute a payment instead, how long you have, and what happens to the points you earned.', 5, $md$A refund comes from the shop. A dispute goes through the card network when the shop will not put it right. Both are free.

## When a shop refunds you

The shop sends the money back to the card you paid with, and it lands in your balance. The bot tells you when it does. How long it takes is up to the shop and its bank.

If you earned points on that purchase, the same share of them is taken back. Half the price refunded means half the points.

## When a payment is only pending

A pending payment is a request from the shop that has not been collected. One that is never collected drops off by itself, and it cannot be disputed while it waits.

## How to open a dispute

1. Ask the shop first, and keep its answer.
2. Open the payment in the bot or in your account and choose **Dispute**.
3. Pick the reason: not me, not received, not as described, charged twice, wrong amount, or a cancelled subscription that still charged.
4. Add what you have: a receipt, a message, a tracking page.

You have {dispute_days} days from the day the payment settled. The exact last day is shown on the payment.

## What happens next

You see each step: received, sent, the shop's answer, the decision. The money comes back only if the dispute is won. There is no credit while it is open.

If you choose "not me", the card is frozen at once and you can get a new one.

> Tip: a subscription you no longer want is best cancelled with the company first. You can also block that shop on your card.$md$),
  ('lost-or-stolen-card', 'Lost or stolen card: what to do first', 'Freeze the card, decide whether it is gone, get a new virtual card at once and check the last payments. The order to do it in, step by step.', 6, $md$Freeze first, think after. Freezing takes one tap, needs no PIN and stops new payments at once. Your balance is not on the card, so it stays yours.

## In the first minute

1. Send /lost in the bot, or open **Cards** in your account.
2. Tap **Freeze**.

## Found it?

Unfreeze it with your PIN and carry on. Nothing else changes.

## It is gone?

1. Choose **It's gone** and say whether it was lost or stolen.
2. That card is ended for good. It cannot be switched on again.
3. A new virtual card is ready at once, with new numbers and the same balance.
4. Look at the last payments the bot lists. Dispute any you do not know.
5. Order a new physical card if you want one. A replacement costs {physical_usd}.

Then give the new numbers to any subscription you want to keep.

## You lost your phone or your Telegram account

Your recovery codes sign you in on this website. You were given them once, when you made them. After a sign-in with a recovery code, money actions wait {recovery_hours} hours, so nobody can empty the account with a stolen code. Then link your new Telegram account.

> Good to know: going away is a different case. Pause your cards for up to {pause_days} days and they wake up by themselves.$md$),
  ('card-tiers-explained', 'Piglet, Truffle and Vault: the tiers explained', 'What changes between the three PiggyBank tiers, how you reach each one by spending or by paying, and what happens when you spend less.', 7, $md$There are three tiers. The top-up fee is {fee} on all of them. What changes is the points you earn, your limits, how many virtual cards you can have and how fast a person replies.

## Side by side

{tiers_table}

## How you move up

You can spend your way up or pay your way up. The spending is counted over the last 90 days, on settled card payments. When you reach the amount, the tier is yours without asking.

## What a point is worth

One point is worth {point_value} on your card. Points can be used {unlock_days} days after the purchase settles, once you have {min_redeem} or more. Top-ups, cash and refunds earn none.

A point never costs you anything, but it does not pay for a top-up either: the [rewards calculator](/tiers#calculator) shows the points beside the top-up fee, so you see both.

## If you spend less

Your tier does not drop overnight. We tell you {grace_days} days before it would go down, with the amount that keeps it.

## The numbered card

Vault comes with a metal card, and there are {vault_total} of them, each with its own number. The numbers still free are on the [Vault page](/vault).$md$),
  ('using-the-concierge', 'How the concierge works, from request to receipt', 'Ask for a flight, a hotel or a subscription in the chat and get a price from a person. What to send, how you pay and what happens if it falls through.', 8, $md$The concierge is a person who books things for you at a lower price than the public one. You ask in the chat, you get one price, and nothing is charged until you say yes.

## What you can ask for

Flights, hotels, homes to stay in, food delivery, rides, car hire, black cars and subscriptions.

## How a request goes

1. Tell us what you want, with the dates, the place and your budget. A link to what you found helps.
2. You get one price, with the public price beside it. The aim is {concierge_pct} less.
3. Accept it, or leave it. A price has a time next to it, because the booking behind it can change.
4. Pay from your card balance, with points, or with both.
5. The confirmation comes to the same chat.

For example: a hotel stay with a public price of {example_retail} would be {example_price}.

## Points go further here

Points are worth {concierge_multiplier} times as much on a concierge order as they are on your card.

## If it falls through

When a paid order cannot be fulfilled, the amount and any points you used go back to your balance. You can cancel a request any time before you pay, at no cost.

> Good to know: large orders ask for your PIN. That is there to protect you, and nobody from our team ever asks you to type your PIN in the chat.

Read more on the [concierge page](/concierge), or see the [cancellation rules](/legal/cancellation).$md$)
on conflict (slug) do nothing;

create function app.site_guides() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('slug', g.slug, 'title', g.title, 'description', g.description, 'body_md', g.body_md,
    'published_at', g.published_at, 'updated_at', g.content_updated_at) order by g.sort, g.slug), '[]') from pb.site_guide g where g.published;
$$;
revoke all on function app.site_guides() from public, anon, authenticated;

create function app.site_public() returns jsonb language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  with t as (select distinct on (key) * from pb.card_tier where effective_from <= now() order by key, version desc)
  select jsonb_build_object(
    'fee_bps', app._setting_num('card_fund_fee_bps', 400), 'fx', app._setting_text('card_fx_copy', 'No FX fees.'),
    'lock_min', app._setting_num('card_quote_lock_min', 15), 'rate_move_bps', app._setting_num('card_rate_move_bps', 200),
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('key', t.key, 'name', t.name, 'design', t.design, 'rate', t.points_per_usd, 'cap_pts', t.monthly_cap_pts,
        'referral_bps', t.referral_bps, 'tx_cents', t.limit_tx_cents, 'day_cents', t.limit_day_cents, 'month_cents', t.limit_month_cents,
        'spend_90d_cents', t.qualify_spend_90d_cents, 'price_cents', t.paid_price_cents, 'term_days', t.paid_term_days, 'one_time', t.paid_one_time,
        'virtual_max', t.virtual_max, 'disposable', t.disposable, 'support_hours', t.support_hours, 'perks', t.perks,
        'concierge_pct', substring(t.perks from '([0-9]{1,2})% off')::int) order by t.rank), '[]') from t),
    'point_cents', app._setting_num('card_point_value_cents', 0.5), 'min_redeem', app._setting_num('card_points_min_redeem', 2000),
    'unlock_days', app._setting_num('card_points_unlock_days', 7), 'expiry_months', app._setting_num('card_points_expiry_months', 12),
    'grace_days', app._setting_num('card_downgrade_grace_days', 30), 'concierge_multiplier', app._setting_num('card_concierge_multiplier', 1.25),
    'concierge_on', app._setting_on('concierge_on'), 'offers', app.concierge_offers() -> 'offers',
    'physical_usd', app._setting_num('card_physical_usd', 15), 'physical_first_usd', app._setting_num('card_physical_first_usd', 0),
    'physical_countries', app._setting_text('card_physical_countries', ''),
    'vault', jsonb_build_object('total', (select count(*) from pb.vault_unit), 'left', (select count(*) from pb.vault_unit where status = 'available'),
        'free', (select coalesce(jsonb_agg(number order by number), '[]') from pb.vault_unit where status = 'available')),
    'dispute_days', app._setting_num('card_dispute_days', 120), 'pause_days', app._setting_num('card_pause_max_days', 90), 'recovery_hours', app._setting_num('card_recovery_hold_hours', 48),
    'case_reply_hours', app._setting_num('card_case_reply_hours', 24), 'case_decision_days', app._setting_num('card_case_decision_bdays', 5),
    'wind_down_days', app._setting_num('card_wind_down_days', 60), 'wind_down_months', app._setting_num('card_wind_down_months', 12), 'custody', app._setting_text('card_custody_text', ''),
    'referral', jsonb_build_object('active_usd', app._setting_num('card_referral_active_usd', 100), 'pay_days', app._setting_num('card_referral_pay_days', 7), 'due_days', app._setting_num('card_referral_due_days', 14)),
    'assets', (select coalesce(jsonb_agg(jsonb_build_object('symbol', a.symbol, 'network', a.network, 'label', a.network_label, 'min', trim_scale(a.min_deposit)::text, 'confirmations', a.confirmations, 'eta', a.eta) order by a.sort), '[]')
        from pb.funding_asset a where a.enabled),
    'declines', (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'reason', d.reason, 'fix', d.fix) order by d.reason), '[]') from pb.decline_reason d),
    'restricted', (select coalesce(jsonb_agg(distinct x), '[]') from (select lower(btrim(y)) x from unnest(string_to_array(app._setting_text('card_restricted_places', ''), ',')) y) q where x ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    'security_contact', app._setting_text('card_security_contact', ''),
    'status', (select coalesce(max(case status when 'major_outage' then 3 when 'partial_outage' then 2 when 'degraded' then 1 else 0 end), 0) from pb.status_component),
    -- the day a published figure last changed: the honest date of the pages that show them
    'figures_at', greatest((select max(t.effective_from) from t), (select max(updated_at) from pb.setting where key in ('card_fund_fee_bps', 'card_fx_copy', 'card_point_value_cents', 'card_physical_usd', 'card_dispute_days'))));
$$;
revoke all on function app.site_public() from public, anon, authenticated;

-- the Search Console sync learns the articles' dates (the queue's 'stale' reason, 0061)
select pg_temp.patch_fn('app.gsc_sync_begin(jsonb)'::regprocedure, $o$'rewrite_on', true,$o$,
  $n$'rewrite_on', true, 'content_dates', (select coalesce(jsonb_object_agg('/guides/' || g.slug, to_char(g.content_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')), '{}') from pb.site_guide g where g.published),$n$);

-- this advice named a list the fees page does not have
update pb.decline_reason set fix = 'Pay there in another way, or ask in the bot which kinds of shop are supported.' where code = 'mcc_blocked_program';
-- granted by name: app._grant_server() would hand back functions 0059 took away on purpose
grant execute on function app.site_public(), app.site_guides() to service_role;
select app._lock_tables();
select app.attach_audit();
update app.schema_marker set version = 75, applied_at = now();
