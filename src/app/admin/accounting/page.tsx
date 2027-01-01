import Link from 'next/link';
import { Do, Head, Table } from '@/features/portal/ui';
import { VIEWS, isDay, isView, ledgerTables } from '@almash/kit/ledger';
import { isoDay } from '@almash/kit/time';
import { read } from '@/lib/server/session';
import { dbMessage } from '@/lib/db/repo';

// Accounting (the in-house ledger): every concierge invoice, referral commission and commission payment is posted as a
// balanced entry within a minute, once. Admins read the trial balance, profit and loss, balance sheet, general ledger,
// GST/HST return and what is owed to partners, write manual entries, close months and download any view as CSV or PDF.
export const dynamic = 'force-dynamic';
type R = Record<string, unknown>;
const LINES = [1, 2, 3, 4];
const P = '/admin/accounting';
export default async function Accounting({ searchParams }: { searchParams: Promise<{ view?: string; from?: string; to?: string; account?: string }> }) {
  const sp = await searchParams;
  const view = isView(sp.view ?? '') ? sp.view! : 'tb';
  const q = { view, ...(isDay(sp.from ?? '') ? { from: sp.from } : {}), ...(isDay(sp.to ?? '') ? { to: sp.to } : {}), ...(sp.account && /^\d{4}$/.test(sp.account) ? { account: sp.account } : {}) };
  let d: R | null = null, error = '';
  try { d = await read<R>('admin', 'accounting', q); } catch (e) { error = dbMessage(e); }
  const qs = (k: string, more: Record<string, string> = {}) => new URLSearchParams({ view: k, from: String(d?.from ?? ''), to: String(d?.to ?? ''), ...more }).toString();
  const accounts = Array.isArray(d?.accounts) ? (d.accounts as Array<{ code: string; name: string }>) : [];
  const periods = Array.isArray(d?.periods) ? (d.periods as Array<{ month: string; closed_at: string; by: string | null }>) : [];
  return (<>
    <Head title="Accounting" purpose={`PiggyBank keeps its own books, in ${String(d?.currency ?? 'CAD')} and by Toronto dates.`} more="Every concierge invoice, referral commission and commission payment is posted as a balanced entry within a minute, once." />
    <nav className="tabs" aria-label="Accounting views">{Object.entries(VIEWS).map(([k, label]) => <Link key={k} href={`${P}?${qs(k)}`} aria-current={k === view ? 'page' : undefined}>{label}</Link>)}</nav>
    <form className="row row--form" method="get" action={P}>
      <input type="hidden" name="view" value={view} />
      {view === 'tb' || view === 'bs' ? null : <label className="field"><span>From</span><input className="input" type="date" name="from" defaultValue={String(d?.from ?? '')} /></label>}
      <label className="field"><span>{view === 'tb' || view === 'bs' ? 'As of' : 'To'}</span><input className="input" type="date" name="to" defaultValue={String(d?.to ?? '')} /></label>
      {view === 'gl' ? <label className="field"><span>Account (blank: all)</span><input className="input" name="account" inputMode="numeric" maxLength={4} defaultValue={sp.account ?? ''} placeholder="2000" /></label> : null}
      <button className="btn btn--sm" type="submit">Show</button>
      {d ? <><a className="btn btn--sm" href={`${P}/export?${qs(view, { format: 'csv', ...(sp.account ? { account: sp.account } : {}) })}`}>Download CSV</a>
        <a className="btn btn--sm" href={`${P}/export?${qs(view, { format: 'pdf', ...(sp.account ? { account: sp.account } : {}) })}`}>Download PDF</a></> : null}
    </form>
    {error ? <p className="note" role="alert">{error}</p> : null}
    {d && view === 'journal' && Number(d.problems) > 0 ? <p className="note" role="alert">{Number(d.problems)} money events could not be posted. They are on the to do list.</p> : null}
    {d ? ledgerTables(d, false, { party: 'Partner', payee: 'Partner' }).map((x) => <section key={x.title}><h2>{x.title}</h2>
      <Table list={{ tools: false }} rows={x.rows} rowKey={(r) => r.join('|')} empty="Nothing in this period." cols={x.head.map((h, i) => ({ label: h || ' ', cell: (r: string[]) => r[i] ?? '' }))} /></section>) : null}
    {d && view === 'journal' ? <>
      <h2>Write a manual entry</h2>
      <p className="hint">For bank or wallet fees, GST/HST paid on bills (account 1300), a remittance to the CRA or an opening balance. Debits must equal credits. To correct an entry, reverse it.</p>
      <Do tier="admin" name="ledger_entry" path={`${P}?view=journal`} submit="Post the entry" done="Posted." inline={false}>
        <div className="row"><label className="field"><span>Date</span><input className="input" type="date" name="posted_on" /></label>
          <label className="field"><span>What it is for</span><input className="input" name="memo" required minLength={2} maxLength={300} /></label>
          <label className="field"><span>Reference (optional)</span><input className="input" name="ref" maxLength={80} /></label></div>
        {LINES.map((i) => <div className="row" key={i}><label className="field"><span>Account {i}</span><select className="input" name={`account_${i}`} defaultValue=""><option value="">None</option>{accounts.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}</option>)}</select></label>
          <label className="field"><span>Debit {i}</span><input className="input" name={`debit_${i}`} inputMode="decimal" /></label><label className="field"><span>Credit {i}</span><input className="input" name={`credit_${i}`} inputMode="decimal" /></label></div>)}
      </Do>
      <h2>Reverse a manual entry</h2>
      <Do tier="admin" name="ledger_entry" path={`${P}?view=journal`} set={{ action: 'reverse' }} submit="Reverse it" done="Reversed with a new entry." confirm="A new entry cancels this one out. Both stay in the books."><label className="field"><span>Entry number</span><input className="input" name="id" inputMode="numeric" required /></label></Do>
      <h2>Close a month</h2>
      <p className="hint">A closed month takes no manual entries; anything the site posts for it lands on the first open day after. Close a month once the wallet and bank records match.</p>
      <Do tier="admin" name="ledger_period" path={`${P}?view=journal`} submit="Close the month" done="Closed." confirm="Entries dated in a closed month are refused until an Admin opens it again."><label className="field"><span>Month (any day in it)</span><input className="input" type="date" name="month" required /></label></Do>
      <Table list={{ tools: false }} rows={periods} rowKey={(p) => p.month} empty="No month is closed yet." cols={[{ label: 'Month', cell: (p) => String(p.month).slice(0, 7) }, { label: 'Closed', cell: (p) => isoDay(String(p.closed_at)) }, { label: 'By', cell: (p) => p.by ?? '' }]} />
      {periods.length ? <Do tier="admin" name="ledger_period" path={`${P}?view=journal`} set={{ action: 'reopen' }} submit="Reopen">
        <label className="field"><span>Month</span><select className="input" name="month">{periods.map((p) => <option key={p.month} value={p.month}>{String(p.month).slice(0, 7)}</option>)}</select></label></Do> : null}
    </> : null}
  </>);
}
