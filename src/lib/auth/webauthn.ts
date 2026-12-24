import { createHash, createPublicKey, verify } from 'node:crypto';
import { fromB64u, sha256hex } from '../crypto/enc.ts';

// Passkeys (WebAuthn) with node:crypto only: ES256 and RS256 keys, attestation "none" (we do not ask which device made
// the key). The challenge itself is checked by the database, which lets each one be used once.
export const PASSKEY_ALGS = [-7, -257] as const;
export interface Rp { id: string; origin: string }
type Cbor = number | string | boolean | null | Uint8Array | Cbor[] | Map<number | string, Cbor>;

/** The part of CBOR an authenticator sends: whole numbers, bytes, text, lists, maps, true, false and null. */
export function cbor(b: Uint8Array, at = 0, depth = 0): [Cbor, number] {
  if (depth > 6 || at >= b.length) throw new Error('bad cbor');
  const first = b[at]!, major = first >> 5, info = first & 31;
  let n = info, p = at + 1;
  if (info >= 24) {
    const size = { 24: 1, 25: 2, 26: 4 }[info];
    if (!size || p + size > b.length) throw new Error('bad cbor');
    n = 0; for (let i = 0; i < size; i++) n = n * 256 + b[p++]!;
  }
  if (major === 0) return [n, p];
  if (major === 1) return [-1 - n, p];
  if (major === 2 || major === 3) {
    if (p + n > b.length) throw new Error('bad cbor');
    const s = b.slice(p, p + n);
    return [major === 2 ? s : new TextDecoder().decode(s), p + n];
  }
  if (major === 4) { const out: Cbor[] = []; if (n > 64) throw new Error('bad cbor'); for (let i = 0; i < n; i++) { const [v, q] = cbor(b, p, depth + 1); out.push(v); p = q; } return [out, p]; }
  if (major === 5) {
    const out = new Map<number | string, Cbor>(); if (n > 64) throw new Error('bad cbor');
    for (let i = 0; i < n; i++) { const [k, q] = cbor(b, p, depth + 1); const [v, r] = cbor(b, q, depth + 1); if (typeof k !== 'number' && typeof k !== 'string') throw new Error('bad cbor'); out.set(k, v); p = r; }
    return [out, p];
  }
  if (major === 7 && info >= 20 && info <= 22) return [info === 22 ? null : info === 21, p];
  throw new Error('bad cbor');
}

interface AuthData { flags: number; count: number; credentialId?: string; key?: { spki: string; alg: number } }
export function readAuthData(d: Uint8Array, rpId: string): AuthData {
  if (d.length < 37 || !Buffer.from(d.subarray(0, 32)).equals(createHash('sha256').update(rpId).digest())) throw new Error('This passkey is for another website.');
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), flags = d[32]!, out: AuthData = { flags, count: v.getUint32(33) };
  if (flags & 0x40) {
    const len = v.getUint16(53);
    if (len < 12 || len > 1023 || 55 + len >= d.length) throw new Error('bad credential');
    out.credentialId = Buffer.from(d.subarray(55, 55 + len)).toString('base64url');
    const [k] = cbor(d, 55 + len);
    if (!(k instanceof Map)) throw new Error('bad key');
    const alg = k.get(3), b = (x: number) => { const y = k.get(x); if (!(y instanceof Uint8Array)) throw new Error('bad key'); return Buffer.from(y).toString('base64url'); };
    const jwk = alg === -7 && k.get(1) === 2 && k.get(-1) === 1 ? { kty: 'EC', crv: 'P-256', x: b(-2), y: b(-3) } : alg === -257 && k.get(1) === 3 ? { kty: 'RSA', n: b(-1), e: b(-2) } : null;
    if (!jwk) throw new Error('This kind of passkey is not supported.');
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    if (alg === -257 && (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) throw new Error('This kind of passkey is not supported.');
    out.key = { spki: key.export({ type: 'spki', format: 'der' }).toString('base64'), alg: alg as number };
  }
  return out;
}
/** The browser's own record of what was asked, on which page. Answers the hash of the challenge, for the database. */
function clientData(json: Uint8Array, type: 'webauthn.create' | 'webauthn.get', origin: string): string {
  const c = JSON.parse(new TextDecoder().decode(json)) as { type?: string; challenge?: string; origin?: string; crossOrigin?: boolean };
  if (c.type !== type || c.origin !== origin || c.crossOrigin === true || typeof c.challenge !== 'string') throw new Error('This passkey is for another website.');
  return sha256hex(c.challenge);
}
/** The person was there and unlocked the device (finger, face or its own PIN). */
const present = (a: AuthData) => { if ((a.flags & 0x05) !== 0x05) throw new Error('Unlock your device to use the passkey.'); return a; };

export interface NewPasskey { id: string; clientDataJSON: string; attestationObject: string }
export function readRegistration(r: NewPasskey, rp: Rp): { challengeHash: string; id: string; key: string; alg: number; count: number } {
  const challengeHash = clientData(fromB64u(r.clientDataJSON), 'webauthn.create', rp.origin);
  const [o] = cbor(fromB64u(r.attestationObject));
  const d = o instanceof Map ? o.get('authData') : null;
  if (!(d instanceof Uint8Array)) throw new Error('bad attestation');
  const a = present(readAuthData(d, rp.id));
  if (!a.credentialId || !a.key || a.credentialId !== r.id) throw new Error('bad credential');
  return { challengeHash, id: a.credentialId, key: a.key.spki, alg: a.key.alg, count: a.count };
}
export interface PasskeyAnswer { id: string; clientDataJSON: string; authenticatorData: string; signature: string }
/** Checks the signature with the stored key. Null when it does not hold. */
export function checkAssertion(r: PasskeyAnswer, stored: { key: string; alg: number }, rp: Rp): { challengeHash: string; count: number } | null {
  try {
    const cd = fromB64u(r.clientDataJSON), ad = fromB64u(r.authenticatorData);
    const challengeHash = clientData(cd, 'webauthn.get', rp.origin), a = present(readAuthData(ad, rp.id));
    const key = createPublicKey({ key: Buffer.from(stored.key, 'base64'), type: 'spki', format: 'der' });
    if (key.asymmetricKeyType !== (stored.alg === -7 ? 'ec' : 'rsa')) return null;
    return verify('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), key, fromB64u(r.signature)) ? { challengeHash, count: a.count } : null;
  } catch { return null; }
}
