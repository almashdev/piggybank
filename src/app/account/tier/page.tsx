import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { Celebrate } from '@/features/account/motion';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { Ask, CardFace, Fold, Footer, Op, PinField, Progress, Section } from '@/features/card/ui';
import { day, future, pct, recent, usd } from '@/features/card/format';

export const metadata = { title: 'Your tier' };
interface T { key: string; name: string; rank: number; design: string; rate: number; cap: number | null; referral_bps: number; day_usd: number; month_usd: number; qualify_cents: number; price_cents: number | null; term_days: number | null; one_time: boolean; virtual_max: number; disposable: boolean; support_hours: number; perks: string }
interface D { tier: string; source: string; since: string | null; paid_until: string | null; grace_until: string | null; renew_from: string | null; spend_90d_cents: number; vault_left: number; vault_free: number[]; vault_pref: number | null; waitlist: number; my_vault: { number: number; status: string } | null; balance_cents: number; fee_bps: number; tiers: T[] }
const P = '/account/tier', no = (n: number) => `No. ${String(n).padStart(3, '0')}`;

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><h1>Your tier</h1><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
function Facts({ t }: { t: T }) {
  return (<dl className="kv"><dt>Points</dt><dd>{t.rate} for each dollar ({pct(t.rate * 50)} back){t.cap ? `, up to ${t.cap.toLocaleString('en-US')} a month` : ''}</dd><dt>Referrals</dt><dd>{pct(t.referral_bps)} of what your friends spend</dd>
    <dt>Card limits</dt><dd>{usd(t.day_usd * 100)} a day, {usd(t.month_usd * 100)} a month</dd><dt>Virtual cards</dt><dd>{t.virtual_max}{t.disposable ? ', and single-use cards' : ''}</dd><dt>Support</dt><dd>First reply within {t.support_hours} hours</dd><dt>Perks</dt><dd>{t.perks}</dd></dl>);
}
async function Body({ h }: { h: Holder }) {
  const d = await hGet<D>(h, 'tier');
  const cur = d.tiers.find((t) => t.key === d.tier)!, up = d.tiers.filter((t) => t.rank > cur.rank), down = d.tiers.filter((t) => t.rank < cur.rank);
  const face = (t: T, n: number | null = null) => <CardFace c={{ design: t.key, colour: t.key === 'piglet' ? 'pink' : 'black', nickname: t.name, last4: null, exp: null, status: 'active', kind: 'physical', vault_number: n }} />;
  return (<>
    {cur.rank > 1 && recent(d.since, 24) && <Celebrate id={`tier:${d.tier}:${d.since}`} />}
    <section className="balance cols"><div><p className="hint">You are</p><p className="big-n">{cur.name}</p><p className="muted">{cur.rate} {cur.rate === 1 ? 'point' : 'points'} for each dollar.{d.source === 'paid' && d.paid_until && !cur.one_time ? ` Paid until ${day(d.paid_until)}.` : ''}{d.my_vault ? ` Your number is ${no(d.my_vault.number)}.` : ''}</p>
      <Fold title="Everything you have"><Facts t={cur} /></Fold></div>{face(cur, d.my_vault?.number ?? null)}</section>
    {d.grace_until && <p className="alert is-info" role="status" style={{ marginTop: 16 }}>Your tier changes on {day(d.grace_until)} unless your 90-day spend reaches the level again. Your points stay yours.</p>}
    {!h.view_as && d.renew_from && !future(d.renew_from) && cur.price_cents && <div className="panel stage" style={{ marginTop: 20 }}><h2>Renew {cur.name}</h2><p>Your year ends on {day(d.paid_until)}. Renew now and the new year starts when this one ends.</p>
      <Ask label={`Renew for ${usd(cur.price_cents)}`} primary><p>{usd(cur.price_cents)} leaves your balance of {usd(d.balance_cents)}.</p><ActionForm action={cardAct} submit={`Yes, renew ${cur.name}`}><Op op="tier_renew" path={P} />{cur.price_cents > 50000 && <PinField id="renew-pin" />}</ActionForm></Ask></div>}
    {up.map((t) => <Section key={t.key} title={t.name}><div className="panel"><div className="cols"><div><Facts t={t} />
      {t.qualify_cents > 0 && <Progress value={d.spend_90d_cents} max={t.qualify_cents} text={d.spend_90d_cents >= t.qualify_cents ? `You reached ${usd(t.qualify_cents)}. Your upgrade is on its way.` : `Free when you spend ${usd(t.qualify_cents)} in 90 days: ${usd(t.qualify_cents - d.spend_90d_cents)} to go.`} />}</div>{face(t)}</div>
      {t.key === 'vault' && <p>{d.vault_left > 0 ? `${d.vault_left} of 100 numbered cards are left.` : 'All 100 numbered cards are taken.'}</p>}
      {!h.view_as && t.price_cents && (t.key !== 'vault' || d.vault_left > 0) && <Ask label={`Get ${t.name} now · ${usd(t.price_cents)}`} primary>
        <p><strong>{usd(t.price_cents)} {t.one_time ? 'once, with the metal card and 12 months of the tier' : 'for a year'}.</strong> Your balance is {usd(d.balance_cents)}.</p>
        {d.balance_cents >= t.price_cents ? <ActionForm action={cardAct} submit={`Yes, buy ${t.name} for ${usd(t.price_cents)}`}><Op op="tier_buy" path={P} set={{ tier: t.key }} />
          {t.key === 'vault' && <div className="field"><label className="label" htmlFor="vnum">Your number</label><select className="input" id="vnum" name="number" defaultValue={d.vault_pref ?? ''}><option value="">The next available one</option>{d.vault_free.map((n) => <option key={n} value={n}>{no(n)}</option>)}</select></div>}
          {t.price_cents > 50000 && <PinField id={`tpin-${t.key}`} />}</ActionForm> : null}
        <p style={{ marginTop: 12 }}><Link href={`/account/topup?purpose=tier_${t.key}`}>Pay with crypto</Link>. The {d.fee_bps / 100}% funding fee is added and shown first.</p></Ask>}
      {!h.view_as && t.key === 'vault' && d.vault_left === 0 && (d.waitlist > 0 ? <ActionForm action={cardAct} submit="Leave the waitlist" className="between" quiet><p style={{ margin: 0 }}>You are number {d.waitlist} on the waitlist.</p><Op op="vault_wait" path={P} set={{ on: false }} /></ActionForm>
        : <ActionForm action={cardAct} submit="Join the waitlist"><p>We tell you when a number is available.</p><Op op="vault_wait" path={P} set={{ on: true }} /></ActionForm>)}</div></Section>)}
    {down.length > 0 && <Section title="Below yours">{down.map((t) => <Fold key={t.key} title={t.name}><Facts t={t} /></Fold>)}</Section>}
    <Section title="How tiers move"><p className="muted">They follow what you spent in the last 90 days. An upgrade happens at once. Points you have stay yours.</p><p className="muted">A tier only goes down at the quarterly review, after 30 days&apos; notice, and a paid tier lasts its whole term.</p></Section>
  </>);
}
