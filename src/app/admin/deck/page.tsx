import '@almash/kit/src/learn/learn.css';
import type { DeckUpdate } from '@almash/kit/src/learn/index.ts';
import { LIBRARY } from '@/content/investor-library';
import { DeckView } from '@almash/kit/src/learn/ui.tsx';
import Link from 'next/link';
import { requireAdmin } from '@/lib/server/session';
import { LEARN } from '@/features/learn/server';
import { deck } from '@/content/deck';
import updates from '@/content/deck-updates.json';

// The investor deck (Owner and Admin): slides from src/content/deck.ts, updates generated from docs/releases.
export const metadata = { title: 'Investor deck', robots: { index: false, follow: false } };
export default async function DeckPage() {
  await requireAdmin(LEARN.deck);
  return <><nav className="tabs" aria-label="Investor documents">{LIBRARY.map((d) => <Link key={d.slug} href={`/admin/deck/${d.slug}`}>{d.title}</Link>)}</nav><DeckView deck={deck} updates={updates as DeckUpdate[]} /></>;
}
