import Link from 'next/link';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { TopUpCalc } from '@/features/site/calc';
import { feeRows, pct, usd } from '@/features/site/figures';
import { FEES } from '@/features/site/page-text';
import { ParaText } from '@/features/site/ParaText';
import { feeFaq } from '@/features/site/product';
import { cardNode } from '@/features/site/schema';
import { ownFacts } from '@/server/public';
import { siteData } from '@/server/site-data';

const path = '/fees';
export const metadata = meta({ title: FEES.title, path, description: FEES.description, image: '/og?v=fees' });
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Page() {
  const [d, facts] = await Promise.all([siteData(), ownFacts()]), faq = d ? feeFaq(d) : [];
  return (
    <Shell path={path} trail={[['Home', '/'], ['Fees and limits']]} faq={faq} ld={[cardNode(d)]}>
      <div className="wrap mid page">
        <h1>{d ? <><span className="pink">{pct(d.fee_bps)}</span> when you top up. $0 after that.</> : FEES.h1}</h1>
        <p className="lead">{d ? FEES.lead : FEES.emptyText}</p>
        {d && <>
          <TopUpCalc feeBps={d.fee_bps} lockMin={d.lock_min} assets={d.assets} cta={<TelegramButton from={path} label={FEES.cta} />} />
          <h2>Every price there is</h2>
          <dl className="prices">{feeRows(d).map((r) => <div key={r.label}><dt>{r.label}{r.note && <small>{r.note}</small>}</dt><dd>{r.value}</dd></div>)}</dl>
          <h2>Spending limits by tier</h2>
          <div className="scroll"><table className="lim"><thead><tr><th scope="col">Tier</th><th scope="col">One payment</th><th scope="col">A day</th><th scope="col">A month</th></tr></thead>
            <tbody>{d.tiers.map((t) => <tr key={t.key}><th scope="row">{t.name}</th><td>{usd(t.tx_cents)}</td><td>{usd(t.day_cents)}</td><td>{usd(t.month_cents)}</td></tr>)}</tbody></table></div>
          <p className="after">You can set lower limits for each card. <Link href="/tiers">Compare the tiers in full</Link></p></>}
        <h2>{FEES.costsHeading}</h2>
        {FEES.costs.map((p, i) => <p key={i}><ParaText p={p} /></p>)}
        {facts.length > 0 && <><h2>{FEES.factsHeading}</h2><dl className="prices">{facts.map((f) => <div key={f.label}><dt>{f.label}<small>{f.source}, {day(f.as_of)}</small></dt><dd>{f.value}</dd></div>)}</dl></>}
        {faq.length > 0 && <><h2>About the fee</h2><Faq items={faq} /></>}
      </div>
    </Shell>
  );
}
