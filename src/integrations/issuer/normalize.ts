// Webhook signing and the one reader of issuer events. Whatever an issuer sends, only the fields of the normalised
// event (adapter.ts) come out, with types checked and strings cut to size, so nothing else (and never a card number)
// reaches the database.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DECLINE_CODES, EVENT_TYPES, type DeclineCode, type IssuerEvent, type Merchant } from './adapter.ts';

export const SIG_HEADER = 'x-pb-issuer-signature';
export const TOLERANCE_S = 300;

export function sign(secret: string, body: string, at = Math.floor(Date.now() / 1000)): string {
  return `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
}
/** Constant-time check of `t=<unix>,v1=<hex>` over the raw body, within 5 minutes. No secret, no pass. */
export function verify(secret: string | undefined, header: string | undefined, raw: Buffer | string, now = Math.floor(Date.now() / 1000)): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const m = /^t=(\d{9,11}),v1=([0-9a-f]{64})$/.exec(header.trim());
  if (!m) return false;
  const at = Number(m[1]);
  if (Math.abs(now - at) > TOLERANCE_S) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${at}.${typeof raw === 'string' ? raw : raw.toString('utf8')}`).digest('hex'));
  const got = Buffer.from(m[2]!);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** A 13 to 19 digit run (spaces or dashes allowed) that passes the Luhn check: a card number. */
export function containsPan(text: string): boolean {
  for (const m of text.matchAll(/\d(?:[ -]?\d){12,18}/g)) {
    const d = m[0].replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
    if (sum % 10 === 0) return true;
  }
  return false;
}

const str = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined);
const id = (v: unknown): string => { const s = str(v, 80); if (!s || !/^[A-Za-z0-9_.:-]{3,80}$/.test(s)) throw new Error('bad id'); return s; };
const cents = (v: unknown): number => { if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1e12) throw new Error('bad amount'); return v; };
// only a balance correction may go down
const signedCents = (v: unknown): number => { if (typeof v !== 'number' || !Number.isInteger(v) || Math.abs(v) > 1e12) throw new Error('bad amount'); return v; };
const mcc = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9999 ? v : 0);
const merchant = (v: unknown): Merchant => {
  const m = (v ?? {}) as Record<string, unknown>;
  const name = (str(m.name, 80) ?? 'Merchant').replace(/\d(?:[ -]?\d){12,18}/g, 'hidden');
  return { name, ...(str(m.id, 60) ? { id: str(m.id, 60) } : {}), ...(typeof m.country === 'string' && /^[A-Z]{2}$/.test(m.country) ? { country: m.country } : {}) };
};
const iso = (v: unknown): string => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date().toISOString());

/** Read one event in the normalised shape; throws on anything that is not one. */
export function normalizeEvent(raw: unknown): IssuerEvent {
  const r = raw as Record<string, unknown>;
  const type = r?.type as IssuerEvent['type'];
  if (!EVENT_TYPES.includes(type)) throw new Error('unknown event type');
  const base = { eventId: id(r.eventId), at: iso(r.at) };
  switch (type) {
    case 'authorization.approved':
      return { ...base, type, authId: id(r.authId), cardId: id(r.cardId), amount: cents(r.amount), merchant: merchant(r.merchant), mcc: mcc(r.mcc), ...(r.channel ? { channel: r.channel as 'online' } : {}) };
    case 'authorization.declined': {
      const dc = (DECLINE_CODES.includes(r.declineCode as DeclineCode) ? r.declineCode : 'other') as DeclineCode;
      return { ...base, type, authId: id(r.authId), cardId: id(r.cardId), amount: cents(r.amount), merchant: merchant(r.merchant), mcc: mcc(r.mcc), issuerCode: str(r.issuerCode, 20) ?? '', declineCode: dc };
    }
    case 'authorization.reversed': return { ...base, type, authId: id(r.authId), amount: cents(r.amount) };
    case 'transaction.cleared': return { ...base, type, txId: id(r.txId), ...(r.authId ? { authId: id(r.authId) } : {}), cardId: id(r.cardId), amount: cents(r.amount), ...(r.merchant ? { merchant: merchant(r.merchant) } : {}), ...(r.mcc !== undefined ? { mcc: mcc(r.mcc) } : {}), ...(typeof r.final === 'boolean' ? { final: r.final } : {}) };
    case 'transaction.refund': return { ...base, type, txId: id(r.txId), ...(r.originalTxId ? { originalTxId: id(r.originalTxId) } : {}), cardId: id(r.cardId), amount: cents(r.amount), ...(r.merchant ? { merchant: merchant(r.merchant) } : {}) };
    case 'chargeback.opened': case 'chargeback.won': case 'chargeback.lost': case 'chargeback.representment':
      return { ...base, type, disputeId: id(r.disputeId), txId: id(r.txId), amount: cents(r.amount) };
    case 'card.status_changed': {
      const st = r.status === 'frozen' || r.status === 'terminated' ? r.status : 'active';
      return { ...base, type, cardId: id(r.cardId), status: st, by: r.by === 'program' ? 'program' : 'issuer', ...(str(r.reason, 80) ? { reason: str(r.reason, 80) } : {}) };
    }
    case 'card.shipped': case 'card.delivered': case 'card.activated': return { ...base, type, cardId: id(r.cardId), ...(str(r.tracking, 60) ? { tracking: str(r.tracking, 60) } : {}) };
    case '3ds.challenge': return { ...base, type, challengeId: id(r.challengeId), cardId: id(r.cardId), amount: cents(r.amount), merchant: merchant(r.merchant), expiresAt: iso(r.expiresAt) };
    case 'balance.adjusted': return { ...base, type, cardholderId: id(r.cardholderId), amount: signedCents(r.amount), reason: str(r.reason, 120) ?? '' };
    case 'deposit.seen': {
      const asset = str(r.asset, 30) ?? '', amount = typeof r.amount === 'string' || typeof r.amount === 'number' ? String(r.amount) : '';
      if (!/^[a-z0-9]{2,10}-[a-z0-9]{2,12}$/.test(asset) || !/^\d{1,20}(\.\d{1,18})?$/.test(amount) || Number(amount) <= 0) throw new Error('bad deposit');
      // no answer stays no answer; a word we do not know is looked at by a person, never passed over
      const sc = r.screening === undefined || r.screening === null || r.screening === '' ? undefined : r.screening === 'clear' || r.screening === 'blocked' ? r.screening : 'review';
      return { ...base, type, depositId: id(r.depositId), cardholderId: id(r.cardholderId), asset, address: str(r.address, 140) ?? '', txHash: str(r.txHash, 140) ?? '', ...(typeof r.outputIndex === 'number' && Number.isInteger(r.outputIndex) && r.outputIndex >= 0 && r.outputIndex < 1e6 ? { outputIndex: r.outputIndex } : {}), amount,
        confirmations: typeof r.confirmations === 'number' && Number.isInteger(r.confirmations) && r.confirmations >= 0 ? r.confirmations : 0,
        ...(str(r.from, 140) ? { from: str(r.from, 140) } : {}), ...(sc ? { screening: sc } : {}) };
    }
    case 'fee.charged': return { ...base, type, cardholderId: id(r.cardholderId), amount: cents(r.amount), kind: str(r.kind, 30) ?? 'fee' };
  }
}
