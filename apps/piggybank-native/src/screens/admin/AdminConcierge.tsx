import { Note, P, Row } from '../../ui/ui';
import { View } from 'react-native';
import { space } from '../../ui/theme';
import { networkName } from '../../account';
import { label, money, when, type FieldDef } from '../../admin-form';
import { useAuth } from '../../auth';
import { TakePayment, type Waits } from './BookParts';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface A { businesses: Array<{ id: string; slug: string; name: string; status: string; allowed_origins: string[]; /** absent while an older website answers */ admins?: Array<{ id: string; name: string }>; offers: number }>;
  addresses: Array<{ token: string; network: string; address: string; updated_at: string }>;
  requests: Array<{ id: string; status: string; created_at: string; offer: string; business: string; pay_amount: string | null; token: string | null; network: string | null; who: string | null; paid_from?: string | null; amount?: number | null; due_cents?: number | null; pay_waiting?: Waits | null; refund_waiting?: boolean }>;
  payments: Array<{ id: number; at: string; token: string; network: string; txid: string; amount: string; confirmations: number; status: string }> }
const add: FieldDef[] = [{ key: 'slug', label: 'Short name in the link (3 to 40 small letters, digits and -)', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'origins', label: 'Sites that may embed the widget', kind: 'url' }];
const addr: FieldDef[] = [{ key: 'token', label: 'Token, like USDT', required: true }, { key: 'network', label: 'Network, like trc20', required: true }, { key: 'address', label: 'Address (empty removes it)' }];
const route = (token: string | null, network: string | null) => `${(token ?? '').toUpperCase()} on ${networkName(network ?? '')}`;
/** How a paid request was paid: with crypto, or from the card (then an Admin can give it back). */
const byCard = (r: A['requests'][number]) => r.status === 'paid' && ['balance', 'points', 'mixed'].includes(r.paid_from ?? '');
export function AdminConcierge() {
  const { staff } = useAuth();
  return <Page load={() => rd<A>('concierge')} empty={{ title: 'Nothing yet' }}
    create={{ title: 'Add a business', render: (close) => <Form fields={add} name="business_save" submit="Add" onDone={close} /> }}
    blocks={(a, reload) => [
      { id: 'intro', node: <Section title="Concierge" hint="Partner businesses, receiving addresses, requests and the payment ledger. Each business has its admins and embed origins here. Switch concierge on and choose fake or live payments in Settings, Concierge." /> },
      ...a.businesses.map((b) => ({ id: b.id, find: `${b.name} ${b.slug}`, node: (
        <Section title={b.name} hint={`Widget: /widget/${b.slug}. May be embedded on: ${b.allowed_origins.join(', ') || 'nowhere'}. ${b.offers === 1 ? '1 active offer' : `${b.offers} active offers`}.`}>
          <Status s={b.status} />
          {b.status === 'paused' ? <Note kind="warn">Paused: its widget and offers are hidden and its admins see nothing until you open it again.</Note> : null}
          {b.admins?.length ? b.admins.map((m) => <View key={m.id} style={{ gap: space.xs }}><Row title={m.name} detail="Admin of this business" />
            <Act title={`Remove ${m.name}`} name="business_member_add" p={{ business_id: b.id, member: m.id, remove: true }} done="Removed. They can no longer open this business." confirm={`${m.name} cannot open ${b.name} any more. Their own account stays.`} onDone={reload} /></View>) : <P>No admins yet.</P>}
          <Form fields={[{ key: 'email', label: 'Admin email', kind: 'email', required: true }]} name="business_member_add" set={{ business_id: b.id }} submit="Add admin" onDone={reload} />
          <Form fields={[{ key: 'origins', label: 'Allowed origins (space between)', init: b.allowed_origins.join(' ') }]} name="business_save" set={{ id: b.id }} submit="Save origins" reset={false} onDone={reload} />
          {b.status === 'active' ? <Act title="Pause this business" name="business_save" p={{ id: b.id, status: 'paused' }} done="Paused. Its offers and widget are off." confirm={`The widget and the offers of ${b.name} disappear at once and its admins lose access. Open requests stay on record.`} onDone={reload} />
            : <Act title="Open it again" name="business_save" p={{ id: b.id, status: 'active' }} done="Active again." onDone={reload} />}
        </Section>) })),
      { id: 'addr', node: <Section title="Receiving addresses" hint="Typed by the super admin only. This site never holds a key or a seed phrase.">
        {a.addresses.map((x) => <Row key={x.token + x.network} title={route(x.token, x.network)} detail={x.address} />)}
        {staff?.role === 'super_admin' ? <Form fields={addr} tier="super" name="pay_address_set" submit="Save address" onDone={reload} /> : null}</Section> },
      { id: 'req-h', node: <Section title="Requests" hint={a.requests.length ? undefined : 'No requests yet.'} /> },
      ...a.requests.map((r) => { const card = byCard(r); return { id: `r-${r.id}`, find: `${r.offer} ${r.business} ${r.who ?? ''}`, node: <View style={{ gap: space.xs }}>
        <Row title={`${r.offer}, ${r.business}`} detail={`${when(r.created_at)}, from ${r.who ?? 'a cardholder'}${r.pay_amount ? `, to pay ${Number(r.pay_amount).toFixed(6)} ${route(r.token, r.network)}` : ''}${r.status === 'paid' ? `. Paid from: ${card ? `card ${r.paid_from}` : r.paid_from === 'hand' ? 'recorded by hand' : 'crypto'}` : r.paid_from === 'hand' && r.due_cents && r.token ? `. ${money(r.due_cents, r.token)} is still due` : ''}`} trailing={label(r.status)} />
        {!card ? null : r.refund_waiting ? <P quiet>Refund waits for a second Admin.</P> : <Act title="Refund" name="card_concierge_refund" p={{ id: r.id }} confirm={`The price of ${r.offer} goes back to the card of the person.`} onDone={reload} />}
        {r.due_cents && r.token && !r.refund_waiting ? <TakePayment target={`order:${r.id}`} due={r.due_cents} currency={r.token} waits={r.pay_waiting} reload={reload} /> : null}</View> }; }),
      { id: 'pay-h', node: <Section title="Payment ledger" hint={a.payments.length ? undefined : 'No payments yet.'} /> },
      ...a.payments.map((p) => ({ id: `p-${p.id}`, find: `${p.txid} ${p.token}`, node: <Row title={`${p.amount} ${route(p.token, p.network)}`} detail={`${when(p.at)}, ${p.txid}, ${p.confirmations} confirmations`} trailing={label(p.status)} /> }))]} />;
}
