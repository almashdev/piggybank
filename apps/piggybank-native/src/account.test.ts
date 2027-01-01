import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MONTHS, all, askDetails, canAllowOnce, createAccount, needsPin, pointsFor, pointsValue, spendChange, statementChoices, evidenceCheck, fromBase64, future, kinds, label, networkName, screenFor, left, pct, pinOk, pts, share, usd } from './account.ts';

test('money and points read like the site', () => {
  assert.equal(usd(123456), '$1,234.56');
  assert.equal(usd(-5), '-$0.05');
  assert.equal(usd(null), '$0.00');
  assert.equal(pts(1234567), '1,234,567');
  assert.equal(pct(150), '1.5%');
  assert.equal(label('not_me'), 'Not me');
});
test('a countdown ends at null, a PIN is six digits, a share stays in range', () => {
  const t = Date.parse('2026-12-07T10:00:00Z');
  assert.equal(left('2026-12-07T10:01:05Z', t), '1:05'); assert.equal(left('2026-12-07T12:59:56Z', t), '2 h 59 min');
  assert.equal(left('2026-12-07T09:59:00Z', t), null);
  assert.ok(future('2026-12-08T00:00:00Z', t));
  assert.ok(pinOk('123456') && !pinOk('12345') && !pinOk('12345a'));
  assert.equal(share(150, 100), 100);
  assert.equal(share(1, 0), 100);
  assert.equal(share(25, 100), 25);
});
test('the statement months run back from now', () => {
  assert.deepEqual(MONTHS(3, new Date('2026-01-15T00:00:00Z')), ['2026-01', '2025-12', '2025-11']);
});
test('reads and writes go to the account routes with the op and its values', async () => {
  const seen: Array<{ path: string; body: unknown }> = [];
  const a = createAccount({ post: async (path, body) => { seen.push({ path, body }); return { ok: true, data: {} as never }; } });
  await a.txs({ q: 'cafe', page: 3 });
  await a.act('card_freeze', { card: 'c1' });
  await a.reveal('c1', '123456');
  assert.deepEqual(seen[0], { path: '/account/read', body: { op: 'txs', p: { q: 'cafe', status: '', category: '', from: '', to: '', limit: 50, offset: 100 } } });
  assert.deepEqual(seen[1], { path: '/account/act', body: { op: 'card_freeze', p: { card: 'c1' } } });
  assert.deepEqual(seen[2], { path: '/account/reveal', body: { card: 'c1', pin: '123456' } });
});
test('base64 becomes the same bytes', () => {
  assert.deepEqual([...fromBase64('SGVsbG8=')], [72, 101, 108, 108, 111]);
  assert.deepEqual([...fromBase64('JVBERi0=')], [37, 80, 68, 70, 45]);
  assert.equal(fromBase64('').length, 0);
});
test('a link in an update opens the matching native screen', () => {
  const id = '0123abcd-0123-0123-0123-0123456789ab';
  assert.deepEqual(screenFor('/account/cases'), { name: 'AccountCases', params: {} });
  assert.deepEqual(screenFor('/account/cards#abc'), { name: 'AccountCards', params: {} });
  assert.deepEqual(screenFor(`/account/transactions/${id}`), { name: 'AccountTransactionsItem', params: { id } });
  assert.deepEqual(screenFor(`/account/invoices/${id}`), { name: 'AccountInvoicesItem', params: { id } });
  assert.equal(screenFor('/account'), null);
  assert.equal(screenFor('https://evil.test/account/cases'), null);
});
test('evidence files follow the site limits: JPEG, PNG or PDF, up to 10 MB', () => {
  assert.equal(evidenceCheck({ name: 'a.pdf', mimeType: 'application/pdf', size: 1000 }), null);
  assert.equal(evidenceCheck({ name: 'a.PNG', size: 1000 }), null);
  assert.equal(evidenceCheck({ name: 'a.gif', mimeType: 'image/gif', size: 1000 }), 'Choose a JPEG, PNG or PDF file.');
  assert.equal(evidenceCheck({ name: 'a.pdf', mimeType: 'application/pdf', size: 0 }), 'Choose a file first.');
  assert.equal(evidenceCheck({ name: 'a.pdf', mimeType: 'application/pdf', size: 10 * 1048576 + 1 }), 'The file is larger than 10 MB.');
  assert.equal(evidenceCheck({ name: 'a.pdf', mimeType: 'application/pdf', size: 12 * 1048576 }, 20), null);
});

