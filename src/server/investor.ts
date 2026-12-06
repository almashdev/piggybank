import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { investorCookie, investorFeed, investorLibrary, investorMe, investorNoticesRead, type FeedItem, type InvestorDeps, type InvestorMe, type Library } from '@almash/kit/src/investor/index.ts';
import type { DeckUpdate } from '@almash/kit/src/learn/index.ts';
import updates from '@/content/deck-updates.json';
import { call } from '@/lib/db/repo';
import { ORIGIN } from '@/lib/site';
import { BRAND } from '../../emails/src/brand.ts';
import { requireAdmin } from '@/lib/server/session';

// The investor portal (kit investor; reference platform release 50, 4300 and 4301): PiggyBank's own documents and
// release notes only. The database decides everything through app.investor(p_name, p). FILE_LINK_SECRET signs the
// 5-minute document links (at least 32 characters; without it documents do not open).
export const BUSINESS = BRAND.name;
const SISTERS = ['CarmaCars', 'Ajar', 'EJAR', 'Boook', 'BuyBack', 'CleanGuys', 'Clean Guys', 'TokenRocket', 'PiggyBank', 'Zillions', 'AdRunners', 'Almash'].filter((b) => b !== BRAND.name);
let deps: InvestorDeps | null = null;
export function investorDeps(): InvestorDeps {
  deps ??= {
    slug: 'piggybank', base: '/investor', secure: ORIGIN.startsWith('https://'),
    fileSecret: (process.env.FILE_LINK_SECRET ?? '').trim(),
    brand: { name: BRAND.name, origin: ORIGIN, accent: BRAND.pinkDeep, accentText: '#ffffff', footer: 'PiggyBank, a brand of Almash Corp, Toronto, Ontario, Canada.', contactEmail: 'investors@piggybank.cards' },
    call: <T,>(name: string, p: Record<string, unknown>) => call<T>('investor', { p_name: name, p })
  };
  return deps;
}
export async function requireInvestorAdmin(): Promise<string> { return (await requireAdmin('/admin/investors')).staff_id; }
export const currentInvestor = cache(async (): Promise<{ me: InvestorMe; cookie: string } | null> => {
  const cookie = (await cookies()).get(investorCookie(investorDeps()))?.value ?? null;
  const me = await investorMe(investorDeps(), cookie);
  return me && cookie ? { me, cookie } : null;
});
export async function requireInvestor(): Promise<{ me: InvestorMe; cookie: string }> {
  const s = await currentInvestor();
  if (!s) redirect('/investor/sign-in');
  return s;
}
export const readLibrary = (cookie: string): Promise<Library> => investorLibrary(investorDeps(), cookie);
export const markNoticesRead = (cookie: string): Promise<void> => investorNoticesRead(investorDeps(), cookie);
export const investorFeedItems = (): FeedItem[] => investorFeed(updates as DeckUpdate[], { brands: SISTERS });
