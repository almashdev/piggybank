import '@almash/kit/src/learn/learn.css';
import type { DeckUpdate } from '@almash/kit/src/learn/index.ts';
import { DeckView } from '@almash/kit/src/learn/ui.tsx';
import { requireAdmin } from '@/lib/server/session';
import { LEARN } from '@/features/learn/server';
import { deck } from '@/content/deck';
import updates from '@/content/deck-updates.json';

// The investor deck (Owner and Admin): slides from src/content/deck.ts, updates generated from docs/releases.
export const metadata = { title: 'Investor deck', robots: { index: false, follow: false } };
export default async function DeckPage() {
  await requireAdmin(LEARN.deck);
  return <DeckView deck={deck} updates={updates as DeckUpdate[]} />;
}
