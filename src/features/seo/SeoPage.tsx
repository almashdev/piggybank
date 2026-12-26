import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { retiredSlug } from '@/lib/seo-grid/retired';
import type { Metadata } from 'next';
import { call } from '@/lib/db/repo';
import { found } from '@/server/found';
import { evidencedCategories } from '@/server/seo';
import '@almash/kit/seo-viz/viz.css';
import { VizBoard, VizFaq } from '@almash/kit/seo-viz';
import { Shell, TelegramButton } from '@/components/site';
import { factsSection, linkSection, stepsSection, textSection } from './viz';
import { meta } from '@/features/site/content';
import { buildPage, linkLabel, type Family, type SeoRow } from './page';
import { CATEGORIES, USES, catBySlug, usageBySlug } from '@/lib/seo-grid/dims';
import { modPath, NO_MODS, type Mods } from '@/lib/seo-grid/grid';
import { inGrid, isRestricted, isReviewed, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { restrictedPlaces } from '@/server/site-data';
import { NotOffered, notOfferedMeta, restrictedRow } from './NotOffered';
import { gridBlocks, gridFaq, variantH1, variantTitle, type Ctx, type Subject } from '@/lib/seo-grid/text';

const SLUG = /^[A-Za-z0-9-]{2,40}$/;
/** One database read per page. An unknown or switched-off term answers 404 without a query when the slug is malformed. */
async function load(family: Family, a: string, b?: string, c?: string, m: Mods = NO_MODS): Promise<SeoRow | null> {
  if (![a, b, c].every((x) => x === undefined || SLUG.test(x))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: c ?? null });
  if (r.status === 'redirect' && r.to) permanentRedirect(`${r.to}${modPath(m)}`);
  return r.status === 'ok' ? r : null;
}

/** The grid context of a variant. Null when the place does not exist (a 404). */
export function gridCtx(m: Mods, cut: ReadonlySet<string>): Ctx | null {
  const row = m.place ? placeBySlug(m.place) : null;
  if (m.place && !row) return null;
  return { cat: catBySlug(m.cat), use: usageBySlug(m.use), place: row ? placeCtx(row, cut) : null };
}
const subjectOf = (family: Family, r: SeoRow): Subject & { title: string } => {
  const sym = r.coin?.symbol ?? '', net = r.network?.name ?? '';
  if (family === 'spend_coin') return { phrase: `spending ${sym}`, short: sym, title: `Spend ${sym} with a card` };
  if (family === 'spend_pair' || family === 'topup') return { phrase: `spending ${sym} on ${net}`, short: `${sym} on ${net}`, title: `Spend ${sym} on ${net} by card` };
  if (family === 'compare') return { phrase: `choosing between ${r.card!.name} and the PiggyBank card`, short: r.card!.name, title: `${r.card!.name} vs PiggyBank card` };
  return { phrase: `looking for an alternative to ${r.card!.name}`, short: r.card!.name, title: `${r.card!.name} alternative: PiggyBank` };
};
/** A variant is indexable only when its base page passes the gate, its category has evidence and its place is reviewed (the long-tail gate for a card product). */
function gridPage(family: Family, r: SeoRow, m: Mods, c: Ctx, evidenced: ReadonlySet<string>) {
  const p = buildPage(family, r), sub = subjectOf(family, r), grid = !!(c.cat || c.use || c.place);
  const path = `${r.path}${modPath(m)}`;
  const indexable = r.indexable && (!c.cat || evidenced.has(c.cat.slug)) && (!c.place || isReviewed(c.place.slug));
  const h1 = grid ? variantH1(p.h1, c) : p.h1;
  return { p, sub, grid, path, indexable, h1, title: grid ? variantTitle(sub.title, c) : p.title, description: (grid ? `${h1}. ${p.description}` : p.description).slice(0, 158) };
}

/** The address of a page the gate keeps out of search, else null (a page that passes, is gone or moved). For the found pages (server/found-urls.ts). */
export async function seoWeak(family: Family, a: string, b: string | undefined, m: Mods): Promise<string | null> {
  const r = await load(family, a, b, undefined, m), ctx = gridCtx(m, await restrictedPlaces()); if (!r || !ctx) return null;
  const g = gridPage(family, r, m, ctx, new Set(await evidencedCategories())); return g.indexable ? null : g.path;
}
export async function seoMetadata(family: Family, a: string, b?: string, c?: string, m: Mods = NO_MODS): Promise<Metadata> {
  const cut = await restrictedRow(m.place); if (cut) return notOfferedMeta(cut, `/in/${m.place}`);
  const r = await load(family, a, b, c, m), ctx = gridCtx(m, await restrictedPlaces());
  if (!r || !ctx) return { title: 'Page not found', robots: { index: false, follow: false } };
  const g = gridPage(family, r, m, ctx, new Set(await evidencedCategories()));
  // below the quality gate: people can read it, search engines are told not to index it, and it has no canonical
  return meta({ title: g.title, description: g.description, path: g.path, noindex: !g.indexable && !(await found.has(g.path)) });
}

