import { FilterBox } from '@/components/filter-list';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { placeNames } from '@/features/site/faq';
import { countries } from '@/lib/seo-grid/places';
import { restrictedPlaces } from '@/server/site-data';

const path = '/in';
export const dynamic = 'force-dynamic';
export const generateMetadata = () => meta({ title: 'The card by country', path, description: 'Where the PiggyBank card is offered. Find your country to see the coins and networks you can spend by card, and the few places we leave out.' });
export default async function Page() {
  const cut = await restrictedPlaces(), list = countries(cut), first = (s: string) => s.normalize('NFD').charAt(0).toUpperCase(), letters = [...new Set(list.map((c) => first(c.name)))];
  return (
    <Shell path={path} trail={[['Home', '/'], ['Countries']]}>
      <div className="wrap mid page">
        <h1>The card by country</h1>
        <p className="lead">PiggyBank is offered worldwide{cut.size > 0 ? <>, except in {placeNames([...cut])}</> : null}. Rules on crypto and cards differ, so check the ones where you live.</p>
        <FilterBox list="countries" label="Find a country" placeholder="Portugal" />
        <div id="countries" className="abc">{letters.map((l) => <section key={l}><h2>{l}</h2><ul>{list.filter((c) => first(c.name) === l).map((c) => <li key={c.slug}><a href={`/in/${c.slug}`}>{c.name}</a></li>)}</ul></section>)}</div>
        <TelegramButton from={path} />
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>
      </div>
    </Shell>
  );
}
