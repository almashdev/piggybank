import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';

// Staff passwords: scrypt, N = 2^15, r = 8, p = 1, a 16-byte salt per user, 64-byte key.
// Stored as scrypt$N$r$p$salt$key (base64), so the cost can be raised later and old hashes still verify.
const N = 32768, R = 8, P = 1, LEN = 64;
const MAXMEM = 128 * N * R * 2;

function run(pw: string, salt: Buffer, n: number, r: number, p: number, len: number): Promise<Buffer> {
  return new Promise((res, rej) => scryptCb(pw.normalize('NFKC'), salt, len, { N: n, r, p, maxmem: Math.max(MAXMEM, 128 * n * r * 2) }, (e, k) => (e ? rej(e) : res(k))));
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await run(pw, salt, N, R, P, LEN);
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(stored);
  if (!m) return false;
  const want = Buffer.from(m[5]!, 'base64');
  const got = await run(pw, Buffer.from(m[4]!, 'base64'), Number(m[1]), Number(m[2]), Number(m[3]), want.length);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** One scrypt for an unknown email, so the answer takes as long as for a known one. */
export async function burnPasswordCheck(pw: string): Promise<void> {
  await run(pw, Buffer.alloc(16), N, R, P, LEN);
}

/** A first password for an invited person (the owner passes it on; they set their second factor at first sign-in). */
export function newSetupPassword(): string {
  const words = randomBytes(15).toString('base64').replace(/[+/=]/g, '').slice(0, 16);
  return `${words.slice(0, 4)}-${words.slice(4, 8)}-${words.slice(8, 12)}-${words.slice(12, 16)}`;
}

/** The rule the sign-in form shows: 12 characters or more. */
export const passwordOk = (pw: string) => pw.length >= 12 && pw.length <= 200;