export async function SeoPage({ family, a, b, c, mods = NO_MODS }: { family: Family; a: string; b?: string; c?: string; mods?: Mods }) {
  const cut = await restrictedRow(mods.place); if (cut) return <NotOffered row={cut} path={`/in/${mods.place}`} />;
  const set = await restrictedPlaces(), r = await load(family, a, b, c, mods);
  const ctx = gridCtx(mods, set);
  if (r && !ctx && mods.place) { const to = retiredSlug(mods.place); if (to) permanentRedirect(`${r.path}${modPath({ ...mods, place: to })}`); }
  if (!r || !ctx) notFound();
  const g = gridPage(family, r, mods, ctx, new Set(await evidencedCategories())), p = g.p;
  const extra = g.grid ? gridBlocks(g.sub, r.path, ctx) : [], extraFaq = g.grid ? gridFaq(g.sub, ctx) : [];
  const faq = [...extraFaq, ...p.faq];
  const trail = g.grid ? [...p.trail.slice(0, -1), [p.trail[p.trail.length - 1]![0], r.path] as const, ...[ctx.cat?.name, ctx.use?.name, ctx.place?.name].filter((x): x is string => !!x).map((x) => [x] as const)] : p.trail;
  const near = ctx.place ? nearby(placeBySlug(ctx.place.slug)!, 24).filter((q) => inGrid(q) && !isRestricted(q, set)).slice(0, 6) : [];
  // Variants are linked from their base page only (one click deeper), and place variants from their neighbours: a crawler never walks category x use x place chains.
  const base = !(ctx.cat || ctx.use || ctx.place);
  const links: Array<{ title: string; items: Array<{ href: string; label: string }> }> = family === 'topup' ? [] : [
    ...(base ? [{ title: 'By kind of spending', items: CATEGORIES.map((x) => ({ href: `${r.path}${modPath({ ...mods, cat: x.slug })}`, label: x.name })) }, { title: 'By use', items: USES.map((x) => ({ href: `${r.path}${modPath({ ...mods, use: x.slug })}`, label: x.name })) }] : []),
    ...(near.length ? [{ title: `Near ${ctx.place!.name}`, items: near.map((q) => ({ href: `${r.path}${modPath({ ...mods, place: q.slug })}`, label: q.name })) }] : []),
    ...(ctx.place ? [{ title: `In ${ctx.place.name}`, items: [{ href: `/in/${ctx.place.slug}`, label: `The card in ${ctx.place.name}` }] }] : [])
  ];
  return (
    <Shell path={g.path} trail={trail as never} faq={p.faqHasData ? faq : undefined}>
      <article className="wrap page bpage">
        <h1>{g.h1}</h1>
        {p.paragraphs.slice(0, 1).map((x) => <p className="lead" key={x}>{x}</p>)}
        <TelegramButton from={g.path} label="Get the card" />
        <VizBoard sections={[
          ...extra.map((x, i) => textSection(`g${i}`, x.heading, x.paragraphs, 'sparkle')),
          ...(p.facts.length > 0 ? [factsSection('The numbers', p.facts)] : []),
          ...(r.networks && r.networks.length > 0 ? [linkSection('networks', 'Networks', r.networks.map((n) => ({ href: `/spend/${a}/${n.slug}`, label: `${r.coin!.symbol} on ${n.name}` })), 'globe')] : []),
          ...(p.steps.length > 0 ? [stepsSection(p.steps)] : []),
          ...(p.paragraphs.length > 1 ? [textSection('know', 'What to know', p.paragraphs.slice(1), 'shield')] : [])
        ]} />
        {faq.length > 0 && <VizFaq items={faq.map((q) => ({ question: q.question, answer: q.answer }))} />}
        {r.also && r.also.length > 0 && <p className="muted" style={{ marginTop: 24 }}>Also searched as: {r.also.join(', ')}.</p>}
        {p.note && <p className="muted">{p.note}</p>}
        <VizBoard idPrefix="vz-links" sections={[...links.map((l, i) => linkSection(`l${i}`, l.title, l.items)), ...(r.links.length > 0 ? [linkSection('related', 'Related', r.links.map((l) => ({ href: l.path, label: linkLabel(l) })))] : [])]} />
        {ctx.place && <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0){ctx.place.kind === 'neighbourhood' ? <>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)</> : null}.</p>}
        <p style={{ marginTop: 32 }}>See the full <Link href="/fees">fees and limits</Link>, or <Link href="/contact">ask a person</Link>.</p>
      </article>
    </Shell>
  );
}
