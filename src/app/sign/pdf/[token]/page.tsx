import '@/styles/outside.css';
import '@almash/kit/sign-docs/sign-docs.css';
import '@/styles/sign-docs.css';
import { headers } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CONSENT_TEXT } from '@almash/kit/src/esign/content.ts';
import { SignDocument } from '@almash/kit/sign-docs/SignForm';
import { SIGN_TZ } from '@/features/documents/words';
import { longDate } from '@/lib/dates';
import { signDocs } from '@/server/sign-docs';

// A PDF to read, fill in and sign, opened with the private link from the email. A wrong or withdrawn link is a plain 404.
export const metadata = { title: 'Read and sign', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, d = await signDocs.open(token, await headers());
  if (!d) notFound();
  const say = d === 'limited' ? ['Too many tries', 'This page was opened many times from your network. Wait an hour, then open the link again.'] : d.status === 'expired' ? ['This link has ended', 'Write to us and we send you a new one.'] : null;
  return (<>
    <header className="site-head"><div className="wrap"><Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link><Link className="btn btn--sm" href="/contact">Help</Link></div></header>
    <main id="main" className="wrap narrow page desk">
      {say || d === 'limited' || d.status === 'expired' ? <><h1>{say![0]}</h1><p className="muted">{say![1]}</p></> : <>
        <p className="kicker">For {d.name}</p><h1>{d.title}</h1>
        {d.status === 'open' && <><p className="muted">{d.number}. Read it, fill in your places and sign. The link works until {longDate(d.until)}.</p>
          <p className="hint">We record the time, your browser and your network address with the signature. We never ask for a card number, a PIN or a recovery phrase in a document.</p></>}
        <SignDocument token={token} doc={d} timeZone={SIGN_TZ} consent={CONSENT_TEXT} /></>}
    </main>
  </>);
}
