import Link from 'next/link';
import { notFound } from 'next/navigation';
import { render } from '@almash/kit/src/guides/markdown.ts';
import { article } from '@almash/kit/src/seo/jsonld.ts';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { fillTokens, minutesToRead } from '@/features/site/figures';
import { SITE } from '@/lib/site';
import { siteData, siteGuides } from '@/server/site-data';

type P = { params: Promise<{ slug: string }> };
export const dynamic = 'force-dynamic';
const find = async (slug: string) => (await siteGuides()).find((g) => g.slug === slug);
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export async function generateMetadata({ params }: P) {
  const g = await find((await params).slug); if (!g) return { title: 'Page not found', robots: { index: false, follow: false } };
  return meta({ title: g.title, description: g.description, path: `/guides/${g.slug}`, type: 'article', published: g.published_at, modified: g.updated_at });
}
export default async function Page({ params }: P) {
  const g = await find((await params).slug); if (!g) notFound();
  const [d, all] = await Promise.all([siteData(), siteGuides()]), path = `/guides/${g.slug}`;
  const body = d ? render(fillTokens(g.body_md, d)) : null, at = all.findIndex((x) => x.slug === g.slug), more = [1, 2, 3].map((n) => all[(at + n) % all.length]!).filter((x, i, xs) => x.slug !== g.slug && xs.indexOf(x) === i);
  const ld = { ...article(SITE, { path, headline: g.title, description: g.description, published: g.published_at, modified: g.updated_at, author: 'PiggyBank' }), author: { '@id': `${SITE.origin}/#organization` } };
  return (
    <Shell path={path} trail={[['Home', '/'], ['Guides', '/guides'], [g.title]]} ld={[ld]}>
      <article className="wrap narrow page">
        <h1>{g.title}</h1>
        <p className="lead">{g.description}</p>
        <p className="hint">{minutesToRead(g.body_md)} min read. Written <time dateTime={g.published_at}>{day(g.published_at)}</time>{g.updated_at.slice(0, 10) !== g.published_at.slice(0, 10) && <>, updated <time dateTime={g.updated_at}>{day(g.updated_at)}</time></>}</p>
        {body ? <div className="gdx" dangerouslySetInnerHTML={{ __html: body.html }} /> : <p>This guide is loading slowly. Try again in a minute, or ask in the bot.</p>}
        <TelegramButton from={path} label="Ask a person in the bot" />
        <h2>Read next</h2><ul className="more">{more.map((x) => <li key={x.slug}><Link href={`/guides/${x.slug}`}>{x.title}</Link></li>)}</ul>
      </article>
    </Shell>
  );
}
