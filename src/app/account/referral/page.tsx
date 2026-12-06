import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { publicSettings } from '@/server/public';
import { botLink } from '@/integrations/telegram';
import { CopyButton } from '@/features/card/client';
import { ActionForm } from '@/components/client';
import { cardAct } from '@/server/actions/card';
import { CardNav, Empty, Footer, Section } from '@/features/card/ui';
import { day, label, pct, usd } from '@/features/card/format';

export const metadata = { title: 'Refer a friend' };
interface D { code: string; bps: number; active_usd: number; invited: number; active: number; month_cents: number; lifetime_cents: number; pending_cents: number;
  people: Array<{ alias: string; active: boolean; earned_cents: number }>; payouts: Array<{ cents: number; status: string; due_at: string; paid_at: string | null }> }
interface LB { month: string; on: boolean; name: string | null; me: { rank: number; active: number; earned: string } | null; prizes: string;
  rows: Array<{ rank: number; name: string; active: number; earned: string; avatar: number; me: boolean }> }
const PIGS = ['🐷', '🐽', '🐖', '🐗', '🌸', '⭐', '💎', '🍀'];
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p className="kicker">Your account</p><h1>Refer a friend</h1><CardNav here="/account/referral" /><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const [d, s, lb] = await Promise.all([hGet<D>(h, 'refer'), publicSettings(), hGet<LB>(h, 'leaderboard')]);
  const link = s.telegram_bot ? botLink(s.telegram_bot, `ref_${d.code}`) : '';
  return (<>
    <div className="card"><p>Earn {pct(d.bps)} of everything your friends spend with their card, for life, paid into your card balance within 2 weeks of each purchase.</p>
      {link ? <><p className="mono" style={{ overflowWrap: 'anywhere' }}>{link}</p><CopyButton text={link} label="Copy my link" /></> : <p className="muted">Your code: <strong className="mono">{d.code}</strong></p>}
      <p className="hint">A friend counts once they spend {usd(d.active_usd * 100)}. Your own accounts do not count. We never show who your friends are: only an alias.</p></div>
    <dl className="kv"><dt>Invited</dt><dd>{d.invited}</dd><dt>Active</dt><dd>{d.active}</dd><dt>This month</dt><dd>{usd(d.month_cents)}</dd><dt>Paid so far</dt><dd>{usd(d.lifetime_cents)}</dd><dt>On its way</dt><dd>{usd(d.pending_cents)}</dd></dl>
    <Section title="Your friends">{d.people.length ? <ul>{d.people.map((p) => <li key={p.alias}>{p.alias}: {p.active ? 'active' : 'not active yet'}, {usd(p.earned_cents)}</li>)}</ul> : <Empty text="Nobody yet. Share your link: you earn on every purchase they make." />}</Section>
    <Section title={`Leaderboard, ${lb.month}`} id="leaderboard">
      <p className="hint">The top referrers this month by friends who became active. Only people who opted in, under a name they chose; earnings shown as a range. {lb.prizes}</p>
      {lb.rows.length ? <ol className="leaderboard">{lb.rows.map((r) => <li key={r.rank + r.name} className={r.me ? 'is-me' : undefined}><span aria-hidden="true">{PIGS[r.avatar % PIGS.length]}</span> <strong>{r.rank}. {r.name}</strong> <span className="hint">{r.active} active · {r.earned}</span></li>)}</ol>
        : <Empty text="Nobody is on the board yet this month. Opt in below and invite a friend." />}
      {!h.view_as && <ActionForm action={cardAct} submit={lb.on ? 'Save' : 'Show me on the leaderboard'}><input type="hidden" name="_op" value="leaderboard_set" /><input type="hidden" name="_path" value="/account/referral" />
        <div className="field"><label className="label" htmlFor="lbname">Display name (3 to 20 letters or numbers)</label><input className="input" id="lbname" name="name" defaultValue={lb.name ?? ''} minLength={3} maxLength={20} pattern="[A-Za-z0-9][A-Za-z0-9 _.\-]{1,18}[A-Za-z0-9]" autoComplete="nickname" /></div>
        <label className="row"><input type="checkbox" role="switch" className="switch" name="b:on" defaultChecked={lb.on || !lb.name} /> Show me on the leaderboard</label>
        <p className="hint">Untick and save to hide yourself at any time. Never your Telegram name or email.</p></ActionForm>}
    </Section>
    <Section title="Payouts">{d.payouts.length ? <ul>{d.payouts.map((p, i) => <li key={i}>{usd(p.cents)}: {p.status === 'paid' ? `paid ${day(p.paid_at)}` : `${label(p.status)}, due by ${day(p.due_at)}`}</li>)}</ul> : <p className="muted">No payouts yet.</p>}</Section>
  </>);
}
