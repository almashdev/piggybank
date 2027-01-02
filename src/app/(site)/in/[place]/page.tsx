import '@almash/kit/seo-viz/viz.css';
import { VizBoard } from '@almash/kit/seo-viz';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { placeTitle } from '@almash/kit/src/seo/place-titles.ts';
import { redirectIfRetired } from '@almash/kit/src/seo/removed-pages-next.ts';
import { retiredSlug } from '@/lib/seo-grid/retired';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { childrenOf, inGrid, isRestricted, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { NotOffered, notOfferedMeta, restrictedRow } from '@/features/seo/NotOffered';
import { placeSections } from '@/features/seo/facts';
import { restrictedPlaces, siteData } from '@/server/site-data';
import { compareGroups } from '@/server/compare-list';
import { seoHub } from '@/server/seo';

// A place hub (REQ-071): the pages of the card for that place, its places inside and near it. Every hub is offered to
// search (REQ-112), except where the card is not offered.
type P = { params: Promise<{ place: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) {
  const s = (await params).place, cut = await restrictedRow(s); if (cut) return notOfferedMeta(cut, `/in/${s}`);
  const row = placeBySlug(s); if (!row) return { title: 'Page not found', robots: { index: false, follow: false } };
  const p = placeCtx(row);
  return meta({ title: placeTitle(['The PiggyBank Crypto Card', 'The PiggyBank Card', 'PiggyBank Card'], p.names, ' | PiggyBank'), rawTitle: true, path: `/in/${row.slug}`, description: `PiggyBank is offered worldwide, including ${p.label}. Pages for coins and networks, with the numbers that apply, and what to ask in the bot.`.slice(0, 158) });
}
export default async function Page({ params }: P) {
  const slug = (await params).place, cut = await restrictedRow(slug); if (cut) return <NotOffered row={cut} path={`/in/${slug}`} />;
  const row = placeBySlug(slug); if (!row) { redirectIfRetired(`/in/${slug}`, retiredSlug); notFound(); }
  const set = await restrictedPlaces(), p = placeCtx(row, set), kids = childrenOf(row, 30).filter((q) => !isRestricted(q, set)), near = nearby(row, 24).filter((q) => inGrid(q) && !isRestricted(q, set)).slice(0, 8);
  const [d, hub, compared] = await Promise.all([siteData(), seoHub().catch(() => []), compareGroups().catch(() => ({ cards: [], networks: [], coins: [] }))]);
  const bases = { spend: hub.filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair'), compare: [...compared.cards, ...compared.networks, ...compared.coins] };
  return (
    <Shell path={`/in/${row.slug}`} trail={[['Home', '/'], ['Countries', '/in'], [p.name]]}>
      <div className="wrap page bpage">
        <h1>The PiggyBank card in {p.label}</h1>
        <p className="lead">PiggyBank is offered worldwide{p.kind === 'country' ? <>, and that includes {p.label}{p.except ? `, except ${p.except}` : ''}</> : null}. Nothing here is a statement about the rules, taxes or reporting duties where you live.</p>
        <TelegramButton from={`/in/${row.slug}`} label="Get the card" />
        <VizBoard sections={[
          ...placeSections(d, bases, { slug: row.slug, name: p.name, country: row.country }),
          ...(kids.length > 0 ? [{ id: 'inside', heading: `Places in ${p.name}`, icon: 'pin', paras: [], links: kids.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : []),
          ...(near.length > 0 ? [{ id: 'near', heading: `Near ${p.name}`, icon: 'route', paras: [], links: near.map((q) => ({ href: `/in/${q.slug}`, label: q.name })) }] : [])]} />
        {p.parent && <p className="muted" style={{ marginTop: 24 }}>Part of <Link href={`/in/${p.parent.slug}`}>{p.parent.name}</Link>.</p>}
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0){row.feature === 'neighbourhood' ? <>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)</> : null}.</p>
      </div>
    </Shell>
  );
}
