import { redirect } from 'next/navigation';
import { getSession, safeNext } from '@/lib/server/session';
import { SignInForm } from './forms';

export const metadata = { title: 'Team sign-in', robots: { index: false, follow: false } };

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, '/staff');
  const s = await getSession();
  if (s?.aal === 'aal2') redirect(next);
  if (s) redirect(`/sign-in/second-factor?next=${encodeURIComponent(next)}`);
  return (
    <main className="auth stack">
      <h1>Team sign-in</h1>
      <p className="muted">For the PiggyBank team. Cardholders use the Telegram bot.</p>
      {sp.ended && <p className="alert is-info">Your session ended. Sign in again.</p>}
      <SignInForm next={next} />
    </main>
  );
}
