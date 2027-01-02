import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { redirectIfRetired } from '@almash/kit/src/seo/removed-pages-next.ts';
import { retiredSlug } from '@/lib/seo-grid/retired';
import { call } from '@/lib/db/repo';
import '@almash/kit/seo-viz/viz.css';
import { VizBoard, VizFaq } from '@almash/kit/seo-viz';
import { Shell, TelegramButton } from '@/components/site';
import { linkSection, textSection } from './viz';
import { meta } from '@/features/site/content';
import { USES, usageBySlug } from '@/lib/seo-grid/dims';
import { modPath, parseCompare, parseMods } from '@/lib/seo-grid/grid';
import { inGrid, isRestricted, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { compareText, unsafe } from '@/lib/seo-grid/text';
import type { SeoRow } from './page';
import { restrictedPlaces, siteData } from '@/server/site-data';
import { routesSection } from './facts';
import { PausedRoute, pausedMeta } from './PausedRoute';
import { NotOffered, notOfferedMeta, restrictedRow } from './NotOffered';

const placeOf = (segs: string[]): string | null => { const c = parseCompare(segs); return (c && parseMods(c.rest, { cats: false })?.place) ?? null; };

// Comparisons of two coins and of two networks (REQ-071): every figure is a sourced fact of the base pages being compared.
const SLUG = /^[a-z0-9-]{2,40}$/;
async function read(family: 'spend_coin' | 'spend_pair', a: string, b?: string): Promise<SeoRow | null> {
  if (!SLUG.test(a) || (b && !SLUG.test(b))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: null });
  return r.status === 'ok' || r.status === 'paused' ? r : null;
}
export async function comparePage(segs: string[]) {
  const c = parseCompare(segs); if (!c) return null;
  const m = parseMods(c.rest, { cats: false }); if (!m) return null;
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return null;
  const place = row ? placeCtx(row, await restrictedPlaces()) : null, use = usageBySlug(m.use);
  const [x, y] = c.kind === 'coins' ? [await read('spend_coin', c.a), await read('spend_coin', c.b)] : [await read('spend_pair', c.coin!, c.a), await read('spend_pair', c.coin!, c.b)];
  if (!x || !y) return null;
  const paused = [x, y].find((r) => r.status === 'paused'); if (paused) return { paused };
  const side = (r: SeoRow, name: string) => ({ name, facts: r.facts, extra: c.kind === 'coins' ? (r.networks ?? []).map((n) => n.name) : [r.coin!.symbol] });
  const through = c.kind === 'networks' ? x.coin!.symbol : '';
  const text = compareText(c.kind, side(x, c.kind === 'coins' ? x.coin!.symbol : x.network!.name), side(y, c.kind === 'coins' ? y.coin!.symbol : y.network!.name), { use, place }, through);
  const path = `${c.base}${modPath(m)}`;
  return { c, m, x, y, text, place, use, path, bad: unsafe(text.blocks, text.faq) };
}
export async function compareMetadata(segs: string[]): Promise<Metadata> {
  const cut = await restrictedRow(placeOf(segs)); if (cut) return notOfferedMeta(cut, `/in/${placeOf(segs)}`);
  const b = await comparePage(segs);
  if (b && 'paused' in b) return pausedMeta(b.paused!);
  if (!b || b.bad) return { title: 'Page not found', robots: { index: false, follow: false } };
  return meta({ title: b.text.title, description: b.text.description, path: b.path, rawTitle: true });
}
export async function CompareCoins({ segs }: { segs: string[] }) {
  const cut = await restrictedRow(placeOf(segs)); if (cut) return <NotOffered row={cut} path={`/in/${placeOf(segs)}`} />;
  const b = await comparePage(segs); if (b && 'paused' in b) return <PausedRoute row={b.paused!} />;
  if (!b || b.bad) { redirectIfRetired(`/compare/${segs.join('/')}`, retiredSlug); notFound(); }
  const { text, place, use } = b; const set = await restrictedPlaces(), near = place ? nearby(placeBySlug(place.slug)!, 24).filter((q) => inGrid(q) && !isRestricted(q, set)).slice(0, 6) : [];
  const routes = routesSection(await siteData(), [b.x.coin!.symbol, b.y.coin!.symbol], b.c.kind === 'networks' ? [b.x.network!.slug, b.y.network!.slug] : undefined);
  return (
    <Shell path={b.path} trail={[['Home', '/'], ['Compare', '/compare'], [text.h1]] as never} faq={text.faq}>
      <article className="wrap page bpage">
        <h1>{text.h1}</h1>
        {text.blocks.filter((x) => !x.heading).map((x) => x.paragraphs.map((t) => <p className="lead" key={t}>{t}</p>))}
        <TelegramButton from={b.path} label="Get the card" />
        <VizBoard sections={[
          ...(routes ? [routes] : []),
          ...[0, 1].map((n) => ({ id: `side-${n}`, heading: text.head[n]!, icon: 'coin', paras: [] as string[], table: { head: ['Item', text.head[n]!], rows: text.rows.map((r) => [r[0]!, r[n + 1]!]) } })),
          ...text.blocks.filter((x) => x.heading).map((x, i) => textSection(`b${i}`, x.heading!, x.paragraphs, 'gauge')),
          ...(use ? [textSection('use', use.name, [use.plan.join(' ')], 'users')] : []),
          ...(place ? [textSection('place', `In ${place.name}`, [`PiggyBank is offered worldwide${place.kind === 'country' ? `, ${place.label} included${place.except ? ` except ${place.except}` : ''}` : ''}. Ask in the Telegram bot, where our team answers, about anything that depends on your situation.`], 'globe')] : [])
        ]} />
        <VizFaq items={text.faq.map((q) => ({ question: q.question, answer: q.answer }))} />
        <VizBoard idPrefix="vz-links" sections={[linkSection('related', 'Related', [
          { href: b.x.path, label: `${b.x.coin!.symbol}${b.x.network ? ` on ${b.x.network.name}` : ''}` }, { href: b.y.path, label: `${b.y.coin!.symbol}${b.y.network ? ` on ${b.y.network.name}` : ''}` },
          ...(!use && !place ? USES.map((u) => ({ href: `${b.c.base}${modPath({ cat: null, use: u.slug, place: b.m.place })}`, label: u.name })) : []),
          ...(place ? [{ href: `/in/${place.slug}`, label: `The card in ${place.name}` }] : []),
          ...(place ? near.map((q) => ({ href: `${b.c.base}${modPath({ cat: null, use: b.m.use, place: q.slug })}`, label: q.name })) : [])])]} />
        {place && <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>}
      </article>
    </Shell>
  );
}
