import { Row } from '../../ui/ui';
import { networkName } from '../../account';
import { when, type FieldDef } from '../../admin-form';
import { useAuth } from '../../auth';
import { Form, Page, Section, Status, rd } from './kit';

interface A { businesses: Array<{ id: string; slug: string; name: string; status: string; allowed_origins: string[]; members: string[]; offers: number }>;
  addresses: Array<{ token: string; network: string; address: string; updated_at: string }>;
  requests: Array<{ id: string; status: string; created_at: string; offer: string; business: string; pay_amount: string | null; token: string | null; network: string | null; who: string | null }>;
  payments: Array<{ id: number; at: string; token: string; network: string; txid: string; amount: string; confirmations: number; status: string }> }
const add: FieldDef[] = [{ key: 'slug', label: 'Slug (3 to 40 letters, digits or dashes)', required: true }, { key: 'name', label: 'Name', required: true }, { key: 'origins', label: 'Sites that may embed the widget', kind: 'url' }];
const addr: FieldDef[] = [{ key: 'token', label: 'Token, like USDT', required: true }, { key: 'network', label: 'Network, like trc20', required: true }, { key: 'address', label: 'Address (empty removes it)' }];
export function AdminConcierge() {
  const { staff } = useAuth();
  return <Page load={() => rd<A>('concierge')} empty={{ title: 'Nothing yet' }}
    create={{ title: 'Add a business', render: (close) => <Form fields={add} name="business_save" submit="Add" onDone={close} /> }}
    blocks={(a, reload) => [
      { id: 'intro', node: <Section title="Concierge" hint="Partner businesses, their admins and embed origins, the receiving addresses, requests and the payment ledger. Switch concierge on and choose fake or live payments in Settings, Concierge." /> },
      ...a.businesses.map((b) => ({ id: b.id, find: `${b.name} ${b.slug}`, node: (
        <Section title={b.name} hint={`Widget: /widget/${b.slug}. May be embedded on: ${b.allowed_origins.join(', ') || 'nowhere'}. ${b.offers} active offers. Admins: ${b.members.join(', ') || 'none yet'}`}>
          <Status s={b.status} />
          <Form fields={[{ key: 'email', label: 'Admin email', kind: 'email', required: true }]} name="business_member_add" set={{ business_id: b.id }} submit="Add admin" onDone={reload} />
          <Form fields={[{ key: 'origins', label: 'Allowed origins (space between)', init: b.allowed_origins.join(' ') }]} name="business_save" set={{ id: b.id }} submit="Save origins" reset={false} onDone={reload} />
        </Section>) })),
      { id: 'addr', node: <Section title="Receiving addresses" hint="Typed by the super admin only. This site never holds a key or a seed phrase.">
        {a.addresses.map((x) => <Row key={x.token + x.network} title={`${x.token} on ${networkName(x.network)}`} detail={x.address} />)}
        {staff?.role === 'super_admin' ? <Form fields={addr} tier="super" name="pay_address_set" submit="Save address" onDone={reload} /> : null}</Section> },
      ...a.requests.map((r) => ({ id: `r-${r.id}`, find: `${r.offer} ${r.business} ${r.who ?? ''}`, node: <Row title={`${r.offer}, ${r.business}`} detail={`${when(r.created_at)}, from ${r.who ?? ''}${r.pay_amount ? `, to pay ${Number(r.pay_amount).toFixed(6)} ${r.token} on ${r.network}` : ''}`} trailing={r.status} /> })),
      ...a.payments.map((p) => ({ id: `p-${p.id}`, find: `${p.txid} ${p.token}`, node: <Row title={`${p.amount} ${p.token} on ${networkName(p.network)}`} detail={`${when(p.at)}, ${p.txid}, ${p.confirmations} confirmations`} trailing={p.status} /> }))]} />;
}
