import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeRemove, mergeRows, mergeStep, type MergeSide, type MergeView } from './merge.ts';

const side = (x: Partial<MergeSide>): MergeSide => ({ id: 'a', name: 'A', joined: '2026-01-01', tier: 'Piglet', balance_cents: 0, points: 0, points_pending: 0, email: true, telegram: false, passkeys: 0, cards: 0, payments: 0, topups: 0, orders: 0, friends: 0, ...x });
test('the preview adds both accounts up and loses nothing', () => {
  const rows = Object.fromEntries(mergeRows(side({ balance_cents: 1050, points: 1200, cards: 1 }), side({ balance_cents: 995, points: 34, cards: 2, email: false, telegram: true, passkeys: 1, tier: 'Vault' })).map(([w, ...r]) => [w, r]));
  assert.deepEqual(rows.Balance, ['$10.50', '$9.95', '$20.45']);
  assert.deepEqual(rows['Points to use'], ['1,200', '34', '1,234']);
  assert.deepEqual(rows['Cards that are open'], ['1', '2', '3']);
  assert.deepEqual(rows['Ways to sign in'], ['email', 'Telegram, 1 passkey', 'All of them']);
  assert.equal(rows.Tier![2], 'The higher one');
});
test('each step says who is next', () => {
  const m = (x: object) => mergeStep({ status: 'asked', keep_ok: null, drop_ok: null, ...x } as NonNullable<MergeView['open']>);
  assert.match(m({}), /Nothing is confirmed yet/); assert.match(m({ drop_ok: 'x' }), /still to come/); assert.match(m({ status: 'proven' }), /confirmed both/); assert.match(m({ status: 'waiting' }), /second Admin.*one of the accounts holds money or points/);
});
test('the app keeps the same words and rules as the website', () => {
  const code = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => !l.startsWith('//')).join('\n');
  assert.equal(code('apps/piggybank-native/src/merge.ts'), code('src/features/card/merge.ts'));
  assert.equal(code('apps/piggybank-native/src/address-help.ts'), code('src/features/card/address-help.ts'));
});
test('before an address is removed it says what goes and what stays', () => {
  const e = { email: 'b@example.test', passkeys: 1, telegram: true, left: { email: 'a@example.test', passkeys: 2, telegram: false } };
  assert.equal(beforeRemove(e), 'This also removes 1 passkey and your Telegram account. After that you sign in with links to a@example.test and 2 passkeys.');
  assert.equal(beforeRemove({ ...e, passkeys: 0, telegram: false, left: { email: 'a@example.test', passkeys: 1, telegram: true } }), 'After that you sign in with links to a@example.test, your Telegram account and 1 passkey.');
});
