// The rules of "Right network" (the free game on /play): a coin falls with a coin name and a network on it, and it must land in the lane of
// that network. Pure, so the rules are tested without a screen.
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
