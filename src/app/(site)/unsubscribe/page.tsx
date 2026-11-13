import { Shell } from '@/components/site';
import { call } from '@/lib/db/repo';
import { unsubOk } from '@/server/public';

export const metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ e?: string; t?: string }> }) {
  const { e = '', t = '' } = await searchParams;
  const ok = !!e && unsubOk(e, t);
  if (ok) await call('email_suppress', { p_address: e, p_reason: 'unsubscribe' });
  return (
    <Shell path="/unsubscribe">
      <div className="wrap narrow page"><h1>{ok ? 'You are unsubscribed' : 'This link is not valid'}</h1>
        <p className="lead">{ok ? 'We will not send you news by email. Messages about a request you made still reach you.' : 'Open the unsubscribe link from the newest email we sent you.'}</p></div>
    </Shell>
  );
}
