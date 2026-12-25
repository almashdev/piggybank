'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { say } from '@/components/toast';
import { cardAct, conciergePreviewAction, revealAction, willItWorkAction, type CheckState, type PayPreview, type RevealState } from '@/server/actions/card';
import { pts, usd } from './format';
import { pointsFor, pointsValue } from './points';

const tick = (f: () => void) => { const t = setInterval(f, 1000); return () => clearInterval(t); };
/** Minutes and seconds left until a time; "ended" after it. The server's HTML has no clock in it, so the page never
 *  disagrees with itself when it wakes up. */
export function Countdown({ until, ended = 'ended' }: { until: string; ended?: string }) {
  const now = useSyncExternalStore(tick, () => Math.floor(Date.now() / 1000), () => 0);
  const s = Math.max(0, Math.floor(Date.parse(until) / 1000) - now);
  return <span className="money" aria-live="off">{now === 0 ? '...' : s === 0 ? ended : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}
/** Shows its content until a time, then takes it away (an undo that ran out is not offered). */
export function Until({ until, children }: { until: string; children: React.ReactNode }) {
  const now = useSyncExternalStore(tick, () => Math.floor(Date.now() / 1000), () => 0);
  return now * 1000 < Date.parse(until) ? <>{children}</> : null;
}
/** While something is on its way (a transfer, a card being made) the page looks again by itself. */
export function Watch({ every = 8 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, every * 1000); return () => clearInterval(t); }, [router, every]);
  return null;
}

/** Copy to the clipboard with a visible confirmation. */
export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className={`btn${done ? ' is-done' : ''}`} onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500); } catch { setDone(false); } }}>{done ? 'Copied' : label}</button>;
}
/** Share the referral card: the phone's own share sheet with the picture and the link, or a download. */
export function ShareCard({ src, link, text }: { src: string; link: string; text: string }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const file = new File([await (await fetch(src)).blob()], 'piggybank-invite.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: link ? `${text} ${link}` : text });
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); say('The picture is in your downloads.'); }
    } catch (e) { if ((e as Error).name !== 'AbortError') say('The picture could not be shared. Copy the link instead.'); }
    setBusy(false);
  };
  return <button type="button" className="btn" disabled={busy} onClick={run}>{busy ? 'One moment' : 'Share the picture'}</button>;
}

/** "Will it work?": the check a real payment gets, before the person stands at the till. */
export function WillItWork({ card, categories, cards }: { card?: string; categories: string[]; cards: Array<{ id: string; label: string }> }) {
  const [st, setSt] = useState<CheckState>(null);
  const [pending, start] = useTransition();
  return (<form className="stack" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); start(async () => setSt(await willItWorkAction(null, fd))); }}>
    <div className="two">
      <div className="field"><label className="label" htmlFor="wiw-card">Card</label><select className="input" id="wiw-card" name="card" defaultValue={card ?? cards[0]?.id}>{cards.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
      <div className="field"><label className="label" htmlFor="wiw-amount">Price in dollars</label><input className="input" id="wiw-amount" name="amount" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" placeholder="49.99" required /></div>
      <div className="field"><label className="label" htmlFor="wiw-cat">Kind of shop</label><select className="input" id="wiw-cat" name="category" defaultValue=""><option value="">Any shop</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
      <div className="field"><label className="label" htmlFor="wiw-ch">How you pay</label><select className="input" id="wiw-ch" name="channel" defaultValue="online"><option value="online">Online</option><option value="pos">In a shop</option><option value="contactless">Contactless</option><option value="atm">Cash machine</option></select></div>
    </div>
    <div role="status" aria-live="polite">{st && <p className={st.works ? 'ok-note' : 'alert'}>{st.error ?? st.say}{st.action === 'topup' && <> <Link href="/account/topup">Top up</Link></>}</p>}</div>
    <button className="btn" type="submit" disabled={pending}>{pending ? 'Checking' : 'Check it'}</button>
  </form>);
}

