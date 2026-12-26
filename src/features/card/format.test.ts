import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { APPROVAL, auditWords, csvCell, declineWord, paidWith, routeName } from './format.ts';

test('a cell that could run in a spreadsheet is made text; a plain number stays a number', () => {
  for (const x of ['=1+1', '+1', '-2+3', '-1|cmd', '-5 USD', '@SUM(A1)', '\t=1']) assert.equal(csvCell(x), `"'${x}"`);
  for (const x of ['-12.50', '-3', '7.00']) assert.equal(csvCell(x), `"${x}"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""');
});
test('an order paid from the card balance is not written as a coin on a network', () => {
  assert.deepEqual(paidWith({ paid: 20, token: 'USDT', network: 'card balance' }), { text: '20.00 USDT from your card balance', crypto: false });
  assert.deepEqual(paidWith({ paid: '25.004082', token: 'USDT', network: 'trc20' }), { text: '25.004082 USDT on TRC20', crypto: true });
});
test('a coin and its network are written one way, and a decline code never reaches a person as a code', () => {
  assert.equal(routeName('usdt', 'trc20'), 'USDT on TRC20');
  assert.equal(routeName('usdt', 'solana'), 'USDT on Solana');
  assert.equal(routeName('ton', 'ton'), 'TON on TON');
  assert.equal(declineWord('mcc_blocked_user'), 'Kind of shop blocked by the person');
  assert.equal(declineWord('limit_exceeded'), 'Limit exceeded');
});
test('every kind of request for a second Admin has its words, the same on the site and in the app', () => {
  const root = new URL('../../../', import.meta.url), dir = new URL('db/migrations/', root);
  const sql = readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const kinds = [...[...sql.matchAll(/constraint card_approval_kind_check check \(kind in \(([^)]*)\)\)/g)].at(-1)![1]!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]!);
  assert.deepEqual(kinds.filter((k) => !APPROVAL[k]), []); assert.ok(kinds.includes('prize'));
  const words = (f: string) => ['APPROVAL', 'DECLINES'].map((n) => new RegExp(`${n}: Record<string, string> = (\\{[^}]*\\})`).exec(readFileSync(new URL(f, root), 'utf8'))![1]);
  assert.deepEqual(words('apps/piggybank-native/src/admin-form.ts'), words('src/features/card/format.ts'));
});

test('the audit log has no code words', () => {
  assert.deepEqual(auditWords({ action: 'door', target_kind: 'door', target_id: 'admin_setting_set' }), { did: 'Admin setting set', on: '' });
  assert.deepEqual(auditWords({ action: 'row_update', target_kind: 'card_order', target_id: '7' }), { did: 'Changed', on: 'card order 7' });
});
