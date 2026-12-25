import type { DeckUpdate } from '@almash/kit/src/learn/index.ts';
import updates from './deck-updates.json' with { type: 'json' };

/** What each release added, newest first by its date: the file itself is in the order of the file names. */
export const deckNews: DeckUpdate[] = [...(updates as DeckUpdate[])].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
