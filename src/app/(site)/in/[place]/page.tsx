import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { childrenOf, isReviewed, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { seoHub } from '@/server/seo';

// A place hub (REQ-071): the pages of the card for that place, its places inside and near it. Availability is coming soon until the
// issuer's list has been checked for the place (REVIEWED_PLACES); until then the hub is served noindex, follow.
type P = { params: Promise<{ place: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) {
  const row = placeBySlug((await params).place); if (!row) return { title: 'Page not found', robots: { index: false, follow: false } };
  const p = placeCtx(row);
  return meta({ title: `The PiggyBank card in ${p.label}`.slice(0, 46), path: `/in/${row.slug}`, noindex: !isReviewed(row.slug), description: `Availability of the PiggyBank card in ${p.label} is coming soon. Pages for coins and networks, with the numbers that apply, and what to ask in the bot.`.slice(0, 158) });
}
export default async function Page({ params }: P) {
  const row = placeBySlug((await params).place); if (!row) notFound();
  const p = placeCtx(row), kids = childrenOf(row, 30), near = nearby(row, 8);
  const bases = (await seoHub().catch(() => [])).filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair');
  return (
    <Shell path={`/in/${row.slug}`} trail={[['Home', '/'], ['Countries', '/in'], [p.name]]}>
      <div className="wrap narrow page">
        <p className="kicker">Countries</p><h1>The PiggyBank card in {p.label}</h1>
        <p className="lead">Availability of the card in {p.label} is coming soon on this page. We state availability for a place only after the card issuer&apos;s list has been checked against it, and that check is not done for {p.name} yet. Nothing here is a statement about the rules, taxes or reporting duties where you live.</p>
        <TelegramButton from={`/in/${row.slug}`} />
        {bases.length > 0 && <><h2 style={{ marginTop: 32 }}>Coins and networks</h2><ul className="chips">{bases.slice(0, 60).map((h) => <li key={h.path}><Link href={`${h.path}/in/${row.slug}`}>{h.label} in {p.name}</Link></li>)}</ul></>}
        {kids.length > 0 && <><h2 style={{ marginTop: 32 }}>Places in {p.name}</h2><ul className="chips">{kids.map((q) => <li key={q.slug}><Link href={`/in/${q.slug}`}>{q.name}</Link></li>)}</ul></>}
        {near.length > 0 && <><h2 style={{ marginTop: 32 }}>Near {p.name}</h2><ul className="chips">{near.map((q) => <li key={q.slug}><Link href={`/in/${q.slug}`}>{q.name}</Link></li>)}</ul></>}
        {p.parent && <p className="muted" style={{ marginTop: 24 }}>Part of <Link href={`/in/${p.parent.slug}`}>{p.parent.name}</Link>.</p>}
        <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0){row.feature === 'neighbourhood' ? <>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)</> : null}.</p>
      </div>
    </Shell>
  );
}
