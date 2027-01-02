import Link from 'next/link';
import { TakePayment } from '@/features/books/TakePayment';
import type { Waits } from '@/features/books/words';
import { routeName } from '@/features/card/format';
import { money } from '@/features/growth/fields';
import { Badge, Do, Head, Rows, Table, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';

interface A { businesses: Array<{ id: string; slug: string; name: string; status: string; allowed_origins: string[]; members: string[]; admins: Array<{ id: string; name: string }>; offers: number }>;
  addresses: Array<{ token: string; network: string; address: string; updated_at: string }>;
  requests: Array<{ id: string; status: string; created_at: string; offer: string; business: string; pay_amount: string | null; token: string | null; network: string | null; who: string | null; paid_from: string | null; amount: number | null; due_cents: number | null; pay_waiting: Waits | null; refund_waiting: boolean }>;
  payments: Array<{ id: number; at: string; token: string; network: string; txid: string; amount: string; confirmations: number; status: string }> }
const P = '/admin/concierge';
export default async function Page() {
  const [a, me] = await Promise.all([read<A>('admin', 'concierge'), getSession()]);
  return (<>
    <Head title="Concierge" purpose="Partner businesses, receiving addresses, requests and the payment ledger." more="Each business has its admins and embed origins here. Switch concierge on and choose fake or live payments in Settings, Concierge." topics={['concierge']} />
    <section className="panel"><h2>Add a business</h2><Do tier="admin" name="business_save" path={P} submit="Add"><label className="fl"><span>Short name in the link (small letters, digits and -)</span><input className="input" name="slug" required pattern="[a-z0-9\-]{3,40}" /></label><label className="fl"><span>Name</span><input className="input" name="name" required /></label>
      <label className="fl"><span>Sites that may embed the widget</span><input className="input" name="origins" placeholder="https://their-site.example" /></label></Do></section>
    {a.businesses.map((b) => <section className="panel" key={b.id}><h2>{b.name} <Badge status={b.status} /></h2><p className="hint">Widget: /widget/{b.slug} · may be embedded on: {b.allowed_origins.join(', ') || 'nowhere'} · {b.offers === 1 ? '1 active offer' : `${b.offers} active offers`}</p>
      {b.status === 'paused' && <p className="alert is-info">Paused: its widget and offers are hidden and its admins see nothing until you open it again.</p>}
      {b.admins.length ? <ul className="acc-list" aria-label={`Admins of ${b.name}`}>{b.admins.map((m) => <li key={m.id} className="acc-row"><span>{m.name}</span><Do tier="admin" name="business_member_add" path={P} set={{ business_id: b.id, member: m.id, remove: true }} submit="Remove admin" done="Removed. They can no longer open this business." confirm={`${m.name} cannot open ${b.name} any more. Their own account stays.`} /></li>)}</ul> : <p>No admins yet.</p>}
      <Do tier="admin" name="business_member_add" path={P} set={{ business_id: b.id }} submit="Add admin"><label className="fl"><span>Admin email</span><input className="input" name="email" type="email" required /></label></Do>
      <Do tier="admin" name="business_save" path={P} set={{ id: b.id }} submit="Save origins"><label className="fl"><span>Allowed origins</span><input className="input" name="origins" defaultValue={b.allowed_origins.join(' ')} /></label></Do>
      <div className="acts">{b.status === 'active' ? <Do tier="admin" name="business_save" path={P} set={{ id: b.id, status: 'paused' }} submit="Pause this business" done="Paused. Its offers and widget are off." confirm={`The widget and the ${b.offers} offers of ${b.name} disappear at once and its admins lose access. Open requests stay on record.`} />
        : <Do tier="admin" name="business_save" path={P} set={{ id: b.id, status: 'active' }} submit="Open it again" done="Active again." />}</div></section>)}
    <section className="panel"><h2>Receiving addresses</h2><p className="hint">Typed by the super admin only. This site never holds a key or a seed phrase.</p>
      <Rows id="pay-addresses">{a.addresses.map((x) => <li key={x.token + x.network} className="mono">{routeName(x.token, x.network)}: {x.address}</li>)}</Rows>
      {me?.role === 'super_admin' && <Do tier="super" name="pay_address_set" path={P} submit="Save address"><label className="fl"><span>Token</span><input className="input" name="token" placeholder="USDT" required /></label><label className="fl"><span>Network</span><input className="input" name="network" placeholder="trc20" required /></label><label className="fl"><span>Address (empty removes it)</span><input className="input" name="address" placeholder="address" /></label></Do>}</section>
    <h2>Requests</h2>
    <Table rows={a.requests} rowKey={(r) => r.id} empty="No requests yet." cols={[{ label: 'When', cell: (r) => when(r.created_at) }, { label: 'Offer', cell: (r) => r.offer }, { label: 'Business', cell: (r) => r.business }, { label: 'From', cell: (r) => r.who ?? 'A cardholder' },
      { label: 'Status', cell: (r) => <Badge status={r.status} /> }, { label: 'To pay', cell: (r) => (r.pay_amount ? `${Number(r.pay_amount).toFixed(6)} ${routeName(r.token ?? '', r.network ?? '')}` : '') },
      { label: 'Paid from', cell: (r) => (r.due_cents !== null && r.token ? <div className="stack">{r.paid_from === 'hand' && <span>{money(r.due_cents, r.token)} is still due</span>}<TakePayment target={`order:${r.id}`} due={r.due_cents} currency={r.token} path={P} waits={r.pay_waiting} /></div> : r.status !== 'paid' ? '' : r.paid_from === 'hand' ? <Link href="/admin/books?view=payments">Recorded by hand</Link> : !['balance', 'points', 'mixed'].includes(r.paid_from ?? '') ? 'Crypto' : r.refund_waiting ? `Card ${r.paid_from}. Refund waits for a second Admin` : <span className="row">Card {r.paid_from}<Do tier="admin" name="card_concierge_refund" path={P} set={{ id: r.id }} submit="Refund" confirm={`The price of ${r.offer} goes back to the card of the person.`} /></span>) }]} />
    <h2>Payment ledger</h2>
    <Table rows={a.payments} rowKey={(p) => String(p.id)} empty="No payments yet." cols={[{ label: 'When', cell: (p) => when(p.at) }, { label: 'Amount', cell: (p) => `${p.amount} ${p.token}` }, { label: 'Network', cell: (p) => p.network },
      { label: 'Transaction', cell: (p) => <span className="mono">{p.txid}</span> }, { label: 'Confirmations', cell: (p) => p.confirmations }, { label: 'Status', cell: (p) => <Badge status={p.status === 'recorded' ? 'recorded' : p.status === 'confirmed' ? 'ok' : p.status === 'mismatch' ? 'failed' : 'new'} /> }]} />
  </>);
}
