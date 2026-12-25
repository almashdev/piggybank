import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApi } from './api.ts';
import { withHeader } from './net.ts';
import { linkCheck, solve, solver } from './pow.ts';
import { powChallenge, powOk } from '../../../src/lib/auth/pow.ts';

const KEY = 'test-key-of-the-server-side-32-chars';
test('the sums are real SHA-256: for every length the count can reach, the found number is the first that fits', () => {
  for (const len of [1, 30, 38, 63, 68, 102]) for (const bits of [1, 6, 9]) {
    const nonce = 'n'.repeat(len), got = solver(nonce, bits).next(1e5);
    const zero = (i: number) => (createHash('sha256').update(`${nonce}:${i}`).digest().readUInt32BE(0) >>> (32 - bits)) === 0;
    let want = 0; while (!zero(want)) want++;
    assert.equal(got, String(want), `${len} ${bits}`);
  }
  // a question whose count would run into the length field is refused, never answered wrongly
  for (const len of [39, 54, 62]) assert.throws(() => solver('n'.repeat(len), 1), /cannot be done/);
});
test('the server takes the answer to its own question', async () => {
  const c = powChallenge(KEY), solution = await solve(c.nonce, c.bits);
  assert.ok(solution !== null && powOk(KEY, c.nonce, solution));
});
test('the work is cut into short turns, and a closed screen ends it', async () => {
  let t = 0, turns = 0, longest = 0, from = 0;
  // each look at the clock moves it 3 ms, as 64 tries do on a slow phone
  const now = () => (t += 3), pause = async () => { longest = Math.max(longest, t - from); turns++; from = t; };
  assert.equal(await solve('n'.repeat(68), 32, { now, pause, stop: () => turns >= 20 }), null);
  assert.equal(turns, 20);
  assert.ok(longest <= 20, `a turn took ${longest} ms`);
});
test('the answer waits for the email, is used once, and is made again when it is too old', async () => {
  let t = 1000, asked = 0;
  const k = linkCheck(async () => ({ ok: true, data: { nonce: `n${++asked}`, bits: 4, expires_in: 120 } }), { now: () => t, pause: async () => {} });
  await k.warm(); await k.warm(); assert.equal(asked, 1);
  assert.equal((await k.take())?.nonce, 'n1');
  assert.equal((await k.take())?.nonce, 'n2');
  await k.warm(); t += 111_000;
  assert.equal((await k.take())?.nonce, 'n4');
  assert.equal(await linkCheck(async () => ({ ok: false })).take(), null);
});
test('the link request carries the check, and every call the name of this install', async () => {
  const seen: Array<{ url: string; headers: Record<string, string>; body?: string }> = [];
  const raw = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => { seen.push({ url, ...init }); return { status: 200, json: async () => ({ ok: true, data: {} }) }; };
  const a = createApi('https://x.test', 1, async () => null, withHeader(raw as never, 'x-pb-install', async () => 'a'.repeat(64)) as never);
  await a.sendLink('kit@example.test', { nonce: 'n', solution: '7' });
  assert.deepEqual(JSON.parse(seen[0]!.body!), { email: 'kit@example.test', nonce: 'n', solution: '7' });
  assert.equal(seen[0]!.headers['x-pb-install'], 'a'.repeat(64));
  await a.sendLink('kit@example.test', null); assert.deepEqual(JSON.parse(seen[1]!.body!), { email: 'kit@example.test' });
});
