import Link from 'next/link';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { countries } from '@/lib/seo-grid/places';

const path = '/in';
export const dynamic = 'force-dynamic';
export const generateMetadata = () => meta({ title: 'The card by country', path, description: 'PiggyBank is offered worldwide. Pick a country to see the coins and networks you can spend by card, with the numbers that apply.' });
export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Countries']]}>
      <div className="wrap narrow page">
        <p className="kicker">Countries</p><h1>The card by country</h1>
        <p className="lead">PiggyBank is offered worldwide. Pick a country to see the coins and networks you can spend by card. Ask in the Telegram bot for anything that depends on your situation; a person answers there.</p>
        <ul className="chips">{countries().map((c) => <li key={c.slug}><Link href={`/in/${c.slug}`}>{c.name}</Link></li>)}</ul>
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>
      </div>
    </Shell>
  );
}
