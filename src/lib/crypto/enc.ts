import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Small crypto helpers shared by the server code and its unit tests. Pure: keys come in as arguments.

export const b64u = (b: Buffer | Uint8Array | string): string => Buffer.from(b).toString('base64url');
export const fromB64u = (s: string): Buffer => Buffer.from(s, 'base64url');
export const sha256hex = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');
export const hmacHex = (key: Buffer | string, s: string): string => createHmac('sha256', key).update(s).digest('hex');
export const randomToken = (bytes = 32): string => b64u(randomBytes(bytes));

/** Equal strings, compared in constant time (false on any length difference). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The 32-byte key from PB_KEY_ENC (base64 or base64url). Throws on anything else: secrets fail closed. */
export function parseKey(v: string | undefined, name = 'PB_KEY_ENC'): Buffer {
  const k = v ? Buffer.from(v.trim(), v.includes('-') || v.includes('_') ? 'base64url' : 'base64') : Buffer.alloc(0);
  if (k.length !== 32) throw new Error(`${name} must be 32 random bytes, base64`);
  return k;
}

// AES-256-GCM. Stored layout: version byte 1, 12-byte IV, 16-byte tag, ciphertext. Used for TOTP secrets and other sealed values
// (columns ending _enc), so a database dump alone never holds them in the clear.
export function seal(key: Buffer, plain: Buffer | string, aad = ''): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const body = Buffer.concat([c.update(typeof plain === 'string' ? Buffer.from(plain) : plain), c.final()]);
  return Buffer.concat([Buffer.from([1]), iv, c.getAuthTag(), body]);
}

export function open(key: Buffer, sealed: Buffer, aad = ''): Buffer {
  if (sealed.length < 29 || sealed[0] !== 1) throw new Error('sealed value has an unknown format');
  const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(1, 13));
  d.setAuthTag(sealed.subarray(13, 29));
  if (aad) d.setAAD(Buffer.from(aad));
  return Buffer.concat([d.update(sealed.subarray(29)), d.final()]);
}
