'use client';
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
      try { const r = await fetch(`/api/chat?after=${last.current}`, { cache: 'no-store' }); if (r.ok) merge(((await r.json()) as { messages: Msg[] }).messages); } catch { /* next round */ }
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
  return (
    <section className="chat" role="dialog" aria-label="Chat with PiggyBank" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <header><strong>Chat with us</strong><button type="button" className="btn" onClick={onClose} aria-label="Close the chat">Close</button></header>
      <div className="chat-log" role="log" aria-live="polite" ref={log}>
        <p className="bubble">{greeting}<small>PiggyBank</small></p>
        {msgs.map((m) => <p key={m.id} className={`bubble${m.sender === 'visitor' ? ' bubble--out' : ''}`}>{m.body}<small>{WHO[m.sender]}</small></p>)}
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      <form onSubmit={send}><label className="sr" htmlFor="chat-text">Your message</label>
        <textarea className="input" id="chat-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={2} placeholder="Type your question" required ref={box} enterKeyHint="send"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        <button className="btn btn--primary" type="submit" disabled={busy} title={busy ? 'One moment: this is still working.' : undefined}>{busy ? 'Sending' : 'Send'}</button></form>
    </section>
  );
}
