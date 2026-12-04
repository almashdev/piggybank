// The card issuer: the Blowfish client in live mode, the fake Blowfish in test mode, none when switched off. Card data
// stays at the issuer. `sanitizeCard` is the gate for anything card-shaped an issuer returns outside the adapter
// interface (for example a raw support payload): only whitelisted fields leave, the number cut to its last four.
import { randomBytes } from 'node:crypto';
import type { AuthDecisionHandler, IssuerAdapter } from './adapter.ts';
import { blowfishIssuer } from './blowfish.ts';
import { FakeBlowfish } from './fake.ts';

export * from './adapter.ts';
export { containsPan, SIG_HEADER } from './normalize.ts';
export { FakeBlowfish } from './fake.ts';

export interface MaskedCard { ref: string; last4: string; status: 'active' | 'frozen'; balance: string; currency: string }
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
/** Only whitelisted fields, the number as its last four digits, nothing that looks like a full number anywhere. */
export function sanitizeCard(raw: unknown): MaskedCard | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return null;
  const digits = text(r.last4 ?? r.number ?? r.pan, 40).replace(/\D/g, '');
  const scrub = (s: string) => s.replace(/\d[\d -]{11,}\d/g, 'hidden');
  return { ref: scrub(text(r.ref ?? r.id, 80)), last4: digits.slice(-4), status: r.status === 'frozen' ? 'frozen' : 'active', balance: scrub(text(r.balance, 20)), currency: text(r.currency, 6).toUpperCase() };
}

type Deliver = (headers: Record<string, string>, body: string) => Promise<void>;
const g = globalThis as { __pbFakeIssuer?: FakeBlowfish; __pbFakeSecret?: string };
/** The secret the fake signs with: ISSUER_WEBHOOK_SECRET when set (the CLI simulator needs it), otherwise a random one
 *  per process, so nobody outside this server can sign a fake event. */
export const fakeSecret = () => (process.env.ISSUER_WEBHOOK_SECRET && process.env.ISSUER_WEBHOOK_SECRET.length >= 32 ? process.env.ISSUER_WEBHOOK_SECRET : (g.__pbFakeSecret ??= randomBytes(32).toString('hex')));
export function fakeIssuer(wire: { decide: AuthDecisionHandler; deliver: Deliver }): FakeBlowfish {
  return (g.__pbFakeIssuer ??= new FakeBlowfish({ model: process.env.FAKE_ISSUER_MODEL === 'prefunded' ? 'prefunded' : 'jit', secret: fakeSecret(), ...wire }));
}
/** mode is the issuer_mode setting: off, fake or live (live is Blowfish). */
export function issuerAdapter(mode: string, wire: { decide: AuthDecisionHandler; deliver: Deliver }): IssuerAdapter | null {
  if (mode === 'fake') return fakeIssuer(wire);
  if (mode === 'live') return blowfishIssuer({ baseUrl: process.env.BLOWFISH_API_URL, apiKey: process.env.BLOWFISH_API_KEY, webhookSecret: process.env.BLOWFISH_WEBHOOK_SECRET });
  return null;
}
