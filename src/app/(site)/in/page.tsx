import Link from 'next/link';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { countries } from '@/lib/seo-grid/places';

const path = '/in';
export const dynamic = 'force-dynamic';
export const generateMetadata = () => meta({ title: 'The card by country', path, noindex: true, description: 'Where the PiggyBank card is offered is coming soon here: a country is described only after the card issuer\'s list has been checked against it.' });
export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Countries']]}>
      <div className="wrap narrow page">
        <p className="kicker">Countries</p><h1>The card by country</h1>
        <p className="lead">Availability of the PiggyBank card is coming soon for every country on this list. We describe a country only after the card issuer&apos;s list has been checked against it. Ask in the Telegram bot meanwhile; a person answers there.</p>
        <ul className="chips">{countries().map((c) => <li key={c.slug}><Link href={`/in/${c.slug}`}>{c.name}</Link></li>)}</ul>
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>
      </div>
    </Shell>
  );
}
