// The fake Blowfish issuer: a complete issuer in memory, with deterministic test cards in the Visa test range (never a
// real number) and webhooks signed in the same format the live issuer uses. It also carries the simulator: every event
// the platform must handle, on demand (CARD_SPEC 5.2). The test card number exists only inside the fake's own secure
// view (as at a real issuer); no method of the adapter returns it.
import { createHash, randomBytes } from 'node:crypto';
import { DECLINE_CODES, IssuerDown, IssuerRefused, type AuthDecisionHandler, type CardKind, type Channel, type Controls, type DeclineCode, type IssuedCard, type IssuerAdapter,
  type IssuerCapabilities, type IssuerEvent, type IssuerTransaction, type Limits, type Merchant, type FundingModel } from './adapter.ts';
import { normalizeEvent, sign, SIG_HEADER, verify } from './normalize.ts';

type Deliver = (headers: Record<string, string>, body: string) => Promise<void>;
interface FCard { design?: string; id: string; holder: string; kind: CardKind; status: IssuedCard['status']; last4: string; expMonth: number; expYear: number; limits?: Limits; controls?: Controls }
interface FHolder { id: string; external: string; available: number; pending: number }
interface FTx { txId?: string; authId: string; cardId: string; amount: number; merchant: Merchant; mcc: number; status: IssuerTransaction['status']; at: string }
interface State { holders: Map<string, FHolder>; cards: Map<string, FCard>; txs: Map<string, FTx>; transfers: Map<string, number>; displays: Map<string, { cardId: string; exp: number }>; sent: Map<string, string>; down: boolean; seq: number }

