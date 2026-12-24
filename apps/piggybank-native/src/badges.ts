import { useSyncExternalStore } from 'react';

// The numbers on the tabs: updates not read, chats waiting, new leads, alerts not seen.
let now: Record<string, number> = {};
const subs = new Set<() => void>();
export function setBadges(b: Record<string, number>): void {
  if (Object.entries(b).every(([k, v]) => now[k] === v)) return;
  now = { ...now, ...b }; subs.forEach((f) => f());
}
export const clearBadges = (portal: string): void => setBadges(Object.fromEntries(Object.keys(now).filter((k) => k.startsWith(`${portal}.`)).map((k) => [k, 0])));
export const useBadges = (): Record<string, number> => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now, () => now);
