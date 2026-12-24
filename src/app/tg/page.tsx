import '@/styles/bot.css';
import { TgOpen } from '@/features/card/TgApp';
import { accountPath } from '@/features/card/links';
import { publicSettings } from '@/server/public';

// The door to the account inside Telegram: it hands Telegram's signed launch data to the server and goes on to the page.
export const metadata = { title: 'Your PiggyBank account', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Page({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const [{ to }, s] = await Promise.all([searchParams, publicSettings()]);
  return <main id="main" className="tg-open"><p className="logo" aria-hidden="true"><b>Piggy</b>Bank<i /></p><h1>Your account</h1><TgOpen to={accountPath(to)} bot={String(s.telegram_bot ?? '')} /></main>;
}
