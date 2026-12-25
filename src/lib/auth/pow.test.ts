import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { leadingZeroBits, powChallenge, powOk } from './pow.ts';

const KEY = 'k'.repeat(32), BITS = 8;
const solve = (nonce: string, bits: number, want = true) => { for (let i = 0; ; i++) if ((leadingZeroBits(createHash('sha256').update(`${nonce}:${i}`).digest()) >= bits) === want) return String(i); };

test('a solved challenge passes, an unsolved one does not', () => {
  const c = powChallenge(KEY);
  assert.equal(c.bits, 16);   // 20 took a phone's script engine 20 to 40 seconds, longer than people wait
  assert.equal(powOk(KEY, c.nonce, solve(c.nonce, BITS), Date.now(), BITS), true);
  assert.equal(powOk(KEY, c.nonce, solve(c.nonce, BITS, false), Date.now(), BITS), false);
});
test('a nonce that is old, changed or signed by somebody else is refused', () => {
  const now = Date.now(), c = powChallenge(KEY, now), s = solve(c.nonce, BITS);
  assert.equal(powOk(KEY, c.nonce, s, now + 121_000, BITS), false);
  assert.equal(powOk('x'.repeat(32), c.nonce, s, now, BITS), false);
  const later = c.nonce.replace(/^\d{10}/, '9999999999');
  assert.equal(powOk(KEY, later, solve(later, BITS), now, BITS), false);
  assert.equal(powOk(KEY, 'free', 'x', now, 0), false);
});
test('zero bits are counted across bytes', () => {
  assert.equal(leadingZeroBits(new Uint8Array([0, 0, 0x0f])), 20);
  assert.equal(leadingZeroBits(new Uint8Array([0x80])), 0);
});
