// The issuer conformance suite: the same tests run against the fake and against the issuer's sandbox. This is what we
// hand the issuer ("implement these calls and events and this suite goes green"). Run it with node --test; see
// conformance.test.ts for the fake, and set ISSUER_SANDBOX=1 with the Blowfish keys to run it against theirs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECLINE_CODES, EVENT_TYPES, type IssuerAdapter, type IssuerEvent } from './adapter.ts';
import { containsPan, sign, SIG_HEADER } from './normalize.ts';
import type { FakeBlowfish } from './fake.ts';

export interface Harness {
  adapter: IssuerAdapter;
  secret: string;
  /** every webhook the issuer delivered, as received (headers and raw body) */
  received: Array<{ headers: Record<string, string>; body: string }>;
  /** the simulator, when the issuer has one (the fake does; a sandbox may expose triggers) */
  sim?: FakeBlowfish;
}

export function issuerConformance(name: string, make: () => Promise<Harness>) {
  const limits = { perTx: 250000, daily: 250000, monthly: 1000000 };
  const noPan = (x: unknown) => assert.equal(containsPan(JSON.stringify(x)), false, 'a card number left the issuer');
  const events = (h: Harness) => h.received.map((r) => { assert.ok(h.adapter.verifyWebhook(r.headers, Buffer.from(r.body)), 'every webhook verifies'); return h.adapter.parseWebhook(Buffer.from(r.body)); });
  const last = (h: Harness): IssuerEvent => { const e = events(h); assert.ok(e.length > 0, 'an event was delivered'); return e[e.length - 1]!; };
  const card = async (h: Harness, key: string) => {
    const { cardholderId } = await h.adapter.createCardholder({ externalUserId: `conf-${key}`, tier: 'piglet' });
    return { cardholderId, card: await h.adapter.issueCard({ cardholderId, type: 'virtual', design: 'piglet', limits, idempotencyKey: `conf-issue-${key}` }) };
  };

  test(`${name}: capabilities name a funding model and a secure display`, async () => {
    const { adapter } = await make();
    const c = await adapter.capabilities();
    assert.ok(['prefunded', 'jit'].includes(c.fundingModel));
    assert.ok(['iframe', 'encrypted_token', 'none'].includes(c.secureDisplay));
  });
  test(`${name}: issue a virtual card; only the last four digits and the expiry come back`, async () => {
    const h = await make();
    const { card: c } = await card(h, 'a');
    assert.match(c.last4, /^[0-9]{4}$/);
    assert.ok(c.expMonth >= 1 && c.expMonth <= 12 && c.expYear >= 2024);
    noPan(c);
    noPan(await h.adapter.getCard(c.cardId));
  });
  test(`${name}: issuing twice with one idempotency key makes one card`, async () => {
    const h = await make();
    const a = await card(h, 'idem'), b = await card(h, 'idem');
    assert.equal(a.card.cardId, b.card.cardId);
  });
  test(`${name}: freeze, unfreeze, terminate`, async () => {
    const h = await make();
    const { card: c } = await card(h, 'b');
    await h.adapter.freezeCard(c.cardId, 'user');
    assert.equal((await h.adapter.getCard(c.cardId)).status, 'frozen');
    await h.adapter.unfreezeCard(c.cardId);
    assert.equal((await h.adapter.getCard(c.cardId)).status, 'active');
    await h.adapter.terminateCard(c.cardId, 'closed');
    assert.equal((await h.adapter.getCard(c.cardId)).status, 'terminated');
    await assert.rejects(h.adapter.unfreezeCard(c.cardId));
  });
  test(`${name}: a card the person holds is activated; an ended card is not`, async () => {
    const h = await make();
    const { card: c } = await card(h, 'act');
    await h.adapter.activateCard(c.cardId);
    assert.equal((await h.adapter.getCard(c.cardId)).status, 'active');
    await h.adapter.terminateCard(c.cardId, 'closed');
    await assert.rejects(h.adapter.activateCard(c.cardId));
  });
  test(`${name}: limits and controls are accepted`, async () => {
    const h = await make();
    const { card: c } = await card(h, 'c');
    await h.adapter.setLimits(c.cardId, { perTx: 1000, daily: 2000, monthly: 3000 });
    await h.adapter.setControls(c.cardId, { online: false, inStore: true, contactless: true, atm: false, foreign: true, blockedMccs: [7995], blockedMerchantIds: ['m_x'] });
  });
  test(`${name}: the secure display is a short-lived URL or token, never the number`, async () => {
    const h = await make();
    const { card: c } = await card(h, 'd');
    const s = await h.adapter.createSecureDisplaySession(c.cardId, { userId: 'u1', ttlSeconds: 60 });
    assert.ok(s.url || s.token);
    assert.ok(Date.parse(s.expiresAt) <= Date.now() + 61_000);
    noPan(s);
  });
  test(`${name}: credits are idempotent and show in the balance`, async () => {
    const h = await make();
    if ((await h.adapter.capabilities()).fundingModel !== 'prefunded') return;
    const { cardholderId } = await card(h, 'e');
    await h.adapter.creditCardholder({ cardholderId, amount: 5000, idempotencyKey: 'conf-credit-1', memo: 'Top-up' });
    await h.adapter.creditCardholder({ cardholderId, amount: 5000, idempotencyKey: 'conf-credit-1', memo: 'Top-up' });
    assert.equal((await h.adapter.getBalance(cardholderId)).available, 5000);
  });
  test(`${name}: webhooks: a good signature verifies; tampered, stale, unsigned and other-secret ones fail`, async () => {
    const h = await make();
    const body = JSON.stringify({ eventId: 'evt_conf1', type: 'card.shipped', cardId: 'card_conf1', at: new Date().toISOString() });
    assert.ok(h.adapter.verifyWebhook({ [SIG_HEADER]: sign(h.secret, body) }, Buffer.from(body)));
    assert.equal(h.adapter.verifyWebhook({ [SIG_HEADER]: sign(h.secret, body) }, Buffer.from(body.replace('card_conf1', 'card_conf2'))), false);
    assert.equal(h.adapter.verifyWebhook({ [SIG_HEADER]: sign(h.secret, body, Math.floor(Date.now() / 1000) - 600) }, Buffer.from(body)), false);
    assert.equal(h.adapter.verifyWebhook({}, Buffer.from(body)), false);
    assert.equal(h.adapter.verifyWebhook({ [SIG_HEADER]: sign('another-secret-of-enough-length', body) }, Buffer.from(body)), false);
  });
  test(`${name}: an event that is not in the list is refused by the reader`, async () => {
    const h = await make();
    assert.throws(() => h.adapter.parseWebhook(Buffer.from(JSON.stringify({ eventId: 'evt_x1', type: 'card.exploded' }))));
  });

  // ---------------------------------------------------------------- events (simulator)
  test(`${name}: every event type is delivered signed and in the normalised shape`, async (t) => {
    const h = await make();
    if (!h.sim) return t.skip('no simulator');
    const { cardholderId, card: c } = await card(h, 'ev');
    if ((await h.adapter.capabilities()).fundingModel === 'prefunded') await h.adapter.creditCardholder({ cardholderId, amount: 100000, idempotencyKey: 'conf-ev-fund', memo: 'Top-up' });
    const a = await h.sim.authorize({ cardId: c.cardId, amount: 4218, mcc: 4121, merchant: { name: 'UBER TRIP', id: 'm_uber' } });
    assert.equal(last(h).type, a.approve ? 'authorization.approved' : 'authorization.declined');
    const tx = await h.sim.clear(a.authId);
    assert.equal(last(h).type, 'transaction.cleared');
    await h.sim.refund(tx, 1000);
    assert.equal(last(h).type, 'transaction.refund');
    const b = await h.sim.authorize({ cardId: c.cardId, amount: 500 });
    await h.sim.reverse(b.authId);
    assert.equal(last(h).type, 'authorization.reversed');
    for (const step of ['opened', 'representment', 'won'] as const) { await h.sim.chargeback(tx, step, 3218); assert.equal(last(h).type, `chargeback.${step}`); }
    await h.sim.chargeback(tx, 'lost', 3218, 'dsp_conf_lost');
    await h.sim.threeds(c.cardId, 2500);
    assert.equal(last(h).type, '3ds.challenge');
    for (const step of ['shipped', 'delivered', 'activated'] as const) { await h.sim.ship(c.cardId, step); assert.equal(last(h).type, `card.${step}`); }
    await h.sim.issuerFreeze(c.cardId);
    assert.equal(last(h).type, 'card.status_changed');
    await h.sim.feeCharged(cardholderId, 150);
    assert.equal(last(h).type, 'fee.charged');
    await h.sim.deposit({ cardholderId, asset: 'usdt-trc20', amount: '104.17' });
    const dep = last(h);
    assert.equal(dep.type, 'deposit.seen');
    const all = events(h);
    for (const e of all) { assert.ok(EVENT_TYPES.includes(e.type)); noPan(e); }
    noPan(h.received.map((r) => r.body));
  });
  test(`${name}: each decline code arrives as its own normalised code`, async (t) => {
    const h = await make();
    if (!h.sim) return t.skip('no simulator');
    const { card: c } = await card(h, 'dec');
    await h.sim.declineEach(c.cardId);
    assert.deepEqual(events(h).map((e) => (e.type === 'authorization.declined' ? e.declineCode : null)), [...DECLINE_CODES]);
  });
  test(`${name}: a replay carries the same event id; out of order delivers the clearing first`, async (t) => {
    const h = await make();
    if (!h.sim) return t.skip('no simulator');
    const { card: c } = await card(h, 'rep');
    const id = await h.sim.issuerFreeze(c.cardId);
    assert.ok(await h.sim.replay(id));
    const e = events(h);
    assert.equal(e[e.length - 1]!.eventId, e[e.length - 2]!.eventId);
    h.received.length = 0;
    await h.sim.outOfOrder(c.cardId, 900);
    assert.equal(events(h)[0]!.type, 'transaction.cleared');
  });
  test(`${name}: crypto funding: one deposit address per person and coin, a rate, a signed deposit notice`, async (t) => {
    const h = await make();
    const caps = await h.adapter.capabilities();
    if (!caps.cryptoFunding || !h.adapter.depositAddress || !h.adapter.depositRate) return t.skip('the issuer does not take crypto itself');
    const { cardholderId } = await card(h, 'dep');
    const a = await h.adapter.depositAddress({ cardholderId, asset: 'usdt-trc20' }), b = await h.adapter.depositAddress({ cardholderId, asset: 'usdt-trc20' });
    assert.equal(a.address, b.address, 'the same address every time');
    assert.notEqual((await h.adapter.depositAddress({ cardholderId, asset: 'btc-bitcoin' })).address, a.address, 'a different address per coin');
    assert.ok((await h.adapter.depositRate('USDT')).usd > 0);
    if (!h.sim) return;
    h.received.length = 0;
    await h.sim.deposit({ cardholderId, asset: 'usdt-trc20', amount: '50', from: 'TSENDER000000000000000000000000001' });
    const e = last(h);
    assert.equal(e.type, 'deposit.seen');
    if (e.type === 'deposit.seen') { assert.equal(e.address, a.address); assert.equal(e.amount, '50'); assert.equal(e.cardholderId, cardholderId); }
  });
}
