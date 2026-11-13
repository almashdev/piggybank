import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { call } from '@/lib/db/repo';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { buildPage, linkLabel, type Family, type SeoRow } from './page';

const SLUG = /^[A-Za-z0-9-]{2,40}$/;
/** One database read per page. An unknown or switched-off term answers 404 without a query when the slug is malformed. */
async function load(family: Family, a: string, b?: string, c?: string): Promise<SeoRow | null> {
  if (![a, b, c].every((x) => x === undefined || SLUG.test(x))) return null;
  const r = await call<SeoRow>('seo_page', { p_family: family, p_a: a, p_b: b ?? null, p_c: c ?? null });
  if (r.status === 'redirect' && r.to) permanentRedirect(r.to);
  return r.status === 'ok' ? r : null;
}
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function seoMetadata(family: Family, a: string, b?: string, c?: string): Promise<Metadata> {
  const r = await load(family, a, b, c);
  if (!r) return { title: 'Page not found', robots: { index: false, follow: false } };
  const p = buildPage(family, r);
  // below the quality gate: people can read it, search engines are told not to index it, and it has no canonical
  return meta({ title: p.title, description: p.description, path: r.path, noindex: !r.indexable });
}

export async function SeoPage({ family, a, b, c }: { family: Family; a: string; b?: string; c?: string }) {
  const r = await load(family, a, b, c);
  if (!r) notFound();
  const p = buildPage(family, r);
  return (
    <Shell path={r.path} trail={p.trail} faq={p.faqHasData ? p.faq : undefined}>
      <article className="wrap narrow page">
        <p className="kicker">{p.kicker}</p><h1>{p.h1}</h1>
        {p.paragraphs.slice(0, 1).map((x) => <p className="lead" key={x}>{x}</p>)}
        <TelegramButton from={r.path} />
        {p.facts.length > 0 && <><h2 style={{ marginTop: 32 }}>The numbers</h2>
          <table className="facts"><tbody>{p.facts.map((f) => <tr key={f.subject + f.label}><th scope="row">{f.label}</th><td>{f.value}<small>{f.source}, {day(f.as_of)}</small></td></tr>)}</tbody></table></>}
        {r.networks && r.networks.length > 0 && <><h2 style={{ marginTop: 32 }}>Networks</h2><ul className="chips">{r.networks.map((n) => <li key={n.slug}><Link href={`/spend/${a}/${n.slug}`}>{r.coin!.symbol} on {n.name}</Link></li>)}</ul></>}
        {p.steps.length > 0 && <><h2 style={{ marginTop: 32 }}>Step by step</h2><ol>{p.steps.map((x) => <li key={x}>{x}</li>)}</ol></>}
        <h2 style={{ marginTop: 32 }}>What to know</h2>
        {p.paragraphs.slice(1).map((x) => <p key={x}>{x}</p>)}
        {p.faq.length > 0 && <><h2 style={{ marginTop: 32 }}>Questions</h2><Faq items={p.faq} /></>}
        {r.also && r.also.length > 0 && <p className="muted" style={{ marginTop: 24 }}>Also searched as: {r.also.join(', ')}.</p>}
        {p.note && <p className="muted">{p.note}</p>}
        {r.links.length > 0 && <nav aria-label="Related pages" style={{ marginTop: 32 }}><h2>Related</h2><ul className="chips">{r.links.map((l) => <li key={l.path}><Link href={l.path}>{linkLabel(l)}</Link></li>)}</ul></nav>}
        <p style={{ marginTop: 32 }}>See the full <Link href="/fees">fees and limits</Link>, or <Link href="/contact">ask a person</Link>.</p>
      </article>
    </Shell>
  );
}
