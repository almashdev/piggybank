import Link from 'next/link';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { minutesToRead } from '@/features/site/figures';
import { TITLES } from '@/features/site/product';
import { siteGuides } from '@/server/site-data';

const path = '/guides';
export const generateMetadata = async () => meta({ ...TITLES[path], path, noindex: (await siteGuides()).length === 0 });
export const dynamic = 'force-dynamic';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export default async function Page() {
  const list = await siteGuides();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Guides']]}>
      <div className="wrap narrow page">
        <h1>Guides</h1>
        <p className="lead">One question each, answered in a few minutes. For taps and buttons inside the bot, see the <Link href="/guide">cardholder guide</Link>.</p>
        <ul className="glist">{list.map((g) => <li key={g.slug}><h2><Link href={`/guides/${g.slug}`}>{g.title}</Link></h2><p>{g.description}</p><p className="hint">{minutesToRead(g.body_md)} min read. Updated <time dateTime={g.updated_at}>{day(g.updated_at)}</time></p></li>)}</ul>
        {list.length === 0 && <p>The guides are loading slowly. The <Link href="/faq">questions page</Link> has short answers.</p>}
      </div>
    </Shell>
  );
}
