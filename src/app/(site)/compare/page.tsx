import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { TITLES, askAnyCard } from '@/features/site/product';
import { compareGroups } from '@/server/compare-list';
import { siteData } from '@/server/site-data';

const path = '/compare';
export const generateMetadata = async () => meta({ ...TITLES[path], path, noindex: !(await siteData()) });

export default async function Page() {
  const [d, g] = await Promise.all([siteData(), compareGroups()]);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Compare']]}>
      <div className="wrap mid page">
        <h1>Nine questions for any crypto card</h1>
        <p className="lead">Put them to every card you look at, ours included. Our answers are here, each with the page that backs it up.</p>
        {d && <ol className="asks">{askAnyCard(d).map((x) => <li key={x.ask}><h2 className="h3">{x.ask}</h2><p>{x.ours} <Link href={x.href}>{x.href === '/fees' ? 'Fees' : x.href === '/tiers' ? 'Tiers' : x.href === '/transparency' ? 'Transparency' : 'The guide'}</Link></p></li>)}</ol>}
        {g.cards.length > 0 && <><h2>PiggyBank beside other cards</h2><p>Each page gives our side of the comparison, with sources.</p><ul className="chips">{g.cards.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>}
        {g.networks.length > 0 && <><h2>Which network for the same coin?</h2><ul className="more">{g.networks.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>}
        {g.coins.length > 0 && <><h2>Which coin to top up with?</h2><ul className="more">{g.coins.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>}
        <h2>Ask us the tenth</h2><p>A person answers in the bot.</p><TelegramButton from={path} />
      </div>
    </Shell>
  );
}