test('a recovery sign-in, the first codes and a statement send what the server asks for', async () => {
  const seen: Array<[string, unknown]> = [];
  const a = createAccount({ post: async (path, body) => { seen.push([path, body]); return { ok: true, data: {} as never }; } });
  await a.recover('kit@example.test', 'ab12c-34de5-67f89-0ab12');
  await a.recoveryCodes({ current: 'the password' });
  await a.statement('2026-12', 'pdf'); await a.statement('2026', 'csv'); await a.spend('2026-11'); await a.spend();
  assert.deepEqual(seen, [['/auth/recover', { who: 'kit@example.test', code: 'ab12c-34de5-67f89-0ab12' }], ['/account/recovery', { current: 'the password' }],
    ['/account/statement', { month: '2026-12', format: 'pdf' }], ['/account/statement', { year: '2026', format: 'csv' }], ['/account/read', { op: 'spend', p: { month: '2026-11-01' } }], ['/account/read', { op: 'spend', p: {} }]]);
});
test('the pages that got their own screen open by their link, the PIN reset with its one-time code', () => {
  const t = 'A'.repeat(43);
  assert.deepEqual(screenFor('/account/spending?month=2026-11'), { name: 'AccountSpending', params: { month: '2026-11' } });
  assert.deepEqual(screenFor('/account/subscriptions'), { name: 'AccountSubscriptions', params: {} });
  assert.deepEqual(screenFor('/account/delete'), { name: 'AccountDelete', params: {} });
  assert.deepEqual(screenFor('/account/security/pin'), { name: 'AccountPinReset', params: {} });
  assert.deepEqual(screenFor(`/account/security/pin?t=${t}`), { name: 'AccountPinReset', params: { t } });
});
test('several reads make one answer, or the first refusal', async () => {
  const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data }), no = Promise.resolve({ ok: false as const, code: 'refused' as const, error: 'No.' });
  assert.deepEqual(await all(ok(1), ok('a')), { ok: true, data: [1, 'a'] });
  assert.deepEqual(await all(ok(1), no), { ok: false, code: 'refused', error: 'No.' });
});
test('points and dollars follow the sums of the site and the database', async () => {
  const site = await import('../../../src/features/card/points.ts');
  for (const [n, x] of [[2000, 0.5], [2001, 0.5], [3333, 0.625], [7, 0.1], [100001, 0.5]] as const) { assert.equal(pointsValue(n, x), site.pointsValue(n, x)); assert.equal(pointsFor(n, x), site.pointsFor(n, x)); }
  assert.ok(!needsPin(50_000) && needsPin(50_001));
});
test('a statement can be asked for from the first month on, and for whole years', () => {
  const now = new Date('2026-02-10T12:00:00Z');
  assert.deepEqual(statementChoices('2025-12', now), ['2026-02', '2026-01', '2025-12', '2026', '2025']);
  assert.deepEqual(statementChoices(null, now), ['2026-02', '2026']);
});
test('a payment is let through once only when an own rule stopped it, in the last day', () => {
  const now = Date.parse('2026-12-24T12:00:00Z');
  assert.ok(canAllowOnce({ decline_code: 'merchant_blocked', at: '2026-12-24T01:00:00Z' }, now));
  assert.ok(!canAllowOnce({ decline_code: 'merchant_blocked', at: '2026-12-23T01:00:00Z' }, now));
  assert.ok(!canAllowOnce({ decline_code: 'insufficient_funds', at: '2026-12-24T01:00:00Z' }, now));
  assert.ok(!canAllowOnce({ decline_code: null, at: '2026-12-24T01:00:00Z' }, now));
});
test('a request reads in one line, and a month beside the one before', () => {
  assert.equal(askDetails({ category: 'stay', date_from: '2026-12-24', date_to: '2026-12-26', budget: '500' }), 'A place to stay · Dec 24, 2026 to Dec 26, 2026 · budget $500.00');
  assert.equal(askDetails({ category: null, date_from: null, date_to: null, budget: null }), '');
  assert.equal(spendChange(1500, 1000), '$5.00 more than the month before');
  assert.equal(spendChange(0, 0), '');
});
test('a network is written as on the site', () => { assert.deepEqual(['trc20', 'solana', 'ton', null].map(networkName), ['TRC20', 'Solana', 'TON', '']); });

test('a link to Payments keeps its filters, and leaves out what the database cannot read', () => {
  const card = '0123abcd-0123-0123-0123-0123456789ab';
  assert.deepEqual(screenFor(`/account/transactions?status=declined&card=${card}`), { name: 'AccountTransactions', params: { status: 'declined', card } });
  assert.deepEqual(screenFor('/account/transactions?q=Fern+and+Thistle+Home'), { name: 'AccountTransactions', params: { q: 'Fern and Thistle Home' } });
  assert.deepEqual(screenFor('/account/transactions?card=x&from=soon&page=2'), { name: 'AccountTransactions', params: {} });
});
test('the states, the kinds of notices and the colours of the kinds of shop are the ones of the site', async () => {
  const site = await import('../../../src/features/card/words.ts'), app = await import('./words.ts'), { share: ring } = await import('../../../src/features/card/share.ts');
  for (const k of ['CARD_WORD', 'PAY_WORD', 'REQUEST_WORD', 'NOTICE'] as const) assert.deepEqual(app[k], site[k]);
  for (const f of [site.cardWord, app.cardWord]) { assert.equal(f('pending_ship', 'ordered'), 'Being made and sent'); assert.equal(f('pending_ship', 'shipped'), 'On its way'); assert.equal(f('active', 'delivered'), 'Active'); }
  for (const n of [0, 1, 5, 6, 9]) { const c = Array.from({ length: n }, (_, i) => ({ category: `Kind ${i}`, cents: 100 * (n - i), previous_cents: 10 })); assert.deepEqual(kinds(c), ring(c)); }
});
test('on the last evening of a month in Toronto the newest statement is that month', () => {
  assert.deepEqual(MONTHS(3, new Date('2027-02-01T02:00:00Z')), ['2027-01', '2026-12', '2026-11']);
});
