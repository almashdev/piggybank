import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { FAQ } from '@/features/site/content';
import { searchItems, type SearchItem } from '@/features/search/index-items';
import { call } from '@/lib/db/repo';
import { FIXED_PAGES } from '@/lib/site';
import { ipHash } from '@/lib/server/session';
import { careers, seoHub } from '@/server/seo';

// Site search over what the site publishes: the fixed pages, the questions, the coin and comparison pages that pass
// the quality gate, and open roles. It works without scripts and is kept out of search engines.
const path = '/search';
export const metadata = { title: 'Search PiggyBank', robots: { index: false, follow: true } };
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (Array.isArray(raw) ? raw[0] ?? '' : raw ?? '').trim().slice(0, 80);
  let hits: ReturnType<typeof searchItems> = [], limited = false;
  if (q.length >= 2) {
    const [hub, jobs] = await Promise.all([seoHub(), careers()]);
    const items: SearchItem[] = [
      ...FIXED_PAGES.filter((p) => p.path !== '/play').map((p) => ({ path: p.path, title: p.name, text: p.note, kind: 'Page' as const })),
      ...FAQ.map((f) => ({ path: '/faq', title: f.question, text: f.answer, kind: 'Question' as const })),
      ...hub.map((h) => ({ path: h.path, title: h.label, text: h.family === 'compare' || h.family === 'alternatives' ? `PiggyBank beside ${h.label}` : `Top up the card with ${h.label}`, kind: 'Guide' as const })),
      ...jobs.map((j) => ({ path: `/careers/${j.slug}`, title: j.title, text: j.summary, kind: 'Role' as const }))
    ];
    hits = searchItems(items, q);
    limited = !(await call<boolean>('search_log', { p_q: q, p_hits: hits.length, p_ip_key: await ipHash() }).catch(() => true));
    if (limited) hits = [];
  }
  return (
    <Shell path={path} trail={[['Home', '/'], ['Search']]}>
      <div className="wrap narrow page">
        <p className="kicker">Search</p><h1>Search this site</h1>
        <form action="/search" method="get" role="search" className="row"><label className="sr" htmlFor="q">Search for</label>
          <input className="input" id="q" name="q" type="search" defaultValue={q} minLength={2} maxLength={80} required placeholder="fees, coins, top up" /><button className="btn btn--primary" type="submit">Search</button></form>
        {limited && <p className="alert" role="alert">Too many searches. Wait a minute and try again.</p>}
        {q.length >= 2 && !limited && <p className="muted" role="status">{hits.length === 0 ? 'Nothing found. Try one or two plain words, or ask in the bot.' : `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`}</p>}
        <ul className="results" style={{ listStyle: 'none', padding: 0 }}>{hits.map((h, i) => <li key={h.path + i} className="card" style={{ marginBottom: 12 }}>
          <p className="kicker">{h.kind}</p><h2><Link href={h.path}>{h.title}</Link></h2><p>{h.snippet}</p></li>)}</ul>
        <h2 style={{ marginTop: 32 }}>Rather ask a person?</h2>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
