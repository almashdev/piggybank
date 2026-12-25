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
