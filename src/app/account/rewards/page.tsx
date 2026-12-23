import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Countdown } from '@/features/card/client';
import { CardNav, Empty, Footer, Progress, Section } from '@/features/card/ui';
import { at, future, label, pts, usd } from '@/features/card/format';

export const metadata = { title: 'Rewards' };
interface R { available: number; pending: number; value_cents: number; min: number; point_cents: number; concierge_x: number; merch_x: number; hold: string | null; unlock_days: number; rate: number;
  lots: Array<{ id: number; source: string; pts: number; state: string; available_at: string | null; at: string; merchant: string | null }>; moves: Array<{ delta: number; kind: string; at: string; note: string | null }>;
  redemptions: Array<{ id: string; kind: string; points: number; value_cents: number; status: string; undo_until: string | null; at: string; item: string | null }> }

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p className="kicker">Your account</p><h1>Rewards</h1><CardNav here="/account/rewards" /><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const r = await hGet<R>(h, 'rewards');
  const unlocked = r.available >= r.min && !r.hold;
  const per = (x: number) => usd(Math.floor(r.min * r.point_cents * x));
  return (<>
    <div className="card"><p className="hint">Ready to use</p><p className="money money--big">{pts(r.available)} pts</p><p className="muted">Worth {usd(r.value_cents)} as card balance · {pts(r.pending)} pending</p>
      <p className="hint">One point is worth {r.point_cents} cents. You earn {r.rate} points per dollar of settled spend; points unlock {r.unlock_days} days after a purchase settles. Points are never paid out as crypto or cash.</p></div>
    {r.hold && <p className="alert" role="status">Your points are on review: {r.hold} They are safe; a person will tell you the outcome.</p>}
    {!unlocked && !r.hold && <Progress value={r.available} max={r.min} text={`Points unlock at ${pts(r.min)} (${per(1)}). ${pts(Math.max(r.min - r.available, 0))} to go.`} />}
    {!h.view_as && unlocked && <Section title="Use your points">
      <dl className="kv"><dt>Card balance</dt><dd>{per(1)} for {pts(r.min)} pts</dd><dt>Concierge</dt><dd>{per(r.concierge_x)} for {pts(r.min)} pts ({r.concierge_x}x)</dd><dt>Merch</dt><dd>{per(r.merch_x)} for {pts(r.min)} pts</dd></dl>
      <ActionForm action={cardAct} submit="Add to my card balance"><input type="hidden" name="_op" value="redeem" /><input type="hidden" name="_path" value="/account/rewards" />
        <div className="field"><label className="label" htmlFor="pts">Points</label><input className="input" id="pts" name="n:points" inputMode="numeric" pattern="[0-9]+" required defaultValue={r.available} /></div>
        <div className="field"><label className="label" htmlFor="rpin">PIN (only above $500)</label><input className="input" id="rpin" name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" /></div>
        <p className="hint">You can undo it for 10 minutes while the credit is unspent.</p></ActionForm>
      <p className="hint">Concierge: choose points when you pay a concierge quote. Merch: <ActionForm action={cardAct} submit="Ask for merch" className="inline" small><input type="hidden" name="_op" value="redeem_merch" /><input type="hidden" name="_path" value="/account/rewards" />
        <label className="sr" htmlFor="item">Item</label><input className="input" id="item" name="item" placeholder="Pig plush" required maxLength={120} /><label className="sr" htmlFor="mpts">Points</label><input className="input" id="mpts" name="n:points" inputMode="numeric" required defaultValue={r.min} /></ActionForm></p>
    </Section>}
    <Section title="Redeemed">
      {r.redemptions.length ? <ul className="stack">{r.redemptions.map((x) => <li key={x.id}>{at(x.at)}: {pts(x.points)} pts, {usd(x.value_cents)} {label(x.kind)}{x.item ? ` (${x.item})` : ''} · {label(x.status)}
        {!h.view_as && x.status === 'done' && future(x.undo_until) && <span className="ok-note" role="status">Redeemed {usd(x.value_cents)}. Undo in <Countdown until={x.undo_until ?? ''} />
          <ActionForm action={cardAct} submit="Undo" className="inline" small><input type="hidden" name="_op" value="redeem_undo" /><input type="hidden" name="_path" value="/account/rewards" /><input type="hidden" name="id" value={x.id} /></ActionForm></span>}</li>)}</ul>
        : <p className="muted">Nothing redeemed yet.</p>}
    </Section>
    <Section title="Earned">
      {r.lots.length ? <div className="scroll"><table className="tbl"><thead><tr><th scope="col">When</th><th scope="col">From</th><th scope="col">Points</th><th scope="col">State</th></tr></thead><tbody>
        {r.lots.map((l) => <tr key={l.id}><td>{at(l.at)}</td><td>{l.merchant ?? label(l.source)}</td><td className="num">{pts(l.pts)}</td><td>{l.state === 'confirmed' && l.available_at ? `Usable from ${at(l.available_at)}` : label(l.state)}</td></tr>)}</tbody></table></div>
        : <Empty text="No points yet. Every dollar you spend earns points." href="/account/tier" cta="See how" />}
    </Section>
  </>);
}
