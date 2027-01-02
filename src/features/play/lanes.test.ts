import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANES, LIVES, START, fallMs, nextCoin, pickLanes, playable, points, sample, step, type Game, type Route } from './lanes.ts';

const R: Route[] = [{ symbol: 'USDT', network: 'trc20', label: 'TRON' }, { symbol: 'USDT', network: 'erc20', label: 'Ethereum' }, { symbol: 'USDC', network: 'erc20', label: 'Ethereum' }, { symbol: 'SOL', network: 'sol', label: 'Solana' }, { symbol: 'BTC', network: 'btc', label: 'Bitcoin' }];
test('three different lanes, and every coin has a lane to land in', () => {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 200; i++) { const lanes = pickLanes(R, rnd); assert.equal(new Set(lanes).size, LANES); assert.ok(lanes.includes(nextCoin(R, lanes, i, rnd).network)); }
});
test('it gets faster but stays playable, a streak pays more, and two networks are not enough', () => {
  assert.equal(fallMs(0), 3400); assert.ok(fallMs(10) < fallMs(5)); assert.equal(fallMs(500), 1250);
  assert.deepEqual([0, 4, 5, 10].map(points), [1, 1, 2, 3]);
  assert.equal(playable(R), true); assert.equal(playable(R.slice(0, 3)), false);
});
test('a wrong lane costs a life, three end the game, and the record stays', () => {
  const rnd = () => 0, to = (g: Game, ok: boolean) => step(R, step(R, g, { t: 'lane', at: g.lanes.findIndex((l) => (l === g.coin!.network) === ok) }, rnd), { t: 'land' }, rnd);
  let g = to(step(R, START, { t: 'start' }, rnd), true);
  assert.deepEqual([g.score, g.lives, g.streak], [1, LIVES, 1]);
  assert.equal(step(R, step(R, g, { t: 'pause' }, rnd), { t: 'land' }, rnd).score, 1, 'nothing lands while paused');
  for (let i = 0; i < LIVES; i++) g = to(g, false);
  assert.deepEqual([g.phase, g.record, g.coin], ['over', 1, null]);
});
test('the landing knows its coin and its points, and the board shows three networks before a game', () => {
  const rnd = () => 0; let g = step(R, START, { t: 'start' }, rnd);
  const c = g.coin!; g = step(R, step(R, g, { t: 'lane', at: g.lanes.indexOf(c.network) }, rnd), { t: 'land' }, rnd);
  assert.deepEqual([g.hit!.symbol, g.hit!.gain, g.hit!.ok], [c.symbol, 1, true]);
  g = step(R, step(R, g, { t: 'lane', at: g.lanes.findIndex((l) => l !== g.coin!.network) }, rnd), { t: 'land' }, rnd);
  assert.equal(g.hit!.gain, 0); assert.equal(g.hit!.moved, false);
  for (let i = 0; i < 5; i++) g = step(R, step(R, g, { t: 'lane', at: g.lanes.indexOf(g.coin!.network) }, rnd), { t: 'land' }, rnd);
  assert.equal(g.saved, 6); assert.equal(g.hit!.moved, true, 'new lanes come with the sixth coin'); assert.match(g.say, /New lanes\.$/);
  assert.equal(new Set(sample(R).map((r) => r.network)).size, LANES);
});
