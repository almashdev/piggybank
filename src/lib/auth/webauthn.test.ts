import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { sha256hex } from '../crypto/enc.ts';
import { cbor, checkAssertion, readRegistration } from './webauthn.ts';

// A small authenticator made of generated keys: it answers as a phone would.
const RP = { id: 'piggybank.example', origin: 'https://piggybank.example' };
const b64u = (b: Buffer) => b.toString('base64url');
const head = (major: number, n: number) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
const enc = (v: unknown): Buffer => typeof v === 'number' ? (v >= 0 ? head(0, v) : head(1, -1 - v)) : typeof v === 'string' ? Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)])
  : Buffer.isBuffer(v) ? Buffer.concat([head(2, v.length), v]) : Buffer.concat([head(5, (v as Map<unknown, unknown>).size), ...[...(v as Map<unknown, unknown>)].flatMap(([k, x]) => [enc(k), enc(x)])]);
const cose = (pub: KeyObject): Buffer => { const j = pub.export({ format: 'jwk' }), d = (s?: string) => Buffer.from(s ?? '', 'base64url'); return j.kty === 'EC' ? enc(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, d(j.x)], [-3, d(j.y)]])) : enc(new Map<number, unknown>([[1, 3], [3, -257], [-1, d(j.n)], [-2, d(j.e)]])); };
const auth = (rp: string, flags: number, count: number, extra = Buffer.alloc(0)) => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([createHash('sha256').update(rp).digest(), Buffer.from([flags]), c, extra]); };
const client = (type: string, challenge: string, origin = RP.origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
function register(pub: KeyObject, o: { rp?: string; origin?: string; flags?: number } = {}) {
  const id = randomBytes(20), challenge = b64u(randomBytes(32)), len = Buffer.from([0, id.length]);
  const authData = auth(o.rp ?? RP.id, o.flags ?? 0x45, 0, Buffer.concat([Buffer.alloc(16), len, id, cose(pub)]));
  return { challenge, r: { id: b64u(id), clientDataJSON: b64u(client('webauthn.create', challenge, o.origin)), attestationObject: b64u(enc(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]))) } };
}
function answer(key: KeyObject, o: { count?: number; flags?: number; origin?: string; type?: string } = {}) {
  const challenge = b64u(randomBytes(32)), cd = client(o.type ?? 'webauthn.get', challenge, o.origin), ad = auth(RP.id, o.flags ?? 0x05, o.count ?? 7);
  return { challenge, r: { id: 'x', clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sign('sha256', Buffer.concat([ad, createHash('sha256').update(cd).digest()]), key)) } };
}
const pairs = { ES256: generateKeyPairSync('ec', { namedCurve: 'P-256' }), RS256: generateKeyPairSync('rsa', { modulusLength: 2048 }) };

for (const [name, k] of Object.entries(pairs)) {
  test(`${name}: a new passkey is read and then signs in`, () => {
    const reg = register(k.publicKey), got = readRegistration(reg.r, RP);
    assert.equal(got.id, reg.r.id);
    assert.equal(got.challengeHash, sha256hex(reg.challenge));
    const a = answer(k.privateKey);
    assert.deepEqual(checkAssertion(a.r, got, RP), { challengeHash: sha256hex(a.challenge), count: 7 });
  });
  test(`${name}: a signature by another key, or over other data, is refused`, () => {
    const got = readRegistration(register(k.publicKey).r, RP);
    const other = name === 'ES256' ? generateKeyPairSync('ec', { namedCurve: 'P-256' }) : generateKeyPairSync('rsa', { modulusLength: 2048 });
    assert.equal(checkAssertion(answer(other.privateKey).r, got, RP), null);
    const a = answer(k.privateKey), b = answer(k.privateKey);
    assert.equal(checkAssertion({ ...a.r, clientDataJSON: b.r.clientDataJSON }, got, RP), null);
  });
}
test('another website, another kind of request and a locked device are refused', () => {
  const k = pairs.ES256, got = readRegistration(register(k.publicKey).r, RP);
  assert.equal(checkAssertion(answer(k.privateKey, { origin: 'https://evil.example' }).r, got, RP), null);
  assert.equal(checkAssertion(answer(k.privateKey, { type: 'webauthn.create' }).r, got, RP), null);
  assert.equal(checkAssertion(answer(k.privateKey, { flags: 0x01 }).r, got, RP), null);
  assert.throws(() => readRegistration(register(k.publicKey, { rp: 'evil.example' }).r, RP), /another website/);
  assert.throws(() => readRegistration(register(k.publicKey, { origin: 'https://evil.example' }).r, RP), /another website/);
  assert.throws(() => readRegistration(register(k.publicKey, { flags: 0x41 }).r, RP), /Unlock/);
});
test('a weak RSA key and broken bytes are refused', () => {
  assert.throws(() => readRegistration(register(generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey).r, RP), /not supported/);
  for (const b of [[0x5f], [0x59, 0xff], [0xa1, 0x01], [0x1b, 0, 0, 0, 0, 0, 0, 0, 1], Array(20).fill(0x81)]) assert.throws(() => cbor(Uint8Array.from(b)));
});
