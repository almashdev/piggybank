import { test } from 'node:test';
import assert from 'node:assert/strict';
import { check, dmarcOk, spfOk } from './check-mail-auth.mjs';
const dns = (txt, cname) => ({ resolveTxt: async (n) => (txt[n] ?? []).map((x) => [x]), resolveCname: async (n) => { if (!cname[n]) throw new Error('none'); return [cname[n]]; } });
const good = [{ 'example.test': ['v=spf1 include:amazonses.com ~all'], '_dmarc.example.test': ['v=DMARC1; p=quarantine'] }, { 'a._domainkey.example.test': 'a.dkim.amazonses.com' }];
test('skipped with a message until the domain is live', async () => assert.match((await check({ domain: 'example.test', tokens: [], live: false, dns: null })).skipped, /skipped/));
test('passes with the three records', async () => assert.deepEqual(await check({ domain: 'example.test', tokens: ['a'], live: true, dns: dns(...good) }), { problems: [] }));
test('names each missing record', async () => assert.equal((await check({ domain: 'example.test', tokens: ['a'], live: true, dns: dns({}, {}) })).problems.length, 3));
test('a second SPF record or a DMARC that does nothing fails', () => { assert.ok(!spfOk(['v=spf1 include:amazonses.com ~all', 'v=spf1 -all'])); assert.ok(!dmarcOk(['v=DMARC1; p=none'])); });
