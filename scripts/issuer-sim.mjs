#!/usr/bin/env node
// The issuer simulator from the command line: signs webhooks exactly like the fake Blowfish issuer and posts them to a
// running test server (issuer mode "fake", ISSUER_WEBHOOK_SECRET set to the same value on both sides).
//   ISSUER_WEBHOOK_SECRET=... node scripts/issuer-sim.mjs http://127.0.0.1:3109 authorize cardId=card_x amount=4218 mcc=5812
//   ... cleared txId=tx_1 authId=auth_1 cardId=card_x amount=4218   ... refund txId=tx_2 originalTxId=tx_1 cardId=card_x amount=1000
//   ... reversed authId=auth_1 amount=4218   ... chargeback.won disputeId=d1 txId=tx_1 amount=4218   ... 3ds challengeId=c1 cardId=card_x amount=2500
//   ... card.shipped cardId=card_x   ... card.status_changed cardId=card_x status=frozen   ... fee.charged cardholderId=ch_x amount=150   ... replay <eventId>
// Every event type of CARD_SPEC 5.2 is accepted by name; "authorize" asks the JIT decision endpoint instead.
import { createHmac, randomBytes } from 'node:crypto';

const [base, kind, ...kv] = process.argv.slice(2);
const secret = process.env.ISSUER_WEBHOOK_SECRET ?? '';
if (!base || !kind || secret.length < 32) { console.error('usage: ISSUER_WEBHOOK_SECRET=<32+ chars> issuer-sim.mjs <base url> <event type|authorize|replay> key=value ...'); process.exit(2); }
const args = Object.fromEntries(kv.map((x) => { const i = x.indexOf('='); const k = x.slice(0, i), v = x.slice(i + 1); return [k, /^\d+$/.test(v) && k !== 'cardId' && !k.endsWith('Id') ? Number(v) : v]; }));
const sign = (body) => { const t = Math.floor(Date.now() / 1000); return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`; };
const id = (p) => `${p}_${randomBytes(8).toString('hex')}`;
const alias = { cleared: 'transaction.cleared', refund: 'transaction.refund', reversed: 'authorization.reversed', approved: 'authorization.approved', declined: 'authorization.declined', '3ds': '3ds.challenge' };
let path = '/api/webhooks/issuer', payload;
if (kind === 'authorize') { path = '/api/issuer/authorize'; payload = { authId: id('auth'), currency: 'USD', channel: 'online', country: 'US', merchant: { name: args.merchant ?? 'CLI MERCHANT', id: 'm_cli' }, mcc: 5411, ...args }; }
else if (kind === 'replay') { payload = JSON.parse(process.env.REPLAY_BODY ?? 'null'); if (!payload) { console.error('set REPLAY_BODY to the JSON of the event to send again'); process.exit(2); } }
else payload = { eventId: id('evt'), at: new Date().toISOString(), type: alias[kind] ?? kind, ...(kind === '3ds' ? { challengeId: id('3ds'), expiresAt: new Date(Date.now() + 300_000).toISOString(), merchant: { name: 'CLI SHOP' } } : {}), ...args };
const body = JSON.stringify(payload);
const r = await fetch(`${base.replace(/\/+$/, '')}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-issuer-signature': sign(body) }, body });
console.log(r.status, await r.text());
console.log(body);
process.exit(r.ok ? 0 : 1);
