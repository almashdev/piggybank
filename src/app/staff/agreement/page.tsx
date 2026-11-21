import Link from 'next/link';
import { Do, Head } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { clausesFor } from '@/content/staff-agreement';

interface A { version: string; required: boolean; engagement: 'employee' | 'contractor'; signed: boolean; signed_at: string | null }
// Signed once per version, before the academy opens. Typing your name and ticking the box is the signature.
export default async function Page() {
  const a = await read<A>('staff', 'agreement');
  const list = clausesFor(a.engagement);
  return (<>
    <Head title="Staff agreement" purpose="Read this, then sign. The academy opens as soon as you have signed." />
    {a.signed ? <p className="ok-note" role="status">You signed version {a.version}. <Link href="/staff/academy">Go to the academy</Link>.</p> : null}
    <ol className="stack">{list.map((c) => <li key={c.id}><h2>{c.title}</h2><p>{c.body}</p></li>)}</ol>
    {a.signed ? null : <Do name="agreement_sign" path="/staff/agreement" submit="Sign the agreement" done="Signed." inline={false}>
      <label className="field"><span>Your full name, as on your account</span><input className="input" name="typed_name" required minLength={2} maxLength={120} autoComplete="name" /></label>
      <label className="row"><input type="checkbox" name="b:agree" /> <span>I have read the agreement and I agree to it.</span></label>
    </Do>}
    {a.signed ? null : <p className="hint">Version {a.version}. Not signed yet.</p>}
  </>);
}
