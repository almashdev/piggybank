import { gcm } from '@noble/ciphers/aes.js';

// AES-256-GCM for the copy the app keeps on the phone (pure). A file is 12 random bytes, then the sealed text; the name of
// the copy is part of the seal, so one file cannot stand in for another.
const enc = (s: string) => new TextEncoder().encode(s), dec = (b: Uint8Array) => new TextDecoder().decode(b);
export type Copy = { at: string; data: unknown };
export function seal(key: Uint8Array, nonce: Uint8Array, name: string, copy: Copy): Uint8Array {
  const body = gcm(key, nonce, enc(name)).encrypt(enc(JSON.stringify(copy)));
  const out = new Uint8Array(nonce.length + body.length);
  out.set(nonce); out.set(body, nonce.length);
  return out;
}
/** The copy, or null when the file was changed, sealed with another key or is not a copy. */
export function unseal(key: Uint8Array, name: string, file: Uint8Array): Copy | null {
  try { const v = JSON.parse(dec(gcm(key, file.subarray(0, 12), enc(name)).decrypt(file.subarray(12)))) as Copy; return v && typeof v.at === 'string' ? v : null; } catch { return null; }
}
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export const fromHex = (s: string): Uint8Array => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
