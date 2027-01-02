import '@/styles/outside.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { callWhen } from '@/features/calls/times';
import { CallSlots } from '@/features/calls/Slots';
import { callSlots, readCall } from '@/server/calls';
import { changeCallAction } from '@/server/actions/public';

// The private page of a booked call, opened with the link from its email: see it, join it, move it, cancel it. A wrong link is a plain 404.
// Outside the site's frame, which counts page views: the private link is never stored as a page somebody saw.
export const metadata = { title: 'Your call', robots: { index: false, follow: false }, referrer: 'same-origin' as const };
export const dynamic = 'force-dynamic';
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params, c = await readCall(token);
  if (!c) notFound();
  const on = c.status === 'planned' && !c.over, s = on ? await callSlots(c.id) : null, free = s?.slots.filter((x) => Date.parse(x) !== Date.parse(c.at)) ?? [];
  return (<>
    <header className="site-head"><div className="wrap"><Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link><Link className="btn btn--sm" href="/contact">Help</Link></div></header>
    <main id="main" className="wrap narrow page desk">
      <p className="kicker">{c.name ? `For ${c.name}` : 'Your call'}</p>
      <h1>{on ? 'Your call is booked' : c.status === 'cancelled' ? 'This call is cancelled' : 'This call is over'}</h1>
      <p className="lead">{callWhen(c.at, c.tz)}{on ? `. About ${c.minutes} minutes.` : '.'}</p>
      {on ? <>
        <div className="row">{c.link && <a className="btn btn--primary" href={c.link} target="_blank" rel="noopener noreferrer">Join the call</a>}<a className="btn" href={`/call/${token}/calendar`}>Add to calendar</a></div>
        <p className="muted" style={{ marginTop: 16 }}>{c.link ? 'Join at the time of the call.' : 'Our team sends you the link before the call.'} We emailed these details to {c.to}.</p>
        <section className="card" style={{ marginTop: 20 }}><h2 style={{ fontSize: 'var(--fs-d4)', marginTop: 0 }}>Move the call</h2>
          {free.length ? <ActionForm action={changeCallAction} submit="Move the call"><CallSlots slots={free} /><input type="hidden" name="token" value={token} /></ActionForm> : <p>No other time is available in the next two weeks. Answer our email and we find one.</p>}</section>
        <section className="card" style={{ marginTop: 20 }}><h2 style={{ fontSize: 'var(--fs-d4)', marginTop: 0 }}>Cancel the call</h2>
          <ActionForm action={changeCallAction} submit="Cancel the call" quiet><p>The time is available to others again. We confirm it by email.</p><input type="hidden" name="token" value={token} /><input type="hidden" name="cancel" value="1" /></ActionForm></section>
      </> : <p><Link className="btn btn--primary" href="/licensing#book">Book another call</Link></p>}
    </main>
  </>);
}