/** Points into card balance: choose how many, see the dollars, then confirm. */
export function PointsForm({ available, min, pointCents }: { available: number; min: number; pointCents: number }) {
  const [n, setN] = useState(available), [sure, setSure] = useState(false);
  const cents = pointsValue(n, pointCents);
  return (<div className="stack">
    <div className="between"><p className="big-n">{usd(cents)}</p><p className="muted" style={{ margin: 0 }}>for {pts(n)} points</p></div>
    <label className="sr" htmlFor="pts-range">How many points</label>
    <input className="range" id="pts-range" type="range" min={min} max={available} step={1} value={n} onChange={(e) => { setN(Number(e.target.value)); setSure(false); }} aria-valuetext={`${pts(n)} points, ${usd(cents)}`} />
    <div className="field"><label className="label" htmlFor="pts">Points, {pts(min)} or more</label><input className="input" id="pts" inputMode="numeric" value={String(n)} onChange={(e) => { setN(Math.min(available, Number(e.target.value.replace(/\D/g, '').slice(0, 9)))); setSure(false); }} onBlur={() => setN((v) => Math.max(min, v))} /></div>
    {!sure ? <button className="btn btn--primary" type="button" disabled={n < min} onClick={() => setSure(true)}>Use {pts(n)} points</button>
      : <div className="ask__box"><p><strong>{pts(n)} points become {usd(cents)} on your card.</strong> You keep {pts(available - n)} points. You can undo it for 10 minutes while the money is unspent.</p>
        <ActionForm action={cardAct} submit={`Yes, add ${usd(cents)}`}><input type="hidden" name="_op" value="redeem" /><input type="hidden" name="_path" value="/account/rewards" /><input type="hidden" name="n:points" value={n} />
          {cents > 50000 && <div className="field"><label className="label" htmlFor="rpin">Your 6-digit PIN</label><input className="input" id="rpin" name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>}</ActionForm>
        <button className="btn" type="button" onClick={() => setSure(false)} style={{ marginTop: 8 }}>Back</button></div>}
  </div>);
}

/** Pay a concierge quote from the balance, with points for part or all of it. */
export function ConciergePay({ id, totalCents, balance, points, min, pointCents, x }: { id: string; totalCents: number; balance: number; points: number; min: number; pointCents: number; x: number }) {
  const need = pointsFor(totalCents, pointCents * x), can = points >= min && need >= min;
  const [use, setUse] = useState(0), [st, setSt] = useState<PayPreview>(null), [pending, start] = useTransition();
  const look = () => start(async () => setSt(await conciergePreviewAction(id, use)));
  return (<div className="stack">
    <div className="field"><label className="label" htmlFor={`cp-${id}`}>Pay with</label><select className="input" id={`cp-${id}`} value={use} onChange={(e) => { setUse(Number(e.target.value)); setSt(null); }}>
      <option value={0}>Card balance ({usd(balance)})</option>{can && <option value={Math.min(points, need)}>{pts(Math.min(points, need))} points, worth {usd(Math.min(pointsValue(Math.min(points, need), pointCents * x), totalCents))} here</option>}</select>
      <p className="hint">{can ? `A point is worth ${x} times more on concierge orders.` : `Points work here from ${pts(min)} points, on orders worth at least that many.`}</p></div>
    {st?.error && <p className="alert" role="alert">{st.error}</p>}
    {!st?.say ? <button className="btn btn--primary" type="button" disabled={pending} onClick={look}>{pending ? 'One moment' : `Pay ${usd(totalCents)}`}</button>
      : <div className="ask__box"><p><strong>{st.say}</strong></p>
        <ActionForm action={cardAct} submit="Yes, pay now"><input type="hidden" name="_op" value="concierge_pay" /><input type="hidden" name="_path" value="/account/concierge" /><input type="hidden" name="id" value={id} /><input type="hidden" name="n:points" value={use} />
          {totalCents > 50000 && <div className="field"><label className="label" htmlFor={`cpin-${id}`}>Your 6-digit PIN</label><input className="input" id={`cpin-${id}`} name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>}</ActionForm></div>}
  </div>);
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

/** The messages with support: opens at the newest one, and goes there again when one arrives. */
export function MessageLog({ n, children }: { n: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [n]);
  return <div ref={box} className="thread" role="log" aria-label="Messages" tabIndex={0}>{children}</div>;
}

/** Send a file (JPEG, PNG or PDF): the server checks the size and reads the type from the bytes. */
export function FileUpload({ to, id, maxMb, title, submit, set = {}, children }: { to: string; id: string; maxMb: number; title: string; submit: string; set?: Record<string, string>; children?: React.ReactNode }) {
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <form className="stack" encType="multipart/form-data" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget, fd = new FormData(form); start(async () => {
      const f = fd.get('file');
      setError('');
      if (!(f instanceof File) || f.size === 0) { setError('Choose a file first.'); return; }
      if (f.size > maxMb * 1048576) { setError(`The file is larger than ${maxMb} MB.`); return; }
      try {
        const r = await fetch(to, { method: 'POST', body: fd });
        const j = (await r.json().catch(() => ({ error: 'The upload did not finish. Try again.' }))) as { ok?: string; error?: string };
        if (j.ok) { say(j.ok); form.reset(); router.refresh(); } else setError(j.error ?? 'The upload did not finish. Try again.');
      } catch { setError('The upload did not finish. Check your connection and try again.'); }
    }); }}>
      {Object.entries(set).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="field"><label className="label" htmlFor={id}>{title} (JPEG, PNG or PDF, up to {maxMb} MB)</label>
        <input className="input" id={id} name="file" type="file" accept="image/jpeg,image/png,application/pdf" required /></div>
      {children}
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Sending' : submit}</button>
    </form>);
}
