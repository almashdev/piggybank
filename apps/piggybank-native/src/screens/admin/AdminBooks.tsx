import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Button, Note, P, Row } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { adminApi } from '../../admin-api';
import { niceDate } from '../../dates';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { money, partOf, today, when, type FieldDef } from '../../admin-form';
import { FileLink } from '../staff/files';
import { b64 } from './files';
import { InvoicesView, MB, PAID, PaymentsView, RepeatingView, askedFirst, usePick, type Fl } from './BookParts';
import { Act, Fold, Form, Page, Section, Status, Tiles, rd } from './kit';

// Bills and rates (the site's /admin/books): receipts with a second Admin's approval, the rate of each day, and the card ledger, the
// issuer, the bank and the wallet beside the books. The views are switched with the filter; the reports are on Accounting.
interface Bill { mine: boolean; id: string; supplier: string; bill_no: string | null; bill_on: string; currency: string; total_cents: number; tax_cents: number; tax_claim: boolean; account: string; note: string | null; paid_from: string | null; paid_on: string | null; status: string; by: string | null; decider: string | null; decision_note: string | null; booked: boolean; /** the repeating bill it came from, then it may still wait for its receipt */ plan_id?: string | null; file_type?: string | null }
interface Bills { currency: string; accounts: Array<{ code: string; name: string }> | null; waiting: number; unpaid: number; rows: Bill[] }
interface Rates { currency: string; source: string; usd_tokens: string; missing: Array<{ base: string; first_day: string; last_day: string; events: number }>; rows: Array<{ day: string; base: string; quote: string; rate: number; source: string; by: string | null }> }
interface Rec { currency: string; waiting: number; missing: number; failed: number; today_open: number; card: Array<{ code: string; name: string; usd_cents: number; today_cents: number | null; book_cents: number }>;
  issuer: { at: string; balances_cents: number; holds_cents: number; issuer_cents: number | null; mismatches: number; pending_topups: number } | null; accounts: Array<{ code: string; name: string; cents: number }>;
  checks: Array<{ id: string; name: string; on_day: string; stated_cents: number; stated_currency: string; stated_base_cents: number; book_cents: number; note: string | null; by: string | null }> }
const VIEWS: Array<[string, string]> = [['bills', 'Bills and receipts'], ['repeating', 'Repeating bills'], ['invoices', 'Invoices we send'], ['payments', 'Payments'], ['rates', 'Exchange rates'], ['reconcile', 'Reconcile']];
const STATUSES: Array<[string, string]> = [['all', 'All'], ['waiting', 'Waiting'], ['approved', 'Approved'], ['declined', 'Declined']];

export function AdminBooks({ view: asked, status, on }: { view?: string; status?: string; /** the entry a To do points at */ on?: string }) {
  const [view, setView] = useState(partOf(VIEWS, asked, 'bills'));
  const filter: Fl = { title: 'View', options: VIEWS, value: view, onChange: setView };
  if (view === 'rates') return <RatesView filter={filter} />;
  if (view === 'reconcile') return <Reconcile filter={filter} toRates={() => setView('rates')} />;
  const intro = { id: 'intro', node: <Intro /> };
  if (view === 'repeating') return <RepeatingView filter={filter} intro={intro} on={on} />;
  if (view === 'invoices') return <InvoicesView filter={filter} intro={intro} on={on} />;
  if (view === 'payments') return <PaymentsView filter={filter} intro={intro} />;
  return <BillsView filter={filter} first={partOf(STATUSES, status, 'all')} on={on} />;
}
function Intro() {
  const { push } = useNav();
  return <Section title="Bills and rates" hint="Bills, invoices we send, recorded payments, exchange rates, and a check of the books with the card ledger, the bank and the wallet."><Button title="Open the reports" kind="quiet" onPress={() => push('AdminAccounting')} /></Section>;
}

