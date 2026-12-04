import Image from 'next/image';
import Link from 'next/link';
import { Do, Head } from '@/features/portal/ui';
import { SignaturePad } from '@/components/signature-pad';
import { read } from '@/lib/server/session';
import { clausesFor } from '@/content/staff-agreement';

interface A { version: string; required: boolean; engagement: 'employee' | 'contractor'; signed: boolean; signed_before?: boolean; can_tap?: boolean; drawn_png?: string | null; signed_at: string | null }
// Signed once per version. The first signature types the name and ticks the box; a new version after that is one tap (migration 0043).
export default async function Page() {
  const a = await read<A>('staff', 'agreement');
  const list = clausesFor(a.engagement);
  return (<>
    <Head title="Staff agreement" purpose="Read this, then sign. The academy opens as soon as you have signed." />
    {a.signed ? <p className="ok-note" role="status">You signed version {a.version}. <Link href="/staff/academy">Go to the academy</Link>.</p> : null}
    <ol className="stack">{list.map((c) => <li key={c.id}><h2>{c.title}</h2><p>{c.body}</p></li>)}</ol>
    {!a.signed && a.signed_before && a.can_tap ? <p className="hint">A new version of the agreement is out (version {a.version}). Read it, then accept it. Nothing else is asked.</p> : null}
    {!a.signed && a.signed_before && a.can_tap ? <Do name="agreement_sign" path="/staff/agreement" set={{ again: true }} submit="Accept new terms" done="Accepted." inline={false} /> : null}
    {a.signed || (a.signed_before && a.can_tap) ? null : <Do name="agreement_sign" path="/staff/agreement" submit="Sign the agreement" done="Signed." inline={false}>
      <label className="field"><span>Your full name, as on your account (typed, as well as the drawing)</span><input className="input" name="typed_name" required minLength={2} maxLength={120} autoComplete="name" /></label>
      <SignaturePad />
      <label className="row"><input type="checkbox" name="b:agree" /> <span>I have read the agreement and I agree to it.</span></label>
    </Do>}
    {a.signed && a.drawn_png ? <figure><Image src={a.drawn_png} alt="Your signature" width={300} height={90} unoptimized /><figcaption className="hint">Signed on {a.signed_at ? new Date(a.signed_at).toLocaleDateString('en-CA') : ''}</figcaption></figure> : null}
    {a.signed ? null : <p className="hint">Version {a.version}. Not signed yet.</p>}
  </>);
}
