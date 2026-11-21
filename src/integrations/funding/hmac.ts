import { createHmac, timingSafeEqual } from 'node:crypto';
/** Constant-time compare of a hex HMAC of `data` with what the sender put in a header. */
export function hmacOk(alg: 'sha256' | 'sha512', secret: string | undefined, data: string | Buffer, got: string | undefined): boolean {
  if (!secret || !got) return false;
  const want = createHmac(alg, secret).update(data).digest('hex');
  const g = got.replace(/^sha(256|512)=/, '').toLowerCase();
  return g.length === want.length && timingSafeEqual(Buffer.from(g), Buffer.from(want));
}
/** NOWPayments signs the body with its keys sorted, at every level. */
export function sortedJson(v: unknown): string {
  const sort = (x: unknown): unknown => (Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sort((x as Record<string, unknown>)[k])])) : x);
  return JSON.stringify(sort(v));
}
