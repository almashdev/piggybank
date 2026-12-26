'use client';
import '@almash/kit/greetings/greetings.css';
import { useState, type SubmitEvent } from 'react';
import { GreetingsAdmin, type GreetingList } from '@almash/kit/greetings';
import { say } from '@/components/toast';
import { saveGreeting } from '@/server/actions/growth';

export type GreetingData = GreetingList & { off: string | null; waiting: number | null };
/** The holiday greetings (REQ-088): Admin saves, the growth desk reads. A refused save keeps what was typed. */
export function Greetings({ d, admin }: { d: GreetingData; admin: boolean }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: SubmitEvent<HTMLElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await saveGreeting(new FormData(e.target as HTMLFormElement)).catch(() => ({ error: 'That did not work. Try again.', ok: undefined }));
    setBusy(false); setError(r?.error ?? '');
    if (r?.ok) say(r.ok);
  };
  return (<section className="panel greetings" aria-busy={busy} onSubmit={submit}>
    {d.settings.enabled && d.off && <p className="alert">Nothing goes out: {d.off}.</p>}
    {d.waiting !== null && <p className="hint">A change to {d.waiting} points waits for a second Admin.</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    <GreetingsAdmin data={d} save={admin ? () => undefined : undefined} codes={false} />
  </section>);
}
