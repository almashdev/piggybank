'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Said } from '@almash/kit/ui/said';
import { fieldProblem } from './field-problem';

// the welcome prize game is fetched only when a prize was drawn
const PlayReveal = dynamic(() => import('@/features/play/PlayReveal').then((m) => m.PlayReveal), { ssr: false });
export type FormState = { ok?: string; error?: string; detail?: string; code?: string; secret?: string; prize?: string; /** the answer offers the Telegram bot as the other way */ bot?: boolean } | null;
type Action = (s: FormState, fd: FormData) => Promise<FormState>;

/** A form that keeps what was typed, says what is missing beside the button, and shows the server's answer in plain words. */
export function ActionForm({ action, children, submit, className = 'stack', small, guide, reveal }: { action: Action; children: React.ReactNode; submit: string; className?: string; small?: boolean; guide?: string; /** the answer's prize shows in the cookie jar first (the welcome prize game) */ reveal?: boolean }) {
  const [st, run, pending] = useActionState<FormState, FormData>(action, null);
  const [missing, setMissing] = useState<string[]>([]), ref = useRef<HTMLFormElement>(null);
  // React clears a form after its action; when the answer is a refusal, what was typed stays. A native listener: React's own are off at that moment.
  useEffect(() => { const f = ref.current, keep = (e: Event) => { if (f?.querySelector('[data-form-error]')) e.preventDefault(); }; f?.addEventListener('reset', keep); return () => f?.removeEventListener('reset', keep); }, []);
  const portal = /^\/(staff|admin|account|business)(\/|$)/.test(usePathname() ?? ''); // a public form keeps its answer on the page
  return (
    <form ref={ref} action={run} className={className} noValidate onInput={(e) => { (e.target as HTMLElement).removeAttribute('aria-invalid'); }} onSubmit={(e) => {
      const bad = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input,textarea,select')].filter((i) => !i.checkValidity());
      if (bad.length) { e.preventDefault(); for (const i of bad) i.setAttribute('aria-invalid', 'true'); setMissing(bad.map((i) => `${i.labels?.[0]?.textContent?.trim() || i.getAttribute('aria-label') || i.name}: ${fieldProblem(i)}`)); bad[0]!.focus(); } else setMissing([]);
    }}>
      {children}
      {missing.length > 0 && <div className="alert" role="alert">{missing.length === 1 ? missing[0] : <ul className="alert-list">{missing.map((m) => <li key={m}>{m}</li>)}</ul>}</div>}
      {st?.error && <p className="alert" role="alert" data-form-error="1">{st.error}{st.bot && <> <a href={`/go/telegram?from=${encodeURIComponent('/contact')}`} rel="nofollow" data-track="telegram_click">Open the bot</a></>}</p>}
      {reveal && st?.ok && st.prize ? <PlayReveal prize={st.prize}>
        <p className="ok-note" role="status">{st.ok}</p>{st.code && <p className="ok-note mono" role="status">{st.code}</p>}
      </PlayReveal> : <>
        {st?.ok && (st.secret || !portal ? <p className="ok-note" role="status">{st.ok}{st.secret ? <> <strong className="mono">{st.secret}</strong></> : null}</p> : <Said text={st.ok} at={st} className="ok-note" />)}
        {st?.code && <p className="ok-note mono" role="status">{st.code}</p>}
      </>}
      <button className={`btn btn--primary${small ? ' btn--sm' : ''}${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined} data-guide={guide}>{pending ? 'Working' : submit}</button>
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
