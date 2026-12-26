import { open, seal } from '../../lib/crypto/enc.ts';
import type { Address } from '../../integrations/issuer/adapter.ts';

// A shipping address sealed by the server before it reaches the database (AES-256-GCM, bound to the person), in the
// v1.<iv>.<tag>.<ciphertext> form the card_shipment column accepts. Only the server opens it: for the issuer when the
// card is made, and for an Admin fulfilling the order (logged).
const b = (x: Buffer) => x.toString('base64url');
export function sealAddress(key: Buffer, holderId: string, a: Address): string {
  const s = seal(key, JSON.stringify(a), `ship:${holderId}`);
  return `v1.${b(s.subarray(1, 13))}.${b(s.subarray(13, 29))}.${b(s.subarray(29))}`;
}
export function openAddress(key: Buffer, holderId: string, sealed: string): Address {
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(sealed);
  if (!m) throw new Error('not a sealed address');
  const raw = Buffer.concat([Buffer.from([1]), Buffer.from(m[1]!, 'base64url'), Buffer.from(m[2]!, 'base64url'), Buffer.from(m[3]!, 'base64url')]);
  return JSON.parse(open(key, raw, `ship:${holderId}`).toString('utf8')) as Address;
}
// Written the way the country writes it, so a card is never made and paid for with an address nothing can reach (REQ-084).
const POSTAL: Record<string, [RegExp, string]> = { CA: [/^[A-Z]\d[A-Z] ?\d[A-Z]\d$/, 'A1A 1A1'], US: [/^\d{5}(-?\d{4})?$/, '12345'], GB: [/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/, 'AB1 2CD'], AU: [/^\d{4}$/, '1234'], NZ: [/^\d{4}$/, '1234'], DE: [/^\d{5}$/, '12345'], FR: [/^\d{5}$/, '12345'], ES: [/^\d{5}$/, '12345'], IT: [/^\d{5}$/, '12345'], MX: [/^\d{5}$/, '12345'], SG: [/^\d{6}$/, '123456'] };
/** The form's fields as an address, liberal in what it takes (Postel), strict in what it keeps. */
export function addressFrom(f: Record<string, string>): Address | { error: string } {
  const t = (k: string, max: number) => (f[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const a: Address = { name: t('name', 80), line1: t('line1', 120), city: t('city', 80), region: t('region', 80), postal: t('postal', 20).toUpperCase(), country: t('country', 2).toUpperCase() };
  const line2 = t('line2', 120); if (line2) a.line2 = line2;
  const missing = [['name', 'the name on the parcel'], ['line1', 'the street address'], ['city', 'the city'], ['postal', 'the postal code']].filter(([k]) => !a[k as keyof Address]).map(([, l]) => l);
  if (missing.length) return { error: `Add ${missing.join(', ')}.` };
  if (!/^[A-Z]{2}$/.test(a.country)) return { error: 'Choose the country.' };
  const p = POSTAL[a.country];
  if (p && !p[0].test(a.postal)) return { error: `Check the postal code: it looks like ${p[1]} there.` };
  return a;
}
