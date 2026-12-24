import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Empty, Footer, Op, Section } from '@/features/card/ui';
import { day, usd } from '@/features/card/format';

export const metadata = { title: 'Subscriptions' };
interface Sub { merchant_id: string; merchant: string; times: number; last_cents: number; before_cents: number | null; last_at: string; next_at: string; yearly: boolean; card_id: string | null; card: string | null; blocked: boolean; in_pause: boolean }
interface D { pause_until: string | null; balance_cents: number; month_cents: number; year_cents: number; next_7d_cents: number; rows: Sub[] }
const P = '/account/subscriptions';

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<>
    <h1>Subscriptions</h1>
    <nav className="tabs" aria-label="More about your payments"><Link href="/account/transactions">All</Link><Link href="/account/spending">Spending</Link><Link href={P} aria-current="page">Subscriptions</Link></nav>
    <Suspense fallback={<SkelCard />}><Body h={h} /></Suspense>
    <Footer />
  </>);
}
async function Body({ h }: { h: Holder }) {
  const d = await hGet<D>(h, 'subscriptions'), on = d.rows.filter((r) => !r.blocked), off = d.rows.filter((r) => r.blocked);
  if (!d.rows.length) return <><Empty text="No subscriptions found yet. When the same shop charges you every month or every year, it shows up here after the second payment." />
    <p className="hint">Starting one? <Link href="/account/cards#new">Make a card locked to one shop</Link> with a monthly limit.</p></>;
  return (<>
    <div className="card"><p className="hint" style={{ margin: 0 }}>Every month</p><p className="big-n">{usd(d.month_cents)}</p><p className="muted">That is {usd(d.year_cents)} a year.</p>
      {d.next_7d_cents > d.balance_cents ? <p className="alert">{usd(d.next_7d_cents)} is due in the next 7 days and your balance is {usd(d.balance_cents)}. <Link href="/account/topup">Top up</Link></p> : d.next_7d_cents > 0 && <p>{usd(d.next_7d_cents)} is due in the next 7 days. Your balance covers it.</p>}</div>
    <Section title="Active">{on.length ? on.map((s) => { const up = s.before_cents !== null && s.last_cents > s.before_cents; return <article key={s.merchant_id} className="panel">
      <div className="between"><h3 style={{ margin: 0 }}>{s.merchant}</h3><strong className="money">{usd(s.last_cents)} {s.yearly ? 'a year' : 'a month'}</strong></div>
      <p className="muted">Next around {day(s.next_at)}{s.card ? `, from ${s.card}` : ''}</p>
      {up && <p className="alert is-info">Went up from {usd(s.before_cents)} to {usd(s.last_cents)}.</p>}
      {!h.view_as && <div className="row"><ActionForm action={cardAct} submit="Block it" className="inline" quiet><Op op="merchant_block" path={P} set={{ merchant_id: s.merchant_id, on: true }} /></ActionForm>
        <ActionForm action={cardAct} submit={s.in_pause ? 'Stop it in a pause' : 'Allow it in a pause'} className="inline" quiet><Op op="sub_allow" path={P} set={{ merchant_id: s.merchant_id, on: !s.in_pause }} /></ActionForm></div>}
      {s.in_pause && <p className="hint">Paid also while your cards are paused.</p>}</article>; }) : <p className="muted">None right now.</p>}</Section>
    {off.length > 0 && <Section title="Blocked"><ul className="plain card">{off.map((s) => <li key={s.merchant_id} className="between"><span>{s.merchant}</span>{!h.view_as && <ActionForm action={cardAct} submit={`Allow ${s.merchant}`} className="inline" quiet><Op op="merchant_block" path={P} set={{ merchant_id: s.merchant_id, on: false }} /></ActionForm>}</li>)}</ul></Section>}
    <p className="hint" style={{ marginTop: 20 }}>Blocking stops the next payment. It does not cancel the contract: cancel with the shop too.</p>
  </>);
}
