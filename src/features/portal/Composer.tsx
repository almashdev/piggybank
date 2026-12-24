'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Said } from '@almash/kit/ui/said';
import { act } from '@/server/actions/portal';

export interface SavedReply { id: string; topic: string; body: string }
/** The reply box of every channel: a saved reply fills it (name and case number put in), what was typed is kept in this
 *  browser until it is sent, and "Send and next" opens the next person waiting. Ctrl Enter sends. */
export function Composer({ name, set, path, draft, max, submit, replies, vars, next, note, children }: { name: string; set: Record<string, string>; path: string; /** the key this draft is kept under */ draft: string; max: number; submit: string;
  replies: SavedReply[]; vars: { name?: string; case?: string }; next?: string; note?: string; children?: React.ReactNode }) {
  const [st, run, pending] = useActionState(act, null);
  const [text, setText] = useState(''), [bad, setBad] = useState(''), go = useRef(false), form = useRef<HTMLFormElement>(null), router = useRouter();
  const key = `pb-draft:${draft}`;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- the draft lives in the browser: it can only be read after the page is up
  useEffect(() => { try { setText(localStorage.getItem(key) ?? ''); } catch { /* no storage: no drafts */ } }, [key]);
  const keep = (v: string) => { setText(v); setBad(''); try { if (v) localStorage.setItem(key, v); else localStorage.removeItem(key); } catch { /* no storage */ } };
  useEffect(() => {
    if (!st?.ok) return;
    try { localStorage.removeItem(key); } catch { /* no storage */ }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the box empties once the reply is on its way
    setText('');
    if (go.current && next) router.push(next);
    go.current = false;
  }, [st, key, next, router]);
  return (
    <form ref={form} action={run} className="composer" noValidate onSubmit={(e) => { if (!text.trim()) { e.preventDefault(); setBad('Write a reply first.'); } else if (/\{(name|case)\}/.test(text)) { e.preventDefault(); setBad('Fill in the part in curly brackets first.'); } }}>
      <input type="hidden" name="_tier" value="staff" /><input type="hidden" name="_name" value={name} /><input type="hidden" name="_path" value={path} /><input type="hidden" name="_done" value="Sent." />
      {Object.entries(set).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="composer__top"><label className="label" htmlFor={`c-${draft}`}>Reply</label>
        {replies.length > 0 && <select className="input" aria-label="Use a saved reply" value="" onChange={(e) => { const r = replies.find((x) => x.id === e.target.value); if (r) keep(`${text ? `${text}\n\n` : ''}${r.body.replace(/\{name\}/g, vars.name || '{name}').replace(/\{case\}/g, vars.case || '{case}')}`); }}>
          <option value="">Saved replies</option>{replies.map((r) => <option key={r.id} value={r.id}>{r.topic}</option>)}</select>}</div>
      <textarea className="input" id={`c-${draft}`} name="body" data-reply data-guide="desk-reply" value={text} maxLength={max} required onChange={(e) => keep(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.current?.requestSubmit(); } }} />
      {children}
      {bad && <p className="alert" role="alert">{bad}</p>}{st?.error && <p className="alert" role="alert">{st.error}</p>}
      <Said text={st?.ok} at={st} className="ok-note" />
      <div className="composer__go">
        <button className="btn btn--primary btn--sm" type="submit" disabled={pending} data-guide="desk-send" onClick={() => { go.current = false; }}>{pending ? 'Working' : submit}</button>
        {next && <button className="btn btn--sm" type="submit" disabled={pending} onClick={() => { go.current = true; }}>Send and next</button>}
        <span className="hint">{note ?? 'What you type is kept in this browser until you send it.'}</span>
      </div>
    </form>
  );
}
