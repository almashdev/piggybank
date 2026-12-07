'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

const send = (kind: string, path: string, detail?: Record<string, string>) => {
  try {
    const body = JSON.stringify({ kind, path, referrer: document.referrer.slice(0, 300), detail, utm: Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k.startsWith('utm_')).slice(0, 5)) });
    if (!navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'application/json' }))) void fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } });
  } catch { /* the beacon never breaks the page */ }
};

/** First-party beacon: one page view, plus clicks on anything marked data-track. No third party, no fingerprint. */
export function Beacon({ path }: { path: string }) {
  useEffect(() => {
    send(path === '/fees' ? 'fees_view' : 'page_view', path);
    const on = (e: Event) => {
      const el = (e.target as HTMLElement | null)?.closest?.('[data-track]') as HTMLElement | null;
      if (!el || el.dataset.track === 'telegram_click') return;   // the bot link is counted by /go/telegram
      if (el.tagName === 'DETAILS' && !(el as HTMLDetailsElement).open) send(el.dataset.track!, path);
      else if (el.tagName !== 'DETAILS') send(el.dataset.track!, path);
    };
    document.addEventListener('click', on);
    return () => document.removeEventListener('click', on);
  }, [path]);
  return null;
}

/** Sections marked .reveal fade in as they scroll into view (the old site's scroll animation; off for reduced motion). */
export function Reveal() {
  useEffect(() => {
    const els = [...document.querySelectorAll('.reveal')];
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-in')); return; }
    const io = new IntersectionObserver((xs) => xs.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('is-in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -10% 0px' });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return null;
}

/** Cookie notice: the site works either way. Accept keeps one first-party id so a return visit is recognised. */
export function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => { queueMicrotask(() => setShow(!/(?:^|; )pb_c=/.test(document.cookie))); }, []);
  if (!show) return null;
  const choose = (v: 'yes' | 'no') => { void fetch('/api/consent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ choice: v }) }); setShow(false); };
  return (
    <div className="cookie" role="region" aria-label="Cookie notice">
      <p>We count visits with our own first-party cookie. No ad trackers, nothing shared. <Link href="/legal/cookies">Read more</Link>.</p>
      <div className="row"><button className="btn btn--primary btn--sm" onClick={() => choose('yes')}>Accept</button><button className="btn btn--sm" onClick={() => choose('no')}>Decline</button></div>
    </div>
  );
}

export type FormState = { ok?: string; error?: string; detail?: string; code?: string; secret?: string } | null;
type Action = (s: FormState, fd: FormData) => Promise<FormState>;

/** A form that keeps what was typed, says what is missing beside the button, and shows the server's answer in plain words. */
export function ActionForm({ action, children, submit, className = 'stack', small, guide }: { action: Action; children: React.ReactNode; submit: string; className?: string; small?: boolean; guide?: string }) {
  const [st, run, pending] = useActionState<FormState, FormData>(action, null);
  const [missing, setMissing] = useState<string[]>([]);
  return (
    <form action={run} className={className} noValidate onSubmit={(e) => {
      const bad = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input,textarea,select')].filter((i) => !i.checkValidity());
      if (bad.length) { e.preventDefault(); setMissing(bad.map((i) => i.labels?.[0]?.textContent?.trim() || i.getAttribute('aria-label') || i.name)); bad[0]!.focus(); } else setMissing([]);
    }}>
      {children}
      {missing.length > 0 && <p className="alert" role="alert">Check: {missing.join(', ')}.</p>}
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      {st?.ok && <p className="ok-note" role="status">{st.ok}{st.secret ? <> <strong className="mono">{st.secret}</strong></> : null}</p>}
      {st?.code && <p className="ok-note mono" role="status">{st.code}</p>}
      <button className={`btn btn--primary${small ? ' btn--sm' : ''}${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined} data-guide={guide}>{pending ? 'Working' : submit}</button>
    </form>
  );
}

/** A portal screen reloads its data when one of its topics moved (checked every 10 seconds while the tab is visible). */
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
        if (last !== null && v !== last) router.refresh();
        last = v;
      } catch { /* try again on the next round */ }
    };
    void check();
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, [router, topics]);
  return null;
}
