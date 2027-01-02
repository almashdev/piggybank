import Link from 'next/link';
import { Shell, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { Band, Steps, Top } from '@/features/site/Parts';
import { CONCIERGE, TITLES, conciergeFaq } from '@/features/site/product';
import { Ticket } from '@/features/site/Ticket';
import { siteData } from '@/server/site-data';

const path = '/concierge';
export const metadata = meta({ ...TITLES[path], path, image: '/og?v=concierge' });
export default async function Page() {
  const d = await siteData(), faq = d ? conciergeFaq(d) : [];
  return (
    <Shell path={path} trail={[['Home', '/'], ['Concierge']]} faq={faq} wide>
      <Top h1={CONCIERGE.h1} lead={d && !d.concierge_on ? `${CONCIERGE.lead} ${CONCIERGE.closed}` : CONCIERGE.lead} from={path} cta={d && !d.concierge_on ? 'Ask a question in the bot' : 'Ask in the bot'}>{d && <Ticket d={d} />}</Top>
      <Band title="What you can ask for"><ul className="covers">{CONCIERGE.covers.map((c) => <li key={c}>{c}</li>)}</ul></Band>
      {d && <Band title="How a request goes"><Steps items={CONCIERGE.steps(d)} /></Band>}
      {d && d.offers.length > 0 && <Band title="Open offers today" text="From businesses that work with us. Ask for one by name."><ul className="offers">{d.offers.map((o) => <li key={o.id}><h3>{o.title}</h3><p>{o.summary}</p><p className="muted">{o.business}</p></li>)}</ul></Band>}
      {d && <section className="band"><div className="wrap split split--top"><div className="sec-head"><h2>Before you ask</h2><p>The full walk-through is in <Link href="/guides/using-the-concierge">the concierge guide</Link>, and the rules are in <Link href="/legal/cancellation">cancellation and refunds</Link>.</p></div><Faq items={faq} /></div></section>}
    </Shell>
  );
}
