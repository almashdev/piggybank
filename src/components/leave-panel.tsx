'use client';
import Link from 'next/link';
import { useEffect } from 'react';

/** One small panel for a visitor who is about to leave from a computer: the price in one line and two ways on. It is not a window over
 *  the page: nothing is blocked, and it closes with its button or Escape. site-client.tsx decides when, at most once in 30 days. */
export function LeavePanel({ fee, path, onClose }: { fee: string; path: string; onClose: () => void }) {
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', on); return () => document.removeEventListener('keydown', on); }, [onClose]);
  return (
    <aside className="leave" aria-label="Before you go" data-testid="leave-panel">
      <button type="button" className="botp-x" aria-label="Close" onClick={onClose}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      <p className="leave-h">{fee} when you top up. $0 when you pay.</p>
      <p>That is the whole price. Ask the bot anything before you decide; a person reads it.</p>
      <div className="row"><a className="btn btn--primary" href={`/go/telegram?from=${encodeURIComponent(path)}`} rel="nofollow" data-track="telegram_click">Ask the bot</a><Link className="btn" href="/fees" onClick={onClose}>See every fee</Link></div>
    </aside>
  );
}
