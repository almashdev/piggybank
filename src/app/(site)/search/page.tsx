import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { searchItems } from '@/features/search/index-items';
import { call } from '@/lib/db/repo';
import { findCoins } from '@/lib/seo-grid/crypto';
import { ipHash } from '@/lib/server/session';
import { searchList } from '@/server/search-list';

// Site search over what the site publishes: server/search-list.ts, plus any coin of the long list. It works without scripts and is kept out of search engines.
const path = '/search';
export const metadata = { title: 'Search PiggyBank', robots: { index: false, follow: true } };
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (Array.isArray(raw) ? raw[0] ?? '' : raw ?? '').trim().slice(0, 80);
  let hits: ReturnType<typeof searchItems> = [], limited = false;
  if (q.length >= 2) {
    const items = await searchList(), coins = findCoins(q, 5).map((c) => ({ path: `/crypto/${c.slug}`, title: c.name, snippet: `Can ${c.name} (${c.symbol}) top up the card?`, kind: 'Guide' as const }));
    hits = searchItems(items, q);
    // a coin of the long list shows after what the site says about the words, unless it is what was typed
    hits = [...hits, ...coins.filter((c) => !hits.some((h) => h.path === c.path))].slice(0, 24);
    limited = !(await call<boolean>('search_log', { p_q: q, p_hits: hits.length, p_ip_key: await ipHash() }).catch(() => true));
    if (limited) hits = [];
  }
  return (
    <Shell path={path} trail={[['Home', '/'], ['Search']]}>
      <div className="wrap narrow page">
        <h1>Search this site</h1>
        <form action="/search" method="get" role="search" className="sform"><label className="sr" htmlFor="q">Search for</label>
          <input className="input" id="q" name="q" type="search" defaultValue={q} minLength={2} maxLength={80} required placeholder="fees, coins, top up" /><button className="btn btn--primary" type="submit">Search</button></form>
        {limited && <p className="alert" role="alert">Too many searches. Wait a minute and try again.</p>}
        {q.length >= 2 && !limited && <p className="muted" role="status">{hits.length === 0 ? 'Nothing found. Try one or two plain words, or ask in the bot.' : `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`}</p>}
        <ul className="results">{hits.map((h, i) => <li key={h.path + i}>
          <h2 className="h3"><Link href={h.path}>{h.title}</Link></h2><p>{h.snippet}</p></li>)}</ul>
        <h2>Rather ask a person?</h2>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
