import { redirect } from 'next/navigation';
import { getSession, safeNext } from '@/lib/server/session';
import { CodeForm, EnrolForm } from '../forms';

export const metadata = { title: 'Second step', robots: { index: false, follow: false } };

export default async function SecondFactor({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, '/staff');
  const s = await getSession();
  if (!s) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  const stepUp = sp.step_up === '1';
  if (s.aal === 'aal2' && !stepUp) redirect(next);
  return (
    <main className="auth stack">
      <h1>{s.enrolled ? (stepUp ? 'Confirm it is you' : 'Second step') : 'Set up your authenticator'}</h1>
      <p className="muted">{s.email}</p>
      {s.enrolled ? <CodeForm next={next} stepUp={stepUp} /> : <EnrolForm next={next} />}
    </main>
  );
}
