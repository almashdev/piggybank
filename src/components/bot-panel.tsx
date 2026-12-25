'use client';
import { useEffect, useRef } from 'react';

/** On a computer the bot button opens this: a code to scan with a phone, or the same link here. */
export function BotPanel({ href, onClose }: { href: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  const from = new URL(href).searchParams.get('from') ?? '/';
  return (
    <dialog ref={ref} className="botp" aria-labelledby="botp-t" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <div className="botp-in">
        <button type="button" className="botp-x" aria-label="Close" onClick={() => ref.current?.close()}><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg></button>
        <h2 id="botp-t">Scan with your phone</h2>
        <p>Point your camera at the code. It opens the PiggyBank bot in Telegram.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG from our own server */}
        <img src={`/go/telegram/qr?from=${encodeURIComponent(from)}`} width={232} height={232} alt="QR code that opens the PiggyBank bot" />
        <a className="btn" href={href} rel="nofollow" data-track="telegram_click" data-direct="1">Open Telegram on this computer</a>
      </div>
    </dialog>
  );
}
