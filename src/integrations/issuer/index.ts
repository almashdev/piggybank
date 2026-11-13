// The card issuer adapter: interface, the built-in test issuer (fake) and the live client. The card lives at the
// issuer; this server only ever passes on a masked view. `sanitizeCard` is the one gate: whatever an issuer returns,
// only the fields below leave this module, and the number is cut to its last four digits.
import { createHash } from 'node:crypto';

export interface CardTx { at: string; merchant: string; amount: string; currency: string; status: 'settled' | 'pending' | 'declined' }
export interface TopUpRoute { coin: string; network: string; address: string }
export interface Card { ref: string; last4: string; status: 'active' | 'frozen'; balance: string; currency: string; transactions: CardTx[] }
export interface Issuer {
  /** `ref` is the issuer's own reference once known: it keeps the card when the person changes their email. */
  cardFor(email: string, ref?: string | null): Promise<Card | null>;
  topUpRoutes(ref: string): Promise<TopUpRoute[]>;
  setFrozen(ref: string, frozen: boolean): Promise<boolean>;
}
export class IssuerDown extends Error {}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : '');
/** Only whitelisted fields, the number as its last four digits, nothing that looks like a full number anywhere. */
export function sanitizeCard(raw: unknown): Card | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return null;
  const digits = text(r.last4 ?? r.number ?? r.pan, 40).replace(/\D/g, '');
  const scrub = (s: string) => s.replace(/\d[\d -]{11,}\d/g, 'hidden');
  const txs = Array.isArray(r.transactions) ? r.transactions.slice(0, 50) : [];
  return {
    ref: scrub(text(r.ref ?? r.id, 80)), last4: digits.slice(-4), status: r.status === 'frozen' ? 'frozen' : 'active',
    balance: scrub(text(r.balance, 20)), currency: text(r.currency, 6).toUpperCase(),
    transactions: txs.map((t) => { const x = t as Record<string, unknown>; return { at: text(x.at, 30), merchant: scrub(text(x.merchant, 60)), amount: scrub(text(x.amount, 20)), currency: text(x.currency, 6).toUpperCase(),
      status: x.status === 'pending' || x.status === 'declined' ? x.status : 'settled' } as CardTx; })
  };
}

const g = globalThis as { __pbFrozen?: Set<string> };
/** The test issuer: a made-up card per email (then per reference), stable between calls. Used while issuer_mode is "fake". */
export function fakeIssuer(down: boolean): Issuer {
  const frozen = (g.__pbFrozen ??= new Set<string>());
  const fail = () => { if (down) throw new IssuerDown('the test issuer is switched to down'); };
  const h = (s: string) => createHash('sha256').update(`fake-issuer:${s}`).digest('hex');
  return {
    async cardFor(email, known) {
      fail();
      const ref = known && /^test_[0-9a-f]{12}$/.test(known) ? known : `test_${h(email.toLowerCase()).slice(0, 12)}`, x = h(`card:${ref}`);
      // the fake returns a full-length test number on purpose, so the sanitizer is exercised on every read
      return sanitizeCard({ ref, number: `9999 0000 0000 ${(parseInt(x.slice(12, 16), 16) % 10000).toString().padStart(4, '0')}`, cvv: '000', status: frozen.has(ref) ? 'frozen' : 'active',
        balance: `${parseInt(x.slice(16, 19), 16) % 500}.00`, currency: 'usd',
        transactions: [{ at: '2026-11-10T09:30:00Z', merchant: 'Test merchant one', amount: '-12.50', currency: 'usd', status: 'settled' }, { at: '2026-11-09T18:05:00Z', merchant: 'Test top-up', amount: '+50.00', currency: 'usd', status: 'settled' }] });
    },
    async topUpRoutes(ref) { fail(); return [{ coin: 'USDT', network: 'TRC20', address: `TEST-ADDRESS-${h(ref).slice(0, 8).toUpperCase()}-DO-NOT-SEND` }]; },
    async setFrozen(ref, f) { fail(); if (f) frozen.add(ref); else frozen.delete(ref); return true; }
  };
}
/** The live issuer client. Not written yet: the issuer has not shared its API (open question 1). It fails closed. */
export function liveIssuer(): Issuer {
  const no = async (): Promise<never> => { throw new IssuerDown('the live issuer connection is not configured yet'); };
  return { cardFor: no, topUpRoutes: no, setFrozen: no };
}
export const issuerFor = (mode: string, fakeDown: boolean): Issuer | null => (mode === 'fake' ? fakeIssuer(fakeDown) : mode === 'live' ? liveIssuer() : null);
