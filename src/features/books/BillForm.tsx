'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition, type ReactNode } from 'react';
import { fieldName } from '@/components/field-problem';

/** The form that sends a bill with its file. A refusal keeps everything that was typed. */
export function BillForm({ children, submit = 'Save the bill', className }: { children: ReactNode; submit?: string; className?: string }) {
  const [st, setSt] = useState<{ ok?: string; error?: string } | null>(null), [pending, start] = useTransition(), router = useRouter(), form = useRef<HTMLFormElement>(null);
  const send = () => start(async () => {
    const f = form.current!, bad = [...f.querySelectorAll<HTMLInputElement>('input,select,textarea')].filter((i) => !i.checkValidity());
    if (bad.length) { setSt({ error: `Check: ${bad.map(fieldName).join(', ')}.` }); bad[0]!.focus(); return; }
    try {
      const r = await fetch('/admin/books/file', { method: 'POST', body: new FormData(f) }), j = (await r.json().catch(() => ({ error: 'The upload did not finish. Try again.' }))) as { ok?: string; error?: string };
      setSt(j);
      if (j.ok) { f.reset(); router.refresh(); }
    } catch { setSt({ error: 'The upload did not finish. Check your connection and try again.' }); }
  });
  return (<form ref={form} className={className} noValidate onSubmit={(e) => { e.preventDefault(); send(); }}>{children}
    {st?.error && <p className="alert" role="alert">{st.error}</p>}{st?.ok && <p className="ok-note" role="status">{st.ok}</p>}
    <button className={`btn btn--primary${className ? ' btn--sm' : ''}${st?.ok ? ' is-done' : ''}`} type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Uploading' : submit}</button></form>);
}