/** A new bill with its photo or PDF. A refusal keeps everything that was typed, the file too. */
function BillForm({ currency, accounts, onSaved }: { currency: string; accounts: Array<{ code: string; name: string }>; onSaved: (say: string) => void }) {
  const { file, buttons } = usePick();
  const fields: FieldDef[] = [{ key: 'supplier', label: 'Supplier', required: true }, { key: 'bill_no', label: 'Bill number (optional)' }, { key: 'bill_on', label: 'Date on the bill', kind: 'date', required: true },
    { key: 'total', label: 'Total, tax included', kind: 'digits', required: true }, { key: 'tax', label: 'GST/HST in it', kind: 'digits' }, { key: 'currency', label: 'Currency, such as CAD', init: currency, required: true },
    { key: 'account', label: 'What it was for', kind: 'select', options: accounts.map((a) => [a.code, a.name]), required: true },
    { key: 'paid_from', label: 'Paid from', kind: 'select', options: [['', 'Not paid yet'], ...PAID] }, { key: 'paid_on', label: 'Paid on (if paid)', kind: 'date' }, { key: 'note', label: 'Note (optional)' },
    { key: 'tax_claim', label: "Claim the GST/HST back (the bill shows the supplier's tax number)", kind: 'check', as: 'b', init: 'true' }];
  return <>
    <P quiet>{`A photo or a PDF, up to ${MB} MB. A second Admin approves it, then it is posted by itself. A bill in another currency waits for the rate of its day.`}</P>
    {buttons}
    <Form fields={fields} submit="Save the bill" done="Saved." onDone={(d) => onSaved((d as { message: string }).message)}
      call={async (p) => {
        if (!file) return { ok: false, code: 'bad_request', error: 'Choose the receipt or the bill.' };
        const data = await b64(file.uri).catch(() => '');
        return data ? adminApi.post<{ message: string }>('/admin/books-upload', { ...p, b64: data }) : { ok: false, code: 'bad_request', error: 'The file could not be read. Choose it again.' };
      }} />
  </>;
}
/** The receipt of a bill that came by itself. */
function AddReceipt({ id, onDone }: { id: string; onDone: () => void }) {
  const { file, buttons } = usePick();
  return <>{buttons}{file ? <Act title="Add the receipt" kind="primary" done="Saved." onDone={onDone} call={async () => {
    const data = await b64(file.uri).catch(() => '');
    return data ? adminApi.post('/admin/books-upload', { id, b64: data }) : { ok: false as const, code: 'bad_request' as const, error: 'The file could not be read. Choose it again.' };
  }} /> : null}</>;
}
function billFacts(x: Bill): string {
  return [niceDate(x.bill_on), x.bill_no ? `Number ${x.bill_no}` : '', x.account, `GST/HST ${money(x.tax_cents, x.currency)}${x.tax_cents > 0 && !x.tax_claim ? ', not claimed' : ''}`,
    x.paid_on ? `Paid ${niceDate(x.paid_on)} from the ${x.paid_from === '1100' ? 'crypto wallet' : 'bank account'}` : 'Not paid yet', `${x.plan_id ? 'Came by itself, set up by' : 'Added by'} ${x.by ?? 'a former member'}`, x.decider ? `Decided by ${x.decider}` : '',
    x.status === 'approved' ? (x.booked ? 'In the books' : 'Goes into the books within a minute, once its rate is known') : ''].filter(Boolean).join('. ');
}
function BillsView({ filter, first, on }: { filter: Fl; first: string; on?: string }) {
  const { staff } = useAuth();
  const [status, setStatus] = useState(first);
  const [form, setForm] = useState<Bills | null>(null);
  const [said, setSaid] = useState('');
  return <Page filter={filter} deps={[status]} load={async () => { const r = await rd<Bills>('books', { view: 'bills', status }); if (r.ok) setForm(r.data); return r; }}
    create={form ? { title: 'Add a bill or a receipt', render: (close) => <BillForm currency={form.currency} accounts={form.accounts ?? []} onSaved={(s) => { setSaid(s); close(); }} /> } : undefined}
    blocks={(d, reload) => [
      { id: 'intro', node: <Intro /> },
      ...(said ? [{ id: 'said', node: <Note kind="ok" onClose={() => setSaid('')}>{said}</Note> }] : []),
      { id: 'tiles', node: <Tiles items={[{ k: 'Waiting for approval', v: d.waiting, warn: d.waiting > 0, onPress: () => setStatus('waiting') }, { k: 'Approved, not paid', v: d.unpaid, onPress: () => setStatus('approved') }]} /> },
      { id: 'status', node: <PickField label="Status" value={status} options={STATUSES} onChange={setStatus} /> },
      ...(d.rows.length ? [] : [{ id: 'none', node: <P quiet>{status === 'all' ? 'No bills yet. Add the first one with the button at the top.' : 'No bills with this status.'}</P> }]),
      ...askedFirst(d.rows, on).map((x) => ({ id: x.id, find: `${x.supplier} ${x.bill_no ?? ''} ${x.account} ${x.note ?? ''}`, node: (
        <Section title={`${x.supplier}: ${money(x.total_cents, x.currency)}`} hint={billFacts(x)}>
          <Status s={x.status} />
          {x.note ? <P>{x.note}</P> : null}
          {x.decision_note ? <P quiet>{`Note: ${x.decision_note}`}</P> : null}
          {x.plan_id && !x.file_type ? <Fold title="Add the receipt">{(close) => <AddReceipt id={x.id} onDone={() => { close(); void reload(); }} />}</Fold> : <FileLink title="Open the file" load={() => adminApi.post('/admin/books/file', { id: x.id })} />}
          {x.status === 'waiting' ? <>
            {x.mine && staff?.role !== 'super_admin' ? <P quiet>Another Admin approves a bill you entered.</P> : <Act title="Approve" kind="primary" name="bill_decide" p={{ id: x.id, to: 'approved' }} done="Approved." confirm={`${x.supplier}, ${money(x.total_cents, x.currency)}. It is posted to the books.`} onDone={reload} />}
            <Form fields={[{ key: 'note', label: 'Why it is declined', required: true }]} name="bill_decide" set={{ id: x.id, to: 'declined' }} submit="Decline" done="Declined." onDone={reload} /></> : null}
          {x.status === 'approved' && !x.paid_on ? <Form fields={[{ key: 'paid_from', label: 'Paid from', kind: 'select', options: PAID, init: '1010' }, { key: 'paid_on', label: 'Paid on', kind: 'date', init: today() }]} name="bill_paid" set={{ id: x.id }} submit="Mark as paid" onDone={reload} /> : null}
        </Section>) }))]} />;
}

