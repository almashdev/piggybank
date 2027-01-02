import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { niceDate } from '../../dates';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { money, partOf, today, when, type FieldDef } from '../../admin-form';
import { TakePayment, type Waits } from './BookParts';
import { Act, Fold, Form, Once, Page, Section, Status, Tiles, rd } from './kit';

// Licensing (the site's /admin/licensing): each licensee's brand, plan, API keys and domain, the monthly invoices, and buyers to look at.
// A new key is made on the server and shown once; only its hash is stored.
interface Biz { id: string; name: string; status: string; brand_name: string | null; logo_url: string | null; brand_color: string | null; sending_domain: string | null; sending_verified: boolean; from_local: string | null; white_label: boolean; licence_fee: number | null; licence_token: string | null; licence_network: string | null; billing_email: string | null;
  keys: Array<{ id: string; prefix: string; label: string; created_at: string; last_used_at: string | null; revoked_at: string | null }> }
interface Inv { id: string; number: string; business: string; period: string; amount: number; part_cents?: number; pay_waiting?: Waits | null; by_hand?: boolean; pay_amount: string; token: string; network: string; status: string; due_at: string | null; paid_at: string | null }
interface Risk { id: string; email: string | null; mismatched: number; expired: number; cancelled: number; hidden_reviews: number; score: number }
interface D { d: { businesses: Biz[]; invoices: Inv[]; routes: string[] }; risk: Risk[] }

