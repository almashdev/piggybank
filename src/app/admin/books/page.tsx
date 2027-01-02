import { stop } from '@almash/kit/time';
import Link from 'next/link';
import { Do, Head, Table, Tiles, when } from '@/features/portal/ui';
import { BillForm } from '@/features/books/BillForm';
import { Payments } from '@/features/books/Payments';
import { Repeating } from '@/features/books/Repeating';
import { SentInvoices } from '@/features/books/SentInvoices';
import { askedFirst } from '@/features/books/words';
import { F, day, longDay, money } from '@/features/growth/fields';
import { torontoToday } from '@/features/growth/holidays';
import { getSession, read } from '@/lib/server/session';

// Bills and rates: receipts with approval, the daily rate each dollar entry is valued at, and the page that puts the card ledger,
// the issuer, the bank and the wallet beside the books. The reports themselves are on /admin/accounting.
const P = '/admin/books';
interface Bill { id: string; supplier: string; bill_no: string | null; bill_on: string; currency: string; total_cents: number; tax_cents: number; tax_claim: boolean; account: string; note: string | null; paid_from: string | null; paid_on: string | null; status: string; by: string | null; decider: string | null; decision_note: string | null; mine: boolean; booked: boolean; /** the repeating bill it came from, then it may still wait for its receipt */ plan_id: string | null; file_type: string | null }
interface Bills { currency: string; accounts: Array<{ code: string; name: string }> | null; waiting: number; unpaid: number; rows: Bill[] }
interface Rates { currency: string; source: string; usd_tokens: string; missing: Array<{ base: string; first_day: string; last_day: string; events: number }>; rows: Array<{ day: string; base: string; quote: string; rate: number; source: string; by: string | null }> }
interface Rec { currency: string; waiting: number; missing: number; failed: number; today_open: number; card: Array<{ code: string; name: string; usd_cents: number; today_cents: number | null; book_cents: number }>;
  issuer: { at: string; balances_cents: number; holds_cents: number; issuer_cents: number | null; mismatches: number; pending_topups: number } | null; accounts: Array<{ code: string; name: string; cents: number }>; checks: Array<{ id: string; account_code: string; name: string; on_day: string; stated_cents: number; stated_currency: string; stated_base_cents: number; book_cents: number; note: string | null; by: string | null }> }
const VIEWS = [['bills', 'Bills and receipts'], ['repeating', 'Repeating bills'], ['invoices', 'Invoices we send'], ['payments', 'Payments'], ['rates', 'Exchange rates'], ['reconcile', 'Reconcile']] as const;
const N = ({ children }: { children: React.ReactNode }) => <span className="num">{children}</span>;

export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string; status?: string; on?: string }> }) {
  const sp = await searchParams, view = VIEWS.some(([v]) => v === sp.view) ? sp.view! : 'bills';
  return (<>
    <Head title="Bills and rates" purpose="Bills, invoices we send, recorded payments, exchange rates, and a check of the books." more="The check compares the books with the card ledger, the bank and the wallet." topics={['books']} />
    <nav className="tabs" aria-label="Books"><Link href="/admin/accounting">Reports</Link>{VIEWS.map(([v, l]) => <Link key={v} href={`${P}?view=${v}`} aria-current={v === view ? 'page' : undefined}>{l}</Link>)}</nav>
    {view === 'bills' && <BillsView status={['waiting', 'approved', 'declined'].includes(sp.status ?? '') ? sp.status! : 'all'} on={sp.on} />}{view === 'repeating' && <Repeating on={sp.on} />}{view === 'invoices' && <SentInvoices on={sp.on} />}{view === 'payments' && <Payments />}{view === 'rates' && <RatesView />}{view === 'reconcile' && <Reconcile />}
  </>);
}