function RatesView({ filter }: { filter: Fl }) {
  return <Page filter={filter} load={() => rd<Rates>('books', { view: 'rates' })} blocks={(d, reload) => {
    const first = d.missing[0];
    const rate: FieldDef[] = [{ key: 'day', label: 'Day', kind: 'date', init: first ? first.first_day.slice(0, 10) : today(), required: true }, { key: 'base', label: 'Currency, such as USD', init: first?.base ?? 'USD', required: true },
      { key: 'rate', label: `What 1 of it is worth in ${d.currency}`, kind: 'digits', required: true }, { key: 'sure', label: 'I checked it: this rate really is far from the days around it', kind: 'check', as: 'b' }];
    return [
      { id: 'intro', node: <Intro /> },
      { id: 'about', node: <P>{`The books are kept in ${d.currency}. Card money is in US dollars and is valued at the rate of its own day. ${d.usd_tokens} count as US dollars.`}</P> },
      ...(d.missing.length ? [{ id: 'missing', node: <Section title="Rates to add" hint="Nothing is guessed: these entries are posted within a minute after the rate is in.">
        {d.missing.map((m) => <Note key={m.base} kind="warn">{`${m.events} ${m.events === 1 ? 'entry waits' : 'entries wait'} for the ${m.base} to ${d.currency} rate, from ${niceDate(m.first_day)} to ${niceDate(m.last_day)}.`}</Note>)}</Section> }] : []),
      { id: 'type', node: <Section title="Type a rate"><Form fields={rate} name="fx_save" submit="Save the rate" onDone={reload} /></Section> },
      { id: 'source', node: <Section title="Where rates come from" hint="A typed rate always wins. If the public source has no rate for a day, a to do asks for it."><Form fields={[{ key: 'source', label: 'Source', kind: 'select', options: [['typed', 'An Admin types them'], ['bank_of_canada', 'Bank of Canada, daily, free (US dollars only)']], init: d.source }]} name="fx_source_set" submit="Save" reset={false} onDone={reload} /></Section> },
      { id: 'stored', node: <Section title="Stored rates" hint={d.rows.length ? undefined : 'No rates yet. Add the first one above.'} /> },
      ...d.rows.map((r) => ({ id: `${r.day}${r.base}`, find: `${r.day} ${r.base} ${r.by ?? ''}`, node: <Row title={niceDate(r.day)} detail={r.source === 'typed' ? `Typed${r.by ? ` by ${r.by}` : ''}` : 'Bank of Canada'} trailing={`1 ${r.base} = ${Number(r.rate).toFixed(4)} ${r.quote}`} /> }))];
  }} />;
}

