'use client';
import { emailHint } from '@almash/kit/src/forms/email-hint.ts';
import { useCallback, useEffect, useRef, useState } from 'react';

interface Msg { id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string }
const WHO: Record<Msg['sender'], string> = { visitor: 'You', staff: 'PiggyBank team', ai: 'PiggyBank assistant (automatic)', system: 'PiggyBank' };

/** The website chat panel: one thread per browser, fetched the first time the chat opens. It asks for new messages every five
 *  seconds while open. The cursor starts in the box, Enter sends, Shift and Enter start a new line, Escape closes. An automatic
 *  answer is always marked as automatic. */
export function ChatPanel({ greeting, path, onClose }: { greeting: string; path: string; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState<boolean | null>(null), [saved, setSaved] = useState(false);
  const last = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const merge = useCallback((incoming: Msg[]) => {
    if (!incoming.length) return;
    setMsgs((old) => { const seen = new Set(old.map((m) => m.id)); return [...old, ...incoming.filter((m) => !seen.has(m.id))]; });
    last.current = Math.max(last.current, ...incoming.map((m) => m.id));
  }, []);
  useEffect(() => {
    const pull = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const r = await fetch(`/api/chat?after=${last.current}`, { cache: 'no-store' }); if (r.ok) { const j = (await r.json()) as { contact?: boolean; messages: Msg[] }; setKnown(!!j.contact); merge(j.messages); } } catch { /* next round */ }
    };
    void pull();
    const t = setInterval(pull, 5000);
    return () => clearInterval(t);
  }, [merge]);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [msgs]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ body, path }) });
      const j = (await r.json()) as { messages?: Msg[]; error?: string };
      if (!r.ok) setError(j.error ?? 'Something went wrong. Try again.'); else { setText(''); merge(j.messages ?? []); }
    } catch { setError('Could not send. Check your connection and try again.'); }
    setBusy(false);
  };
  const leave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const fd = new FormData(e.currentTarget), hint = emailHint(String(fd.get('email') ?? ''));
    if (hint) { setError(`Email: ${hint[0]!.toLowerCase()}${hint.slice(1)}.`); return; }
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: String(fd.get('email') ?? ''), telegram: String(fd.get('telegram') ?? '') }) });
      if (r.ok) { setKnown(true); setSaved(true); } else setError(((await r.json()) as { error?: string }).error ?? 'Something went wrong. Try again.');
    } catch { setError('Could not save. Check your connection and try again.'); }
    setBusy(false);
  };
  return (
    <section className="chat" role="dialog" aria-label="Chat with PiggyBank" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header><strong>Chat with us</strong><button type="button" className="btn" onClick={onClose} aria-label="Close the chat">Close</button></header>
      <div className="chat-log" role="log" aria-live="polite" ref={log}>
        <p className="bubble">{greeting}<small>PiggyBank</small></p>
        {msgs.map((m) => <p key={m.id} className={`bubble${m.sender === 'visitor' ? ' bubble--out' : ''}`}>{m.body}<small>{WHO[m.sender]}</small></p>)}
        {saved && <p className="bubble">Saved. If you leave, our answer comes to you there.<small>PiggyBank</small></p>}
      </div>
      {known === false && msgs.some((m) => m.sender === 'visitor') && <details className="chat-contact"><summary>Leaving? Tell us where to answer (optional)</summary>
        <form onSubmit={leave}><label className="label" htmlFor="chat-email">Email</label><input className="input" id="chat-email" name="email" type="email" maxLength={254} autoComplete="email" />
          <label className="label" htmlFor="chat-tg">Or your Telegram name</label><input className="input" id="chat-tg" name="telegram" maxLength={33} placeholder="@yourname" autoCapitalize="none" autoComplete="off" />
          <button className="btn" type="submit" disabled={busy}>Save</button></form></details>}
      {error && <p className="alert" role="alert">{error}</p>}
      <form onSubmit={send}><label className="sr" htmlFor="chat-text">Your message</label>
        <textarea className="input" id="chat-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} placeholder="Type your question" required ref={box} enterKeyHint="send"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button className="btn btn--primary" type="submit" disabled={busy} title={busy ? 'One moment: this is still working.' : undefined}>{busy ? 'Sending' : 'Send'}</button></form>
    </section>
  );
}
