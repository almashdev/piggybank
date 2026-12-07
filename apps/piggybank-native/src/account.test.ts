import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MONTHS, createAccount, evidenceCheck, fromBase64, future, label, screenFor, left, pct, pinOk, pts, share, usd } from './account.ts';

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
  assert.equal(left('2026-12-07T10:01:05Z', t), '1:05');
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