async function BillsView({ status, on }: { status: string; on?: string }) {
  const [d, me] = await Promise.all([read<Bills>('admin', 'books', { view: 'bills', status }), getSession()]), owner = me?.role === 'super_admin', path = `${P}?view=bills&status=${status}`, today = torontoToday();
  return (<>
    <Tiles items={[{ k: 'Waiting for approval', v: d.waiting, href: `${P}?view=bills&status=waiting`, warn: d.waiting > 0 }, { k: 'Approved, not paid', v: d.unpaid, href: `${P}?view=bills&status=approved` }]} />
    <section className="panel"><h2>Add a bill or a receipt</h2><p className="hint">A photo or a PDF, up to 15 MB. A second Admin approves it, then it is posted by itself. A bill in another currency waits for the rate of its day.</p>
      <BillForm><div className="gf">
        <F id="b-f" label="The file (JPEG, PNG or PDF)" wide><input className="input" name="file" type="file" accept="image/jpeg,image/png,application/pdf" required /></F>
        <F id="b-s" label="Supplier"><input className="input" name="supplier" required minLength={2} maxLength={120} /></F><F id="b-n" label="Bill number (optional)"><input className="input" name="bill_no" maxLength={60} /></F><F id="b-d" label="Date on the bill"><input className="input" name="bill_on" type="date" max={today} required /></F>
        <F id="b-t" label="Total, tax included"><input className="input" name="total" inputMode="decimal" placeholder="113.00" required /></F><F id="b-x" label="GST/HST in it"><input className="input" name="tax" inputMode="decimal" placeholder="13.00" /></F><F id="b-c" label="Currency"><input className="input" name="currency" defaultValue={d.currency} pattern="[A-Za-z]{3}" maxLength={3} required /></F>
        <F id="b-a" label="What it was for"><select className="input" name="account" required defaultValue=""><option value="">Choose</option>{(d.accounts ?? []).map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</select></F>
        <F id="b-p" label="Paid from"><select className="input" name="paid_from" defaultValue=""><option value="">Not paid yet</option><option value="1010">Bank account</option><option value="1100">Crypto wallet</option></select></F><F id="b-o" label="Paid on (if paid)"><input className="input" name="paid_on" type="date" max={today} /></F>
        <F id="b-m" label="Note (optional)" wide><input className="input" name="note" maxLength={500} /></F>
        <label className="check wide"><input type="checkbox" name="tax_claim" defaultChecked /> Claim the GST/HST back (the bill shows the supplier&apos;s tax number)</label></div></BillForm></section>
    <nav className="tabs" aria-label="Status">{([['all', 'All'], ['waiting', 'Waiting'], ['approved', 'Approved'], ['declined', 'Declined']] as const).map(([v, l]) => <Link key={v} href={`${P}?view=bills&status=${v}`} aria-current={v === status ? 'page' : undefined}>{l}</Link>)}</nav>
    {!d.rows.length && <p className="empty">{status === 'all' ? 'No bills yet. Add the first one above.' : 'No bills with this status.'}</p>}
    {askedFirst(d.rows, on).map((x) => <section className="panel" key={x.id}><h2>{x.supplier}: {money(x.total_cents, x.currency)} <span className={`badge badge--${x.status === 'approved' ? 'ok' : x.status === 'waiting' ? 'queued' : 'off'}`}>{x.status}</span></h2>
      <ul className="facts-line"><li>{longDay(day(x.bill_on))}</li>{x.bill_no && <li>Number <b>{x.bill_no}</b></li>}<li>{x.account}</li><li>GST/HST <b>{money(x.tax_cents, x.currency)}</b>{x.tax_cents > 0 && !x.tax_claim ? ', not claimed' : ''}</li><li>{x.paid_on ? `Paid ${longDay(day(x.paid_on))} from the ${x.paid_from === '1100' ? 'crypto wallet' : 'bank account'}` : 'Not paid yet'}</li><li>{x.plan_id ? 'Came by itself, set up by' : 'Added by'} {x.by ?? 'a former member'}</li>{x.decider && <li>Decided by {x.decider}</li>}{x.status === 'approved' && <li>{x.booked ? 'In the books' : 'Goes into the books within a minute, once its rate is known'}</li>}</ul>
      {x.note && <p>{x.note}</p>}{x.decision_note && <p className="hint">Note: {x.decision_note}</p>}
      <div className="row">{x.file_type ? <a className="btn btn--sm" href={`${P}/file?id=${x.id}`} download>Download the file</a> : <BillForm submit="Add the receipt" className="inline"><input type="hidden" name="id" value={x.id} /><input className="input" name="file" type="file" aria-label="The receipt (JPEG, PNG or PDF)" accept="image/jpeg,image/png,application/pdf" required /></BillForm>}
        {x.status === 'waiting' && <>{x.mine && !owner ? <p className="hint">Another Admin approves a bill you entered.</p> : <Do tier="admin" name="bill_decide" path={path} set={{ id: x.id, to: 'approved' }} submit="Approve" done="Approved." />}<Do tier="admin" name="bill_decide" path={path} set={{ id: x.id, to: 'declined' }} submit="Decline" done="Declined."><input className="input" name="note" aria-label="Why" placeholder="Why" required minLength={3} maxLength={300} /></Do></>}
        {x.status === 'approved' && !x.paid_on && <Do tier="admin" name="bill_paid" path={path} set={{ id: x.id }} submit="Mark as paid" done="Saved."><select className="input" name="paid_from" aria-label="Paid from"><option value="1010">Bank account</option><option value="1100">Crypto wallet</option></select><input className="input" name="paid_on" type="date" aria-label="Paid on" defaultValue={today} max={today} /></Do>}</div></section>)}
  </>);
}

async function RatesView() {
  const d = await read<Rates>('admin', 'books', { view: 'rates' }), path = `${P}?view=rates`;
  return (<>
    <p>The books are kept in {d.currency}. Card money is in US dollars and is valued at the rate of its own day. {d.usd_tokens} count as US dollars.</p>
    {d.missing.length > 0 && <section className="panel" role="alert"><h2>Rates to add</h2><ul>{d.missing.map((m) => <li key={m.base}>{m.events} {m.events === 1 ? 'entry waits' : 'entries wait'} for the {m.base} to {d.currency} rate, from {longDay(day(m.first_day))} to {longDay(day(m.last_day))}.</li>)}</ul><p className="hint">Nothing is guessed: these entries are posted within a minute after the rate is in.</p></section>}
    <section className="panel"><h2>Type a rate</h2>
      <Do tier="admin" name="fx_save" path={path} submit="Save the rate" done="Saved." inline={false}><div className="gf"><F id="fx-d" label="Day"><input className="input" name="day" type="date" max={torontoToday()} defaultValue={d.missing[0] ? day(d.missing[0].first_day) : torontoToday()} required /></F><F id="fx-b" label="Currency"><input className="input" name="base" defaultValue={d.missing[0]?.base ?? 'USD'} pattern="[A-Za-z]{3}" maxLength={3} required /></F><F id="fx-r" label={`What 1 of it is worth in ${d.currency}`}><input className="input" name="rate" inputMode="decimal" required /></F>
        <label className="check wide"><input type="checkbox" name="b:sure" /> I checked it: this rate really is far from the days around it</label></div></Do></section>
    <section className="panel"><h2>Where rates come from</h2>
      <Do tier="admin" name="fx_source_set" path={path} submit="Save" done="Saved."><label className="sr" htmlFor="fx-s">Source</label><select className="input" id="fx-s" name="source" defaultValue={d.source}><option value="typed">An Admin types them</option><option value="bank_of_canada">Bank of Canada, daily, free (US dollars only)</option></select></Do>
      <p className="hint">A typed rate always wins. If the public source has no rate for a day, a to do asks for it.</p></section>
    <h2>Stored rates</h2>
    <Table rows={d.rows} rowKey={(r) => `${r.day}${r.base}`} empty="No rates yet. Add the first one above." cols={[{ label: 'Day', cell: (r) => <N>{day(r.day)}</N> }, { label: 'Rate', cell: (r) => <N>1 {r.base} = {Number(r.rate).toFixed(4)} {r.quote}</N> }, { label: 'From', cell: (r) => (r.source === 'typed' ? `Typed${r.by ? ` by ${r.by}` : ''}` : 'Bank of Canada') }]} />
  </>);
}

async function Reconcile() {
  const d = await read<Rec>('admin', 'books', { view: 'reconcile' }), c = d.currency;
  return (<>
    <Tiles items={[{ k: 'Entries waiting to post', v: d.waiting, warn: d.waiting > 0 }, { k: 'Waiting for a rate', v: d.missing, href: `${P}?view=rates`, warn: d.missing > 0 }, { k: 'Could not be posted', v: d.failed, warn: d.failed > 0 }]} />
    <h2>Card ledger beside the books</h2>
    <p className="hint">Up to last night. The books hold each day at that day&apos;s rate, so the last two columns differ a little when the rate moves. {d.today_open} card {d.today_open === 1 ? 'entry' : 'entries'} from today post tonight.</p>
    <Table list={{ tools: false }} rows={d.card} rowKey={(r) => r.code} empty="No card money yet." cols={[{ label: 'Account', cell: (r) => <span className="cell-text">{r.code} {r.name}</span> }, { label: 'Card ledger', cell: (r) => <N>{money(r.usd_cents, 'USD')}</N> }, { label: "At today's rate", cell: (r) => <N>{r.today_cents === null ? 'no rate yet' : money(r.today_cents, c)}</N> }, { label: 'In the books', cell: (r) => <N>{money(r.book_cents, c)}</N> }]} />
    <section className="panel"><h2>Card issuer</h2>{d.issuer ? <><ul className="facts-line"><li>Our cardholder balances <b>{money(d.issuer.balances_cents, 'USD')}</b></li><li>Held <b>{money(d.issuer.holds_cents, 'USD')}</b></li><li>Issuer says <b>{d.issuer.issuer_cents === null ? 'no figure' : money(d.issuer.issuer_cents, 'USD')}</b></li><li>Differences <b>{d.issuer.mismatches}</b></li><li>Top-ups on the way <b>{d.issuer.pending_topups}</b></li></ul><p className="hint">Checked {stop(when(d.issuer.at))}</p></> : <p className="empty">The nightly check with the issuer has not run yet.</p>}</section>
    <section className="panel"><h2>Check a statement</h2><p className="hint">Type the closing balance of the bank or wallet statement. The page keeps the difference with the books on that day.</p>
      <Do tier="admin" name="books_check_save" path={`${P}?view=reconcile`} submit="Compare" done="Saved. See the difference below." inline={false}><div className="gf"><F id="ck-a" label="Account"><select className="input" name="account">{d.accounts.map((a) => <option key={a.code} value={a.code}>{a.name}: {money(a.cents, c)} now</option>)}</select></F><F id="ck-d" label="Statement date"><input className="input" name="on_day" type="date" max={torontoToday()} required /></F><F id="ck-s" label="Balance on the statement"><input className="input" name="stated" inputMode="decimal" required /></F><F id="ck-c" label="Currency"><input className="input" name="currency" defaultValue={c} pattern="[A-Za-z]{3}" maxLength={3} required /></F><F id="ck-n" label="Note (optional)" wide><input className="input" name="note" maxLength={300} /></F></div></Do></section>
    <h2>Statements checked</h2>
    <Table rows={d.checks} rowKey={(r) => r.id} empty="No statement checked yet." cols={[{ label: 'Day', cell: (r) => <N>{day(r.on_day)}</N> }, { label: 'Account', cell: (r) => <span className="cell-text">{r.name}</span> }, { label: 'Statement', cell: (r) => <N>{money(r.stated_cents, r.stated_currency)}</N> }, { label: 'Books', cell: (r) => <N>{money(r.book_cents, c)}</N> },
      { label: 'Difference', cell: (r) => (r.stated_base_cents === r.book_cents ? <span className="badge badge--ok">Matches</span> : <N><span className="neg">{money(r.stated_base_cents - r.book_cents, c)}</span></N>) }, { label: 'Note', cell: (r) => <span className="cell-text">{r.note}</span> }, { label: 'By', cell: (r) => r.by }]} />
  </>);
}
