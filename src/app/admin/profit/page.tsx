import Link from 'next/link';
import { Head, Table, Tiles } from '@/features/portal/ui';
import { F, day, longDay, money } from '@/features/growth/fields';
import { dbMessage } from '@/lib/db/repo';
import { read } from '@/lib/server/session';

// Profit per cardholder and overall, from the rows of the card ledger only. What is not recorded is named, never estimated.
interface D { from: string | null; to: string; sort: string; total: { holders: number; revenue: number; cost: number; profit: number; concierge: number; topped: number; spent: number; losing: number }; parts: Record<string, number>;
  rows: Array<{ id: string; who: string; joined: string; topped: number; spent: number; revenue: number; cost: number; profit: number; concierge: number }>; cohorts: Array<{ month: string; signed_up: number; topped_up: number; revenue: number; cost: number; profit: number; by_month: Array<number | null> | null }>;
  books: { revenue_cents: number; expense_cents: number; net_cents: number; currency: string }; points_owed_cents: number }
const PARTS: Array<[string, string]> = [['fees', 'Card fees'], ['tiers', 'Paid tiers'], ['rewards', 'Rewards paid out'], ['referrals', 'Referral rewards'], ['adjust', 'Corrections by staff']];
const SORTS: Array<[string, string]> = [['profit', 'Highest profit'], ['loss', 'Biggest loss'], ['revenue', 'Most income'], ['cost', 'Most cost'], ['topped', 'Most topped up']];
const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
const M = ({ c, cur = 'USD' }: { c: number; cur?: string }) => <span className={`num${c < 0 ? ' neg' : ''}`}>{money(c, cur)}</span>;
const margin = (r: number, p: number) => (r > 0 ? `${((p / r) * 100).toFixed(1)}%` : 'no income yet');
export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; sort?: string; q?: string }> }) {
  const sp = await searchParams, sort = SORTS.some(([v]) => v === sp.sort) ? sp.sort! : 'profit', q = (sp.q ?? '').slice(0, 80);
  let d: D | null = null, error = '';
  try { d = await read<D>('admin', 'profit', { ...(isDay(sp.from) ? { from: sp.from } : {}), ...(isDay(sp.to) ? { to: sp.to } : {}), sort, ...(q ? { q } : {}) }); } catch (e) { error = dbMessage(e); }
  return (<>
    <Head title="Profit" purpose="What the card earns and costs, in total and for each cardholder, from the entries of the card ledger. Test accounts are left out." />
    <form method="get" action="/admin/profit"><div className="gf"><F id="pf-f" label="From (empty: the start)"><input className="input" type="date" name="from" defaultValue={day(d?.from) || sp.from} /></F><F id="pf-t" label="To"><input className="input" type="date" name="to" defaultValue={day(d?.to) || sp.to} /></F><F id="pf-s" label="Order"><select className="input" name="sort" defaultValue={sort}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></F><F id="pf-q" label="Find a cardholder"><input className="input" name="q" defaultValue={q} /></F></div><button className="btn btn--sm" type="submit">Show</button></form>
    {error && <p className="alert" role="alert">{error}</p>}
    {d && <>
      <Tiles items={[{ k: 'Income', v: money(d.total.revenue, 'USD') }, { k: 'Costs', v: money(d.total.cost, 'USD') }, { k: 'Profit', v: money(d.total.profit, 'USD') }, { k: 'Margin', v: margin(d.total.revenue, d.total.profit) }, { k: 'Cardholders with card money', v: d.total.holders }, { k: 'Cost more than they bring', v: d.total.losing, warn: d.total.losing > 0 }]} />
      <section className="panel"><h2>What it is made of</h2><dl className="kv">{PARTS.map(([k, l]) => <div key={k} style={{ display: 'contents' }}><dt>{l}</dt><dd><M c={d.parts[k] ?? 0} /></dd></div>)}<dt>Concierge paid from the card balance</dt><dd><M c={d.total.concierge} /> <span className="hint">not counted in the profit</span></dd><dt>Rewards points still to be used</dt><dd><M c={d.points_owed_cents} /> <span className="hint">not counted in the profit</span></dd></dl>
        <p className="hint">Two things are not recorded anywhere yet, so they are not in these numbers: the share of each purchase the card network pays, and what the team pays to deliver a concierge order. That is why concierge sales stand apart.</p>
        <p>The whole company in the books, all costs included: <M c={d.books.net_cents} cur={d.books.currency} />. <Link href="/admin/accounting?view=pl">See profit and loss</Link></p></section>
      <h2>By cardholder</h2>
      <Table rows={d.rows} rowKey={(r) => r.id} empty={q ? 'No cardholder matches.' : 'No card money in this time yet.'} cols={[{ label: 'Cardholder', cell: (r) => <Link className="cell" href={`/staff/cardholders/${r.id}`}>{r.who}</Link> }, { label: 'Joined', cell: (r) => <span className="num">{day(r.joined)}</span> }, { label: 'Topped up', cell: (r) => <M c={r.topped} /> }, { label: 'Spent', cell: (r) => <M c={r.spent} /> }, { label: 'Income', cell: (r) => <M c={r.revenue} /> }, { label: 'Costs', cell: (r) => <M c={r.cost} /> }, { label: 'Profit', cell: (r) => <M c={r.profit} /> }, { label: 'Margin', cell: (r) => <span className="num">{r.revenue > 0 ? margin(r.revenue, r.profit) : ''}</span> }]} />
      {d.rows.length === 100 && <p className="hint">The first 100 are shown. Use the search to find others.</p>}
      <h2>By the month people joined</h2>
      <p className="hint">Profit so far from everybody who joined in a month, at the end of each month after it. All time, whatever dates are chosen above.</p>
      <div className="cohort"><Table rows={d.cohorts} rowKey={(c) => c.month} empty="Nobody has joined yet." cols={[{ label: 'Joined in', cell: (c) => longDay(day(c.month)).replace(/ 1,/, '') }, { label: 'People', cell: (c) => <span className="num">{c.signed_up}</span> }, { label: 'Topped up', cell: (c) => <span className="num">{c.topped_up}</span> }, { label: 'Profit so far', cell: (c) => <M c={c.profit} /> },
        ...[0, 1, 2, 3, 4, 5].map((i) => ({ label: i === 0 ? 'First month' : `Month ${i + 1}`, cell: (c: D['cohorts'][number]) => (c.by_month?.[i] == null ? '' : <M c={c.by_month[i]!} />) }))]} /></div>
    </>}
  </>);
}
