import Link from 'next/link';
import { Badge, Do, Table, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { settle } from '@/lib/settle';
import { label, pts, usd, declineWord } from './format';
import type { CardJson, TxJson } from './ui';

// The team's mirror of one cardholder's card side (staff see it; Admins also act). No card number exists here to show.
interface H { id: string; email: string | null; telegram: string | null; tier: string; tier_source: string; paid_until: string | null; grace_until: string | null; balance_cents: number; pending_cents: number;
  points_available: number; points_pending: number; points_hold: string | null; restricted_case: string | null; pause_until: string | null; spend_90d_cents: number; referral_code: string;
  cards: CardJson[]; txs: TxJson[]; cases: Array<{ id: string; number: string; type: string; status: string; reason: string }>; disputes: Array<{ id: string; status: string; merchant: string; amount_cents: number }>;
  deposits: Array<{ id: string; asset: string; amount: string; status: string; screening: string; net_cents: number | null; at: string; waiting: boolean }>; ledger: Array<{ at: string; kind: string; memo: string; cents: number }> }
const REASONS = ['unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other'];
export const cardHolder = (id: string) => settle(read<H | null>('staff', 'card_holder', { id }), null, 'card account');
export type CardHolder = H;

/** The first screen: tier, money and cards at a glance, with what needs attention. */
export function CardSummary({ h }: { h: H }) {
  const open = h.cases.filter((k) => ['open', 'waiting_on_you'].includes(k.status)), held = h.deposits.filter((d) => d.status === 'held');
  return (<>
    {h.restricted_case && <p className="alert">This account is restricted by a case. <Link href={`/staff/cases?id=${h.restricted_case}`}>Open the case</Link></p>}
    {h.points_hold && <p className="alert">Points are on review: {h.points_hold}</p>}
    {held.length > 0 && <p className="alert">{held.length === 1 ? 'A top-up is' : `${held.length} top-ups are`} held for a check. <Link href={`/staff/cardholders/${h.id}?tab=money`}>Open Money</Link></p>}
    <Tiles items={[{ k: 'Balance', v: usd(h.balance_cents), href: `/staff/cardholders/${h.id}?tab=money` }, { k: 'Pending', v: usd(h.pending_cents) }, { k: 'Spent in 90 days', v: usd(h.spend_90d_cents) }, { k: `Points (${pts(h.points_pending)} on the way)`, v: pts(h.points_available) },
      { k: `Tier, ${label(h.tier_source).toLowerCase()}${h.paid_until ? `, paid until ${when(h.paid_until)}` : ''}`, v: label(h.tier) }, { k: 'Cards in use', v: h.cards.filter((c) => ['active', 'frozen'].includes(c.status)).length, href: `/staff/cardholders/${h.id}?tab=cards` }, { k: 'Open cases', v: open.length, href: `/staff/cardholders/${h.id}?tab=cases`, warn: open.length > 0 }]} />
  </>);
}
export function CardMoney({ h, admin, path }: { h: H; admin: boolean; path: string }) {
  return (<>
    <h2>Top-ups</h2>
    <Table rows={h.deposits} rowKey={(d) => d.id} empty="No top-ups." cols={[{ label: 'When', cell: (d) => when(d.at) }, { label: 'Sent', cell: (d) => `${d.amount} ${d.asset}` }, { label: 'Status', cell: (d) => <Badge status={d.status} /> }, { label: 'Check', cell: (d) => label(d.screening) },
      { label: 'Added', cell: (d) => (d.status === 'held' && d.waiting ? 'Waiting for a second Admin' : admin && d.status === 'held' ? <Do tier="admin" name="card_deposit_release" path={path} set={{ id: d.id }} submit="Ask to release it" done="Waiting for a second Admin." confirm="A second Admin confirms the release. The money is added to the balance only then."><label className="label" htmlFor={`rate-${d.id}`}>Rate in USD (empty: the market rate stored with it)</label><input className="input" id={`rate-${d.id}`} name="rate" inputMode="decimal" placeholder="Market rate" /></Do> : d.net_cents ? usd(d.net_cents) : '') }]} />
    <h2>Recent payments</h2>
    <Table rows={h.txs.slice(0, 30)} rowKey={(t) => t.id} empty="No payments." cols={[{ label: 'When', cell: (t) => when(t.at) }, { label: 'Where', cell: (t) => `${t.merchant}${t.mcc ? ` (${t.mcc})` : ''}` }, { label: 'Amount', cell: (t) => usd(t.amount_cents) }, { label: 'Status', cell: (t) => (t.decline_code ? <>{<Badge status="declined" />} {declineWord(t.decline_code)}</> : <Badge status={t.status} />) }]} />
    <h2>Balance movements, 90 days</h2>
    <Table rows={h.ledger.slice(0, 100)} rowKey={(l) => l.at + l.memo + l.cents} empty="No movements." cols={[{ label: 'When', cell: (l) => when(l.at) }, { label: 'What', cell: (l) => l.memo }, { label: 'Amount', cell: (l) => usd(l.cents) }]} />
  </>);
}
export function CardCards({ h }: { h: H }) {
  return <Table rows={h.cards} rowKey={(c) => c.id} empty="No cards yet." cols={[{ label: 'Card', cell: (c) => c.label }, { label: 'Kind', cell: (c) => label(c.kind) }, { label: 'Status', cell: (c) => <><Badge status={c.status} />{c.frozen_by ? ` by ${label(c.frozen_by).toLowerCase()}` : ''}</> }, { label: 'Spent today', cell: (c) => usd(c.spent_today) }]} />;
}
export function CardCases({ h }: { h: H }) {
  return (<>
    <h2>Cases</h2>
    <Table rows={h.cases} rowKey={(k) => k.id} empty="No cases." cols={[{ label: 'Case', cell: (k) => <Link href={`/staff/cases?id=${k.id}`}>{k.number}</Link> }, { label: 'Type', cell: (k) => label(k.type) }, { label: 'Status', cell: (k) => <Badge status={k.status} /> }, { label: 'Reason', cell: (k) => label(k.reason) }]} />
    <h2>Disputes</h2>
    <Table rows={h.disputes} rowKey={(d) => d.id} empty="No disputes." cols={[{ label: 'Dispute', cell: (d) => <Link href={`/staff/disputes?id=${d.id}`}>{usd(d.amount_cents)} at {d.merchant}</Link> }, { label: 'Status', cell: (d) => <Badge status={d.status} /> }]} />
  </>);
}
/** Freeze (every team member), points hold and balance correction (Admins). The page puts them under Account actions. */
export function CardActions({ h, admin, path }: { h: H; admin: boolean; path: string }) {
  return (<>
    {!h.restricted_case ? <section className="panel"><h2>Freeze this account</h2><p className="hint">A safety action: every card freezes now and the person sees a case card with the reason category and the reply deadline.</p>
      <Do name="card_freeze_holder" path={path} set={{ holder: h.id }} submit="Freeze and open a case" done="Frozen. The case is open." confirm="Every card of this person stops working at once. The case lifts it again.">
        <label className="label" htmlFor="fr-reason">Reason category</label><select className="input" id="fr-reason" name="reason" required defaultValue=""><option value="" disabled>Choose the reason</option>{REASONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>
        <label className="label" htmlFor="fr-needs">What we need from them (they see this)</label><input className="input" id="fr-needs" name="needs" maxLength={500} placeholder="Nothing yet. We will tell you here." /></Do></section>
      : <section className="panel"><h2>Frozen</h2><p>The account is restricted. Decide <Link href={`/staff/cases?id=${h.restricted_case}`}>the case</Link> to lift it.</p></section>}
    {admin && <section className="panel"><h2>Points review</h2><p className="hint">{h.points_hold ? `On hold now: ${h.points_hold}` : 'Points work as usual.'}</p><Do tier="admin" name="card_points_hold" path={path} set={{ holder: h.id }} submit={h.points_hold ? 'Save (empty releases)' : 'Hold points'} done="Saved." inline={false}>
      <label className="label" htmlFor="ph">Reason they see (empty to release)</label><input className="input" id="ph" name="reason" defaultValue={h.points_hold ?? ''} maxLength={300} /></Do></section>}
    {admin && <section className="panel"><h2>Correct the balance</h2><p className="hint">Above the limit in Settings, added up over 24 hours, a second Admin approves it. Always with a reason; always in the audit log. Balance now: {usd(h.balance_cents)}.</p>
      <Do tier="admin" name="card_adjust" path={path} set={{ holder: h.id }} submit="Correct the balance" done="Done. The balance has changed." inline={false}>
        <label className="label" htmlFor="adj-usd">Amount in USD (negative takes money off)</label><input className="input" id="adj-usd" name="usd" inputMode="decimal" required pattern="-?[0-9]+(\.[0-9]{1,2})?" />
        <label className="label" htmlFor="adj-memo">Why</label><input className="input" id="adj-memo" name="memo" required minLength={5} maxLength={150} /></Do></section>}
  </>);
}
