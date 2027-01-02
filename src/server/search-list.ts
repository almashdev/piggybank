import 'server-only';
import type { SearchItem } from '@/features/search/index-items';
import { faqGroups } from '@/features/site/faq';
import { answerPages } from '@/features/site/answers';
import { answerPath } from '@almash/kit/answers';
import { FIXED_PAGES } from '@/lib/site';
import { MAJOR, coinBySlug } from '@/lib/seo-grid/crypto';
import { countries } from '@/lib/seo-grid/places';
import { careers, seoHub } from './seo';
import { restrictedPlaces, siteData, siteGuides } from './site-data';

/** Everything the site search can find, built once for the header dialog, the search page and the phone app. */
export async function searchList(): Promise<SearchItem[]> {
  const [d, guides, hub, jobs, cut] = await Promise.all([siteData(), siteGuides(), seoHub(), careers(), restrictedPlaces()]);
  const card = (f: string) => f === 'compare' || f === 'alternatives';
  return [
    ...FIXED_PAGES.map((p) => ({ path: p.path, title: p.name, text: p.note, words: p.words, kind: 'Page' as const })),
    { path: '/account/sign-in', title: 'Sign in', text: 'Your balance, cards and payments on this site', words: 'login log in account password', kind: 'Page' as const },
    ...(d?.tiers ?? []).map((t) => ({ path: t.key === 'vault' ? '/vault' : '/tiers', title: `${t.name} tier`, text: t.design, words: 'tiers level card points limits', kind: 'Page' as const })),
    ...faqGroups(d).flatMap((g) => g.items.map((f) => ({ path: g.id === 'basics' ? '/faq' : `/faq#${g.id}`, title: f.question, text: f.answer, words: g.id === 'cost' ? 'fees price charge' : g.title.toLowerCase(), kind: 'Question' as const }))),
    ...answerPages(d).map((a) => ({ path: answerPath(a), title: a.question, text: a.answer, words: 'answer', kind: 'Article' as const })),
    ...guides.map((g) => ({ path: `/guides/${g.slug}`, title: g.title, text: g.description, words: 'guide', kind: 'Article' as const })),
    ...hub.map((h) => ({ path: h.path, title: h.label, text: card(h.family) ? `PiggyBank beside ${h.label}` : `Top up the card with ${h.label}`, words: 'fees limits', kind: 'Guide' as const })),
    ...MAJOR.flatMap((s) => { const c = coinBySlug(s); return c ? [{ path: `/crypto/${c.slug}`, title: c.name, text: `Can ${c.name} (${c.symbol}) top up the card?`, words: 'spend coin crypto fees', kind: 'Guide' as const }] : []; }),
    ...countries(cut).map((c) => ({ path: `/in/${c.slug}`, title: c.name, text: `The card in ${c.name}`, words: 'country', kind: 'Place' as const })),
    ...jobs.map((j) => ({ path: `/careers/${j.slug}`, title: j.title, text: j.summary, words: 'job', kind: 'Role' as const }))
  ];
}
