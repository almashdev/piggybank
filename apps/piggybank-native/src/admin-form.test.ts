import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildParams, initial, investorToken, label, missing, partnerLink, sums, usd, when, type FieldDef } from './admin-form.ts';

const fields: FieldDef[] = [
  { key: 'name', label: 'Name', required: true },
  { key: 'rate', label: 'Rate', kind: 'digits', as: 'n', required: true, min: 0, max: 50 },
  { key: 'included', label: 'Included', kind: 'select', as: 'b', init: 'false' },
  { key: 'extra', label: 'Extra', kind: 'long', as: 'j' }
];
test('a form becomes door arguments with numbers, booleans and JSON', () => {
  const r = buildParams(fields, { name: ' PiggyBank ', rate: '12.5', included: 'true', extra: '{"a":1}' }, { id: 'x' });
  assert.deepEqual(r, { ok: true, p: { id: 'x', name: 'PiggyBank', rate: 12.5, included: true, extra: { a: 1 } } });
});
test('missing fields are listed and nothing is built', () => {
  assert.deepEqual(missing(fields, initial(fields)), ['Name', 'Rate']);
  assert.equal(buildParams(fields, initial(fields)).ok, false);
});
test('a bad number, a number out of range and bad JSON are refused in plain words', () => {
  assert.equal(buildParams(fields, { name: 'a', rate: 'x', included: 'false', extra: '1' }).ok, false);
  assert.equal(buildParams(fields, { name: 'a', rate: '51', included: 'false', extra: '1' }).ok, false);
  const j = buildParams(fields, { name: 'a', rate: '1', included: 'false', extra: '{' });
  assert.equal(j.ok === false && j.error, 'Extra: that value is not in the allowed form.');
});
test('dates, money and labels are written like the website', () => {
  assert.equal(when('2026-11-14T15:05:00Z'), '14 Nov, 15:05 UTC');
  assert.equal(when(null), '');
  assert.equal(usd(123456), '$1,234.56');
  assert.equal(usd(-5), '-$0.05');
  assert.equal(label('second_admin'), 'Second admin');
  assert.equal(sums({ USDT: '12.50', BTC: '3' }), '12.5 USDT, 3 BTC');
  assert.equal(sums({}), '0');
});
test('the investor link and the partner link are read from the pasted text', () => {
  const t = 'A'.repeat(43);
  assert.equal(investorToken(`https://piggybank.cards/investor/in/${t}`), t);
  assert.equal(investorToken(t), t);
  assert.equal(investorToken('https://piggybank.cards/investor/in/short'), null);
  assert.deepEqual(partnerLink(`https://piggybank.cards/partners/abcd12/${'k'.repeat(24)}`), { code: 'abcd12', key: 'k'.repeat(24) });
  assert.equal(partnerLink('https://piggybank.cards/partners/ab/x'), null);
});
