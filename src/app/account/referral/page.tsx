import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { publicSettings } from '@/server/public';
import { botLink } from '@/integrations/telegram';
import { CopyButton, ShareCard } from '@/features/card/client';
import { ActionForm } from '@/components/client';
import { cardAct } from '@/server/actions/card';
import { Empty, Footer, Op, Section, SwitchRow } from '@/features/card/ui';
import { day, label, pct, usd } from '@/features/card/format';

export const metadata = { title: 'Refer a friend' };
interface D { code: string; bps: number; active_usd: number; invited: number; active: number; month_cents: number; lifetime_cents: number; pending_cents: number;
  people: Array<{ alias: string; active: boolean; earned_cents: number }>; payouts: Array<{ cents: number; status: string; due_at: string; paid_at: string | null }> }
interface LB { month: string; on: boolean; name: string | null; me: { rank: number; active: number; earned: string } | null; prizes: string; won: Array<{ month: string; place: number; cents: number; status: string }>;
  rows: Array<{ rank: number; name: string; active: number; earned: string; avatar: number; me: boolean }> }
const PIGS = ['🐷', '🐽', '🐖', '🐗', '🌸', '⭐', '💎', '🍀'], P = '/account/referral';
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><h1>Refer a friend</h1><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const [d, s, lb] = await Promise.all([hGet<D>(h, 'refer'), publicSettings(), hGet<LB>(h, 'leaderboard')]);
  const link = s.telegram_bot ? botLink(s.telegram_bot, `ref_${d.code}`) : '';
  return (<>
    <p className="lead">You earn {pct(d.bps)} of what your friends spend with their card, for as long as they use it. It lands on your card within 2 weeks of each purchase.</p>
    <section className="card cols">{/* made for this person on request: the image optimizer cannot sign in */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="share" src="/account/referral/card" width={1080} height={1080} alt={`Your invite card with the code ${d.code}`} />
      <div className="stack"><div><p className="hint" style={{ margin: 0 }}>Your code</p><p className="big-n code">{d.code}</p></div>{link && <p className="code">{link}</p>}
        <div className="row">{link && <CopyButton text={link} label="Copy my link" />}<ShareCard src="/account/referral/card" link={link} text="Get your PiggyBank card with my link:" /></div>
        <p className="hint">A friend counts once they spend {usd(d.active_usd * 100)}. Your own accounts do not count. We never show you who they are, only an alias.</p></div></section>
    <Section title="What you earned"><p className="big-n">{usd(d.lifetime_cents)}</p><dl className="kv" style={{ marginTop: 12 }}><dt>This month</dt><dd>{usd(d.month_cents)}</dd><dt>On its way</dt><dd>{usd(d.pending_cents)}</dd><dt>Joined</dt><dd>{d.invited}</dd><dt>Active</dt><dd>{d.active}</dd></dl>
      {d.people.length ? <ul className="tx">{d.people.map((p) => <li key={p.alias}><div className="tx__row"><strong>{p.alias}</strong><span className="money">{usd(p.earned_cents)}</span><small>{p.active ? 'Active' : 'Joined, not active yet'}</small></div></li>)}</ul> : <Empty text="Nobody yet. Share your link: you earn on every purchase they make." />}</Section>
    <Section title={`Leaderboard, ${lb.month}`} id="leaderboard"><div className="card">
      <p className="muted">Who brought the most friends who became active this month. Only people who opted in, under a name they chose.</p>{lb.prizes && <p>{lb.prizes}</p>}
      {lb.won.filter((w) => w.status !== 'declined').map((w) => <p key={`${w.month}${w.place}`} className="ok-note">Place {w.place} in {w.month}: {usd(w.cents)} {w.status === 'paid' ? 'is on your card.' : 'is being checked by a person.'}</p>)}
      {lb.rows.length ? <ol className="leaderboard">{lb.rows.map((r) => <li key={r.rank + r.name} className={r.me ? 'is-me' : undefined}><span aria-hidden="true">{PIGS[r.avatar % PIGS.length]}</span><strong>{r.rank}. {r.name}</strong><span className="hint" style={{ margin: 0 }}>{r.active} active · {r.earned}</span></li>)}</ol>
        : <p className="muted">Nobody is on the board yet this month. Be the first.</p>}
      {!h.view_as && <ActionForm action={cardAct} submit="Save" quiet><Op op="leaderboard_set" path={P} />
        <SwitchRow name="on" title="Show me on the leaderboard" note="Never your Telegram name or email. Earnings show as a range." on={lb.on} />
        <div className="field"><label className="label" htmlFor="lbname">Name on the board (3 to 20 letters or numbers)</label><input className="input" id="lbname" name="name" defaultValue={lb.name ?? ''} minLength={3} maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9 _.\-]{1,18}[A-Za-z0-9]" autoComplete="nickname" /></div></ActionForm>}</div>
    </Section>
    {d.payouts.length > 0 && <Section title="Payouts"><ul className="tx">{d.payouts.map((p, i) => <li key={i}><div className="tx__row"><strong>{p.status === 'paid' ? `Paid ${day(p.paid_at)}` : p.status === 'pending' ? `Due by ${day(p.due_at)}` : label(p.status)}</strong><span className="money">{usd(p.cents)}</span></div></li>)}</ul></Section>}
  </>);
}
