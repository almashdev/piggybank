'use client';
import './toast.css';
import { showPill } from '@almash/kit/src/ui/pill.ts';
import { sayMs } from './say';

const LIVE = 'toast-live';
/** The one place a confirmation is read out: it is in the page from the start, so a screen reader hears every message.
 *  The pill itself lives on <body>, so a message outlives the form or card that sent it. */
export const ToastHost = () => <div id={LIVE} className="sr" role="status" aria-live="polite" aria-atomic="true" data-testid={LIVE} />;

/** Say what happened, in the pill at the top of the screen. Works from any form in the account, staff and admin pages. */
export function say(text: string) {
  if (typeof document === 'undefined' || !text) return;
  showPill({ message: text, ms: sayMs(text) });
  const live = document.getElementById(LIVE);
  if (!live) return;
  // the host speaks for the pill, so it is read once
  const pill = document.querySelector('[data-testid="pill"]');
  pill?.setAttribute('aria-live', 'off'); pill?.removeAttribute('role');
  live.textContent = '';
  setTimeout(() => { live.textContent = text; }, 60);
}
