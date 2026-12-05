import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { call } from '@/lib/db/repo';
import { evidencedCategories } from '@/server/seo';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { buildPage, linkLabel, type Family, type SeoRow } from './page';
import { CATEGORIES, USES, catBySlug, usageBySlug } from '@/lib/seo-grid/dims';
import { modPath, NO_MODS, type Mods } from '@/lib/seo-grid/grid';
import { isReviewed, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { gridBlocks, gridFaq, variantH1, variantTitle, type Ctx, type Subject } from '@/lib/seo-grid/text';

const SLUG = /^[A-Za-z0-9-]{2,40}$/;
/** One database read per page. An unknown or switched-off term answers 404 without a query when the slug is malformed. */
async function load(family: Family, a: string, b?: string, c?: string, m: Mods = NO_MODS): Promise<SeoRow | null> {
  if (![a, b, c].every((x) => x === undefined || SLUG.test(x))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: c ?? null });
  if (r.status === 'redirect' && r.to) permanentRedirect(`${r.to}${modPath(m)}`);
  return r.status === 'ok' ? r : null;
}
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The grid context of a variant. Null when the place does not exist (a 404). */
export function gridCtx(m: Mods): Ctx | null {
  const row = m.place ? placeBySlug(m.place) : null;
  if (m.place && !row) return null;
  return { cat: catBySlug(m.cat), use: usageBySlug(m.use), place: row ? placeCtx(row) : null };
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

export async function seoMetadata(family: Family, a: string, b?: string, c?: string, m: Mods = NO_MODS): Promise<Metadata> {
  const r = await load(family, a, b, c, m), ctx = gridCtx(m);
  if (!r || !ctx) return { title: 'Page not found', robots: { index: false, follow: false } };
  const g = gridPage(family, r, m, ctx, new Set(await evidencedCategories()));
  // below the quality gate: people can read it, search engines are told not to index it, and it has no canonical
  return meta({ title: g.title, description: g.description, path: g.path, noindex: !g.indexable });
}

export async function SeoPage({ family, a, b, c, mods = NO_MODS }: { family: Family; a: string; b?: string; c?: string; mods?: Mods }) {
  const r = await load(family, a, b, c, mods);
  const ctx = gridCtx(mods);
  if (!r || !ctx) notFound();
  const g = gridPage(family, r, mods, ctx, new Set(await evidencedCategories())), p = g.p;
  const extra = g.grid ? gridBlocks(g.sub, r.path, ctx) : [], extraFaq = g.grid ? gridFaq(g.sub, ctx) : [];
  const faq = [...extraFaq, ...p.faq];
  const trail = g.grid ? [...p.trail.slice(0, -1), [p.trail[p.trail.length - 1]![0], r.path] as const, ...[ctx.cat?.name, ctx.use?.name, ctx.place?.name].filter((x): x is string => !!x).map((x) => [x] as const)] : p.trail;
  const near = ctx.place ? nearby(placeBySlug(ctx.place.slug)!, 6) : [];
  // Variants are linked from their base page only (one click deeper), and place variants from their neighbours: a crawler never walks category x use x place chains.
  const base = !(ctx.cat || ctx.use || ctx.place);
  const links: Array<{ title: string; items: Array<{ href: string; label: string }> }> = family === 'topup' ? [] : [
    ...(base ? [{ title: 'By kind of spending', items: CATEGORIES.map((x) => ({ href: `${r.path}${modPath({ ...mods, cat: x.slug })}`, label: x.name })) }, { title: 'By use', items: USES.map((x) => ({ href: `${r.path}${modPath({ ...mods, use: x.slug })}`, label: x.name })) }] : []),
    ...(near.length ? [{ title: `Near ${ctx.place!.name}`, items: near.map((q) => ({ href: `${r.path}${modPath({ ...mods, place: q.slug })}`, label: q.name })) }] : []),
    ...(ctx.place ? [{ title: `In ${ctx.place.name}`, items: [{ href: `/in/${ctx.place.slug}`, label: `The card in ${ctx.place.name}` }] }] : [])
  ];
  return (
    <Shell path={g.path} trail={trail as never} faq={p.faqHasData ? faq : undefined}>
      <article className="wrap narrow page">
        <p className="kicker">{p.kicker}</p><h1>{g.h1}</h1>
        {p.paragraphs.slice(0, 1).map((x) => <p className="lead" key={x}>{x}</p>)}
        <TelegramButton from={g.path} />
        {extra.map((x) => <section key={x.heading}><h2 style={{ marginTop: 32 }}>{x.heading}</h2>{x.paragraphs.map((t) => <p key={t}>{t}</p>)}</section>)}
        {p.facts.length > 0 && <><h2 style={{ marginTop: 32 }}>The numbers</h2>
          <table className="facts"><tbody>{p.facts.map((f) => <tr key={f.subject + f.label}><th scope="row">{f.label}</th><td>{f.value}<small>{f.source}, {day(f.as_of)}</small></td></tr>)}</tbody></table></>}
        {r.networks && r.networks.length > 0 && <><h2 style={{ marginTop: 32 }}>Networks</h2><ul className="chips">{r.networks.map((n) => <li key={n.slug}><Link href={`/spend/${a}/${n.slug}`}>{r.coin!.symbol} on {n.name}</Link></li>)}</ul></>}
        {p.steps.length > 0 && <><h2 style={{ marginTop: 32 }}>Step by step</h2><ol>{p.steps.map((x) => <li key={x}>{x}</li>)}</ol></>}
        <h2 style={{ marginTop: 32 }}>What to know</h2>
        {p.paragraphs.slice(1).map((x) => <p key={x}>{x}</p>)}
        {faq.length > 0 && <><h2 style={{ marginTop: 32 }}>Questions</h2><Faq items={faq} /></>}
        {r.also && r.also.length > 0 && <p className="muted" style={{ marginTop: 24 }}>Also searched as: {r.also.join(', ')}.</p>}
        {p.note && <p className="muted">{p.note}</p>}
        {links.map((l) => <nav key={l.title} aria-label={l.title} style={{ marginTop: 24 }}><h2>{l.title}</h2><ul className="chips">{l.items.map((i) => <li key={i.href}><Link href={i.href}>{i.label}</Link></li>)}</ul></nav>)}
        {r.links.length > 0 && <nav aria-label="Related pages" style={{ marginTop: 32 }}><h2>Related</h2><ul className="chips">{r.links.map((l) => <li key={l.path}><Link href={l.path}>{linkLabel(l)}</Link></li>)}</ul></nav>}
        {ctx.place && <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0){ctx.place.kind === 'neighbourhood' ? <>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> (ODbL)</> : null}.</p>}
        <p style={{ marginTop: 32 }}>See the full <Link href="/fees">fees and limits</Link>, or <Link href="/contact">ask a person</Link>.</p>
      </article>
    </Shell>
  );
}
