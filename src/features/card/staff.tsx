import Link from 'next/link';
import { Do, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { label, pts, usd } from './format';
import type { CardJson, TxJson } from './ui';

// The team's mirror of one cardholder's card side (staff see it; Admins also act). No card number exists here to show.
interface H { id: string; email: string | null; telegram: string | null; tier: string; tier_source: string; paid_until: string | null; grace_until: string | null; balance_cents: number; pending_cents: number;
  points_available: number; points_pending: number; points_hold: string | null; restricted_case: string | null; pause_until: string | null; spend_90d_cents: number; referral_code: string;
  cards: CardJson[]; txs: TxJson[]; cases: Array<{ id: string; number: string; type: string; status: string; reason: string }>; disputes: Array<{ id: string; status: string; merchant: string; amount_cents: number }>;
  deposits: Array<{ id: string; asset: string; amount: string; status: string; screening: string; net_cents: number | null; at: string; waiting: boolean }>; ledger: Array<{ at: string; kind: string; memo: string; cents: number }> }
const REASONS = ['unusual_activity', 'funds_source', 'issuer_request', 'legal_order', 'chargeback_abuse', 'other'];
export async function CardMirror({ id, admin, path }: { id: string; admin: boolean; path: string }) {
  const h = await read<H>('staff', 'card_holder', { id }).catch(() => null);
  if (!h) return <p className="muted">No card account yet.</p>;
  return (<section className="panel" aria-label="Card account">
    <h2>Card account</h2>
    <p>{label(h.tier)} ({h.tier_source}{h.paid_until ? `, paid until ${when(h.paid_until)}` : ''}) · balance {usd(h.balance_cents)} · pending {usd(h.pending_cents)} · points {pts(h.points_available)} (+{pts(h.points_pending)} pending) · 90-day spend {usd(h.spend_90d_cents)}</p>
    {h.restricted_case && <p className="alert">Restricted by a case. <Link href={`/staff/cases?id=${h.restricted_case}`}>Open the case</Link></p>}
    {h.points_hold && <p className="alert">Points on review: {h.points_hold}</p>}
    <Table rows={h.cards} rowKey={(c) => c.id} empty="No cards." cols={[{ label: 'Card', cell: (c) => c.label }, { label: 'Kind', cell: (c) => c.kind }, { label: 'Status', cell: (c) => `${c.status}${c.frozen_by ? ` (${c.frozen_by})` : ''}` }, { label: 'Today', cell: (c) => usd(c.spent_today) }]} />
    <h3>Recent payments</h3>
    <Table rows={h.txs.slice(0, 15)} rowKey={(t) => t.id} empty="No payments." cols={[{ label: 'When', cell: (t) => when(t.at) }, { label: 'Where', cell: (t) => `${t.merchant} (${t.mcc ?? '?'})` }, { label: 'Amount', cell: (t) => usd(t.amount_cents) }, { label: 'Status', cell: (t) => t.decline_code ? `declined: ${t.decline_code}` : t.status }]} />
    <h3>Top-ups</h3>
    <Table rows={h.deposits} rowKey={(d) => d.id} empty="No top-ups." cols={[{ label: 'When', cell: (d) => when(d.at) }, { label: 'Sent', cell: (d) => `${d.amount} ${d.asset}` }, { label: 'Status', cell: (d) => `${d.status} · ${d.screening}` },
      { label: '', cell: (d) => (d.status === 'held' && d.waiting ? 'Waiting for a second Admin' : admin && d.status === 'held' ? <Do tier="admin" name="card_deposit_release" path={path} set={{ id: d.id }} submit="Release (second Admin)"><input className="input" name="rate" inputMode="decimal" size={10} aria-label="Rate in USD (empty: the market rate stored with it)" placeholder="Market rate" /></Do> : d.net_cents ? usd(d.net_cents) : '') }]} />
    <h3>Cases and disputes</h3>
    <ul>{h.cases.map((k) => <li key={k.id}><Link href={`/staff/cases?id=${k.id}`}>{k.number}</Link> {k.type} · {k.status} · {k.reason}</li>)}{h.disputes.map((x) => <li key={x.id}>Dispute {usd(x.amount_cents)} at {x.merchant}: {x.status}</li>)}</ul>
    {!h.restricted_case && <><h3>Freeze this account</h3><p className="hint">A safety action: every card freezes now and the person sees a case card with the reason category and the reply deadline.</p>
      <Do name="card_freeze_holder" path={path} set={{ holder: h.id }} submit="Freeze and open a case" done="Frozen. The case is open." inline={false}>
        <label className="label" htmlFor="fr-reason">Reason category</label><select className="input" id="fr-reason" name="reason" required>{REASONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>
        <label className="label" htmlFor="fr-needs">What we need from them (they see this)</label><input className="input" id="fr-needs" name="needs" maxLength={500} placeholder="Nothing yet. We will tell you here." /></Do></>}
    {admin && <><h3>Points review</h3><Do tier="admin" name="card_points_hold" path={path} set={{ holder: h.id }} submit={h.points_hold ? 'Save (empty releases)' : 'Hold points'} done="Saved." inline={false}>
      <label className="label" htmlFor="ph">Reason they see (empty to release)</label><input className="input" id="ph" name="reason" defaultValue={h.points_hold ?? ''} maxLength={300} /></Do>
      <h3>Balance correction</h3><p className="hint">Above the limit in Settings, added up over 24 hours, a second Admin approves it. Always with a reason; always in the audit log.</p>
      <Do tier="admin" name="card_adjust" path={path} set={{ holder: h.id }} submit="Correct the balance" inline={false}>
        <label className="label" htmlFor="adj-usd">Amount in USD (negative takes money off)</label><input className="input" id="adj-usd" name="usd" inputMode="decimal" required pattern="-?[0-9]+(\.[0-9]{1,2})?" />
        <label className="label" htmlFor="adj-memo">Why</label><input className="input" id="adj-memo" name="memo" required minLength={5} maxLength={150} /></Do></>}
    <h3>Ledger (90 days)</h3>
    <Table rows={h.ledger.slice(0, 40)} rowKey={(l) => l.at + l.memo + l.cents} empty="No movements." cols={[{ label: 'When', cell: (l) => when(l.at) }, { label: 'What', cell: (l) => l.memo }, { label: 'Amount', cell: (l) => usd(l.cents) }]} />
  </section>);
}
