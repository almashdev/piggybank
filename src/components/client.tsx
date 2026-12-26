'use client';
import { useActionState, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { captureSent } from '@almash/kit/leads/capture';
import { KeepForm, forgetKept } from '@almash/kit/forms/keep';
import { usePathname, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { fitsPill } from '@almash/kit/src/ui/fits-pill.ts';
import { fieldProblem } from './field-problem';
import { say } from './toast';

// the welcome prize game is fetched only when a prize was drawn
const PlayReveal = dynamic(() => import('@/features/play/PlayReveal').then((m) => m.PlayReveal), { ssr: false });
export type FormState = { ok?: string; error?: string; detail?: string; code?: string; secret?: string; prize?: string; /** the answer offers the Telegram bot as the other way */ bot?: boolean } | null;
type Action = (s: FormState, fd: FormData) => Promise<FormState>;

const noSub = () => () => {};
/** False in the server's HTML and while the page wakes up, true after. */
export const useMounted = () => useSyncExternalStore(noSub, () => true, () => false);

type Typed = Array<[HTMLInputElement, string, boolean]>;
/** What stands in the fields now (never a password or a file). */
const typedNow = (f: HTMLFormElement | null): Typed => [...(f?.querySelectorAll<HTMLInputElement>('input:not([type=hidden],[type=file],[type=password]),textarea,select') ?? [])].map((i) => [i, i.value, i.checked]);
const putBack = (t: Typed) => { for (const [i, v, c] of t) { if (i.type === 'checkbox' || i.type === 'radio') i.checked = c; else if (i.value !== v) i.value = v; } };

/** A form that keeps what was typed, says what is missing beside the button, and shows the server's answer in plain words.
 *  In a portal the answer is also said in the pill (toast.tsx), from the action itself: a form that disappears because of
 *  what it did (freeze, end a card, cancel) still tells the person that it worked. */
export function ActionForm({ action, children, submit, className = 'stack', small, guide, reveal, quiet, onOk, keep }: { /** a public form's name: what was typed stays in the visitor's browser for a day */ keep?: string; action: Action; children: React.ReactNode; submit: string; className?: string; small?: boolean; guide?: string; /** the answer's prize shows in the cookie jar first (the welcome prize game) */ reveal?: boolean; /** a plain button, where the page has another main action */ quiet?: boolean; /** runs in the browser once the action worked */ onOk?: (r: NonNullable<FormState>) => void }) {
  const portal = /^\/(staff|admin|account|business)(\/|$)/.test(usePathname() ?? ''); // a public form keeps its answer on the page
  const form = useRef<HTMLFormElement>(null);
  const plain = useActionState<FormState, FormData>(action, null); // the server's own HTML: works before any script runs
  const typed = useRef<Typed>([]);
  const live = useActionState<FormState, FormData>(async (s, fd) => {
    typed.current = typedNow(form.current);
    const r = await action(s, fd);
    if (portal && r?.ok && !r.secret) say(r.ok);
    if (r?.ok) onOk?.(r);
    return r;
  }, null);
  const mounted = useMounted();
  const [, run] = mounted ? live : plain, st = live[0] ?? plain[0], pending = plain[2] || live[2];
  useLayoutEffect(() => { if (keep && st?.ok) { forgetKept(keep); if (keep.startsWith('lead-')) captureSent(keep.slice(5)); } }, [keep, st]);
  const [missing, setMissing] = useState<string[]>([]);
  const code = st?.code === 'pin' ? undefined : st?.code; // "pin" is for the form (show the field), never a word on the page
  // React empties a form when its action ends; after a refusal the person gets back what they typed
  useEffect(() => { if (st?.error) putBack(typed.current); }, [st]);
  useEffect(() => { if (st?.code === 'pin') form.current?.querySelector<HTMLInputElement>('input[name="pin"]')?.focus(); }, [st]);
  return (
    <form ref={form} action={run} className={className} noValidate onInput={(e) => { (e.target as HTMLElement).removeAttribute('aria-invalid'); }} onSubmit={(e) => {
      const bad = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input,textarea,select')].filter((i) => !i.checkValidity());
      if (bad.length) { e.preventDefault(); for (const i of bad) i.setAttribute('aria-invalid', 'true'); setMissing(bad.map((i) => `${i.labels?.[0]?.textContent?.trim() || i.getAttribute('aria-label') || i.name}: ${fieldProblem(i)}`)); bad[0]!.focus(); } else setMissing([]);
    }}>
      {keep && <KeepForm name={keep} />}
      {children}
      {missing.length > 0 && <div className="alert" role="alert">{missing.length === 1 ? missing[0] : <ul className="alert-list">{missing.map((m) => <li key={m}>{m}</li>)}</ul>}</div>}
      {/* a real link: /go/telegram answers with a redirect to another site, which the client router cannot follow */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      {st?.error && <p className="alert" role="alert">{st.error}{st.bot && <> <a href={`/go/telegram?from=${encodeURIComponent('/contact')}`} rel="nofollow" data-track="telegram_click">Open the bot</a></>}</p>}
      {reveal && st?.ok && st.prize ? <PlayReveal prize={st.prize}>
        <p className="ok-note" role="status">{st.ok}</p>{code && <p className="ok-note mono" role="status">{code}</p>}
      </PlayReveal> : <>
        {st?.ok && (st.secret || !portal || !fitsPill(st.ok)) && <p className="ok-note" role={portal && !st.secret ? undefined : 'status'}>{st.ok}{st.secret ? <> <strong className="mono">{st.secret}</strong></> : null}</p>}
        {code && <p className="ok-note mono" role="status">{code}</p>}
      </>}
      <button className={`btn${quiet ? '' : ' btn--primary'}${small ? ' btn--sm' : ''}${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined} data-guide={guide}>{pending ? 'Working' : submit}</button>
    </form>
  );
}

/** A portal screen reloads its data when one of its topics moved (checked every 10 seconds while the tab is visible),
 *  never while the error panel is shown: a failing page is not sent back to a busy server every round (ddfd7354). */
export function Live({ topics }: { topics: string[] }) {
  const router = useRouter();
  useEffect(() => {
    let last: number | null = null;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch(`/api/live?topics=${encodeURIComponent(topics.join(','))}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { v } = (await r.json()) as { v: number };
        if (last !== null && v !== last && !document.querySelector('[data-testid="error-panel"]')) router.refresh();
        last = v;
      } catch { /* try again on the next round */ }
    };
    void check();
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, [router, topics]);
  return null;
}
