'use client';
import { useEffect, useSyncExternalStore } from 'react';

const KEY = 'pb_motion', EV = 'pb:motion', CALM = '(prefers-reduced-motion: reduce)';
const read = () => { try { return localStorage.getItem(KEY) === 'off'; } catch { return document.documentElement.dataset.motion === 'reduced'; } };
const apply = (off: boolean) => { if (off) document.documentElement.dataset.motion = 'reduced'; else delete document.documentElement.dataset.motion; };
const set = (off: boolean) => { try { localStorage.setItem(KEY, off ? 'off' : 'on'); } catch { /* private mode: the choice lasts for this page */ } apply(off); window.dispatchEvent(new Event(EV)); };
const sub = (f: () => void) => { const m = window.matchMedia(CALM); window.addEventListener(EV, f); m.addEventListener('change', f); return () => { window.removeEventListener(EV, f); m.removeEventListener('change', f); }; };
const usePaused = () => useSyncExternalStore(sub, read, () => false);
/** True while the page must stay still: the person's choice here, or the device's own "reduce motion" setting. Follows a change at once. */
export const useStill = () => useSyncExternalStore(sub, () => read() || window.matchMedia(CALM).matches, () => false);

/** Keeps the person's choice on every page of this browser. */
export function MotionChoice() { useEffect(() => apply(read()), []); return null; }
/** The switch in Settings: still pages, for this browser. The phone's own "reduce motion" setting always counts too. */
export function MotionSwitch() {
  const off = usePaused();
  return (<label className="switch-row"><span><strong>Pause animations</strong><small>Pages stay still in this browser.</small></span>
    <input type="checkbox" role="switch" className="switch" checked={off} onChange={(e) => set(e.target.checked)} /></label>);
}
/** The same choice in the footer of the public site, where nobody is signed in. */
export function MotionButton() {
  const off = usePaused();
  return <><MotionChoice /><button type="button" className="linklike" onClick={() => set(!off)}>{off ? 'Play animations' : 'Pause animations'}</button></>;
}
