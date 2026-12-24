import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { Donut } from '@/features/card/donut';
import { share } from '@/features/card/share';
import { monthName } from '@/features/card/months';
import { Empty, Footer, Money, Section } from '@/features/card/ui';
import { usd } from '@/features/card/format';

export const metadata = { title: 'Spending' };
interface Spend { month: string; total_cents: number; previous_cents: number; count: number; categories: Array<{ category: string; cents: number; previous_cents: number }>; merchants: Array<{ merchant: string; cents: number; count: number }>;
  months: Array<{ month: string; cents: number }>; fee_year: string; fees_year_cents: number }

export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const m = (await searchParams).month ?? '';
  return (<>
    <h1>Spending</h1>
    <nav className="tabs" aria-label="More about your payments"><Link href="/account/transactions">All</Link><Link href="/account/spending" aria-current="page">Spending</Link><Link href="/account/subscriptions">Subscriptions</Link></nav>
    <Suspense fallback={<SkelCard />}><Body h={h} month={/^20\d{2}-(0[1-9]|1[0-2])$/.test(m) ? m : ''} /></Suspense>
    <Footer />
  </>);
}
const change = (now: number, before: number) => (before === 0 ? (now ? 'New this month' : '') : now === before ? 'Same as the month before' : `${usd(Math.abs(now - before))} ${now > before ? 'more' : 'less'} than the month before`);
async function Body({ h, month }: { h: Holder; month: string }) {
  const s = await hGet<Spend>(h, 'spend', month ? { month: `${month}-01` } : {});
  const max = Math.max(...s.months.map((x) => x.cents), 1), now = s.categories.filter((c) => c.cents > 0), gone = s.categories.filter((c) => c.cents === 0);
  return (<>
    <div className="card"><h2>{monthName(s.month)}</h2><p className="big-n">{usd(s.total_cents)}</p>
      <p className="muted">{s.count} {s.count === 1 ? 'payment' : 'payments'}. {change(s.total_cents, s.previous_cents)}</p>
      <h3 style={{ marginTop: 24 }}>Twelve months. Pick one to see it.</h3>
      <ul className="months">{s.months.map((x) => <li key={x.month}><Link href={`/account/spending?month=${x.month}`} aria-current={x.month === s.month ? 'date' : undefined} title={`${monthName(x.month)}: ${usd(x.cents)}`} aria-label={`${monthName(x.month)}: ${usd(x.cents)}`}><span style={{ height: Math.round((x.cents / max) * 138) }} /></Link></li>)}</ul>
      <ul className="months-x" aria-hidden="true">{s.months.map((x) => <li key={x.month}>{monthName(x.month, true).slice(0, 1)}</li>)}</ul></div>
    <Section title="By kind of shop">{now.length ? <div className="card donut"><Donut total={s.total_cents} parts={share(now)} />
      <ul className="legend">{share(now).map((p) => <li key={p.name}><i style={{ background: p.colour }} aria-hidden="true" /><span>{p.name}</span><Money cents={p.cents} /><small>{Math.round((p.cents / Math.max(s.total_cents, 1)) * 100)}% · {change(p.cents, p.before)}</small></li>)}</ul></div> : <Empty text={`Nothing was paid in ${monthName(s.month)}.`} />}
      {gone.length > 0 && <p className="hint">Paid the month before, not in this one: {gone.map((c) => `${c.category} ${usd(c.previous_cents)}`).join(', ')}.</p>}</Section>
    {s.merchants.length > 0 && <Section title="Where the most went"><ul className="tx">{s.merchants.map((m) => <li key={m.merchant}><Link className="tx__row" href={`/account/transactions?${new URLSearchParams({ q: m.merchant })}`}><strong>{m.merchant}</strong><Money cents={m.cents} /><small>{m.count} {m.count === 1 ? 'payment' : 'payments'}</small></Link></li>)}</ul></Section>}
    <Section title={`Fees in ${s.fee_year}`}><div className="card"><p className="big-n"><Money cents={s.fees_year_cents} /></p><p className="muted">The funding fee on your top-ups is the only fee.</p></div></Section>
  </>);
}
