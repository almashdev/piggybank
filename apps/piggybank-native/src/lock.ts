// When the app asks for Face ID, a fingerprint or the phone's passcode again (pure). Only a real trip to the background
// counts: the Face ID sheet itself makes an iPhone app inactive for a moment, and that must never ask again.
export const GRACE_MS = 45_000;
export type Away = { since: number | null };
export function onAppState(a: Away, state: string, now: number, prompting: boolean): { away: Away; ask: boolean } {
  if (state === 'background') return { away: { since: a.since ?? now }, ask: false };
  if (state !== 'active') return { away: a, ask: false };
  const ask = !prompting && a.since !== null && now - a.since >= GRACE_MS;
  return { away: { since: null }, ask };
}
/** The cover is up whenever the app is not in front, except while the phone's own unlock sheet is over it. */
export const covered = (state: string, prompting: boolean): boolean => state !== 'active' && !prompting;
