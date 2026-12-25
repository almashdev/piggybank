import { createHash, randomBytes } from 'node:crypto';
import { hmacHex, safeEqual } from '../crypto/enc.ts';

// The bot check of the app's sign-in link request. The app has no browser to show a check box in, so it does a little
// work instead: find a number whose hash with the server's nonce starts with 16 zero bits. The app's
// JavaScript has no compiler that works while it runs, so it makes some tens of thousands of tries a second: that is about 2
// seconds of work for a person, and it starts while they type. The limits per address and network are the real stop for a robot.
// The nonce is signed, so the server keeps nothing until it is spent; the database then lets each one be used once.
export const POW_BITS = 16, POW_SECONDS = 120;
const sign = (key: string, body: string) => hmacHex(key, `pow:${body}`).slice(0, 32);

export function powChallenge(key: string, now = Date.now()): { nonce: string; bits: number; expires_in: number } {
  const body = `${Math.floor(now / 1000) + POW_SECONDS}.${randomBytes(12).toString('hex')}`;
  return { nonce: `${body}.${sign(key, body)}`, bits: POW_BITS, expires_in: POW_SECONDS };
}
export function leadingZeroBits(b: Uint8Array): number {
  let n = 0;
  for (const x of b) { if (x === 0) { n += 8; continue; } return n + Math.clz32(x) - 24; }
  return n;
}
/** Is this nonce ours and fresh, and does sha256(`${nonce}:${solution}`) start with enough zero bits? */
export function powOk(key: string, nonce: string, solution: string, now = Date.now(), bits = POW_BITS): boolean {
  const m = /^((\d{10})\.[0-9a-f]{24})\.([0-9a-f]{32})$/.exec(nonce);
  if (!m || !/^[A-Za-z0-9_-]{1,32}$/.test(solution) || !safeEqual(sign(key, m[1]!), m[3]!) || Number(m[2]) * 1000 < now) return false;
  return leadingZeroBits(createHash('sha256').update(`${nonce}:${solution}`).digest()) >= bits;
}
