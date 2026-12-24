import Link from 'next/link';
import { HolderGuide } from '@/features/guide-me/Help';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard, SkelTable } from '@/components/Skeleton';
import { whenUtc } from '@/lib/dates';
import { call } from '@/lib/db/repo';
import { getHolder, hGet, issuerState, type Holder } from '@/server/account';
import { acceptTermsAction, accountSignOutAction, supportAction } from '@/server/actions/account';
import { cardAct } from '@/server/actions/card';
import { CardFace, CardNav, Empty, Footer, Money, Progress, Section, TxRows, type CardJson, type TxJson } from '@/features/card/ui';
import { pts, usd } from '@/features/card/format';
import { DataCheckPopup } from '@almash/kit/data-checks/popup';
import { readIssues } from '@almash/kit/data-checks';

interface Home { balance_cents: number; pending_cents: number; points_available: number; points_pending: number; points_value_cents: number; points_min: number; tier: string; tier_name: string; tier_rate: number;
  spend_90d_cents: number; next_tier: string | null; next_tier_name: string | null; next_tier_cents: number | null; grace_until: string | null; cards: CardJson[]; recent: TxJson[]; open_cases: number;
  restricted: boolean; pause_until: string | null; pin_set: boolean; recovery_left: number; email: string | null; telegram: boolean; fee_bps: number }
interface Msg { at: string; direction: 'in' | 'out'; body: string }

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const st = await issuerState();
  if (!h.terms_ok) return (<>
    <p className="kicker">Before you continue</p><h1>Cardholder terms</h1>
    <p className="lead">Read the cardholder terms (version {st.terms_version}), then accept them to open your account. Your first virtual card is made right after.</p>
    <p><a href="/cardholder-terms" target="_blank" rel="noopener">Read the cardholder terms</a> · <a href="/rewards-terms" target="_blank" rel="noopener">Read the points terms</a></p>
    {h.view_as ? <p className="muted">This cardholder has not accepted the current terms yet, so their account pages are closed.</p> : <>
      <form action={acceptTermsAction}><button className="btn btn--primary" type="submit">I accept the terms</button></form>
      <form action={accountSignOutAction} style={{ marginTop: 16 }}><button className="btn btn--sm" type="submit">Sign out</button></form></>}
  </>);
  return (<>
    <p className="kicker">Your account</p><h1>Your money</h1>
    <CardNav here="/account" />
    <p className="muted">{h.email ?? (h.telegram_username ? `@${h.telegram_username}` : 'Your Telegram account')}{st.mode === 'fake' ? ' · test issuer: everything here is sample data, not a real card' : ''}</p>
    <Suspense fallback={null}><MyChecks h={h} /></Suspense>
    <Suspense fallback={<><SkelCard /><SkelTable rows={5} /></>}><Dashboard h={h} /></Suspense>
    <Suspense fallback={<SkelCard />}><Support h={h} /></Suspense>
    {!h.view_as && <Section title="Your data">
      {h.delete_due_at ? <p className="alert" role="status">This account will be deleted on {whenUtc(h.delete_due_at)}. <Link href="/account/delete">See what is in the way, or stop it</Link></p>
        : <p className="muted">See <Link href="/legal/privacy">what we hold about you</Link>, or <Link href="/account/delete">delete your account</Link>.</p>}
      <form action={accountSignOutAction} style={{ marginTop: 24 }}><button className="btn btn--sm" type="submit">Sign out</button></form></Section>}
    <Footer />
  </>);
}

