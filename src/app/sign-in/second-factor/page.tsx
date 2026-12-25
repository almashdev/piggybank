import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSession, safeNext } from '@/lib/server/session';
import { call } from '@/lib/db/repo';
import { StaffPasskeyPass } from '@/features/account/Passkey';
import { CodeForm, EnrolForm } from '../forms';

export const metadata = { title: 'Second step', robots: { index: false, follow: false } };

export default async function SecondFactor({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next, '/staff');
  const s = await getSession();
  if (!s) redirect(`/sign-in?next=${encodeURIComponent(next)}`);
  const stepUp = sp.step_up === '1';
  // a form post that just finished enrolment must still show the recovery codes (they are shown once), so the page
  // does not move on by itself after a post; the "I saved them" link does
  const justEnrolled = (await headers()).get('x-method') === 'POST' && s.aal === 'aal2';
  if (s.aal === 'aal2' && !stepUp && !justEnrolled) redirect(next);
  const keys = s.enrolled && ((await call<{ keys: unknown[] } | null>('staff_passkeys', { p_sid: s.sid }).catch(() => null))?.keys.length ?? 0) > 0;
  return (
    <main className="auth stack">
      <h1>{s.enrolled && !justEnrolled ? (stepUp ? 'Confirm it is you' : 'Second step') : 'Set up your authenticator'}</h1>
      <p className="muted">{s.email}</p>
      {s.enrolled && !justEnrolled ? <><CodeForm next={next} stepUp={stepUp} />{keys && <StaffPasskeyPass next={next} />}</> : <EnrolForm next={next} />}
    </main>
  );
}
