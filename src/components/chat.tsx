'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

interface Msg { id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string }
const WHO: Record<Msg['sender'], string> = { visitor: 'You', staff: 'PiggyBank team', ai: 'PiggyBank assistant (automatic)', system: 'PiggyBank' };

/** The website chat: a button in the corner, a small panel, one thread per browser. It asks for new messages every
 *  five seconds while open. An automatic answer is always marked as automatic. */
export function ChatWidget({ greeting, path }: { greeting: string; path: string }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const merge = useCallback((incoming: Msg[]) => {
    if (!incoming.length) return;
    setMsgs((old) => { const seen = new Set(old.map((m) => m.id)); return [...old, ...incoming.filter((m) => !seen.has(m.id))]; });
    last.current = Math.max(last.current, ...incoming.map((m) => m.id));
  }, []);
  useEffect(() => {
    if (!open) return;
    const pull = async () => {
      if (document.visibilityState !== 'visible') return;
      try { const r = await fetch(`/api/chat?after=${last.current}`, { cache: 'no-store' }); if (r.ok) merge(((await r.json()) as { messages: Msg[] }).messages); } catch { /* next round */ }
    };
    void pull();
    const t = setInterval(pull, 5000);
    return () => clearInterval(t);
  }, [open, merge]);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [msgs, open]);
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
  if (!open) return <button type="button" className="btn btn--sm chat-open" onClick={() => setOpen(true)} aria-haspopup="dialog">Chat with us</button>;
  return (
    <section className="chat" role="dialog" aria-label="Chat with PiggyBank">
      <header><strong>Chat with us</strong><button type="button" className="btn btn--sm" onClick={() => setOpen(false)} aria-label="Close the chat">Close</button></header>
      <div className="chat-log" role="log" aria-live="polite" ref={log}>
        <p className="bubble">{greeting}<small>PiggyBank</small></p>
        {msgs.map((m) => <p key={m.id} className={`bubble${m.sender === 'visitor' ? ' bubble--out' : ''}`}>{m.body}<small>{WHO[m.sender]}</small></p>)}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <form onSubmit={send}><label className="sr" htmlFor="chat-text">Your message</label>
        <textarea className="input" id="chat-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} placeholder="Type your question" required />
        <button className="btn btn--primary btn--sm" type="submit" disabled={busy} title={busy ? 'One moment: this is still working.' : undefined}>{busy ? 'Sending' : 'Send'}</button></form>
    </section>
  );
}
