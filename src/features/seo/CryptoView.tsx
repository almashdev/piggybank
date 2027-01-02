import '@almash/kit/seo-viz/viz.css';
import { VizBoard, VizFaq } from '@almash/kit/seo-viz';
import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { coinMoved } from '@/lib/seo-grid/retired';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { REASONS, FEATURES, SPEND_SLUG, coinBySlug, cryptoDescription, cryptoH1, cryptoPath, cryptoText, cryptoTitle, featureBySlug, parseCrypto, reasonBySlug, safeBlocks } from '@/lib/seo-grid/crypto';
import { inGrid, isRestricted, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { seoHub } from '@/server/seo';
import { restrictedPlaces, siteData } from '@/server/site-data';
import { TopUpCalc } from '@/features/site/calc';
import { CoinDot } from '@/components/coin';
import { coinAnswer, routesOf } from './answer';
import { NotOffered, notOfferedMeta, restrictedRow } from './NotOffered';
import { factsSection, linkSection, textSection } from './viz';
import { routesSection } from './facts';

// The coin grid page (REQ-080): /crypto/<coin>[/<reason>[/<feature>]][/in/<place>], built on demand from the kit coin list. Every page is offered to
// search (REQ-112), except where the card is not offered.
export async function cryptoPage(slug: string, rest: string[]) {
  const coin = coinBySlug(slug), m = parseCrypto(rest); if (!coin || !m) return null;
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return null;
  const reason = reasonBySlug(m.reason), feature = featureBySlug(m.feature), place = row ? placeCtx(row, await restrictedPlaces()) : null;
  return { coin, m, reason, feature, place, row, path: cryptoPath(coin.slug, m) };
}
export async function cryptoMetadata(slug: string, rest: string[]): Promise<Metadata> {
  const cut = await restrictedRow(parseCrypto(rest)?.place); if (cut) return notOfferedMeta(cut, `/in/${parseCrypto(rest)!.place}`);
  const x = await cryptoPage(slug, rest);
  if (!x) return { title: 'Page not found', robots: { index: false, follow: true } };
  return meta({ title: cryptoTitle(x.coin, x, x.place), description: cryptoDescription(x.coin, x, x.place), path: x.path, rawTitle: true });
}
export async function CryptoView({ slug, rest }: { slug: string; rest: string[] }) {
  const cut = await restrictedRow(parseCrypto(rest)?.place); if (cut) return <NotOffered row={cut} path={`/in/${parseCrypto(rest)!.place}`} />;
  const x = await cryptoPage(slug, rest); if (!x) { const to = coinMoved(slug, rest); if (to) permanentRedirect(to); notFound(); }
  const { coin, reason, feature, place, m } = x, d = await siteData(), set = await restrictedPlaces(), ans = coinAnswer(coin, d), t = cryptoText(coin, reason, feature, place, ans), blocks = safeBlocks(t.blocks);
  const routes = d && ans?.yes ? routesSection(d, routesOf(coin, d).map((a) => a.symbol)) : null;
  const spend = SPEND_SLUG[coin.slug], hubPaths = new Set((await seoHub().catch(() => [])).filter((h) => h.family === 'spend_coin').map((h) => h.path));
  const spendPath = spend && hubPaths.has(`/spend/${spend}`) ? `/spend/${spend}` : null;
  const crumbs: Array<readonly [string, string?]> = [['Home', '/'], ['Crypto', '/crypto'], reason || place ? [coin.name, cryptoPath(coin.slug, { reason: null, feature: null, place: null })] : [coin.name]];
  if (reason) crumbs.push(feature || place ? [reason.short, cryptoPath(coin.slug, { reason: reason.slug, feature: null, place: null })] : [reason.short]);
  if (feature) crumbs.push(place ? [feature.short, cryptoPath(coin.slug, { reason: m.reason, feature: m.feature, place: null })] : [feature.short]);
  if (place) crumbs.push([place.name]);
  const around = place ? nearby(x.row!, 16).filter((q) => !isRestricted(q, set)) : [], near = around.filter((q) => inGrid(q)).slice(0, 6), alsoNear = around.filter((q) => !inGrid(q)).slice(0, 8), intro = blocks.find((b) => b.id === 'intro');
  return (
    <Shell path={x.path} trail={crumbs as never} faq={t.faq}>
      <article className="wrap page bpage">
        <h1>{cryptoH1(coin, x, place)}</h1>
        {ans && <p className={`coin-ans${ans.yes ? ' coin-ans--yes' : ''}`}><CoinDot symbol={coin.symbol} /><b>{ans.head}</b></p>}
        {intro?.paragraphs.map((p, i) => <p className={i === 0 ? 'lead' : undefined} key={i}>{p}</p>)}
        <TelegramButton from={x.path} label="Get the card" />
        {!reason && !place && d && <><h2>What it costs</h2><TopUpCalc feeBps={d.fee_bps} lockMin={d.lock_min} assets={ans?.yes ? routesOf(coin, d) : d.assets} /></>}
        <VizBoard sections={[
          ...(routes ? [routes] : []),
          factsSection(`${coin.name} in the open token lists`, [{ subject: coin.slug, label: 'Name', value: coin.name, source: 'Open token lists', as_of: '2026-12-06' }, { subject: coin.slug, label: 'Symbol', value: coin.symbol, source: 'Open token lists', as_of: '2026-12-06' }, ...(coin.networks.length ? [{ subject: coin.slug, label: 'Networks', value: coin.networks.join(', '), source: 'Open token lists', as_of: '2026-12-06' }] : [])]),
          ...blocks.filter((b) => b.id !== 'intro' && b.id !== 'next').map((b) => textSection(b.id, b.heading, b.paragraphs)),
          ...blocks.filter((b) => b.id === 'next').map((b) => textSection(b.id, b.heading, b.paragraphs, 'chat'))]} />
        <VizFaq items={t.faq} title={`Questions about ${coin.name}`} />
        <VizBoard idPrefix="vz-links" sections={[
          ...(!reason ? [linkSection('reasons', 'Why people want a card', REASONS.map((r) => ({ href: cryptoPath(coin.slug, { reason: r.slug, feature: null, place: m.place }), label: r.title })))] : []),
          ...(reason && !feature ? [linkSection('features', 'What the card service gives', FEATURES.map((f) => ({ href: cryptoPath(coin.slug, { reason: reason.slug, feature: f.slug, place: m.place }), label: f.title })))] : []),
          linkSection('related', 'Sourced pages', [...(spendPath ? [{ href: spendPath, label: `${coin.symbol}: the coin page with fees and limits` }] : []), { href: '/spend', label: 'Coins and networks that top up the card' }, { href: '/fees', label: 'Fees and limits' }, ...(place ? [{ href: `/in/${place.slug}`, label: `The card in ${place.name}` }] : []), ...(reason ? [{ href: cryptoPath(coin.slug, { reason: null, feature: null, place: null }), label: `The card with ${coin.name}` }] : [])]),
          ...(alsoNear.length ? [textSection('also-near', `Also close to ${place!.name}`, [`Other places nearby: ${alsoNear.map((q) => q.name).join(', ')}. They have no page of their own; their names are here so this page holds what we know of the area (GeoNames).`])] : []),
          ...(near.length ? [linkSection('near', `Near ${place!.name}`, near.map((q) => ({ href: cryptoPath(coin.slug, { ...m, place: q.slug }), label: q.name })), 'globe')] : [])]} />
        {place && <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0){place.kind === 'neighbourhood' ? <>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)</> : null}.</p>}
        <p className="muted">{coin.name} is named here only to plan a top-up. This page makes no statement about its price and is not investment advice. <Link href="/contact">Ask a person</Link>.</p>
      </article>
    </Shell>
  );
}
