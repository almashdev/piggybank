import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { CardNav, Footer, Progress, Section } from '@/features/card/ui';
import { day, pct, usd } from '@/features/card/format';

export const metadata = { title: 'Your tier' };
interface T { key: string; name: string; rank: number; design: string; rate: number; cap: number | null; referral_bps: number; day_usd: number; month_usd: number; qualify_cents: number; price_cents: number | null; term_days: number | null; one_time: boolean; virtual_max: number; disposable: boolean; support_hours: number; perks: string }
interface D { tier: string; source: string; paid_until: string | null; grace_until: string | null; spend_90d_cents: number; vault_left: number; vault_free: number[]; my_vault: { number: number; status: string } | null; balance_cents: number; fee_bps: number; tiers: T[] }

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p className="kicker">Your account</p><h1>Your tier</h1><CardNav here="/account/tier" /><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const d = await hGet<D>(h, 'tier');
  const cur = d.tiers.find((t) => t.key === d.tier)!;
  return (<>
    <div className="card peak"><p className="hint">You are</p><p className="money money--big">{cur.name}</p>
      <p className="muted">{cur.design}. {cur.rate} points per dollar.{d.source === 'paid' && d.paid_until ? ` Paid until ${day(d.paid_until)}.` : ''}{d.my_vault ? ` Vault No. ${String(d.my_vault.number).padStart(3, '0')} (${d.my_vault.status}).` : ''}</p></div>
    {d.grace_until && <p className="alert" role="status">Your tier changes on {day(d.grace_until)} unless your 90-day spend reaches the level again. Your points are never touched.</p>}
    <p className="muted">Tiers follow your settled spend over the last 90 days: upgrades happen at once; a tier only goes down at the quarterly review, after 30 days&apos; notice. A paid tier lasts its whole term.</p>
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))', gap: 16 }}>
      {d.tiers.map((t) => <section key={t.key} className={`panel${t.key === d.tier ? ' stage' : ''}`}>
        <h2>{t.name}</h2><p className="hint">{t.design}</p>
        <dl className="kv"><dt>Points</dt><dd>{t.rate} per $1 ({pct(t.rate * 50)} back){t.cap ? `, up to ${t.cap.toLocaleString('en-US')} a month` : ''}</dd><dt>Referral share</dt><dd>{pct(t.referral_bps)} of what they spend</dd>
          <dt>Card limits</dt><dd>{usd(t.day_usd * 100)} a day, {usd(t.month_usd * 100)} a month</dd><dt>Virtual cards</dt><dd>{t.virtual_max}{t.disposable ? ' plus single-use' : ''}</dd><dt>Support</dt><dd>First reply within {t.support_hours} hours</dd><dt>Perks</dt><dd>{t.perks}</dd>
          <dt>How to get it</dt><dd>{t.qualify_cents ? `${usd(t.qualify_cents)} spend in 90 days` : 'Every account starts here'}{t.price_cents ? ` or ${usd(t.price_cents)}${t.one_time ? ' once (metal card and 12 months)' : ' a year'}` : ''}</dd></dl>
        {t.rank > cur.rank && t.qualify_cents > 0 && <Progress value={d.spend_90d_cents} max={t.qualify_cents} text={`${usd(d.spend_90d_cents)} of ${usd(t.qualify_cents)}`} />}
        {t.key === 'vault' && <p className="hint">{d.vault_left} of 100 numbered cards left.</p>}
        {!h.view_as && t.price_cents && t.rank > cur.rank && (t.key !== 'vault' || d.vault_left > 0) && <>
          <ActionForm action={cardAct} submit={`Buy ${t.name} · ${usd(t.price_cents)} from my balance`}><input type="hidden" name="_op" value="tier_buy" /><input type="hidden" name="_path" value="/account/tier" /><input type="hidden" name="tier" value={t.key} />
            {t.key === 'vault' && <div className="field"><label className="label" htmlFor="vnum">Your number (empty: the next free one)</label><select className="input" id="vnum" name="number" defaultValue=""><option value="">Next free</option>{d.vault_free.map((n) => <option key={n} value={n}>{String(n).padStart(3, '0')}</option>)}</select></div>}
            {t.price_cents > 50000 && <div className="field"><label className="label" htmlFor={`tpin-${t.key}`}>PIN</label><input className="input" id={`tpin-${t.key}`} name="pin" type="password" inputMode="numeric" maxLength={6} autoComplete="off" required /></div>}
            <p className="hint">Balance {usd(d.balance_cents)}.</p></ActionForm>
          <p className="hint"><Link href={`/account/topup?purpose=tier_${t.key}`}>Pay with crypto instead</Link> (the {d.fee_bps / 100}% funding fee applies and is shown first).</p></>}
      </section>)}
    </div>
    <Section title="Points never go away"><p className="muted">A lower tier changes only what you earn from then on. Points you have stay yours, and points expire only after 12 months with no card spend, with reminders 30 and 7 days before.</p></Section>
  </>);
}
