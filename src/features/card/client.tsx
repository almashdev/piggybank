'use client';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { revealAction, type RevealState } from '@/server/actions/card';

/** Minutes and seconds left until a time; "ended" after it. */
export function Countdown({ until, ended = 'ended' }: { until: string; ended?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  return <span className="money" aria-live="off">{s === 0 ? ended : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}

/** Copy to the clipboard with a visible confirmation. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={`btn btn--sm${done ? ' is-done' : ''}`} onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { setDone(false); } }}>{done ? 'Copied' : label}</button>;
}

/** The card details view: the PIN first, then the issuer's own secure page for 60 seconds. It blurs when the app goes
 *  to the background and closes itself when the time is up. Nothing here ever holds the number. */
export function RevealPanel({ cardId, label }: { cardId: string; label: string }) {
  const [st, setSt] = useState<RevealState>(null);
  const [pending, start] = useTransition();
  const [until, setUntil] = useState<number | null>(null);
  const [hidden, setHidden] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const vis = () => { if (document.visibilityState !== 'visible') setHidden(true); };
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => { document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, []);
  const submit = (fd: FormData) => start(async () => {
    const r = await revealAction(null, fd);
    setSt(r); setHidden(false);
    if (r?.url) setUntil(Date.now() + (r.seconds ?? 60) * 1000);
  });
  const left = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0;
  if (st?.url && left > 0) return (
    <div className={`reveal-view stage${hidden ? ' is-hidden' : ''}`}>
      <p className="hint">🔒 Only you can see this. Hides in {left}s.</p>
      {!hidden && <iframe src={st.url} title={`Card details for ${label}`} sandbox="allow-scripts" referrerPolicy="no-referrer" />}
      {hidden && <p>Hidden while the app was in the background. Open the details again to see them.</p>}
      <button className="btn btn--sm" type="button" onClick={() => setUntil(Date.now())}>Hide now</button>
    </div>);
  return (
    <form action={submit} className="stack stage" autoComplete="off">
      <input type="hidden" name="card" value={cardId} />
      <p className="hint">🔒 Enter your PIN to see the number, expiry and code of {label}. They show for 60 seconds, only on this screen, and are never stored or sent by PiggyBank.</p>
      <div className="field"><label className="label" htmlFor="pin">Your 6-digit PIN</label>
        <input className="input" id="pin" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      {st?.url && left === 0 && <p className="ok-note" role="status">Hidden again.</p>}
      <button className="btn btn--primary" type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Checking' : 'Show card details'}</button>
      <p className="hint">PiggyBank will never ask for your PIN, CVV or Telegram code in a chat or by email.</p>
    </form>);
}

/** Add a file to a dispute: sent to /account/evidence, where the size and the type (read from the bytes) are checked. */
export function EvidenceUpload({ disputeId, maxMb }: { disputeId: string; maxMb: number }) {
  const [st, setSt] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = (fd: FormData) => start(async () => {
    const f = fd.get('file');
    if (!(f instanceof File) || f.size === 0) { setSt({ error: 'Choose a file first.' }); return; }
    if (f.size > maxMb * 1048576) { setSt({ error: `The file is larger than ${maxMb} MB.` }); return; }
    try {
      const r = await fetch('/account/evidence', { method: 'POST', body: fd });
      const j = (await r.json().catch(() => ({ error: 'The upload did not finish. Try again.' }))) as { ok?: string; error?: string };
      setSt(j);
      if (j.ok) router.refresh();
    } catch { setSt({ error: 'The upload did not finish. Check your connection and try again.' }); }
  });
  return (
    <form action={submit} className="stack" encType="multipart/form-data">
      <input type="hidden" name="id" value={disputeId} />
      <div className="field"><label className="label" htmlFor={`ev-${disputeId}`}>Add evidence (JPEG, PNG or PDF, up to {maxMb} MB)</label>
        <input className="input" id={`ev-${disputeId}`} name="file" type="file" accept="image/jpeg,image/png,application/pdf" required /></div>
      <div className="field"><label className="label" htmlFor={`evl-${disputeId}`}>What is it? (optional)</label><input className="input" id={`evl-${disputeId}`} name="label" maxLength={80} placeholder="Receipt, chat with the shop, tracking page" /></div>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      {st?.ok && <p className="ok-note" role="status">{st.ok}</p>}
      <button className={`btn btn--sm${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Uploading' : 'Upload the file'}</button>
    </form>);
}
