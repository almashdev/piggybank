import '@almash/kit/seo-viz/viz.css';
import { VizBoard } from '@almash/kit/seo-viz';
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
        <VizBoard sections={[{ id: 'countries', heading: 'Countries', icon: 'globe', paras: [], stats: [{ value: String(countries().length), label: 'Countries with a page', key: true }], links: countries().map((c) => ({ href: `/in/${c.slug}`, label: c.name })) }]} />
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>
      </div>
    </Shell>
  );
}