const fee = (b: Biz) => (b.licence_fee ? `${b.licence_fee} ${b.licence_token ?? ''} a month on ${b.licence_network ?? 'no network'}` : 'none set');
const sender = (b: Biz) => (b.sending_domain && b.sending_verified && b.white_label ? `${b.from_local ?? 'hello'}@${b.sending_domain}` : 'our own address');
function planFields(b: Biz, routes: string[]): FieldDef[] {
  const now = b.licence_token ? `${b.licence_token}/${b.licence_network}` : '';
  return [{ key: 'brand_name', label: 'Name people see', init: b.brand_name ?? '' }, { key: 'logo_url', label: 'Logo address (https)', kind: 'url', init: b.logo_url ?? '' }, { key: 'brand_color', label: 'Colour, such as #0055aa', init: b.brand_color ?? '' },
    { key: 'sending_domain', label: 'Email domain', kind: 'url', init: b.sending_domain ?? '' }, { key: 'from_local', label: 'Before the @', kind: 'url', init: b.from_local ?? 'hello' }, { key: 'billing_email', label: 'Invoices go to', kind: 'email', init: b.billing_email ?? '' },
    { key: 'licence_fee', label: 'Monthly fee (empty: none)', kind: 'digits', init: b.licence_fee === null ? '' : String(b.licence_fee) },
    // the coin in use stays a choice when its receiving address was taken away
    { key: 'licence_route', label: 'Paid in', kind: 'select', options: [['', 'None'], ...[...new Set([...(now ? [now] : []), ...routes])].map((r): [string, string] => [r, r.replace('/', ' on ')])], init: now },
    { key: 'white_label', label: 'White-label plan (their own name on the widget and emails)', kind: 'check', as: 'b', init: String(b.white_label) }];
}
function Licensee({ b, routes, owner, made, onMade, reload }: { b: Biz; routes: string[]; owner: boolean; made: string | null; onMade: (key: string) => void; reload: () => Promise<void> }) {
  const live = b.keys.filter((k) => !k.revoked_at).length;
  return (
    <Section title={b.name} hint={`Plan: ${b.white_label ? 'white label' : 'standard'}. Fee: ${fee(b)}. Shown as ${b.brand_name ?? b.name}. Emails from ${sender(b)}. Active keys: ${live}`}>
      <Status s={b.status} />
      {b.brand_color ? <Row title={`Colour ${b.brand_color}`} lead={<View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: b.brand_color }} />} /> : null}
      {b.sending_domain ? <>
        <Row title={b.sending_domain} state={b.sending_verified ? 'Domain verified' : 'Domain not verified'} tone={b.sending_verified ? 'ok' : 'warn'} />
        {owner ? <Act title={b.sending_verified ? 'Take the verified mark off' : 'Mark as verified'} tier="super" name="licensee_domain_verify" p={{ id: b.id, verified: !b.sending_verified }} onDone={reload} /> : <P quiet>The owner marks it once the domain is verified with the email service.</P>}</> : null}
      {made ? <Once say="Key made. Copy it now and pass it on yourself; it is shown once:" text={made} share="Share the key" /> : null}
      <Fold title="Brand and plan">{() => <Form fields={planFields(b, routes)} name="licensee_save" set={{ id: b.id }} submit="Save" reset={false} onDone={reload} />}</Fold>
      <Fold title={`API keys (${live})`}>{(close) => <>
        {b.keys.length ? b.keys.map((k) => <Section key={k.id} title={k.label} hint={`${k.prefix}... Made ${stop(when(k.created_at))} ${k.last_used_at ? `Last used ${when(k.last_used_at)}` : 'Not used yet'}`}>
          {k.revoked_at ? <Badge kind="warn">Switched off</Badge> : <Act title="Switch off" name="api_key_revoke" p={{ id: k.id }} done="Switched off." confirm={`The key for ${k.label} stops working at once.`} onDone={reload} />}</Section>) : <P quiet>No keys yet.</P>}
        <Form fields={[{ key: 'label', label: 'What the key is for, such as Their website', required: true }]} call={(p) => adminApi.post<{ key: string }>('/admin/licensing/key', { business_id: b.id, label: p.label })} submit="Make a key" done="Key made." onDone={(r) => { onMade((r as { key: string }).key); close(); void reload(); }} /></>}</Fold>
    </Section>);
}
const VIEWS: Array<[string, string]> = [['licensees', 'Licensees'], ['invoices', 'Invoices'], ['risk', 'Buyers to look at']];
export function AdminLicensing({ view: asked }: { view?: string }) {
  const { staff } = useAuth();
  const { push } = useNav();
  const [view, setView] = useState(partOf(VIEWS, asked, 'licensees'));
  const [made, setMade] = useState<{ id: string; key: string } | null>(null);
  return <Page load={async () => {
      const [d, risk] = await Promise.all([rd<D['d']>('licensees'), rd<Risk[]>('risk', {}, 'staff')]);
      if (!d.ok) return d; if (!risk.ok) return risk;
      return { ok: true as const, data: { d: d.data, risk: risk.data } };
    }}
    filter={{ title: 'View', options: VIEWS, value: view, onChange: setView }}
    blocks={({ d, risk }, reload) => {
      const open = d.invoices.filter((i) => i.status === 'open'), isLate = (i: Inv) => i.status === 'open' && !!i.due_at && today(new Date(i.due_at)) < today(), late = open.filter(isLate).length;
      return [
        { id: 'intro', node: <Section title="Licensing" hint="The businesses that run the concierge under their own name. Each has its brand, plan, API keys, monthly invoices and buyers to look at. Businesses and their members are added on the Concierge page." /> },
        { id: 'tiles', node: <Tiles items={[{ k: 'Active licensees', v: d.businesses.filter((b) => b.status === 'active').length, onPress: () => setView('licensees') }, { k: 'On the white-label plan', v: d.businesses.filter((b) => b.white_label).length }, { k: 'Open invoices', v: open.length, onPress: () => setView('invoices') },
          { k: 'Late invoices', v: late, warn: late > 0, onPress: () => setView('invoices') }, { k: 'Buyers to look at', v: risk.length, onPress: () => setView('risk') }]} /> },
        ...(view === 'licensees' ? [
          ...(d.businesses.length ? [] : [{ id: 'none', node: <Section title="No businesses yet"><Button title="Add the first one on Concierge" kind="quiet" onPress={() => push('AdminConcierge')} /></Section> }]),
          ...d.businesses.map((b) => ({ id: b.id, find: `${b.name} ${b.brand_name ?? ''} ${b.sending_domain ?? ''}`, node: <Licensee b={b} routes={d.routes} owner={staff?.role === 'super_admin'} made={made?.id === b.id ? made.key : null} onMade={(key) => setMade({ id: b.id, key })} reload={reload} /> }))] : []),
        ...(view === 'invoices' ? [
          { id: 'inv', node: <P quiet>{`Made once a month for every active licensee with a fee, and emailed to its billing address and members. A payment is matched by its exact amount.${d.invoices.length ? '' : ' No licence invoices yet.'}`}</P> },
          ...d.invoices.map((i) => ({ id: i.id, find: `${i.number} ${i.business} ${i.period}`, node: (
            <Section title={`${i.number}: ${i.business}`} hint={`Month ${i.period.slice(0, 7)}. ${i.pay_amount} ${i.token} on ${i.network}.${i.due_at ? ` Due ${niceDate(today(new Date(i.due_at)))}.` : ''}${i.paid_at ? ` Paid ${stop(when(i.paid_at))}${i.by_hand ? ' Recorded by hand.' : ''}` : i.part_cents ? ` Paid so far ${money(i.part_cents, i.token)} of ${money(Math.round(i.amount * 100), i.token)}.` : ''}`}>
              {isLate(i) ? <Badge kind="bad">Late</Badge> : <Status s={i.status} />}
              {i.status === 'open' ? <TakePayment target={`licence:${i.id}`} due={Math.round(i.amount * 100) - (i.part_cents ?? 0)} currency={i.token} waits={i.pay_waiting} reload={reload} /> : null}
              {i.status === 'open' && !i.part_cents && !i.pay_waiting ? <Act title="Cancel it" name="licence_invoice_void" p={{ id: i.id }} done="Cancelled." confirm={`Cancel invoice ${i.number} of ${i.business}?`} onDone={reload} /> : null}</Section>) }))] : []),
        ...(view === 'risk' ? [
          { id: 'why', node: <P quiet>{`Buyers with several payments that did not match, expired or cancelled orders, or hidden reviews in 90 days. It is a reason to look, not a verdict.${risk.length ? '' : ' Nobody to look at.'}`}</P> },
          ...risk.map((r) => ({ id: r.id, find: r.email ?? 'Telegram account', node: <Row title={r.email ?? 'Telegram account'} detail={`Payments that did not match ${r.mismatched}. Expired ${r.expired}. Cancelled ${r.cancelled}. Hidden reviews ${r.hidden_reviews}`} trailing={`${r.score} points`} onPress={() => push('StaffCardholdersItem', { id: r.id })} /> }))] : [])];
    }} />;
}
