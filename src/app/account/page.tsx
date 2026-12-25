import Link from 'next/link';
import { HolderGuide } from '@/features/guide-me/Help';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard, SkelTable } from '@/components/Skeleton';
import { getHolder, hGet, issuerState, type Holder } from '@/server/account';
import { acceptTermsAction, accountSignOutAction } from '@/server/actions/account';
import { SignOutForm } from '@/features/uploads/SignOutForm';
import { cardAct } from '@/server/actions/card';
import { Countdown, Until, Watch } from '@/features/card/client';
import { Ask, CardFace, Empty, Footer, Money, Op, PinField, Progress, Section, TxRows, type CardJson, type TxJson } from '@/features/card/ui';
import { day, pts, usd } from '@/features/card/format';
import { DataCheckPopup } from '@almash/kit/data-checks/popup';
import { readIssues } from '@almash/kit/data-checks';

interface Home { balance_cents: number; pending_cents: number; points_available: number; points_pending: number; points_value_cents: number; points_min: number; tier: string; tier_name: string; tier_rate: number;
  spend_90d_cents: number; next_tier: string | null; next_tier_name: string | null; next_tier_cents: number | null; grace_until: string | null; cards: CardJson[]; recent: TxJson[]; open_cases: number;
  restricted: boolean; pause_until: string | null; pin_set: boolean; recovery_left: number; email: string | null; telegram: boolean; fee_bps: number; funded: boolean;
  threeds: Array<{ id: string; merchant: string; cents: number; expires_at: string }>; deposit: { amount: string; confirmations: number; needed: number; status: string } | null }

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
      <p className="hint" style={{ marginTop: 16 }}>Need to freeze a card first? <Link href="/account/cards">Your cards</Link> and <Link href="/account/cases">Help</Link> stay open.</p>
      <SignOutForm as="account" action={accountSignOutAction} style={{ marginTop: 16 }} /></>}
  </>);
  return (<>
    <h1>Your money</h1>
    <p className="muted">{h.email ?? (h.telegram_username ? `@${h.telegram_username}` : 'Your Telegram account')}{st.mode === 'fake' ? ' · test issuer: everything here is sample data, not a real card' : ''}</p>
    <Suspense fallback={null}><MyChecks h={h} /></Suspense>
    <Suspense fallback={<><SkelCard /><SkelTable rows={5} /></>}><Dashboard h={h} /></Suspense>
    <Footer />
  </>);
}

