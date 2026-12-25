import { Shell, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { ReferCalc } from '@/features/site/calc';
import { pct } from '@/features/site/figures';
import { Band, Steps, Top } from '@/features/site/Parts';
import { REFER, TITLES, referFaq } from '@/features/site/product';
import { siteData } from '@/server/site-data';

const path = '/refer';
export const metadata = meta({ ...TITLES[path], path, image: '/og?v=refer' });
export default async function Page() {
  const d = await siteData(), faq = d ? referFaq(d) : [];
  return (
    <Shell path={path} trail={[['Home', '/'], ['Refer a friend']]} faq={faq} wide>
      <Top h1={REFER.h1} lead={REFER.lead} from={path} cta="Get your link">{d && <dl className="shares">{d.tiers.map((t) => <div key={t.key}><dt><span className={`hs-dot pc--${t.key}`} />{t.name}</dt><dd>{pct(t.referral_bps)}</dd></div>)}</dl>}</Top>
      {d && <>
        <Band title="Work out your share"><ReferCalc tiers={d.tiers} /></Band>
        <Band title="How it runs"><Steps items={REFER.steps(d)} /></Band>
        <section className="band"><div className="wrap split split--top"><div className="sec-head"><h2>Plain answers</h2></div><Faq items={faq} /></div></section></>}
    </Shell>
  );
}
