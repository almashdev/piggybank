import { useState } from 'react';
import { Linking } from 'react-native';
import { stop } from '@almash/kit/time';
import { Button, Field, Note, P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { pickFile, pickMedia, type Picked } from '../../attach';
import { networkName } from '../../account';
import { niceDate } from '../../dates';
import { useAuth } from '../../auth';
import { siteBase } from '../../session';
import { money, partsHint, restFor, secondAdminRule, today, when, type FieldDef } from '../../admin-form';
import { PickField } from '../../ui/pickers';
import { FileLink } from '../staff/files';
import { useGo } from '../staff/kit';
import { Act, Fold, Form, Page, Section, Status, Tiles, rd, type Block } from './kit';

/** A payment that waits for a second Admin: how much, and its request. */
export interface Waits { cents: number; approval: string }
function ToApprovals({ id }: { id?: string }) {
  const go = useGo();
  return <Button title="Open Approvals" kind="quiet" onPress={() => go(`/admin/cards?view=approvals${id ? `&on=${id}` : ''}`)} />;
}
/** Money that is recorded and waits for a second Admin, with the way to the decision. */
export const PayWaits = ({ w, currency }: { w: Waits; currency: string }) => <><P quiet>{`A payment of ${money(w.cents, currency)} waits for a second Admin.`}</P><ToApprovals id={w.approval} /></>;


// The parts of Bills and rates that came with 0149: bills that repeat, invoices to anyone and payments with their correction. The same
// door calls and the same words as the website's src/features/books.
export type Fl = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
export const PAID: Array<[string, string]> = [['1010', 'Bank account'], ['1100', 'Crypto wallet']];
export const MB = 15;
/** The entry a To do points at stands first. */
export const askedFirst = <T extends { id: string }>(rows: T[], on?: string): T[] => (on ? [...rows.filter((r) => r.id === on), ...rows.filter((r) => r.id !== on)] : rows);
const route = (r: string) => { const [t, n] = r.split('/'); return `${t} on ${networkName(n)}`; };
const from = (code: string) => (code === '1100' ? 'crypto wallet' : 'bank account');
const line = (parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join('. ');

/** The picture or the PDF of a bill: taken, or chosen. */
export function usePick() {
  const [file, setFile] = useState<Picked | null>(null);
  const [bad, setBad] = useState('');
  const take = (pick: () => Promise<Picked | { error: string } | null>) => async () => {
    setBad('');
    const f = await pick().catch(() => ({ error: 'The file could not be opened. Try again.' }));
    if (!f) return;
    if ('error' in f) setBad(f.error); else if ((f.size ?? 0) > MB * 1048576) setBad(`The file is larger than ${MB} MB.`); else setFile(f);
  };
  return { file, buttons: <>
    <Button title="Take a picture" kind="quiet" onPress={take(() => pickMedia('camera', ['images']))} />
    <Button title="Choose a photo" kind="quiet" onPress={take(() => pickMedia('library', ['images']))} />
    <Button title="Choose a file (JPEG, PNG or PDF)" kind="quiet" onPress={take(() => pickFile(MB))} />
    {bad ? <Note kind="bad">{bad}</Note> : file ? <Note kind="ok">{`Ready to send: ${file.name || 'a photo'}`}</Note> : null}</> };
}

interface Plan { id: string; supplier: string; every: string; next_on: string | null; last_on: string | null; currency: string; total_cents: number; tax_cents: number; tax_claim: boolean; account: string; note: string | null; status: string; made: number; by: string | null; decider: string | null; stopper: string | null; decision_note: string | null; mine: boolean }
interface Plans { currency: string; accounts: Array<{ code: string; name: string }> | null; rows: Plan[] }
export function RepeatingView({ filter, intro, on }: { filter: Fl; intro: Block; on?: string }) {
  const { staff } = useAuth();
  const [d0, setD] = useState<Plans | null>(null);
  const fields = (d: Plans): FieldDef[] => [{ key: 'supplier', label: 'Supplier', required: true }, { key: 'every', label: 'It comes', kind: 'select', options: [['month', 'Every month'], ['year', 'Every year']], init: 'month' }, { key: 'start_on', label: 'Day of the next bill', kind: 'date', required: true },
    { key: 'total', label: 'Total, tax included', kind: 'digits', required: true }, { key: 'tax', label: 'GST/HST in it', kind: 'digits' }, { key: 'currency', label: 'Currency, such as CAD', init: d.currency, required: true },
    { key: 'account', label: 'What it is for', kind: 'select', options: (d.accounts ?? []).map((a) => [a.code, a.name]), required: true }, { key: 'note', label: 'Note (optional)' },
    { key: 'tax_claim', label: 'Claim the GST/HST back', kind: 'check', as: 'b', init: 'true' }];
  return <Page filter={filter} load={async () => { const r = await rd<Plans>('bill_plans'); if (r.ok) setD(r.data); return r; }}
    create={d0 ? { title: 'Add a bill that repeats', render: (close) => <><P quiet>Software, a server, staff. A second Admin approves it once. Then each bill is in the books on its day by itself, and a to do asks you to pay it and to add the receipt. A new price is a new entry: stop the old one first.</P><Form fields={fields(d0)} name="bill_plan_save" submit="Save the repeating bill" done="Saved. It starts once it is approved." onDone={close} /></> } : undefined}
    blocks={(d, reload) => [intro, ...(d.rows.length ? [] : [{ id: 'none', node: <P quiet>No bill repeats yet. Add the first one with the button at the top.</P> }]),
      ...askedFirst(d.rows, on).map((x) => ({ id: x.id, find: `${x.supplier} ${x.account} ${x.note ?? ''}`, node: (
        <Section title={`${x.supplier}: ${money(x.total_cents, x.currency)} every ${x.every}`} hint={line([x.next_on && `Next on ${niceDate(x.next_on)}`, x.last_on && `Last on ${niceDate(x.last_on)}`, `${x.made} ${x.made === 1 ? 'bill' : 'bills'} so far`, x.account, `GST/HST ${money(x.tax_cents, x.currency)}${x.tax_cents > 0 && !x.tax_claim ? ', not claimed' : ''}`, `Added by ${x.by ?? 'a former member'}`, x.decider && `Decided by ${x.decider}`, x.stopper && `Stopped by ${x.stopper}`])}>
          <Status s={x.status === 'approved' ? 'active' : x.status} />
          {x.note ? <P>{x.note}</P> : null}{x.decision_note ? <P quiet>{`Note: ${x.decision_note}`}</P> : null}
          {x.status === 'waiting' ? <>{x.mine && staff?.role !== 'super_admin' ? <P quiet>Another Admin approves a bill you entered.</P> : <Act title="Approve" kind="primary" name="bill_plan_decide" p={{ id: x.id, to: 'approved' }} done="Approved." confirm={`${x.supplier}, ${money(x.total_cents, x.currency)} every ${x.every}. Each bill goes into the books by itself.`} onDone={reload} />}
            <Form fields={[{ key: 'note', label: 'Why it is declined', required: true }]} name="bill_plan_decide" set={{ id: x.id, to: 'declined' }} submit="Decline" done="Declined." onDone={reload} /></> : null}
          {x.status === 'approved' ? <Act title="Stop" name="bill_plan_stop" p={{ id: x.id }} done="Stopped. No more bills come." confirm="No more bills come. The ones in the books stay." onDone={reload} /> : null}
        </Section>) }))]} />;
}

interface InvLine { text: string; qty: number | string; unit_cents: number; cents: number }
interface Inv { id: string; number: string | null; status: string; buyer_name: string; buyer_email: string; buyer_address: string | null; buyer_tax_no: string | null; lines: InvLine[]; currency: string; tax_label: string | null; tax_region: string | null; tax_included: boolean; tax_cents: number; total_cents: number; paid_cents: number; due_on: string; issued_on: string | null; note: string | null; pay_note: string | null;
  token: string | null; network: string | null; pay_amount: number | string | null; page_key: string | null; sent_at: string | null; sends: number; void_reason: string | null; by: string | null; incoming: boolean; waiting?: Waits | null; payments: Array<{ cents: number; paid_on: string; ref: string | null; account: string }> }
interface Invs { currency: string; today: string; seller: { name: string | null; address: string | null; tax_no: string | null }; taxes: Array<{ region: string; label: string; rate_pct: number; included: boolean }>; routes: string[]; due: Record<string, number>; overdue: number; rows: Inv[] }
interface Typed { text: string; qty: string; price: string }
const WORD: Record<string, string> = { draft: 'draft', due: 'due', overdue: 'overdue', paid: 'paid', void: 'cancelled' };
function InvoiceForm({ d, x, onDone }: { d: Invs; x?: Inv; onDone: () => void }) {
  const first = (): Typed[] => (x ? x.lines.map((l) => ({ text: l.text, qty: String(Number(l.qty)), price: (l.unit_cents / 100).toFixed(2) })) : [{ text: '', qty: '1', price: '' }]);
  const [lines, setLines] = useState<Typed[]>(first);
  const set = (n: number, k: keyof Typed, v: string) => setLines((r) => r.map((l, i) => (i === n ? { ...l, [k]: v } : l)));
  const fields: FieldDef[] = [{ key: 'buyer_name', label: 'Company or person', init: x?.buyer_name, required: true }, { key: 'buyer_email', label: 'Email', kind: 'email', init: x?.buyer_email, required: true }, { key: 'buyer_tax_no', label: 'Their tax number (optional)', init: x?.buyer_tax_no ?? '' }, { key: 'buyer_address', label: 'Their address (optional)', kind: 'long', init: x?.buyer_address ?? '' },
    { key: 'route', label: 'How they pay', kind: 'select', options: [['', 'Bank transfer or another way'], ...d.routes.map((r): [string, string] => [r, route(r)])], init: x?.token ? `${x.token}/${x.network}` : '' },
    { key: 'currency', label: 'Currency, such as CAD', init: x?.currency ?? d.currency, required: true, ...(d.routes.length ? { hint: 'For a crypto payment write the coin, such as USDT.' } : {}) },
    { key: 'tax_region', label: 'Tax', kind: 'select', options: [['', 'No tax'], ...d.taxes.map((t): [string, string] => [t.region, `${t.region}: ${t.label} ${Number(t.rate_pct)}%${t.included ? ', inside the prices' : ''}`])], init: x?.tax_region ?? '', ...(d.taxes.length ? {} : { hint: 'No tax rule is active. Add one under Tax, codes and invoices.' }) },
    { key: 'due_on', label: 'Due on', kind: 'date', init: x?.due_on.slice(0, 10), required: true }, { key: 'pay_note', label: 'How to pay, in your words (needed without a coin)', kind: 'long', init: x?.pay_note ?? '' }, { key: 'note', label: 'Note on the invoice (optional)', kind: 'long', init: x?.note ?? '' }];
  return <Form fields={fields} name="sent_invoice_save" set={{ ...(x ? { id: x.id } : {}), lines }} submit={x ? 'Save the draft' : 'Save as a draft'} reset={!x} onDone={() => { if (!x) setLines(first()); onDone(); }}>
    {lines.map((l, n) => <Section key={n} title={`Line ${n + 1}`}><Field label="What it is for" value={l.text} onChangeText={(v) => set(n, 'text', v)} /><Field label="How many" value={l.qty} onChangeText={(v) => set(n, 'qty', v)} keyboardType="decimal-pad" /><Field label="Price of one" value={l.price} onChangeText={(v) => set(n, 'price', v)} keyboardType="decimal-pad" />
      {lines.length > 1 ? <Button title={`Remove line ${n + 1}`} kind="quiet" onPress={() => setLines((r) => r.filter((_, i) => i !== n))} /> : null}</Section>)}
    {lines.length < 20 ? <Button title="Add a line" kind="quiet" onPress={() => setLines((r) => [...r, { text: '', qty: '1', price: '' }])} /> : null}
  </Form>;
}
export function InvoicesView({ filter, intro, on }: { filter: Fl; intro: Block; on?: string }) {
  const [d0, setD] = useState<Invs | null>(null);
  return <Page filter={filter} load={async () => { const r = await rd<Invs>('sent_invoices'); if (r.ok) setD(r.data); return r; }}
    create={d0 ? { title: 'New invoice', render: (close) => <><P quiet>For a company or a person who is not a licensee. It is a draft until you send it: then it gets the next number, goes out by email with its PDF, and is never changed again.</P><InvoiceForm d={d0} onDone={close} /></> } : undefined}
    blocks={(d, reload) => {
      const due = Object.entries(d.due), gaps = [!d.seller.name && 'company name', !d.seller.address && 'address', !d.seller.tax_no && 'tax number'].filter(Boolean).join(', ');
      return [intro, { id: 'tiles', node: <Tiles items={[...(due.length ? due.map(([c, n]) => ({ k: 'To be paid to us', v: money(n, c) })) : [{ k: 'To be paid to us', v: money(0, d.currency) }]), { k: 'Overdue', v: d.overdue, warn: d.overdue > 0 }]} /> },
        ...(gaps ? [{ id: 'gaps', node: <Note kind="warn">{`Missing on our invoices: ${gaps}. Fill it in under Settings.`}</Note> }] : []), ...(d.rows.length ? [] : [{ id: 'none', node: <P quiet>No invoice yet. Write the first one with the button at the top.</P> }]),
        ...askedFirst(d.rows, on).map((x) => { const c = x.currency, left = x.total_cents - x.paid_cents, open = x.status === 'due' || x.status === 'overdue', rest = left - (x.waiting?.cents ?? 0), noWay = !x.token && !x.pay_note; return { id: x.id, find: `${x.number ?? 'draft'} ${x.buyer_name} ${x.buyer_email}`, node: (
          <Section title={`${x.number ?? 'Draft'}, ${x.buyer_name}: ${money(x.total_cents, c)}`} hint={line([x.buyer_email, `Due ${niceDate(x.due_on)}`, x.tax_label && `${x.tax_label} ${money(x.tax_cents, c)}${x.tax_included ? ', inside the total' : ''}`, x.sent_at && `Sent ${niceDate(x.issued_on ?? '')}${x.sends > 1 ? `, ${x.sends} times` : ''}`, x.token && `${route(`${x.token}/${x.network}`)}${x.pay_amount ? `, exactly ${Number(x.pay_amount)}` : ''}`, open && x.paid_cents > 0 && `Still due ${money(left, c)}`, `Made by ${x.by ?? 'a former member'}`])}>
            <Status s={WORD[x.status] ?? x.status} />
            {x.lines.map((l, n) => <Row key={n} title={l.text} detail={`${Number(l.qty)} x ${money(l.unit_cents, c)}`} trailing={money(l.cents, c)} />)}
            {x.payments.map((p, n) => <P key={`p${n}`}>{`Paid ${money(p.cents, c)} on ${niceDate(p.paid_on)}, ${from(p.account)}${p.ref ? `, reference ${p.ref}` : ''}`}</P>)}
            {x.waiting ? <PayWaits w={x.waiting} currency={c} /> : null}
            {x.incoming ? <Note kind="ok">A transfer with the exact amount is arriving. It counts once the network confirms it.</Note> : null}{x.void_reason ? <P quiet>{`Cancelled: ${x.void_reason}`}</P> : null}
            <FileLink title={x.status === 'draft' ? 'See the PDF' : 'Open the PDF'} load={() => adminApi.post('/admin/invoice/file', { id: x.id })} />
            {x.page_key && x.status !== 'void' ? <Button title="Open the payer's page" kind="quiet" onPress={() => Linking.openURL(`${siteBase}/invoice/${x.page_key}`)} /> : null}
            {x.status === 'draft' ? <>{noWay ? <><Button title="Send it" disabled onPress={() => undefined} /><P quiet>It does not say how to pay yet. Open Change the draft: choose a coin, or write how to pay.</P></> : <Act title="Send it" kind="primary" name="sent_invoice_send" p={{ id: x.id }} confirm={`${money(x.total_cents, c)} to ${x.buyer_name} at ${x.buyer_email}. After this it cannot be changed, only cancelled.`} onDone={reload} />}
              <Fold title="Change the draft">{(close) => <InvoiceForm d={d} x={x} onDone={() => { close(); void reload(); }} />}</Fold>
              <Act title="Remove the draft" name="sent_invoice_void" p={{ id: x.id }} done="Removed." confirm="The draft goes. No number was used." onDone={reload} /></> : null}
            {open ? <>{rest > 0 ? <Fold title={x.waiting ? 'Record another payment' : 'Record a payment'}>{(close) => <><P>{`${money(rest, c)} is still due${x.waiting ? ' besides what waits' : ''}. Record what arrived.`}</P><Form fields={[{ key: 'amount', label: `Amount in ${c}`, kind: 'digits', init: (rest / 100).toFixed(2), required: true }, { key: 'paid_on', label: 'Arrived on', kind: 'date', init: today(), required: true }, { key: 'paid_from', label: 'Arrived in', kind: 'select', options: PAID, init: x.token ? '1100' : '1010' }, { key: 'ref', label: 'Reference of the payment', required: true }]} name="sent_invoice_pay" set={{ id: x.id }} submit="Record the payment" onDone={() => { close(); void reload(); }} /></>}</Fold> : null}
              <Act title="Send the email again" name="sent_invoice_again" p={{ id: x.id }} done="Sent again." onDone={reload} />
              {x.waiting ? null : <Fold title="Cancel the invoice">{(close) => <><P>Its number stays used and the page says it is cancelled. An invoice with a payment cannot be cancelled: correct the payment first.</P><Form fields={[{ key: 'reason', label: 'Why', required: true }]} name="sent_invoice_void" set={{ id: x.id }} submit="Yes, cancel it" done="Cancelled." onDone={() => { close(); void reload(); }} /></>}</Fold>}</> : null}
          </Section>) }; })];
    }} />;
}

interface Pay { id: string; kind: string; what: string; cents: number; currency: string; account: string; paid_on: string; ref: string | null; on_chain: boolean; target: string; reason: string | null; part: boolean; by: string | null; booked: boolean; replaces: boolean; waiting: boolean; fixed: { reason: string; at: string; by: string | null; approver: string | null; again: boolean } | null }
export interface Target { target: string; name: string; currency: string; due_cents: number }
interface Open { approval: string; parts: string[]; say: string; ref: string; paid_on: string; account: string; why: string; by: string | null; at: string }
interface Pays { limit_usd: number; targets: Target[]; /** absent while an older website answers */ open?: Open[]; rows: Pay[] }
const WHY: FieldDef = { key: 'reason', label: 'Why', required: true };
const received = (x: Pay) => ['invoice', 'licence', 'order'].includes(x.kind);
const arrived = (why = true): FieldDef[] => [{ key: 'paid_on', label: 'Arrived on', kind: 'date', init: today(), required: true }, { key: 'paid_from', label: 'Arrived in', kind: 'select', options: PAID, init: '1010' }, { key: 'ref', label: 'Reference of the payment', required: true }, ...(why ? [{ key: 'reason', label: 'Why it is recorded by hand', required: true }] : [])];

/** "Record a payment" on one order or licence invoice: money that came another way. No money is sent. */
export function TakePayment({ target, due, currency, waits, reload }: { target: string; due: number; currency: string; waits?: Waits | null; reload: () => void }) {
  const left = due - (waits?.cents ?? 0);
  return <>{waits ? <PayWaits w={waits} currency={currency} /> : null}{left > 0 ? <Fold title={waits ? 'Record another payment' : 'Record a payment'}>{(close) => <><P>{`${money(left, currency)} is still due${waits ? ' besides what waits' : ''}. Record what arrived another way: this sends no money. To split one payment over several, use Payments under Bills and rates.`}</P>
    <Form fields={[{ key: 'amount', label: `Amount in ${currency}`, kind: 'digits', init: (left / 100).toFixed(2), required: true }, ...arrived()]} name="payment_take" set={{ target }} submit="Yes, record the payment" onDone={() => { close(); reload(); }} /></>}</Fold> : null}</>;
}
/** One payment for one invoice or order, or for several with an amount each: the same rules as the website's PayParts. */
function PartsForm({ targets, amount = '', first = '', fields, name, set, submit, done, onDone }: { targets: Target[]; amount?: string; first?: string; fields: FieldDef[]; name: string; set?: Record<string, unknown>; submit: string; done?: string; onDone: () => void }) {
  const [total, setTotal] = useState(amount);
  const [parts, setParts] = useState([{ target: first, amount: '' }]);
  const many = parts.length > 1, cur = targets.find((t) => t.target === parts[0]!.target)?.currency;
  const put = (n: number, p: Partial<{ target: string; amount: string }>) => setParts((r) => r.map((x, i) => (i === n ? { ...x, ...p } : x)));
  const pick = (n: number, target: string) => { const t = targets.find((x) => x.target === target); put(n, { target }); if (t && !many && !total) setTotal((t.due_cents / 100).toFixed(2)); };
  return <Form fields={fields} name={name} set={{ ...set, amount: total, parts: many ? parts : [{ ...parts[0], amount: total }] }} submit={submit} done={done} onDone={onDone}>
    <Field label={`${cur ? `Amount in ${cur}` : 'Amount'} (needed)`} value={total} onChangeText={setTotal} keyboardType="decimal-pad" />
    {parts.map((x, n) => <Section key={n} title={many ? `Part ${n + 1}` : 'What it is for'}>
      <PickField label={many ? 'For' : 'For (needed)'} value={x.target} options={[['', 'Choose'], ...targets.filter((q) => (!n || !cur || q.currency === cur) && !parts.some((o, i) => i !== n && o.target === q.target)).map((q): [string, string] => [q.target, `${q.name}${q.due_cents > 0 ? `: ${money(q.due_cents, q.currency)} due` : ''}`])]} onChange={(v) => pick(n, v)} />
      {many ? <><Field label="Amount" placeholder={restFor(n, total, parts) || undefined} value={x.amount} onChangeText={(v) => put(n, { amount: v })} keyboardType="decimal-pad" /><Button title={`Remove part ${n + 1}`} kind="quiet" onPress={() => setParts((r) => r.filter((_, i) => i !== n))} /></> : null}</Section>)}
    {many ? <P quiet>{partsHint(total, parts, (c) => money(c, cur ?? '').trim())}</P> : null}
    {parts.length < 20 && parts.length < targets.length ? <Button title="Split it over one more" kind="quiet" onPress={() => setParts((r) => [...r, { target: '', amount: '' }])} /> : null}
  </Form>;
}
export function PaymentsView({ filter, intro }: { filter: Fl; intro: Block }) {
  const [d0, setD] = useState<Pays | null>(null);
  const own = (d: Pays, x: Pay): Target[] => [...(d.targets.some((t) => t.target === x.target) ? [] : [{ target: x.target, name: x.what, currency: x.currency, due_cents: 0 }]), ...d.targets.filter((t) => t.currency === x.currency)];
  const fields = (x: Pay): FieldDef[] => [{ key: 'paid_on', label: 'Day of the payment', kind: 'date', init: x.paid_on.slice(0, 10), required: true }, { key: 'paid_from', label: 'Account', kind: 'select', options: PAID, init: x.account }, { key: 'ref', label: x.kind === 'bill' ? 'Reference (optional)' : 'Reference', init: x.ref ?? '', required: x.kind !== 'bill' }, WHY];
  return <Page filter={filter} load={async () => { const r = await rd<Pays>('hand_payments'); if (r.ok) setD(r.data); return r; }}
    create={d0 ? { title: 'Record a payment', render: (close) => <><P quiet>For money that came another way: a bank transfer for an order, a licence or an invoice. It sends no money. The same reference is counted once.</P>
      {d0.targets.length ? <PartsForm targets={d0.targets} fields={arrived()} name="payment_take" submit="Record the payment" onDone={close} /> : <P>{d0.open?.length ? 'Nothing else is waiting for a payment.' : 'Nothing waits for a payment: no open invoice and no open order.'}</P>}</> } : undefined}
    blocks={(d, reload) => [intro,
    ...(d.open ?? []).map((o) => ({ id: o.approval, find: `${o.parts.join(' ')} ${o.ref}`, node: (
      <Section title={`Received ${o.say}: ${o.parts.join('; ')}`} hint={line([niceDate(o.paid_on), from(o.account), `Reference ${o.ref}`, `Recorded by ${o.by ?? 'a former member'}, ${when(o.at)}`])}>
        <Status s="waits for a second Admin" /><P quiet>{`It counts once a second Admin approves it: ${o.why}.`}</P><ToApprovals id={o.approval} /></Section>) })),
    { id: 'about', node: <P>{`A payment typed by mistake is never changed or removed. The correction takes it back in the books, puts the right one beside it, and keeps your reason. ${secondAdminRule(d.limit_usd)}`}</P> },
    ...(d.rows.length ? [] : [{ id: 'none', node: <P quiet>No payment recorded yet.</P> }]),
    ...d.rows.map((x) => ({ id: x.id, find: `${x.what} ${x.ref ?? ''} ${x.kind}`, node: (
      <Section title={`${received(x) ? 'Received' : 'Paid'} ${money(x.cents, x.currency)}: ${x.what}`} hint={line([niceDate(x.paid_on), from(x.account), x.ref && `Reference ${x.ref}`, x.on_chain ? 'Matched on the network by itself' : `Recorded by ${x.by ?? 'a former member'}`, x.part && 'Part of one payment', x.replaces && 'Corrects an earlier one', !x.fixed && (x.booked ? 'In the books' : 'Goes into the books within a minute, once its rate is known')])}>
        {!x.fixed && x.reason ? <P quiet>{stop(x.reason)}</P> : null}
        {x.fixed ? <><Status s="taken back" /><P quiet>{`${x.fixed.again ? 'Corrected' : 'Taken back'} by ${x.fixed.by ?? 'a former member'}${x.fixed.approver ? `, approved by ${x.fixed.approver}` : ''}, ${when(x.fixed.at)}: ${stop(x.fixed.reason)}`}</P></> : x.waiting ? <><Status s="correction waits" /><P quiet>A correction of it waits for a second Admin.</P><ToApprovals /></> : null}
        {!x.fixed && !x.waiting && !x.on_chain && x.booked ? <>
          <Fold title={received(x) ? 'Correct, move or split it' : 'Correct it'}>{(close) => { const ok = () => { close(); void reload(); }; return received(x)
            ? <><P>Write what is right. To move it, choose what it is for. To split it, add a part. The old entry is taken back and this one takes its place.</P><PartsForm targets={own(d, x)} amount={(x.cents / 100).toFixed(2)} first={x.target} fields={fields(x)} name="payment_fix" set={{ id: x.id, what: 'change' }} submit="Save the correction" done="Corrected." onDone={ok} /></>
            : <><P>Write what is right. The old entry is taken back and this one takes its place.</P><Form fields={fields(x)} name="payment_fix" set={{ id: x.id, what: 'change' }} submit="Save the correction" done="Corrected." onDone={ok} /></>; }}</Fold>
          <Fold title="Take it back">{(close) => <><P>For a payment that never happened. What it paid is open again.</P><Form fields={[WHY]} name="payment_fix" set={{ id: x.id, what: 'undo' }} submit="Yes, take it back" done="Taken back." onDone={() => { close(); void reload(); }} /></>}</Fold></> : null}
      </Section>) }))]} />;
}
