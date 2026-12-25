import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { chain, fallbackProviders, FundingDown, issuerFunding, webhookProvider, type FundingProvider } from './index.ts';
import { sortedJson } from './hmac.ts';
import { FakeBlowfish } from '../issuer/fake.ts';
import { amlbot, chainHash, fakeScreener, laterSlot, screenerFor, verdictOf } from '../screening/index.ts';

const issuer = () => new FakeBlowfish({ secret: 'x'.repeat(32) });

test('the issuer is the default funding path: one stable address per person and coin, its own rate', async () => {
  const a = issuer();
  const f = issuerFunding(a, async (h) => (h === 'h1' ? 'ch_one' : h === 'h2' ? 'ch_two' : null))!;
  const x = await f.address('h1', 'usdt-trc20'), y = await f.address('h1', 'usdt-trc20'), z = await f.address('h2', 'usdt-trc20');
  assert.equal(x.address, y.address);
  assert.notEqual(x.address, z.address);
  assert.equal((await f.rate('USDT')).usd, 1);
  await assert.rejects(f.address('nobody', 'usdt-trc20'), FundingDown, 'not at the issuer yet');
});
test('fallback processors are off unless switched on, and only with their keys', () => {
  assert.equal(fallbackProviders({ NOWPAYMENTS_API_KEY: 'k', OXAPAY_MERCHANT_KEY: 'k', BTCPAY_URL: 'https://pay.example.test', BTCPAY_API_KEY: 'k', BTCPAY_STORE_ID: 's' }).length, 0);
  assert.deepEqual(fallbackProviders({ FUNDING_FALLBACKS: 'btcpay,nowpayments,oxapay', NOWPAYMENTS_API_KEY: 'k' }).map((p) => p.name), ['nowpayments']);
  assert.equal(webhookProvider('nowpayments', {}), null, 'a webhook of a switched-off processor is refused');
});
test('the chain tries the issuer first and a fallback only when the issuer refuses', async () => {
  const down: FundingProvider = { name: 'issuer', handles: () => true, rate: async () => { throw new FundingDown('down'); }, address: async () => { throw new FundingDown('down'); } };
  const up: FundingProvider = { name: 'fb', handles: (a) => a !== 'btc-bitcoin', rate: async () => ({ usd: 2, source: 'fb' }), address: async () => ({ address: 'FBADDR', ref: 'r' }) };
  const c = chain([down, up])!;
  assert.equal((await c.rate('USDT')).source, 'fb');
  assert.equal((await c.address('h', 'usdt-trc20')).address, 'FBADDR');
  await assert.rejects(c.address('h', 'btc-bitcoin'));
  assert.equal(chain([]), null);
});
test('fallback webhooks verify their own signatures and fail closed', () => {
  const env = { FUNDING_FALLBACKS: 'btcpay,nowpayments,oxapay', BTCPAY_URL: 'https://pay.example.test', BTCPAY_API_KEY: 'k', BTCPAY_STORE_ID: 's', BTCPAY_WEBHOOK_SECRET: 'btcpay-secret',
    NOWPAYMENTS_API_KEY: 'k', NOWPAYMENTS_IPN_SECRET: 'ipn-secret', OXAPAY_MERCHANT_KEY: 'oxa-key' };
  const np = webhookProvider('nowpayments', env)!;
  const body = { payment_status: 'finished', pay_address: 'TADDRESS00000000000000000000000001', pay_currency: 'usdttrc20', actually_paid: 104.17, payin_hash: 'hash0001', payment_id: 5001 };
  const raw = Buffer.from(JSON.stringify(body));
  assert.equal(np.verifyWebhook!({ 'x-nowpayments-sig': createHmac('sha512', 'ipn-secret').update(sortedJson(body)).digest('hex') }, raw), true);
  assert.equal(np.verifyWebhook!({ 'x-nowpayments-sig': '00' }, raw), false);
  assert.deepEqual(np.parseWebhook!(raw), { asset: 'usdt-trc20', address: body.pay_address, tx_hash: 'nowpay5001', provider_id: '5001', amount: '104.17', confirmations: 99, chain_hash: 'hash0001' });
  const npAt = (o: Record<string, unknown>) => np.parseWebhook!(Buffer.from(JSON.stringify({ ...body, ...o })))!;
  assert.equal(npAt({ payment_status: 'confirming', payin_hash: undefined }).tx_hash, 'nowpay5001', 'the notice without a chain hash names the same deposit');
  for (const s of ['confirming', 'confirmed', 'sending', 'partially_paid', 'expired']) assert.equal(npAt({ payment_status: s }).confirmations, 0, `${s} is not paid out yet`);
  assert.match(npAt({ payment_status: 'partially_paid' }).attention!, /5001 is partially paid with 104\.17/);
  assert.equal(npAt({ payment_status: 'confirmed' }).attention, undefined);
  const bp = webhookProvider('btcpay', env)!, braw = Buffer.from(JSON.stringify({ type: 'InvoicePaymentSettled', payment: { destination: 'bc1qexampleexampleexampleexample0', id: 'abcd-0', value: '0.001', status: 'Settled' } }));
  assert.equal(bp.verifyWebhook!({ 'btcpay-sig': `sha256=${createHmac('sha256', 'btcpay-secret').update(braw).digest('hex')}` }, braw), true);
  assert.equal(bp.verifyWebhook!({}, braw), false);
  const out = (id: string) => { const n = bp.parseWebhook!(Buffer.from(JSON.stringify({ payment: { destination: 'bc1qexampleexampleexampleexample0', id, value: '0.001', status: 'Settled' } })))!; return [n.tx_hash, n.output_index]; };
  assert.deepEqual([out('abcd-0'), out('abcd-1'), out('abcd')], [['abcd', 0], ['abcd', 1], ['abcd', undefined]], 'two outputs of one transaction are two deposits');
  const ox = webhookProvider('oxapay', env)!, oraw = Buffer.from(JSON.stringify({ address: 'TADDRESS00000000000000000000000002', currency: 'USDT', network: 'TRC20', amount: '50', txID: 'tx0002', status: 'Paid', senderAddress: 'TSENDER' }));
  assert.equal(ox.verifyWebhook!({ hmac: createHmac('sha512', 'oxa-key').update(oraw).digest('hex') }, oraw), true);
  assert.equal(ox.parseWebhook!(oraw)!.from, 'TSENDER');
});
test('screening holds sanctioned, stolen and mixer funds; a failed check is never a pass', async () => {
  assert.equal(verdictOf(['sanctions'], null), 'blocked');
  assert.equal(verdictOf(['stolen_coins'], 0.1), 'blocked');
  assert.equal(verdictOf(['mixer'], 0.2), 'review');
  assert.equal(verdictOf([], 0.1), 'clear');
  assert.equal((await fakeScreener.check({ asset: 'usdt-trc20', address: 'T', tx_hash: 'h', amount: '1', from: 'TESTFLAG01' })).verdict, 'review');
  await assert.rejects(laterSlot('trm').check({ asset: 'a-b', address: 'T', tx_hash: 'h', amount: '1' }));
  assert.equal(screenerFor('live', {}), null, 'no AMLBot keys: no screener (the deposit waits for the issuer verdict or stays pending)');
  let sent = '';
  const f = (async (_u: string, i: RequestInit) => { sent = String(i.body); return new Response(JSON.stringify({ result: true, data: { riskscore: 0.9, signals: { sanctions: 0.7, exchange: 0.3 }, uid: 'u1' } })); }) as unknown as typeof fetch;
  const r = await amlbot({ AMLBOT_ACCESS_ID: 'id', AMLBOT_ACCESS_KEY: 'key' }, f)!.check({ asset: 'usdt-trc20', address: 'TADDR', tx_hash: 'hash1', amount: '5' });
  assert.equal(r.verdict, 'blocked');
  assert.match(sent, /token=[0-9a-f]{32}/);
  const bad = (async () => new Response('no', { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(amlbot({ AMLBOT_ACCESS_ID: 'id', AMLBOT_ACCESS_KEY: 'key' }, bad)!.check({ asset: 'usdt-trc20', address: 'T', tx_hash: 'h', amount: '1' }));
});
test('a deposit is screened by the hash on the chain, never by the number of the processor', () => {
  const p = webhookProvider('nowpayments', { FUNDING_FALLBACKS: 'nowpayments', NOWPAYMENTS_API_KEY: 'k', NOWPAYMENTS_IPN_SECRET: 's' })!;
  const notice = (more: object) => p.parseWebhook!(Buffer.from(JSON.stringify({ pay_address: 'T'.repeat(34), pay_currency: 'usdttrc20', actually_paid: 10, payment_status: 'confirming', payment_id: 5550001, ...more })))!;
  assert.equal(chainHash(notice({})), null, 'no hash yet: it waits');
  assert.equal(chainHash(notice({ payin_hash: 'ab'.repeat(32) })), 'ab'.repeat(32));
  assert.equal(chainHash({ tx_hash: 'cd'.repeat(32), provider_id: 'dep_1' }), 'cd'.repeat(32), 'the issuer gives the real hash beside its own id');
});
