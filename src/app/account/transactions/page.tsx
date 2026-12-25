import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelTable } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { Empty, Fold, Footer, Section, TxRows, type CardJson, type TxJson } from '@/features/card/ui';
import { monthName, monthsSince } from '@/features/card/months';
import { label } from '@/features/card/format';

export const metadata = { title: 'Payments' };
interface Q { q?: string; status?: string; category?: string; from?: string; to?: string; card?: string; page?: string }
const KEYS = ['q', 'status', 'category', 'from', 'to', 'card'] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const sp = await searchParams;
  return (<>
    <h1>Payments</h1>
    <nav className="tabs" aria-label="More about your payments"><Link href="/account/transactions" aria-current="page">All</Link><Link href="/account/spending">Spending</Link><Link href="/account/subscriptions">Subscriptions</Link></nav>
    <Suspense fallback={<SkelTable rows={10} />}><List h={h} sp={sp} /></Suspense>
    <Footer />
  </>);
}

async function List({ h, sp }: { h: Holder; sp: Q }) {
  const page = Math.max(Math.floor(Number(sp.page ?? 1)) || 1, 1);
  // only what the database can read: a broken date or card in the address is left out
  const f: Record<string, string> = {};
  for (const k of KEYS) { const v = typeof sp[k] === 'string' ? sp[k].trim().slice(0, 80) : ''; if (v && !((k === 'from' || k === 'to') && !/^20\d{2}-\d{2}-\d{2}$/.test(v)) && !(k === 'card' && !/^[0-9a-f-]{36}$/.test(v))) f[k] = v; }
  const [r, c, st] = await Promise.all([hGet<{ total: number; rows: TxJson[]; categories: string[] }>(h, 'txs', { ...f, limit: 50, offset: (page - 1) * 50 }), hGet<{ cards: CardJson[] }>(h, 'cards'), hGet<{ since: string }>(h, 'statement', {})]);
  const on = Object.keys(f).length, go = (p: number) => `?${new URLSearchParams({ ...f, page: String(p) })}`;
  const months = monthsSince(st.since), years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const opt = (v: string, n: string) => <option key={v} value={v}>{n}</option>;
  return (<>
    <form className="stack" role="search" method="get" style={{ marginBottom: 20 }}>
      <div className="field"><label className="label" htmlFor="q">Find a shop</label><input className="input" id="q" name="q" type="search" defaultValue={f.q ?? ''} enterKeyHint="search" /></div>
      <Fold title="Filters" note={on - (f.q ? 1 : 0) > 0 ? `${on - (f.q ? 1 : 0)} on` : undefined} open={on - (f.q ? 1 : 0) > 0}><div className="two">
        <div className="field"><label className="label" htmlFor="st">Status</label><select className="input" id="st" name="status" defaultValue={f.status ?? ''}>{opt('', 'All')}{['pending', 'settled', 'declined', 'reversed'].map((s) => opt(s, s === 'settled' ? 'Paid' : s === 'reversed' ? 'Cancelled' : label(s)))}</select></div>
        <div className="field"><label className="label" htmlFor="cat">Kind of shop</label><select className="input" id="cat" name="category" defaultValue={f.category ?? ''}>{opt('', 'All')}{r.categories.map((x) => opt(x, x))}</select></div>
        <div className="field"><label className="label" htmlFor="card">Card</label><select className="input" id="card" name="card" defaultValue={f.card ?? ''}>{opt('', 'All')}{c.cards.map((x) => opt(x.id, x.label))}</select></div>
        <div className="field"><label className="label" htmlFor="from">From</label><input className="input" id="from" name="from" type="date" defaultValue={f.from ?? ''} /></div>
        <div className="field"><label className="label" htmlFor="to">To</label><input className="input" id="to" name="to" type="date" defaultValue={f.to ?? ''} /></div></div></Fold>
      <div className="row"><button className="btn" type="submit">Show</button>{on > 0 && <Link href="/account/transactions">Clear</Link>}</div></form>
    {r.rows.length ? <TxRows rows={r.rows} /> : on ? <Empty text="No payments match. Try fewer filters." href="/account/transactions" cta="Show all" /> : <Empty text="No payments yet. Your first tap will show up here in seconds." href="/account/topup" cta="Top up" />}
    {r.total > 50 && <p className="between" style={{ marginTop: 16 }}><span className="muted">{(page - 1) * 50 + 1} to {Math.min(page * 50, r.total)} of {r.total}</span><span className="row">{page > 1 && <Link className="btn" href={go(page - 1)}>Newer</Link>}{r.total > page * 50 && <Link className="btn" href={go(page + 1)}>Older</Link>}</span></p>}
    <Section title="Statements" id="statements"><form className="card stack" method="get" action="/account/statement">
      <p className="muted">Payments, top-ups, fees and points for any month, or a whole year for your books.</p>
      <div className="field"><label className="label" htmlFor="sm">Month or year</label><select className="input" id="sm" name="month">{months.map((m) => opt(m, monthName(m)))}{years.map((y) => opt(y, `The whole of ${y}`))}</select></div>
      <div className="row"><button className="btn" type="submit" name="format" value="pdf">Download PDF</button><button className="btn" type="submit" name="format" value="csv">Download CSV</button></div></form></Section>
  </>);
}