function Reconcile({ filter, toRates }: { filter: Fl; toRates: () => void }) {
  return <Page filter={filter} load={() => rd<Rec>('books', { view: 'reconcile' })} blocks={(d, reload) => {
    const c = d.currency, i = d.issuer;
    const check: FieldDef[] = [{ key: 'account', label: 'Account', kind: 'select', options: d.accounts.map((a) => [a.code, `${a.name}: ${money(a.cents, c)} now`]), init: d.accounts[0]?.code, required: true }, { key: 'on_day', label: 'Statement date', kind: 'date', required: true },
      { key: 'stated', label: 'Balance on the statement', required: true, hint: 'Such as 1250.00, with a minus in front when it is below zero.' }, { key: 'currency', label: 'Currency', init: c, required: true }, { key: 'note', label: 'Note (optional)' }];
    return [
      { id: 'intro', node: <Intro /> },
      { id: 'tiles', node: <Tiles items={[{ k: 'Entries waiting to post', v: d.waiting, warn: d.waiting > 0 }, { k: 'Waiting for a rate', v: d.missing, warn: d.missing > 0, onPress: toRates }, { k: 'Could not be posted', v: d.failed, warn: d.failed > 0 }]} /> },
      { id: 'card', node: <Section title="Card ledger beside the books" hint={`Up to last night. The books hold each day at that day's rate, so today's rate and the books differ a little when the rate moves. ${d.today_open} card ${d.today_open === 1 ? 'entry' : 'entries'} from today post tonight.`}>
        {d.card.length ? d.card.map((r) => <Row key={r.code} title={`${r.code} ${r.name}`} detail={`Card ledger ${money(r.usd_cents, 'USD')}. At today's rate ${r.today_cents === null ? 'no rate yet' : money(r.today_cents, c)}. In the books ${money(r.book_cents, c)}`} />) : <P quiet>No card money yet.</P>}</Section> },
      { id: 'issuer', node: <Section title="Card issuer" hint={i ? `Checked ${stop(when(i.at))}` : 'The nightly check with the issuer has not run yet.'}>{i ? <>
        <Row title="Our cardholder balances" trailing={money(i.balances_cents, 'USD')} /><Row title="Held" trailing={money(i.holds_cents, 'USD')} /><Row title="Issuer says" trailing={i.issuer_cents === null ? 'no figure' : money(i.issuer_cents, 'USD')} />
        <Row title="Differences" trailing={String(i.mismatches)} /><Row title="Top-ups on the way" trailing={String(i.pending_topups)} /></> : null}</Section> },
      { id: 'check', node: <Section title="Check a statement" hint="Type the closing balance of the bank or wallet statement. The page keeps the difference with the books on that day."><Form fields={check} name="books_check_save" submit="Compare" done="Saved. See the difference below." onDone={reload} /></Section> },
      { id: 'checked', node: <Section title="Statements checked" hint={d.checks.length ? undefined : 'No statement checked yet.'} /> },
      ...d.checks.map((r) => { const off = r.stated_base_cents - r.book_cents; return { id: r.id, find: `${r.name} ${r.note ?? ''} ${r.on_day}`, node: <Row title={`${r.name}, ${niceDate(r.on_day)}`} detail={[`Statement ${money(r.stated_cents, r.stated_currency)}`, `Books ${money(r.book_cents, c)}`, r.note, r.by ? `By ${r.by}` : ''].filter(Boolean).join('. ')} trailing={off ? money(off, c) : undefined} state={off ? 'Difference' : 'Matches'} tone={off ? 'warn' : 'ok'} /> }; })];
  }} />;
}
