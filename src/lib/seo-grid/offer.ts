// The walk through the pages of the grids for the daily notice to Bing (REQ-086): the same parts in the same order as the sitemap files,
// the strongest first, at most `max` pages a day. Pure: the parts are given, and the place where the last day ended.
import type { PagePart } from '@almash/kit/src/seo/page-files.ts';
import { PART_NAMES } from './parts.ts';

/** The part, and how many of its pages were told already. No part: nothing was told yet. */
export interface OfferPlace { part: string | null; pos: number }
export function nextOffer(parts: readonly PagePart[], from: OfferPlace, max: number): { paths: string[]; to: OfferPlace; end: boolean } {
  const order = PART_NAMES as readonly string[], paths: string[] = [];
  // a part that is gone (no coin is on) gives its turn to the next one that is there
  const start = from.part === null ? 0 : order.indexOf(from.part); let i = parts.findIndex((p) => order.indexOf(p.name) >= start), pos = parts[i]?.name === from.part ? from.pos : 0;
  while (i >= 0 && i < parts.length && paths.length < max) {
    const p = parts[i]!;
    for (; pos < p.count && paths.length < max; pos++) { const u = p.url(pos); if (u) paths.push(u); }
    if (pos >= p.count) { i++; pos = 0; }
  }
  const next = i < 0 ? undefined : parts[i];
  return { paths, to: { part: next?.name ?? null, pos }, end: !next };
}
