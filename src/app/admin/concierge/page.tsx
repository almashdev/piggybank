import { routeName } from '@/features/card/format';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { getSession, read } from '@/lib/server/session';

interface A { businesses: Array<{ id: string; slug: string; name: string; status: string; allowed_origins: string[]; members: string[]; admins: Array<{ id: string; name: string }>; offers: number }>;
  addresses: Array<{ token: string; network: string; address: string; updated_at: string }>;
  requests: Array<{ id: string; status: string; created_at: string; offer: string; business: string; pay_amount: string | null; token: string | null; network: string | null; who: string | null; paid_from: string | null; refund_waiting: boolean }>;
  payments: Array<{ id: number; at: string; token: string; network: string; txid: string; amount: string; confirmations: number; status: string }> }
const P = '/admin/concierge';
export default async function Page() {
  const [a, me] = await Promise.all([read<A>('admin', 'concierge'), getSession()]);
  return (<>
    <Head title="Concierge" purpose="Partner businesses, their admins and embed origins, the receiving addresses, requests and the payment ledger. Switch concierge on and choose fake or live payments in Settings, Concierge." topics={['concierge']} />
    <section className="panel"><h2>Add a business</h2><Do tier="admin" name="business_save" path={P} submit="Add"><input className="input" name="slug" aria-label="Slug" placeholder="slug" required pattern="[a-z0-9\-]{3,40}" /><input className="input" name="name" aria-label="Name" placeholder="Name" required />
      <input className="input" name="origins" aria-label="Sites that may embed the widget" placeholder="https://their-site.example" /></Do></section>
    {a.businesses.map((b) => <section className="panel" key={b.id}><h2>{b.name} <Badge s={b.status} /></h2><p className="hint">Widget: /widget/{b.slug} · may be embedded on: {b.allowed_origins.join(', ') || 'nowhere'} · {b.offers === 1 ? '1 active offer' : `${b.offers} active offers`}</p>
      {b.status === 'paused' && <p className="alert">Paused: its widget and offers are hidden and its admins see nothing until you open it again.</p>}
      {b.admins.length ? <ul className="acc-list" aria-label={`Admins of ${b.name}`}>{b.admins.map((m) => <li key={m.id} className="acc-row"><span>{m.name}</span><Do tier="admin" name="business_member_add" path={P} set={{ business_id: b.id, member: m.id, remove: true }} submit="Remove admin" done="Removed. They can no longer open this business." confirm={`${m.name} cannot open ${b.name} any more. Their own account stays.`} /></li>)}</ul> : <p>No admins yet.</p>}
      <Do tier="admin" name="business_member_add" path={P} set={{ business_id: b.id }} submit="Add admin"><input className="input" name="email" type="email" aria-label="Admin email" placeholder="admin email" required /></Do>
      <Do tier="admin" name="business_save" path={P} set={{ id: b.id }} submit="Save origins"><input className="input" name="origins" aria-label="Allowed origins" defaultValue={b.allowed_origins.join(' ')} /></Do>
      <div className="acts">{b.status === 'active' ? <Do tier="admin" name="business_save" path={P} set={{ id: b.id, status: 'paused' }} submit="Pause this business" done="Paused. Its offers and widget are off." confirm={`The widget and the ${b.offers} offers of ${b.name} disappear at once and its admins lose access. Open requests stay on record.`} />
        : <Do tier="admin" name="business_save" path={P} set={{ id: b.id, status: 'active' }} submit="Open it again" done="Active again." />}</div></section>)}
    <section className="panel"><h2>Receiving addresses</h2><p className="hint">Typed by the super admin only. This site never holds a key or a seed phrase.</p>
      <ul>{a.addresses.map((x) => <li key={x.token + x.network} className="mono">{routeName(x.token, x.network)}: {x.address}</li>)}</ul>
      {me?.role === 'super_admin' && <Do tier="super" name="pay_address_set" path={P} submit="Save address"><input className="input" name="token" aria-label="Token" placeholder="USDT" required /><input className="input" name="network" aria-label="Network" placeholder="trc20" required /><input className="input" name="address" aria-label="Address (empty removes it)" placeholder="address" /></Do>}</section>
    <h2>Requests</h2>
    <Table rows={a.requests} rowKey={(r) => r.id} empty="No requests yet." cols={[{ label: 'When', cell: (r) => when(r.created_at) }, { label: 'Offer', cell: (r) => r.offer }, { label: 'Business', cell: (r) => r.business }, { label: 'From', cell: (r) => r.who ?? 'A cardholder' },
      { label: 'Status', cell: (r) => <Badge s={r.status} /> }, { label: 'To pay', cell: (r) => (r.pay_amount ? `${Number(r.pay_amount).toFixed(6)} ${routeName(r.token ?? '', r.network ?? '')}` : '') },
      { label: 'Paid from', cell: (r) => (r.status !== 'paid' ? '' : !['balance', 'points', 'mixed'].includes(r.paid_from ?? '') ? 'Crypto' : r.refund_waiting ? `Card ${r.paid_from}. Refund waits for a second Admin` : <span className="row">Card {r.paid_from}<Do tier="admin" name="card_concierge_refund" path={P} set={{ id: r.id }} submit="Refund" /></span>) }]} />
    <h2>Payment ledger</h2>
    <Table rows={a.payments} rowKey={(p) => String(p.id)} empty="No payments yet." cols={[{ label: 'When', cell: (p) => when(p.at) }, { label: 'Amount', cell: (p) => `${p.amount} ${p.token}` }, { label: 'Network', cell: (p) => p.network },
      { label: 'Transaction', cell: (p) => <span className="mono">{p.txid}</span> }, { label: 'Confirmations', cell: (p) => p.confirmations }, { label: 'Status', cell: (p) => <Badge s={p.status === 'confirmed' ? 'ok' : p.status === 'mismatch' ? 'failed' : 'new'} /> }]} />
  </>);
}
