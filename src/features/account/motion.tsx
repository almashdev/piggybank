'use client';
import { useEffect, useSyncExternalStore } from 'react';
import { confetti } from '@almash/kit/src/fx/confetti.ts';

const KEY = 'pb_motion', EV = 'pb:motion';
const read = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return false; } };
const apply = () => { if (read()) document.documentElement.dataset.motion = 'reduced'; else delete document.documentElement.dataset.motion; };
/** Keeps the person's choice on every account page of this browser. */
export function MotionChoice() { useEffect(apply, []); return null; }
const sub = (f: () => void) => { window.addEventListener(EV, f); return () => window.removeEventListener(EV, f); };
/** The switch in Settings: still pages, for this browser. The phone's own "reduce motion" setting always counts too. */
export function MotionSwitch() {
  const off = useSyncExternalStore(sub, read, () => false);
  return (<label className="switch-row"><span><strong>Pause animations</strong><small>Pages stay still in this browser.</small></span>
    <input type="checkbox" role="switch" className="switch" checked={off} onChange={(e) => { try { localStorage.setItem(KEY, e.target.checked ? 'off' : 'on'); } catch { /* private mode: the choice lasts for this page */ } apply(); window.dispatchEvent(new Event(EV)); }} /></label>);
}
/** A small celebration, once for each moment (a top-up that landed, a new tier), never with reduced motion. */
export function Celebrate({ id }: { id: string }) {
  useEffect(() => {
    try { const k = `pb_party:${id}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); } catch { return; }
    confetti({ colors: ['#ff4fa3', '#ffd23f', '#f4f3f7', '#d81b78'], count: 60, y: 0.3 });
  }, [id]);
  return null;
}
