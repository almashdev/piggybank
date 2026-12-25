import 'server-only';
import type { EntityFacts } from '@almash/kit/src/seo/llms.ts';
import { FIXED_PAGES, ORIGIN } from '@/lib/site';
import { keyPageOpen } from '@/features/site/key-pages';
import { faqAll } from '@/features/site/faq';
import { feeRows, tierRows } from '@/features/site/figures';
import { ownFacts, publicSettings } from './public';
import { seoHub } from './seo';
import { siteData, siteGuides } from './site-data';

/** What answer engines read: the fixed pages, the gated programmatic pages, and our own published facts. */
export async function entityFacts(): Promise<EntityFacts> {
  const [s, facts, hub, d, guides] = await Promise.all([publicSettings(), ownFacts(), seoHub(), siteData(), siteGuides()]);
  return {
    name: 'PiggyBank', url: ORIGIN, email: s.support_email || null,
    summary: 'PiggyBank is a crypto card you get and manage through a Telegram bot. You top it up with crypto and pay where cards are accepted. The team replies in the same chat; simple questions may get an automated answer first, and a person is always reachable.',
    sections: [
      { title: 'Pages', links: FIXED_PAGES.filter((p) => !p.path.startsWith('/legal') && p.path !== '/play' && p.path !== '/reviews' && keyPageOpen(p.path, d)).map((p) => ({ name: p.name, path: p.path, note: p.note })) },
      { title: 'Guides', links: guides.map((g) => ({ name: g.title, path: `/guides/${g.slug}`, note: g.description })) },
      { title: 'Coins, networks and comparisons', links: hub.slice(0, 200).map((h) => ({ name: h.label, path: h.path })) }
    ],
    facts: [...(d ? [...feeRows(d).map((f) => [f.label, f.value] as [string, string]), ...tierRows(d).map((r) => [r.label, r.values.map((v, i) => `${d.tiers[i]!.name}: ${v}`).join('; ')] as [string, string])] : []), ...facts.map((f) => [f.label, `${f.value} (${f.source}, ${f.as_of})`] as [string, string])],
    faq: faqAll(d)
  };
}
