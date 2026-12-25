import Link from 'next/link';
import { notFound } from 'next/navigation';
import { InvestorFrame } from '@almash/kit/src/investor/ui.tsx';
import { DeckView } from '@almash/kit/src/learn/ui.tsx';
import type { DeckUpdate } from '@almash/kit/src/learn/index.ts';
import { deck } from '@/content/deck';
import updates from '@/content/deck-updates.json';
import { deckForInvestor, updatesForInvestor } from '@/features/investor/clean';
import { LIBRARY, READING } from '@/content/investor-library';
import { DocView } from '@/features/investor/Library';
import { BUSINESS, requireInvestor } from '@/server/investor';

// A document written on this site, behind the investor's own sign-in.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params; return { title: READING.find((d) => d.slug === slug)?.title ?? 'Document', robots: { index: false, follow: false } }; }
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, { me }] = await Promise.all([params, requireInvestor()]), d = LIBRARY.find((x) => x.slug === slug);
  if (!d && slug !== 'pitch-deck') notFound();
  return <InvestorFrame business={BUSINESS} me={me} current="documents"><p className="lr-small"><Link href="/investor/documents">Back to the documents</Link></p>{d ? <DocView d={d} /> : <DeckView deck={deckForInvestor(deck)} updates={updatesForInvestor(updates as DeckUpdate[]).slice(0, 4)} />}</InvestorFrame>;
}
