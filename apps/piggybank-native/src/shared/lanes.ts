// The rules of "Right network" (the free game on /play): a coin falls with a coin name and a network on it, and it must land in the lane of
// that network. Pure: one set of rules for the website and the phone app, tested without a screen.
export interface Route { symbol: string; network: string; label: string }
export interface Coin extends Route { n: number }
export const LIVES = 3, LANES = 3, SHUFFLE_EVERY = 6;
/** Milliseconds from top to bottom: 3.4 s at the start, faster with each coin saved, never under 1.25 s. */
export const fallMs = (score: number): number => Math.max(1250, Math.round(3400 * 0.955 ** score));
export const networksOf = (routes: readonly Route[]): string[] => [...new Map(routes.map((r) => [r.network, r.label])).keys()];
/** A game needs three networks to have three lanes. */
export const playable = (routes: readonly Route[]): boolean => networksOf(routes).length >= LANES;
export function pickLanes(routes: readonly Route[], rnd: () => number): string[] {
  const left = networksOf(routes), out: string[] = [];
  while (out.length < LANES && left.length) out.push(left.splice(Math.floor(rnd() * left.length), 1)[0]!);
  return out;
}
export function nextCoin(routes: readonly Route[], lanes: readonly string[], n: number, rnd: () => number): Coin {
  const lane = lanes[Math.floor(rnd() * lanes.length)]!, of = routes.filter((r) => r.network === lane);
  return { ...of[Math.floor(rnd() * of.length)]!, n };
}
/** Points for a coin that landed right: one, and one more for every five in a row. */
export const points = (streak: number): number => 1 + Math.floor(streak / 5);

export type Phase = 'ready' | 'on' | 'paused' | 'over';
export interface Game { phase: Phase; lanes: string[]; coin: Coin | null; at: number; score: number; saved: number; streak: number; lives: number; record: number; say: string; hit: { lane: number; ok: boolean; n: number } | null }
export type Move = { t: 'start' | 'pause' | 'resume' } | { t: 'lane'; at: number } | { t: 'land' };
export const START: Game = { phase: 'ready', lanes: [], coin: null, at: 1, score: 0, saved: 0, streak: 0, lives: LIVES, record: 0, say: '', hit: null };
export const labelOf = (routes: readonly Route[], n: string): string => routes.find((r) => r.network === n)?.label ?? n;
/** One move of the game: the next state, for the website's screen and the phone's. */
export function step(routes: readonly Route[], s: Game, a: Move, rnd: () => number): Game {
  if (a.t === 'start') { const lanes = pickLanes(routes, rnd); return { ...START, record: s.record, phase: 'on', lanes, coin: nextCoin(routes, lanes, 1, rnd), say: 'Send each coin into the lane of its network.' }; }
  if (a.t === 'pause') return s.phase === 'on' ? { ...s, phase: 'paused' } : s;
  if (a.t === 'resume') return s.phase === 'paused' ? { ...s, phase: 'on' } : s;
  if (a.t === 'lane') return s.phase === 'on' ? { ...s, at: a.at } : s;
  if (s.phase !== 'on' || !s.coin) return s;
  const c = s.coin, ok = s.lanes[s.at] === c.network, hit = { lane: s.at, ok, n: c.n }, streak = ok ? s.streak + 1 : 0, lives = ok ? s.lives : s.lives - 1, saved = s.saved + (ok ? 1 : 0);
  const say = ok ? (streak > 0 && streak % 5 === 0 ? `${streak} in a row. Each coin now gives ${points(streak)}.` : `${c.symbol} arrived on ${labelOf(routes, c.network)}.`) : `That ${c.symbol} was on ${labelOf(routes, c.network)}. Sent to ${labelOf(routes, s.lanes[s.at]!)}, it would not arrive.`;
  const next = { ...s, hit, streak, lives, saved, say, score: s.score + (ok ? points(s.streak) : 0) };
  if (lives === 0) return { ...next, phase: 'over', coin: null, record: Math.max(s.record, next.score) };
  const lanes = ok && saved % SHUFFLE_EVERY === 0 ? pickLanes(routes, rnd) : s.lanes;
  return { ...next, lanes, coin: nextCoin(routes, lanes, c.n + 1, rnd) };
}
