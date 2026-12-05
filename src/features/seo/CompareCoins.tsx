import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { call } from '@/lib/db/repo';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { USES, usageBySlug } from '@/lib/seo-grid/dims';
import { modPath, parseCompare, parseMods } from '@/lib/seo-grid/grid';
import { isReviewed, nearby, placeBySlug, placeCtx } from '@/lib/seo-grid/places';
import { compareText, unsafe } from '@/lib/seo-grid/text';
import type { SeoRow } from './page';

// Comparisons of two coins and of two networks (REQ-071): every figure is a sourced fact of the base pages being compared; the page is indexable only when both pass the gate.
const SLUG = /^[a-z0-9-]{2,40}$/;
async function read(family: 'spend_coin' | 'spend_pair', a: string, b?: string): Promise<SeoRow | null> {
  if (!SLUG.test(a) || (b && !SLUG.test(b))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: null });
  return r.status === 'ok' ? r : null;
}
async function build(segs: string[]) {
  const c = parseCompare(segs); if (!c) return null;
  const m = parseMods(c.rest, { cats: false }); if (!m) return null;
  const row = m.place ? placeBySlug(m.place) : null; if (m.place && !row) return null;
  const place = row ? placeCtx(row) : null, use = usageBySlug(m.use);
  const [x, y] = c.kind === 'coins' ? [await read('spend_coin', c.a), await read('spend_coin', c.b)] : [await read('spend_pair', c.coin!, c.a), await read('spend_pair', c.coin!, c.b)];
  if (!x || !y) return null;
  const side = (r: SeoRow, name: string) => ({ name, facts: r.facts, extra: c.kind === 'coins' ? (r.networks ?? []).map((n) => n.name) : [r.coin!.symbol] });
  const through = c.kind === 'networks' ? x.coin!.symbol : '';
  const text = compareText(c.kind, side(x, c.kind === 'coins' ? x.coin!.symbol : x.network!.name), side(y, c.kind === 'coins' ? y.coin!.symbol : y.network!.name), { use, place }, through);
  const path = `${c.base}${modPath(m)}`;
  return { c, m, x, y, text, place, use, path, indexable: x.indexable && y.indexable && (!place || isReviewed(place.slug)), bad: unsafe(text.blocks, text.faq) };
}
export async function compareMetadata(segs: string[]): Promise<Metadata> {
  const b = await build(segs);
  if (!b) return { title: 'Page not found', robots: { index: false, follow: false } };
  return meta({ title: b.text.title, description: b.text.description, path: b.path, noindex: !b.indexable || b.bad });
}
export async function CompareCoins({ segs }: { segs: string[] }) {
  const b = await build(segs); if (!b || b.bad) notFound();
  const { text, place, use } = b; const near = place ? nearby(placeBySlug(place.slug)!, 6) : [];
  return (
    <Shell path={b.path} trail={[['Home', '/'], ['Compare cards', '/compare'], [text.h1]] as never}>
      <article className="wrap narrow page">
        <p className="kicker">Compare</p><h1>{text.h1}</h1>
        {text.blocks.filter((x) => !x.heading).map((x) => x.paragraphs.map((t) => <p className="lead" key={t}>{t}</p>))}
        <TelegramButton from={b.path} />
        <table className="facts"><thead><tr><th scope="col">Item</th><th scope="col">{text.head[0]}</th><th scope="col">{text.head[1]}</th></tr></thead>
          <tbody>{text.rows.map(([k, l, r]) => <tr key={k}><th scope="row">{k}</th><td>{l}</td><td>{r}</td></tr>)}</tbody></table>
        {text.blocks.filter((x) => x.heading).map((x) => <section key={x.heading}><h2 style={{ marginTop: 32 }}>{x.heading}</h2>{x.paragraphs.map((t) => <p key={t}>{t}</p>)}</section>)}
        {use && <section><h2 style={{ marginTop: 32 }}>{use.name}</h2><p>{use.plan.join(' ')}</p></section>}
        {place && <section><h2 style={{ marginTop: 32 }}>In {place.name}</h2><p>PiggyBank is offered worldwide{place.kind === 'country' ? `, ${place.label} included` : ''}. Ask in the Telegram bot, where a person answers, about anything that depends on your situation.</p></section>}
        <h2 style={{ marginTop: 32 }}>Questions</h2><Faq items={text.faq} />
        <nav aria-label="Related pages" style={{ marginTop: 24 }}><h2>Related</h2><ul className="chips">
          <li><Link href={b.x.path}>{b.x.coin!.symbol}{b.x.network ? ` on ${b.x.network.name}` : ''}</Link></li><li><Link href={b.y.path}>{b.y.coin!.symbol}{b.y.network ? ` on ${b.y.network.name}` : ''}</Link></li>
          {!use && !place && USES.map((u) => <li key={u.slug}><Link href={`${b.c.base}${modPath({ cat: null, use: u.slug, place: b.m.place })}`}>{u.name}</Link></li>)}
          {place && near.map((q) => <li key={q.slug}><Link href={`${b.c.base}${modPath({ cat: null, use: b.m.use, place: q.slug })}`}>{q.name}</Link></li>)}</ul></nav>
        {place && <p className="muted">Place data: <a href="https://www.geonames.org">GeoNames</a> (CC BY 4.0).</p>}
      </article>
    </Shell>
  );
}
