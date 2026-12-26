import 'server-only';
import { sharedRead } from '@almash/kit/src/db/index.ts';
import { call } from '@/lib/db/repo';
import { cached } from './public';

export interface SearchState { closed: boolean; scope: string; indexnow_key: string | null }
export const searchState = () => cached<SearchState>('search', () => call<SearchState>('search_state'), { closed: true, scope: 'core', indexnow_key: null }, 300_000);
export interface SitemapRow { path: string; lastmod: string | null }
/** One short read for every sitemap file, kept with the last good answer; it throws when the database never answered, so a crawler is told to come back. */
export const seoSitemap = () => sharedRead('seo_sitemap', () => call<SitemapRow[]>('seo_sitemap'));
export interface HubRow { family: string; a: string; b: string | null; c: string | null; path: string; label: string }
export const seoHub = () => cached<HubRow[]>('hub', () => call<HubRow[]>('seo_hub'), [], 600_000);
export interface Posting { id: string; slug: string; title: string; team: string | null; location: string; kind: string; summary: string; body: string; published_at: string; updated_at: string }
export const careers = () => cached<Posting[]>('careers', () => call<Posting[]>('careers_feed'), [], 120_000);
export const gameOn = () => cached<boolean>('game', async () => (await call<{ on: boolean }>('game_state')).on, false, 120_000);
export interface PublicReview { id: string; rating: number; body: string; at: string; offer: string; business: string; reply: string | null }
export interface PublicReviews { count: number; average: number | null; items: PublicReview[] }
/** Published reviews of real accounts only (the database leaves out test accounts and anything not published). */
export const reviewsPublic = (ttlMs = 120_000) => cached<PublicReviews>(`reviews:${ttlMs}`, () => call<PublicReviews>('reviews_public'), { count: 0, average: null, items: [] }, ttlMs);
