import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Shell } from '@/components/site';
import { call } from '@/lib/db/repo';
import { statusSubOk } from '@/server/public';

export const metadata = { title: 'Status updates by email', robots: { index: false, follow: false } };
const TEXT = {
  confirm: { ask: 'Get status updates by email?', note: 'You get an email when an incident starts, when there is news about it, and when it ends.', button: 'Yes, send me updates', done: 'You get status updates now', after: 'Every email has a link to stop them.' },
  stop: { ask: 'Stop status updates?', note: 'You will not get emails about incidents any more.', button: 'Stop the emails', done: 'Status updates are off', after: 'We removed your address from the list.' }
} as const;
type Do = keyof typeof TEXT;

// A link in an email is opened by mail scanners too, so opening the page changes nothing: the button does.
async function run(fd: FormData) {
  'use server';
  const e = String(fd.get('e') ?? ''), t = String(fd.get('t') ?? ''), what = String(fd.get('do') ?? '') as Do;
  if (!TEXT[what] || !statusSubOk(e, what, t)) redirect('/status/updates');
  const ok = await call<boolean>(what === 'confirm' ? 'status_sub_confirm' : 'status_sub_stop', { p_email: e });
  redirect(what === 'confirm' && !ok ? '/status/updates?done=late' : `/status/updates?done=${what}`);
}
export default async function Page({ searchParams }: { searchParams: Promise<{ do?: string; e?: string; t?: string; done?: string }> }) {
  const p = await searchParams, x = TEXT[p.do as Do], done = TEXT[p.done as Do];
  const ok = !!x && !!p.e && statusSubOk(p.e, p.do as Do, p.t ?? '');
  return (
    <Shell path="/status/updates">
      <div className="wrap narrow page">
        {done ? <><h1>{done.done}</h1><p className="lead">{done.after}</p></>
          : ok ? <><h1>{x.ask}</h1><p className="lead">{x.note}</p>
            <form action={run}><input type="hidden" name="do" value={p.do} /><input type="hidden" name="e" value={p.e} /><input type="hidden" name="t" value={p.t} /><button className="btn btn--primary" type="submit">{x.button}</button></form></>
            : <><h1>{p.done === 'late' ? 'This link has ended' : 'This link is not valid'}</h1><p className="lead">{p.done === 'late' ? 'A confirmation link works for two days. Ask for a new one on the status page.' : 'Open the link from the newest email, or ask for a new one on the status page.'}</p></>}
        <p style={{ marginTop: 24 }}><Link href="/status">Back to the service status</Link></p>
      </div>
    </Shell>
  );
}
