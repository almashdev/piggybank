import '@almash/kit/src/learn/learn.css';
import { notFound } from 'next/navigation';
import { GuideBook } from '@almash/kit/src/learn/ui.tsx';
import { Shell, TelegramButton } from '@/components/site';
import { learn } from '@/features/learn/server';
import { meta } from '@/features/site/content';

const path = '/guide';
export const dynamic = 'force-dynamic';
export const metadata = meta({ title: 'Cardholder guide to the PiggyBank card', path, description: 'Step by step for cardholders: get the card in Telegram, top it up with crypto, check your balance and payments, and get help from a person.' });
// the guide is printed on a light panel: the learn styles read these colours, the dark site around it stays as it is
const LIGHT = { '--text': '#171717', '--text-2': '#404040', '--bg': '#f5f5f5', '--surface': '#ffffff', '--border': '#d4d4d4', '--accent': '#be185d', '--accent-fg': '#ffffff', background: '#fff', color: '#171717', borderRadius: 16, padding: 'clamp(16px, 4vw, 32px)' } as React.CSSProperties;

export default async function Page() {
  const g = await learn.publicGuide('cardholder').catch(() => null);
  if (!g) notFound();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Cardholder guide']]}>
      <div className="wrap narrow page"><div style={LIGHT}><GuideBook guides={[g]} portal={g.portal} base={path} /></div><TelegramButton from={path} /></div>
    </Shell>
  );
}