async function Dashboard({ h }: { h: Holder }) {
  const d = await hGet<Home>(h, 'home');
  const toNext = d.next_tier_cents ? Math.max(d.next_tier_cents - d.spend_90d_cents, 0) : 0, ro = h.view_as;
  const steps: Array<[boolean, string, string, string]> = [[d.pin_set, 'Set your 6-digit PIN', '/account/security', 'Set PIN'], [d.recovery_left > 0, 'Save your recovery codes', '/account/security', 'Get codes'],
    [!!d.email, 'Add an email address', '/account/settings', 'Add email'], [d.funded, 'Make your first top-up', '/account/topup', 'Top up']];
  const left = steps.filter(([ok]) => !ok);
  return (<>
    {!ro && d.threeds.map((x) => <Until key={x.id} until={x.expires_at}><section className="panel stage" aria-label="Payment to approve"><h2>Is this you?</h2>
      <p className="big-n">{usd(x.cents)}</p><p>at {x.merchant}. This check closes in <Countdown until={x.expires_at} />.</p>
      <div className="row"><ActionForm action={cardAct} submit="Yes, approve" className="inline"><Op op="threeds" path="/account" set={{ id: x.id, approve: true }} /></ActionForm>
        <ActionForm action={cardAct} submit="No, decline" className="inline" quiet><Op op="threeds" path="/account" set={{ id: x.id, approve: false }} /></ActionForm></div></section></Until>)}
    {d.restricted && <p className="alert" role="status">Your account has an open case and your cards are paused. Your balance is safe. <Link href="/account/cases">See what happens next</Link></p>}
    {d.pause_until && !d.restricted && <p className="alert is-info" role="status">Your cards are paused until {day(d.pause_until)}. <Link href="/account/cards">End the pause</Link></p>}
    <div className="balance" data-testid="balance">
      <p className="hint">Available</p><p><Money cents={d.balance_cents} big /></p>
      <p className="muted">{d.pending_cents > 0 && <>On hold <Money cents={d.pending_cents} /> · </>}{pts(d.points_available)} points ({usd(d.points_value_cents)}) · {d.tier_name}</p>
      <p className="row"><Link className="btn btn--primary" href="/account/topup" data-guide="holder-topup">Top up</Link></p>
      <p className="hint">The only fee is {d.fee_bps / 100}% on each top-up, shown before you send. No PiggyBank fees on spending.</p>
    </div>
    {d.deposit && <div className="panel" style={{ marginTop: 20 }}><Watch /><p><strong>{d.deposit.amount} is on its way.</strong> {d.deposit.status === 'held' ? 'It is on hold and safe. A person checks it.' : d.deposit.status === 'needs_ok' ? 'It needs your answer.' : `${d.deposit.confirmations} of ${d.deposit.needed} confirmations.`}</p>
      <p><Link href="/account/topup">Follow it</Link></p></div>}
    {!ro && left.length > 0 && <Section title={`First steps: ${steps.length - left.length} of ${steps.length} done`}><ul className="todo card" data-testid="first-steps">{steps.map(([ok, name, href, cta], i) => <li key={name} className={ok ? 'is-done' : undefined}>
      <span className="tick" aria-hidden="true">{ok ? '✓' : i + 1}</span><span>{name}{ok && <span className="sr"> (done)</span>}</span>{!ok && <Link className="btn btn--sm" href={href}>{cta}</Link>}</li>)}</ul></Section>}
    {ro ? <div className="card" style={{ marginTop: 24 }}><h2>Card data is hidden</h2><p>Cards and payments are not shown in a read-only view.</p></div> : <><Section title="Your cards">
      {d.cards.length ? <div className="cards-row reveal-stagger">{d.cards.map((c) => <Link key={c.id} href={`/account/cards#${c.id}`} style={{ textDecoration: 'none' }}><CardFace c={c} /></Link>)}</div>
        : <><Watch every={5} /><Empty text="Your first card is being made. It shows up here in a few seconds." /></>}
      {d.cards.some((c) => c.status === 'active') && <div style={{ marginTop: 16 }}><ActionForm action={cardAct} submit={d.cards.length > 1 ? 'Freeze all cards' : 'Freeze my card'} className="inline" quiet><Op op="card_freeze" path="/account" /></ActionForm></div>}
      {d.cards.length > 0 && !d.pause_until && !d.restricted && d.cards.every((c) => c.status === 'frozen' && c.frozen_by === 'user') && <div style={{ marginTop: 16 }}>{d.cards.length === 1
        ? <Ask label="Unfreeze"><ActionForm action={cardAct} submit="Unfreeze my card"><Op op="card_unfreeze" path="/account" set={{ card: d.cards[0]!.id }} /><PinField id="home-pin" /></ActionForm></Ask> : <Link className="btn" href="/account/cards">Unfreeze in Cards</Link>}</div>}
    </Section>
    <Section title="Latest payments">
      {d.recent.length ? <><TxRows rows={d.recent} /><p style={{ marginTop: 12 }}><Link href="/account/transactions">All payments</Link></p></>
        : <Empty text="No payments yet. Your first tap will show up here in seconds." />}
    </Section></>}
    {d.next_tier && <Section title={`Next: ${d.next_tier_name}`}><Progress value={d.spend_90d_cents} max={d.next_tier_cents ?? 1} text={`${usd(d.spend_90d_cents)} spent in 90 days. ${toNext > 0 ? `${usd(toNext)} more for ${d.next_tier_name}.` : `You qualify for ${d.next_tier_name}.`}`} />
      <p><Link href="/account/tier">What each tier gives you</Link></p></Section>}
    {d.grace_until && <p className="alert is-info" role="status" style={{ marginTop: 16 }}>Your tier changes on {day(d.grace_until)} unless your 90-day spend gets back up. Your points stay yours. <Link href="/account/tier">Details</Link></p>}
    <p className="row" style={{ marginTop: 28 }}><Link href="/account/cases">{d.open_cases > 0 ? `${d.open_cases} open ${d.open_cases === 1 ? 'case' : 'cases'}: see it in Help` : 'Need a person? Message support'}</Link></p>
    {!ro && <p className="row"><HolderGuide /></p>}
  </>);
}

// Details to check or fix (REQ-029): the account's own, then each business this person runs.
async function MyChecks({ h }: { h: Holder }) {
  const d = await hGet<{ mine: unknown; businesses: Array<{ id: string; name: string; issues: unknown }> }>(h, 'data_checks');
  return (<>
    <DataCheckPopup issues={readIssues(d.mine)} who="your account" />
    {d.businesses.map((b) => <DataCheckPopup key={b.id} issues={readIssues(b.issues)} who={b.name}><Link href="/account/business">Open your business page</Link></DataCheckPopup>)}
  </>);
}
