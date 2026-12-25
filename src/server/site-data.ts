import 'server-only';
import { cache } from 'react';
import { call } from '@/lib/db/repo';
import { cached } from './public';
import { fillTokens, type SiteData } from '@/features/site/figures';

/** Every figure of the public site in one read (app.site_public), kept a minute with a last good copy. Null only when the database has
 *  never answered since the server started: a page then leaves its numbers out instead of guessing them. */
export const siteData = cache(() => cached<SiteData | null>('site', () => call<SiteData>('site_public'), null));

/** Used only while the database has never answered: a page for one of these places must not promise the card by accident. */
const SAFE_RESTRICTED = ['cuba', 'iran', 'north-korea', 'syria', 'ukraine-crimea', 'ukraine-sevastopol-city', 'ukraine-donetsk', 'ukraine-luhansk'];
/** The places where the card is not offered (setting card_restricted_places). */
export const restrictedPlaces = async (): Promise<ReadonlySet<string>> => new Set((await siteData())?.restricted ?? SAFE_RESTRICTED);

export interface SiteGuide { slug: string; title: string; description: string; body_md: string; published_at: string; updated_at: string }
/** The published guides. A short description may hold a live figure too, so it is filled here; the body is filled where it is drawn. */
export const siteGuides = cache(async () => { const [list, d] = await Promise.all([cached<SiteGuide[]>('guides', () => call<SiteGuide[]>('site_guides'), [], 300_000), siteData()]); return d ? list.map((g) => ({ ...g, description: fillTokens(g.description, d) })) : list; });