/** Random bytes as letters: a made-up id with only digits in it can look like a card number to our own check. */
const letters = (n: number) => [...randomBytes(n)].map((b) => 'abcdefghijklmnop'[b >> 4]! + 'abcdefghijklmnop'[b & 15]!).join('');
const h = (s: string) => createHash('sha256').update(`fake-blowfish:${s}`).digest('hex');
const hid = (s: string) => h(s).replace(/\d/g, (d) => 'ghijklmnop'[Number(d)]!);   // the same for an id made from another one
/** A Luhn-valid 16-digit number in the 4000 00 test range, derived from the card id. Shown only in the fake secure view. */
export function testPan(cardId: string): string {
  const body = `400000${(BigInt(`0x${h(`pan:${cardId}`).slice(0, 12)}`) % 1000000000n).toString().padStart(9, '0')}`;
  let sum = 0;
  for (let i = 0; i < body.length; i++) { let n = Number(body[body.length - 1 - i]); if (i % 2 === 0) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return body + ((10 - (sum % 10)) % 10);
}

export interface FakeOptions { model?: FundingModel; secret: string; decide?: AuthDecisionHandler; deliver?: Deliver; displayBase?: string }
export class FakeBlowfish implements IssuerAdapter {
  readonly name = 'blowfish-fake';
  readonly s: State = { holders: new Map(), cards: new Map(), txs: new Map(), transfers: new Map(), displays: new Map(), sent: new Map(), down: false, seq: 0 };
  readonly o: FakeOptions;
  constructor(o: FakeOptions) { this.o = o; }
  private ok() { if (this.s.down) throw new IssuerDown('the fake issuer is switched to down'); }
  private nid(p: string) { this.s.seq += 1; return `${p}_${letters(6)}${this.s.seq.toString(36)}`; }
  private card(id: string): FCard {
    let c = this.s.cards.get(id);
    // the fake forgets on restart; a card the platform knows is taken as active so the simulator keeps working
    if (!c) { c = { id, holder: 'unknown', kind: 'virtual', status: 'active', last4: testPan(id).slice(-4), expMonth: 12, expYear: 2030 }; this.s.cards.set(id, c); }
    return c;
  }
  private view(c: FCard): IssuedCard { return { cardId: c.id, last4: c.last4, expMonth: c.expMonth, expYear: c.expYear, status: c.status, kind: c.kind }; }

  async capabilities(): Promise<IssuerCapabilities> {
    return { fundingModel: this.o.model ?? 'jit', virtualCards: true, physicalCards: true, disposableCards: true, pushProvisioning: { applePay: false, googlePay: false },
      mccControls: true, merchantControls: true, channelControls: true, outOfBand3ds: true, secureDisplay: 'iframe', disputesApi: true, atm: true, cryptoFunding: true, screensDeposits: true };
  }
  async createCardholder(i: { externalUserId: string; tier: string }) {
    this.ok();
    const id = `ch_${hid(`holder:${i.externalUserId}`).slice(0, 12)}`;
    if (!this.s.holders.has(id)) this.s.holders.set(id, { id, external: i.externalUserId, available: 0, pending: 0 });
    return { cardholderId: id };
  }
  async issueCard(i: { cardholderId: string; type: CardKind; design: string; limits: Limits; idempotencyKey: string }) {
    this.ok();
    const id = `card_${hid(`card:${i.idempotencyKey}`).slice(0, 14)}`;
    if (!this.s.cards.has(id)) this.s.cards.set(id, { id, holder: i.cardholderId, kind: i.type, status: i.type === 'physical' ? 'pending_ship' : 'active', last4: testPan(id).slice(-4), expMonth: 12, expYear: 2030, limits: i.limits });
    return this.view(this.s.cards.get(id)!);
  }
  async getCard(id: string) { this.ok(); return this.view(this.card(id)); }
  async freezeCard(id: string) { this.ok(); const c = this.card(id); if (c.status === 'terminated') throw new IssuerRefused('card is terminated'); c.status = 'frozen'; }
  async unfreezeCard(id: string) { this.ok(); const c = this.card(id); if (c.status === 'terminated') throw new IssuerRefused('card is terminated'); c.status = 'active'; }
  async activateCard(id: string) { this.ok(); const c = this.card(id); if (c.status === 'terminated') throw new IssuerRefused('card is terminated'); c.status = 'active'; }
  async terminateCard(id: string) { this.ok(); this.card(id).status = 'terminated'; }
  async replaceCard(id: string, reason: 'lost' | 'stolen' | 'damaged') {
    this.ok();
    const old = this.card(id);
    if (reason !== 'damaged') old.status = 'terminated';
    return this.issueCard({ cardholderId: old.holder, type: old.kind === 'physical' ? 'physical' : 'virtual', design: 'replacement', limits: old.limits ?? { perTx: 1, daily: 1, monthly: 1 }, idempotencyKey: `replace:${id}` });
  }
  async setLimits(id: string, l: Limits) { this.ok(); this.card(id).limits = l; }
  async setDesign(id: string, design: string) { this.ok(); this.card(id).design = design; }
  async setControls(id: string, c: Controls) { this.ok(); this.card(id).controls = c; }
  async createSecureDisplaySession(id: string, v: { userId: string; ttlSeconds: number }) {
    this.ok();
    const c = this.card(id);
    if (c.status === 'terminated') throw new IssuerRefused('card is terminated');
    // letters only: a token with a long run of digits can read as a card number to the card-number guard
    const token = letters(18), exp = Date.now() + Math.min(Math.max(v.ttlSeconds, 10), 300) * 1000;
    this.s.displays.set(token, { cardId: id, exp });
    return { url: `${this.o.displayBase ?? ''}/fake-issuer/display/${token}`, expiresAt: new Date(exp).toISOString() };
  }
  /** The fake's own hosted view (the page under /fake-issuer). One use, then gone. */
  takeDisplay(token: string): { pan: string; exp: string; cvv: string } | null {
    const d = this.s.displays.get(token);
    this.s.displays.delete(token);
    if (!d || d.exp < Date.now()) return null;
    const c = this.card(d.cardId);
    return { pan: testPan(c.id), exp: `${String(c.expMonth).padStart(2, '0')}/${String(c.expYear).slice(2)}`, cvv: h(`cvv:${c.id}`).replace(/\D/g, '').slice(0, 3).padEnd(3, '0') };
  }
  async creditCardholder(i: { cardholderId: string; amount: number; idempotencyKey: string }) {
    this.ok();
    if (!this.s.transfers.has(i.idempotencyKey)) { this.s.transfers.set(i.idempotencyKey, i.amount); this.holder(i.cardholderId).available += i.amount; }
    return { transferId: `tr_${h(i.idempotencyKey).slice(0, 12)}` };
  }
  async debitCardholder(i: { cardholderId: string; amount: number; idempotencyKey: string }) {
    this.ok();
    const ho = this.holder(i.cardholderId);
    if (!this.s.transfers.has(i.idempotencyKey)) { if (ho.available < i.amount) throw new IssuerRefused('insufficient funds'); this.s.transfers.set(i.idempotencyKey, -i.amount); ho.available -= i.amount; }
    return { transferId: `tr_${h(i.idempotencyKey).slice(0, 12)}` };
  }
  private holder(id: string) { let x = this.s.holders.get(id); if (!x) { x = { id, external: id, available: 0, pending: 0 }; this.s.holders.set(id, x); } return x; }
  async getBalance(id: string) { this.ok(); const x = this.holder(id); return { available: x.available, pending: x.pending }; }
  async getProgramBalance() { this.ok(); let a = 0; for (const x of this.s.holders.values()) a += x.available + x.pending; return { available: a }; }
  async listTransactions(i: { cardholderId?: string; since: string }) {
    this.ok();
    const since = Date.parse(i.since);
    const items = [...this.s.txs.values()].filter((t) => Date.parse(t.at) >= since && (!i.cardholderId || this.card(t.cardId).holder === i.cardholderId))
      .map((t) => ({ txId: t.txId ?? t.authId, authId: t.authId, cardId: t.cardId, amount: t.amount, merchant: t.merchant, mcc: t.mcc, status: t.status, at: t.at }));
    return { items };
  }
  async createDispute(i: { transactionId: string; idempotencyKey: string }) { this.ok(); return { disputeId: `dsp_${h(i.idempotencyKey).slice(0, 12)}` }; }
  async getDispute(id: string) { this.ok(); return { disputeId: id, txId: 'unknown', status: 'open' as const, amount: 0 }; }
  async respond3ds() { this.ok(); }
  // crypto funding at the issuer: a stable test address per person and coin, fixed test rates
  async depositAddress(i: { cardholderId: string; asset: string }) {
    this.ok();
    const x = hid(`dep:${i.cardholderId}:${i.asset}`).toUpperCase();
    return { address: `TEST${x.slice(0, 30)}`, ref: `bfdep_${x.slice(30, 42).toLowerCase()}` };
  }
  async depositRate(symbol: string) {
    this.ok();
    const r = ({ USDT: 1, USDC: 1, BTC: 68000, ETH: 3000, SOL: 150, TRX: 0.2, BNB: 600, LTC: 80, DOGE: 0.15, TON: 5, XRP: 0.6 } as Record<string, number>)[symbol];
    if (!r) throw new IssuerRefused(`no test rate for ${symbol}`);
    return { usd: r, source: 'test issuer rates' };
  }
  verifyWebhook(headers: Record<string, string>, raw: Buffer) { return verify(this.o.secret, headers[SIG_HEADER], raw); }
  parseWebhook(raw: Buffer): IssuerEvent { return normalizeEvent(JSON.parse(raw.toString('utf8'))); }

  // ------------------------------------------------------------------ the simulator
  /** Sign and deliver one event. Returns its id (kept for a replay). */
  async emit(e: Record<string, unknown> & { type: IssuerEvent['type'] }, eventId = this.nid('evt')): Promise<string> {
    const body = JSON.stringify({ eventId, at: new Date().toISOString(), ...e });
    normalizeEvent(JSON.parse(body));   // the fake never sends what the reader would refuse
    this.s.sent.set(eventId, body);
    await this.o.deliver?.({ [SIG_HEADER]: sign(this.o.secret, body), 'content-type': 'application/json' }, body);
    return eventId;
  }
  /** Send an event delivered before (the same id and body, a fresh signature). */
  async replay(eventId: string): Promise<boolean> {
    const body = this.s.sent.get(eventId);
    if (!body) return false;
    await this.o.deliver?.({ [SIG_HEADER]: sign(this.o.secret, body), 'content-type': 'application/json' }, body);
    return true;
  }
  /** A card payment. JIT: our decision handler answers; prefunded: the fake decides on its own balance. */
  async authorize(i: { cardId: string; amount: number; mcc?: number; merchant?: Merchant; channel?: Channel; country?: string }): Promise<{ authId: string; approve: boolean; declineCode?: DeclineCode }> {
    const c = this.card(i.cardId), authId = this.nid('auth'), m = i.merchant ?? { name: 'TEST MERCHANT', id: 'm_test' }, mcc = i.mcc ?? 5411;
    let approve: boolean, code: DeclineCode | undefined;
    if ((this.o.model ?? 'jit') === 'jit') {
      if (!this.o.decide) throw new Error('a JIT fake needs a decision handler');
      const d = await this.o.decide.decide({ authId, cardId: c.id, amount: i.amount, currency: 'USD', merchant: m, mcc, channel: i.channel ?? 'online', country: i.country ?? 'US' });
      approve = d.approve; code = d.declineCode;
    } else {
      const ho = this.holder(c.holder);
      approve = c.status === 'active' && ho.available >= i.amount; code = approve ? undefined : c.status !== 'active' ? 'card_frozen' : 'insufficient_funds';
      if (approve) { ho.available -= i.amount; ho.pending += i.amount; }
    }
    this.s.txs.set(authId, { authId, cardId: c.id, amount: i.amount, merchant: m, mcc, status: approve ? 'pending' : 'declined', at: new Date().toISOString() });
    await this.emit(approve ? { type: 'authorization.approved', authId, cardId: c.id, amount: i.amount, merchant: m, mcc, channel: i.channel ?? 'online' }
      : { type: 'authorization.declined', authId, cardId: c.id, amount: i.amount, merchant: m, mcc, issuerCode: '51', declineCode: code ?? 'other', channel: i.channel ?? 'online' });
    return { authId, approve, ...(code ? { declineCode: code } : {}) };
  }
  /** One declined payment per decline code, as the issuer reports them (codes like a wrong CVV only the issuer knows). */
  async declineEach(cardId: string, codes: readonly DeclineCode[] = DECLINE_CODES): Promise<string[]> {
    const out: string[] = [];
    for (const code of codes) out.push(await this.emit({ type: 'authorization.declined', authId: this.nid('auth'), cardId, amount: 1234, merchant: { name: `DECLINE ${code}`, id: `m_${code}` }, mcc: 5411, issuerCode: '05', declineCode: code }));
    return out;
  }
  async clear(authId: string, amount?: number, final?: boolean): Promise<string> {
    const t = this.s.txs.get(authId);
    if (!t) throw new Error('unknown authorization');
    t.status = 'settled'; t.txId = this.nid('tx');
    if ((this.o.model ?? 'jit') === 'prefunded') { const ho = this.holder(this.card(t.cardId).holder); ho.pending -= t.amount; ho.available += t.amount - (amount ?? t.amount); }
    await this.emit({ type: 'transaction.cleared', txId: t.txId, authId, cardId: t.cardId, amount: amount ?? t.amount, merchant: t.merchant, mcc: t.mcc, ...(final === undefined ? {} : { final }) });
    return t.txId;
  }
  async reverse(authId: string, amount?: number): Promise<void> {
    const t = this.s.txs.get(authId);
    if (!t) throw new Error('unknown authorization');
    t.status = 'reversed';
    await this.emit({ type: 'authorization.reversed', authId, amount: amount ?? t.amount });
  }
  async refund(txId: string, amount: number): Promise<string> {
    const t = [...this.s.txs.values()].find((x) => x.txId === txId);
    if (!t) throw new Error('unknown transaction');
    const r = this.nid('tx');
    await this.emit({ type: 'transaction.refund', txId: r, originalTxId: txId, cardId: t.cardId, amount, merchant: t.merchant });
    return r;
  }
  /** The chargeback lifecycle for one settled transaction: opened, representment, then won or lost. */
  async chargeback(txId: string, step: 'opened' | 'representment' | 'won' | 'lost', amount: number, disputeId = `dsp_${hid(`cb:${txId}`).slice(0, 12)}`): Promise<string> {
    return this.emit({ type: `chargeback.${step}` as 'chargeback.won', disputeId, txId, amount });
  }
  async threeds(cardId: string, amount: number, merchant: Merchant = { name: 'ONLINE SHOP' }): Promise<string> {
    const challengeId = this.nid('3ds');
    await this.emit({ type: '3ds.challenge', challengeId, cardId, amount, merchant, expiresAt: new Date(Date.now() + 300_000).toISOString() });
    return challengeId;
  }
  async ship(cardId: string, step: 'shipped' | 'delivered' | 'activated' = 'shipped'): Promise<string> {
    const c = this.card(cardId);
    c.status = step === 'activated' ? 'active' : 'shipped';
    return this.emit({ type: `card.${step}` as 'card.shipped', cardId, ...(step === 'shipped' ? { tracking: `TEST${h(cardId).slice(0, 10).toUpperCase()}` } : {}) });
  }
  async issuerFreeze(cardId: string, frozen = true): Promise<string> {
    this.card(cardId).status = frozen ? 'frozen' : 'active';
    return this.emit({ type: 'card.status_changed', cardId, status: frozen ? 'frozen' : 'active', by: 'issuer', reason: 'risk review' });
  }
  async adjust(cardholderId: string, amount: number, reason = 'correction'): Promise<string> { return this.emit({ type: 'balance.adjusted', cardholderId, amount, reason }); }
  async feeCharged(cardholderId: string, amount: number, kind = 'atm'): Promise<string> { return this.emit({ type: 'fee.charged', cardholderId, amount, kind }); }
  /** A crypto deposit arriving at the issuer's address for a person (screening is the issuer's own verdict). */
  async deposit(i: { cardholderId: string; asset: string; amount: string; txHash?: string; outputIndex?: number; confirmations?: number; from?: string; screening?: 'clear' | 'review' | 'blocked' }): Promise<string> {
    const { address } = await this.depositAddress({ cardholderId: i.cardholderId, asset: i.asset });
    return this.emit({ type: 'deposit.seen', depositId: this.nid('dep'), cardholderId: i.cardholderId, asset: i.asset, address, txHash: i.txHash ?? `testhash${letters(8)}`, ...(i.outputIndex === undefined ? {} : { outputIndex: i.outputIndex }), amount: i.amount,
      confirmations: i.confirmations ?? 99, ...(i.from ? { from: i.from } : {}), screening: i.screening ?? 'clear' });
  }
  /** Out of order: the clearing is delivered first, then the authorization it belongs to. */
  async outOfOrder(cardId: string, amount: number): Promise<{ authId: string; txId: string }> {
    const authId = this.nid('auth'), txId = this.nid('tx'), m = { name: 'OUT OF ORDER SHOP', id: 'm_ooo' };
    this.s.txs.set(authId, { authId, txId, cardId, amount, merchant: m, mcc: 5411, status: 'settled', at: new Date().toISOString() });
    await this.emit({ type: 'transaction.cleared', txId, authId, cardId, amount, merchant: m, mcc: 5411 });
    if ((this.o.model ?? 'jit') === 'jit' && this.o.decide) await this.o.decide.decide({ authId, cardId, amount, currency: 'USD', merchant: m, mcc: 5411, channel: 'pos', country: 'US' });
    else await this.emit({ type: 'authorization.approved', authId, cardId, amount, merchant: m, mcc: 5411 });
    return { authId, txId };
  }
  setDown(down: boolean) { this.s.down = down; }
}
