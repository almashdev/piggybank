import '@/styles/outside.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CONSENT_TEXT } from '@almash/kit/src/esign/content.ts';
import { ActionForm } from '@/components/client';
import { longDate } from '@/lib/dates';
import { signDocument } from '@/server/actions/team';
import { readSignPage } from '@/server/esign';

// A document to read and sign, opened with the private link from the email. A wrong link is a plain 404.
export const metadata = { title: 'Read and sign', robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
export const dynamic = 'force-dynamic';
const OVER: Record<string, string> = { expired: 'This link has run out. Write to us and we send a new one.', declined: 'This request is closed.', withdrawn: 'This request was withdrawn. There is nothing to sign.', closed: 'This request is closed. There is nothing to sign.' };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, f = await readSignPage(token);
  if (!f) notFound();
  return (<>
    <header className="site-head"><div className="wrap"><Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link><Link className="btn btn--sm" href="/contact">Help</Link></div></header>
    <main id="main" className="wrap narrow page desk">
      <p className="kicker">For {f.signer_name}</p><h1>{f.agreement.title}</h1>
      <p className="muted">{f.status === 'open' ? `Read it, then sign at the end. The link works until ${longDate(f.expires_at)}.` : f.status === 'signed' ? 'You signed this document. Thank you. Below is the text you signed; write to us if you want the PDF copy.' : OVER[f.status] ?? OVER.closed}</p>
      {(f.status === 'open' || f.status === 'signed') && <article className="card">{f.blocks.map((b, i) => b.t === 'title' ? <h2 key={i}>{b.text}</h2> : b.t === 'h' ? <h3 key={i}>{b.text}</h3> : <p key={i}>{b.t === 'li' ? `\u2022 ${b.text}` : b.text}</p>)}</article>}
      {f.status === 'open' && <section className="card" style={{ marginTop: 20 }}><h2 style={{ fontSize: 'var(--fs-d4)' }}>Sign</h2><ActionForm action={signDocument} submit="Sign the document">
        <input type="hidden" name="token" value={token} /><input type="hidden" name="content" value={f.content_sha256} />
        <div className="field"><label className="label" htmlFor="signed_name">Type your full name: {f.signer_name}</label><input className="input" id="signed_name" name="signed_name" required maxLength={120} autoComplete="name" /></div>
        <label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}><input type="checkbox" name="consent" required style={{ width: 22, height: 22, flex: 'none', marginTop: 2 }} /> <span>{CONSENT_TEXT}</span></label>
        <p className="hint">We record the time, your browser and a scrambled form of your network address with the signature.</p></ActionForm></section>}
    </main>
  </>);
}
