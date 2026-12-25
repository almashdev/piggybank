import Link from 'next/link';
import { Shell, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { RewardsCalc } from '@/features/site/calc';
import { howToGet } from '@/features/site/figures';
import { Band, StillCard, Top } from '@/features/site/Parts';
import { TIERS, TITLES, tierFaq } from '@/features/site/product';
import { cardNode } from '@/features/site/schema';
import { TierTable } from '@/features/site/TierTable';
import { siteData } from '@/server/site-data';

const path = '/tiers';
export const metadata = meta({ ...TITLES[path], path, image: '/og?v=tiers' });
export default async function Page() {
  const d = await siteData(), faq = d ? tierFaq(d) : [];
  return (
    <Shell path={path} trail={[['Home', '/'], ['Tiers and rewards']]} faq={faq} ld={[cardNode(d)]} wide>
      <Top h1={TIERS.h1} lead={d ? TIERS.lead(d) : 'The bot shows your tier and what it gives.'} from={path} cta="Get the card" />
      {d && <>
        <section className="wrap tier3 tier3--top">{d.tiers.map((t) => <article key={t.key} className="tier3-c"><StillCard tier={t.key} name={t.name} /><h2 className="h3">{t.name}</h2><p className="tier3-get">{howToGet(t)}</p></article>)}</section>
        <Band title="Every detail, side by side"><TierTable d={d} /></Band>
        <Band title="What your points are worth" text={<>Set your spending and your tier. The top-up fee is counted, so the answer is the real one.</>}><RewardsCalc tiers={d.tiers} pointCents={d.point_cents} feeBps={d.fee_bps} /></Band>
        <section className="band"><div className="wrap split split--top"><div className="sec-head"><h2>About tiers and points</h2><p>More in <Link href="/guides/card-tiers-explained">the guide to card tiers</Link>. The metal card has <Link href="/vault">a page of its own</Link>.</p></div><Faq items={faq} /></div></section></>}
    </Shell>
  );
}
