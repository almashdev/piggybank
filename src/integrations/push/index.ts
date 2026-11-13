// Web push adapter: interface, the real sender (VAPID, no payload) and a fake. ported in shape from carmacars
// l/push (subscriptions per device, a sender per push service). Here a push carries no payload at all: it only wakes
// the browser's service worker, which then asks this site what to show. So no customer text passes through a push
// service and no payload encryption is needed. Without the three VAPID values on the server nothing is sent.
import { createPrivateKey, createSign, createPublicKey, generateKeyPairSync, type KeyObject } from 'node:crypto';

export interface PushResult { ok: boolean; gone?: boolean; error?: string }
export interface Push { send(endpoint: string): Promise<PushResult> }

/** Only the push services browsers really use. The server never posts to any other address a browser hands it. */
const SERVICES = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)\//;
export const allowedEndpoint = (url: string): boolean => url.length <= 1000 && SERVICES.test(url) && !/[\s@]/.test(url);

const b64u = (b: Buffer | string) => Buffer.from(b).toString('base64url');
export interface Vapid { publicKey: string; privateKey: string; subject: string }
/** A fresh key pair in the form browsers and this adapter use (scripts/vapid.mjs prints one for the server's env file). */
export function newVapidKeys(): { publicKey: string; privateKey: string } {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' }) as { d: string; x: string; y: string };
  return { privateKey: jwk.d, publicKey: b64u(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')])) };
}
function keyOf(v: Vapid): KeyObject {
  const pub = Buffer.from(v.publicKey, 'base64url');
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC_KEY is not a P-256 public key');
  return createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: v.privateKey, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
}
/** The signed token a push service asks for: who is sending (the subject), to which service, valid 12 hours. */
export function vapidHeader(v: Vapid, endpoint: string, now = Date.now()): string {
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: v.subject }));
  const sig = createSign('SHA256').update(`${head}.${body}`).sign({ key: keyOf(v), dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.publicKey}`;
}
export const vapidPublicKeyObject = (publicKey: string): KeyObject => {
  const pub = Buffer.from(publicKey, 'base64url');
  return createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) } });
};

export function realPush(v: Vapid, fetcher: typeof fetch = fetch): Push {
  return {
    async send(endpoint) {
      if (!allowedEndpoint(endpoint)) return { ok: false, gone: true, error: 'not a known push service' };
      try {
        const r = await fetcher(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { ttl: '86400', urgency: 'normal', 'content-length': '0', authorization: vapidHeader(v, endpoint) } });
        if (r.status >= 200 && r.status < 300) return { ok: true };
        return { ok: false, gone: r.status === 404 || r.status === 410, error: `the push service answered ${r.status}` };
      } catch (e) { return { ok: false, error: (e as Error).message }; }
    }
  };
}
export class FakePush implements Push {
  sent: string[] = [];
  async send(endpoint: string): Promise<PushResult> {
    if (!allowedEndpoint(endpoint)) return { ok: false, gone: true };
    if (endpoint.includes('/gone/')) return { ok: false, gone: true };
    this.sent.push(endpoint);
    return { ok: true };
  }
}
const g = globalThis as { __pbFakePush?: FakePush };
export const vapidPublicKey = (): string => (process.env.PB_FAKE_INTEGRATIONS === '1' ? process.env.VAPID_PUBLIC_KEY || 'test-public-key' : process.env.VAPID_PUBLIC_KEY ?? '');
/** The sender, or null when push is not configured (then nothing is sent and notices wait). */
export function push(): Push | null {
  if (process.env.PB_FAKE_INTEGRATIONS === '1') return (g.__pbFakePush ??= new FakePush());
  const v = { publicKey: process.env.VAPID_PUBLIC_KEY ?? '', privateKey: process.env.VAPID_PRIVATE_KEY ?? '', subject: process.env.VAPID_SUBJECT ?? '' };
  if (!v.publicKey || !v.privateKey || !/^(mailto:|https:\/\/)/.test(v.subject)) return null;
  return realPush(v);
}
