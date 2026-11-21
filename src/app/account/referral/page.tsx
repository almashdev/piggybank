import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { publicSettings } from '@/server/public';
import { botLink } from '@/integrations/telegram';
import { CopyButton } from '@/features/card/client';
import { CardNav, Empty, Footer, Section } from '@/features/card/ui';
import { day, label, pct, usd } from '@/features/card/format';

export const metadata = { title: 'Refer a friend' };
interface D { code: string; bps: number; active_usd: number; invited: number; active: number; month_cents: number; lifetime_cents: number; pending_cents: number;
  people: Array<{ alias: string; active: boolean; earned_cents: number }>; payouts: Array<{ cents: number; status: string; due_at: string; paid_at: string | null }> }
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p className="kicker">Your account</p><h1>Refer a friend</h1><CardNav here="/account/referral" /><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const [d, s] = await Promise.all([hGet<D>(h, 'refer'), publicSettings()]);
  const link = s.telegram_bot ? botLink(s.telegram_bot, `ref_${d.code}`) : '';
  return (<>
    <div className="card"><p>Earn {pct(d.bps)} of everything your friends spend with their card, for life, paid into your card balance within 2 weeks of each purchase.</p>
      {link ? <><p className="mono" style={{ overflowWrap: 'anywhere' }}>{link}</p><CopyButton text={link} label="Copy my link" /></> : <p className="muted">Your code: <strong className="mono">{d.code}</strong></p>}
      <p className="hint">A friend counts once they spend {usd(d.active_usd * 100)}. Your own accounts do not count. We never show who your friends are: only an alias.</p></div>
    <dl className="kv"><dt>Invited</dt><dd>{d.invited}</dd><dt>Active</dt><dd>{d.active}</dd><dt>This month</dt><dd>{usd(d.month_cents)}</dd><dt>Paid so far</dt><dd>{usd(d.lifetime_cents)}</dd><dt>On its way</dt><dd>{usd(d.pending_cents)}</dd></dl>
    <Section title="Your friends">{d.people.length ? <ul>{d.people.map((p) => <li key={p.alias}>{p.alias}: {p.active ? 'active' : 'not active yet'}, {usd(p.earned_cents)}</li>)}</ul> : <Empty text="Nobody yet. Share your link: you earn on every purchase they make." />}</Section>
    <Section title="Payouts">{d.payouts.length ? <ul>{d.payouts.map((p, i) => <li key={i}>{usd(p.cents)}: {p.status === 'paid' ? `paid ${day(p.paid_at)}` : `${label(p.status)}, due by ${day(p.due_at)}`}</li>)}</ul> : <p className="muted">No payouts yet.</p>}</Section>
  </>);
}
