import '@almash/kit/src/learn/learn.css';
import { notFound } from 'next/navigation';
import { GuideBook } from '@almash/kit/src/learn/ui.tsx';
import { Shell, TelegramButton } from '@/components/site';
import { learn } from '@/features/learn/server';
import { meta } from '@/features/site/content';

const path = '/guide';
export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Cardholder guide to the PiggyBank card', path, description: 'Step by step for cardholders: get the card in Telegram, top it up with crypto, check your balance and payments, and get help from a person.' });

export default async function Page() {
  const g = await learn.publicGuide('cardholder').catch(() => null);
  if (!g) notFound();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Cardholder guide']]}>
      <div className="wrap narrow page"><div className="glearn"><GuideBook guides={[g]} portal={g.portal} base={path} /></div><TelegramButton from={path} /></div>
    </Shell>
  );
}
