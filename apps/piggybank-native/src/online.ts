import { useEffect } from 'react';
import * as Network from 'expo-network';

// Tells the screens when the phone is back online, so a page that failed loads again by itself.
const back = new Set<() => void>();
let was: boolean | null = null;
let on = false;
export function onBackOnline(f: () => void): () => void {
  if (!on) {
    on = true;
    try { Network.addNetworkStateListener((s) => { const now = s.isInternetReachable ?? s.isConnected ?? true; if (now && was === false) back.forEach((g) => g()); was = now; }); } catch { /* no network events on this device: pull to refresh still works */ }
  }
  back.add(f);
  return () => { back.delete(f); };
}

/** The phone can think it is online while an answer never comes. A page then asks again by itself three times, each time later, so nobody has to press. `fails`: answers in a row that did not come. */
export function useAskAgain(fails: number, ask: () => unknown): void {
  useEffect(() => {
    const wait = fails ? [5_000, 15_000, 30_000][fails - 1] : undefined;
    if (!wait) return;
    const t = setTimeout(() => { void ask(); }, wait);
    return () => clearTimeout(t);
  }, [fails, ask]);
}
