'use client';
import '@almash/kit/greetings/greetings.css';
import { useState, type SubmitEvent } from 'react';
import { GreetingsAdmin, type GreetingList } from '@almash/kit/greetings';
import { say } from '@/components/toast';
import { saveGreeting } from '@/server/actions/growth';

export type GreetingData = GreetingList & { off: string | null; waiting: number | null; who: Array<{ label: string; n: number }>; countries: string; places: string | null };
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
    <h2>Who gets what today</h2>
    <p>Everybody who agreed to news gets the greeting in words. {d.settings.points ? (d.places ? `Points go only to people we know to be in ${d.places}. Everybody else gets an email that does not name points.` : 'No country is on the list, so nobody gets points.') : 'The gift is 0 points, so nobody gets points.'}</p>
    <ul className="greetings__who">{d.who.map((r) => <li key={r.label}><span>{r.label}</span><b className="num">{r.n}</b></li>)}</ul>
    <p className="hint">We know a country from the card we sent and the sign-ins of the last 90 days. When one of them is not known or not on the list, the person gets words only. A day of remembrance never has points.</p>
    {admin && <details className="hgr__edit greetings__places"><summary>Change the countries</summary>
      <form action={() => undefined}>
        <p className="hint hgr__wide">Check the promotion rules of a country before you add it. The UK, the EU and Australia have their own rules for crypto. Empty: words only for everybody.</p>
        <label>Countries that may get points (two letters each, with commas)<input key={d.countries} name="countries" defaultValue={d.countries} maxLength={200} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="CA" /></label>
        <button type="submit" className="btn btn--sm">Save</button>
      </form>
    </details>}
    <GreetingsAdmin data={d} save={admin ? () => undefined : undefined} codes={false} />
  </section>);
}
