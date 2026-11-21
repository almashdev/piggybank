import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getHolder, hGet } from '@/server/account';
import { RevealPanel } from '@/features/card/client';
import { CardNav, type CardJson } from '@/features/card/ui';

export const metadata = { title: 'Card details', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const { id } = await params;
  const { cards } = await hGet<{ cards: CardJson[] }>(h, 'cards');
  const c = cards.find((x) => x.id === id);
  return (<>
    <p className="kicker">Your account</p><h1>Card details</h1>
    <CardNav here="/account/cards" />
    {!c ? <p className="alert">That card was not found. <Link href="/account/cards">Back to your cards</Link></p>
      : h.view_as ? <p className="muted">Card details are never shown in a read-only view.</p>
      : <RevealPanel cardId={c.id} label={c.label} />}
    <p><Link href="/account/cards">Back to your cards</Link></p>
  </>);
}
