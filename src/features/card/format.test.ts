import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, declineWord, paidWith, routeName } from './format.ts';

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
