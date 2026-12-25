// What an investor reads must not carry our own working notes: file names, setting names, release codes and build remarks.
// The Admin's copy of the deck keeps them, so a figure can be checked.
import type { Deck, DeckUpdate } from '@almash/kit/src/learn/index.ts';

const INTERNAL = /docs\/|\.md\b|[a-z]+_[a-z]+|OPEN_QUESTIONS|\bkit\b|\bvendored\b|\bschema\b|\badapter\b|not deployed|emails\/|\/account|\/careers|\b(vercel|cloudflare|caddy)\b|\.\.\.$/i;
export const isInternal = (s: string) => INTERNAL.test(s);
const up = (s: string) => s.replace(/^./, (x) => x.toUpperCase());

export function deckForInvestor(d: Deck): Deck {
  return { ...d, slides: d.slides.map((s) => {
    const out = { ...s } as typeof s & { note?: string; figures?: Array<{ label: string; value: string; source?: string }> };
    if (out.note && isInternal(out.note)) delete out.note;
    if (out.figures) out.figures = out.figures.map(({ source, ...f }) => (source && !isInternal(source) ? { ...f, source } : f));
    return out as typeof s;
  }) };
}
/** Newest first. An update with nothing left to tell an investor is not shown. */
export function updatesForInvestor(list: DeckUpdate[]): DeckUpdate[] {
  return list.map((u) => {
    const title = up(u.title.replace(/^(R\d+[A-Z]?|Release [\d.]+)\b:?\s*(prep:|core:|port\b)?\s*/i, '').replace(/\s*\([^)]*\)\s*$/, '').replace(/, kit [\d.]+$/, '').trim() || 'Product update');
    const summary = u.summary && !/^(Date:|Built |Prepared )/.test(u.summary) && !isInternal(u.summary) ? up(u.summary) : '';
    return { ...u, title, summary, points: u.points.filter((p) => !isInternal(p)) };
  }).filter((u) => u.summary || u.points.length > 0).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}
