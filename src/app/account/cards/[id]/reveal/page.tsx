import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getHolder, hGet } from '@/server/account';
import { RevealPanel } from '@/features/card/client';
import type { CardJson } from '@/features/card/ui';

export const metadata = { title: 'Card details', robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const { id } = await params;
  const { cards } = await hGet<{ cards: CardJson[] }>(h, 'cards');
  const c = cards.find((x) => x.id === id);
  return (<>
    <h1>Card details</h1>
    {!c ? <p className="alert">That card was not found. <Link href="/account/cards">Back to your cards</Link></p>
      : h.view_as ? <p className="muted">Card details are never shown in a read-only view.</p>
      : !['active', 'frozen'].includes(c.status) ? <p className="alert">{c.status === 'pending_issue' ? 'This card is still being made. Its details show here once it works.' : ['pending_ship', 'shipped'].includes(c.status) ? 'This card is on its way. Activate it in Cards when it is in your hand, then its details show here.' : 'This card has ended, so there are no details to show.'}</p>
      : <RevealPanel cardId={c.id} label={c.label} />}
    <p><Link href="/account/cards">Back to your cards</Link></p>
  </>);
}
