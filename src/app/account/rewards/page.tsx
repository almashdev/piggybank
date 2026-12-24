import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Countdown, PointsForm, Until } from '@/features/card/client';
import { Empty, Fold, Footer, Op, Progress, Section } from '@/features/card/ui';
import { at, day, future, label, pts, usd } from '@/features/card/format';
import { pointsValue } from '@/features/card/points';

export const metadata = { title: 'Points' };
interface R { available: number; pending: number; value_cents: number; min: number; point_cents: number; concierge_x: number; merch_x: number; hold: string | null; unlock_days: number; rate: number;
  lots: Array<{ id: number; source: string; pts: number; state: string; available_at: string | null; at: string; merchant: string | null }>;
  redemptions: Array<{ id: string; kind: string; points: number; value_cents: number; status: string; undo_until: string | null; at: string; item: string | null }> }

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><h1>Points</h1><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
const KIND: Record<string, string> = { statement_credit: 'to your card', concierge: 'on a concierge order', merch: 'for merch' };
async function Body({ h }: { h: Holder }) {
  const r = await hGet<R>(h, 'rewards');
  const unlocked = r.available >= r.min && !r.hold, per = (x: number) => usd(pointsValue(r.min, r.point_cents * x));
  const next = r.lots.filter((l) => l.state === 'confirmed' && future(l.available_at)).sort((a, b) => a.available_at!.localeCompare(b.available_at!))[0];
  const undo = r.redemptions.filter((x) => x.status === 'done' && x.kind !== 'concierge' && future(x.undo_until));
  return (<>
    <div className="balance"><p className="hint">Ready to use</p><p className="big-n">{pts(r.available)} points</p><p className="muted">Worth {usd(r.value_cents)} on your card</p>
      {r.pending > 0 && <p className="muted">{pts(r.pending)} more on the way{next ? `. The next ${pts(next.pts)} are ready on ${day(next.available_at)}` : ''}.</p>}</div>
    {!h.view_as && undo.map((x) => <Until key={x.id} until={x.undo_until!}><div className="panel stage" style={{ marginTop: 20 }}><p><strong>{usd(x.value_cents)} is on your card.</strong> You can undo it for <Countdown until={x.undo_until!} />.</p>
      <ActionForm action={cardAct} submit="Undo" className="inline" quiet><Op op="redeem_undo" path="/account/rewards" set={{ id: x.id }} /></ActionForm></div></Until>)}
    {r.hold && <p className="alert" role="status" style={{ marginTop: 16 }}>Your points are on review: {r.hold} They are safe. A person tells you the outcome.</p>}
    {!unlocked && !r.hold && <div style={{ marginTop: 20 }}><Progress value={r.available} max={r.min} text={`${pts(Math.max(r.min - r.available, 0))} points to go. You use ${pts(r.min)} or more at a time, worth ${per(1)}.`} /></div>}
    {!h.view_as && unlocked && <Section title="Use your points"><div className="card"><PointsForm available={r.available} min={r.min} pointCents={r.point_cents} /></div>
      <div className="card" style={{ marginTop: 16 }}><h3>Worth more on concierge orders</h3><p>{pts(r.min)} points are {per(r.concierge_x)} there, in place of {per(1)}.</p><Link className="btn" href="/account/concierge">See the offers</Link></div>
      <div style={{ marginTop: 16 }}><Fold title="Swap points for merch"><ActionForm action={cardAct} submit="Ask for it" quiet><Op op="redeem_merch" path="/account/rewards" /><div className="two"><div className="field"><label className="label" htmlFor="item">Item</label><input className="input" id="item" name="item" placeholder="Pig plush" required maxLength={120} /></div>
        <div className="field"><label className="label" htmlFor="mpts">Points</label><input className="input" id="mpts" name="n:points" inputMode="numeric" pattern="[0-9]+" required defaultValue={r.min} /></div></div><p className="hint">{pts(r.min)} points are worth {per(r.merch_x)} of merch.</p></ActionForm></Fold></div></Section>}
    <Section title="How points work"><dl className="kv card"><dt>You earn</dt><dd>{r.rate} {r.rate === 1 ? 'point' : 'points'} for each dollar you spend</dd><dt>They unlock</dt><dd>{r.unlock_days} days after a payment settles</dd><dt>They are worth</dt><dd>{r.point_cents} cents each on your card</dd><dt>They expire</dt><dd>only after 12 months with no card spend, and we remind you before</dd></dl>
      <p className="hint">Points are never paid out as crypto or cash. <Link href="/account/tier">Earn more per dollar with a higher tier</Link>.</p></Section>
    <Section title="Earned">
      {r.lots.length ? <ul className="tx">{r.lots.map((l) => <li key={l.id}><div className="tx__row"><strong>{l.merchant ?? label(l.source)}</strong><span className="money">+{pts(l.pts)}</span><small>{at(l.at)}</small><small>{l.state === 'confirmed' && l.available_at ? (future(l.available_at) ? `Ready ${at(l.available_at).split(',')[0]}` : 'Ready') : l.state === 'pending' ? 'When it settles' : label(l.state)}</small></div></li>)}</ul>
        : <Empty text="No points yet. Every dollar you spend earns points." href="/account/tier" cta="See how" />}
    </Section>
    {r.redemptions.length > 0 && <Section title="Used"><ul className="tx">{r.redemptions.map((x) => <li key={x.id}><div className="tx__row"><strong>{usd(x.value_cents)} {KIND[x.kind] ?? label(x.kind)}{x.item ? `: ${x.item}` : ''}</strong><span className="money">-{pts(x.points)}</span><small>{at(x.at)}</small><small>{label(x.status)}</small></div></li>)}</ul></Section>}
  </>);
}
