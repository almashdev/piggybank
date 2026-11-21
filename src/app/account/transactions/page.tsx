import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelCard, SkelTable } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { CardNav, Empty, Footer, Money, Section, TxRows, type TxJson } from '@/features/card/ui';
import { usd } from '@/features/card/format';

export const metadata = { title: 'Payments' };
interface Q { q?: string; status?: string; category?: string; from?: string; to?: string; page?: string }
interface Spend { month: string; total_cents: number; previous_cents: number; categories: Array<{ category: string; cents: number }>; merchants: Array<{ merchant: string; cents: number; count: number }>;
  subscriptions: Array<{ merchant: string; merchant_id: string; months: number; last_cents: number }>; fees_year_cents: number }

export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const sp = await searchParams;
  return (<>
    <p className="kicker">Your account</p><h1>Payments</h1>
    <CardNav here="/account/transactions" />
    <Suspense fallback={<SkelCard />}><SpendBox h={h} /></Suspense>
    <Suspense fallback={<SkelTable rows={10} />}><List h={h} sp={sp} /></Suspense>
    <Footer />
  </>);
}

async function SpendBox({ h }: { h: Holder }) {
  const s = await hGet<Spend>(h, 'spend');
  const delta = s.total_cents - s.previous_cents, max = Math.max(...s.categories.map((c) => c.cents), 1);
  return (<Section title={`This month: ${usd(s.total_cents)}`}>
    <p className="muted">{s.previous_cents ? `${delta >= 0 ? 'Up' : 'Down'} ${usd(Math.abs(delta))} on last month.` : 'Nothing spent last month.'} Fees paid this year: <Money cents={s.fees_year_cents} /> (only the funding fee).</p>
    {s.categories.length > 0 && <div className="stack">{s.categories.map((c) => <div key={c.category}><div className="row" style={{ justifyContent: 'space-between' }}><span>{c.category}</span><Money cents={c.cents} /></div>
      <div className="progress" aria-hidden="true"><span style={{ width: `${Math.round((c.cents / max) * 100)}%` }} /></div></div>)}</div>}
    {s.merchants.length > 0 && <p className="hint">Top merchants: {s.merchants.slice(0, 3).map((m) => `${m.merchant} ${usd(m.cents)}`).join(' · ')}</p>}
    {s.subscriptions.length > 0 && <><h3>Repeat payments we noticed</h3><ul>{s.subscriptions.map((x) => <li key={x.merchant_id}>{x.merchant}: {usd(x.last_cents)} last time, {x.months} months. Block it in Cards if you no longer want it.</li>)}</ul></>}
  </Section>);
}

async function List({ h, sp }: { h: Holder; sp: Q }) {
  const page = Math.max(Number(sp.page ?? 1) || 1, 1);
  const r = await hGet<{ total: number; rows: TxJson[]; categories: string[] }>(h, 'txs', { q: sp.q ?? '', status: sp.status ?? '', category: sp.category ?? '', from: sp.from ?? '', to: sp.to ?? '', limit: 50, offset: (page - 1) * 50 });
  const month = new Date().toISOString().slice(0, 7);
  return (<Section title="All payments">
    <form className="row" role="search" method="get">
      <div className="field"><label className="label" htmlFor="q">Merchant</label><input className="input" id="q" name="q" defaultValue={sp.q ?? ''} /></div>
      <div className="field"><label className="label" htmlFor="st">Status</label><select className="input" id="st" name="status" defaultValue={sp.status ?? ''}><option value="">Any</option><option value="pending">Pending</option><option value="settled">Settled</option><option value="declined">Declined</option><option value="reversed">Released</option></select></div>
      <div className="field"><label className="label" htmlFor="cat">Category</label><select className="input" id="cat" name="category" defaultValue={sp.category ?? ''}><option value="">Any</option>{r.categories.map((c) => <option key={c}>{c}</option>)}</select></div>
      <div className="field"><label className="label" htmlFor="from">From</label><input className="input" id="from" name="from" type="date" defaultValue={sp.from ?? ''} /></div>
      <div className="field"><label className="label" htmlFor="to">To</label><input className="input" id="to" name="to" type="date" defaultValue={sp.to ?? ''} /></div>
      <button className="btn btn--sm" type="submit">Filter</button></form>
    {r.rows.length ? <TxRows rows={r.rows} /> : <Empty text="No payments match. Your first tap will show up here in seconds." href="/account/topup" cta="Top up" />}
    <p className="row">{page > 1 && <Link href={`?page=${page - 1}`}>Newer</Link>}{r.total > page * 50 && <Link href={`?page=${page + 1}`}>Older</Link>}</p>
    <p className="row"><a className="btn btn--sm" href={`/account/statement?month=${month}&format=csv`}>Download this month (CSV)</a><a className="btn btn--sm" href={`/account/statement?month=${month}&format=pdf`}>Statement (PDF)</a></p>
  </Section>);
}
