import type { FeedItem } from '@almash/kit/src/investor/index.ts';
import type { Deck } from '@almash/kit/src/learn/index.ts';
import type { Doc } from '../../content/investor-library.ts';
import { longDate } from '../../lib/dates.ts';
import { texts, type Block } from '../../server/mobile-public-blocks.ts';

// The documents written on this site as the blocks the phone app draws: the same words as DocView and PitchDeck in Library.tsx.
// The sources behind a part stay with the Admins, as on the website.
const asOf = (d: string | null | undefined): Block => ({ t: 'text', muted: true, text: `As of ${longDate(d)}. "To confirm" marks a number nobody has confirmed yet.` });

/** `sources` names the files behind each part: for an Admin, never for an investor. */
export const docBlocks = (d: Doc, sources = false): Block[] => [{ t: 'text', lead: true, text: d.lead }, asOf(d.asOf), ...d.parts.flatMap((x): Block[] => [
  { t: 'heading', level: 2, text: x.h }, ...texts(x.p ?? []), ...(x.list ? [{ t: 'list' as const, items: x.list }] : []), ...(x.table ? [{ t: 'table' as const, head: x.table.head, rows: x.table.rows }] : []), ...(sources && x.source ? [{ t: 'text' as const, muted: true, text: `Source: ${x.source}` }] : [])])];

export const deckBlocks = (deck: Deck, updates: FeedItem[]): Block[] => [asOf(deck.asOf), ...deck.slides.flatMap((s, i): Block[] => [
  { t: 'heading', level: 2, text: s.title, kicker: `${i + 1} of ${deck.slides.length}` },
  ...(s.kind === 'title' && s.subtitle ? texts([s.subtitle]) : []), ...(s.kind === 'text' ? texts([s.body]) : []), ...(s.kind === 'points' ? [{ t: 'list' as const, items: s.points }] : []),
  ...(s.kind === 'figures' ? [{ t: 'facts' as const, rows: s.figures.map((f) => ({ label: f.label, value: f.value, note: `Source: ${f.source}` })) }] : []),
  ...(s.kind === 'updates' ? [{ t: 'list' as const, items: updates.slice(0, s.count ?? 3).map((u) => `${u.title}${u.date ? `, ${longDate(u.date)}` : ''}: ${u.points[0]}`) }] : []),
  ...(s.note ? [{ t: 'text' as const, muted: true, text: s.note }] : [])])];