async function Dashboard({ h }: { h: Holder }) {
  const d = await hGet<Home>(h, 'home');
  const toNext = d.next_tier_cents ? Math.max(d.next_tier_cents - d.spend_90d_cents, 0) : 0;
  return (<>
    {d.restricted && <p className="alert" role="status">Your account has an open case and your cards are paused. Your balance is safe. <Link href="/account/cases">See what happens next</Link></p>}
    {d.pause_until && !d.restricted && <p className="alert" role="status">Your cards are paused until {whenUtc(d.pause_until)}. <Link href="/account/cards">End the pause</Link></p>}
    {!d.pin_set && !h.view_as && <p className="alert" role="status">Set your 6-digit spending PIN. You need it to see card details and to unfreeze a card. <Link href="/account/security">Set it now</Link></p>}
    <div className="card" data-testid="balance">
      <p className="hint">Available</p><p><Money cents={d.balance_cents} big /></p>
      <p className="muted">Pending <Money cents={d.pending_cents} /> · Points {pts(d.points_available)} ({usd(d.points_value_cents)}) · {d.tier_name}</p>
      <p className="row"><Link className="btn btn--primary" href="/account/topup" data-guide="holder-topup">Top up</Link><Link className="btn" href="/account/cards">Cards</Link><Link className="btn" href="/account/rewards">Rewards</Link><HolderGuide /></p>
      <p className="hint">The only fee is {d.fee_bps / 100}% on each top-up, shown before you send. No PiggyBank fees on spending.</p>
    </div>
    {d.next_tier && <Progress value={d.spend_90d_cents} max={d.next_tier_cents ?? 1} text={`${usd(d.spend_90d_cents)} spent in 90 days. ${toNext > 0 ? `${usd(toNext)} more for ${d.next_tier_name}.` : `You qualify for ${d.next_tier_name}.`}`} />}
    {d.grace_until && <p className="alert" role="status">Your tier changes on {whenUtc(d.grace_until)} unless your 90-day spend gets back up. Your points stay yours. <Link href="/account/tier">Details</Link></p>}
    {h.view_as ? <div className="card"><h2>Card data is hidden</h2><p>Cards and payments are not shown in a read-only view.</p></div> : <><Section title="Your cards">
      {d.cards.length ? <div className="cards-row reveal-stagger">{d.cards.map((c) => <Link key={c.id} href={`/account/cards#${c.id}`} style={{ textDecoration: 'none' }}><CardFace c={c} /></Link>)}</div>
        : <Empty text="Your first card is being made. It shows up here in a few seconds." />}
      {!h.view_as && d.cards.some((c) => c.status === 'active') && <ActionForm action={cardAct} submit="Freeze all cards" className="inline" small><input type="hidden" name="_op" value="card_freeze" /><input type="hidden" name="_path" value="/account" /></ActionForm>}
    </Section>
    <Section title="Recent payments">
      {d.recent.length ? <><TxRows rows={d.recent} /><p><Link href="/account/transactions">All payments</Link></p></>
        : <Empty text="No payments yet. Your first tap will show up here in seconds." href="/account/topup" cta="Top up" />}
    </Section></>}
    {d.open_cases > 0 && <p className="ok-note"><Link href="/account/cases">{d.open_cases} open {d.open_cases === 1 ? 'case' : 'cases'}</Link>: a person replies within the time shown there.</p>}
  </>);
}

async function Support({ h }: { h: Holder }) {
  const msgs = await call<Msg[]>('ch_support', { p_sid: h.sid });
  return (<Section title="Message support">
    <div role="log" aria-label="Messages">{msgs.map((m) => <p key={m.at + m.direction} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}<small>{m.direction === 'in' ? 'You' : 'PiggyBank'} · {whenUtc(m.at)}</small></p>)}</div>
    {!h.view_as && <div className="card"><ActionForm action={supportAction} submit="Send to support"><div className="field"><label className="label" htmlFor="sup">Your message</label><textarea className="input" id="sup" name="body" required maxLength={4000} enterKeyHint="send" /></div></ActionForm></div>}
    <p className="hint">Support never messages you first and never asks for your PIN or card details.</p>
  </Section>);
}

// Details to check or fix (REQ-029): the account's own, then each business this person runs.
async function MyChecks({ h }: { h: Holder }) {
  const d = await hGet<{ mine: unknown; businesses: Array<{ id: string; name: string; issues: unknown }> }>(h, 'data_checks');
  return (<>
    <DataCheckPopup issues={readIssues(d.mine)} who="your account" />
    {d.businesses.map((b) => <DataCheckPopup key={b.id} issues={readIssues(b.issues)} who={b.name}><Link href="/account/business">Open your business page</Link></DataCheckPopup>)}
  </>);
}
