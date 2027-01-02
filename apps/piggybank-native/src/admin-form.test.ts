import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditWords, buildParams, initial, investorToken, label, ledgerLine, missing, money, partnerLink, partOf, saidBy, settingField, sums, today, usd, when, type FieldDef } from './admin-form.ts';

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
  const long: FieldDef[] = [{ key: 'notes', label: 'Notes', kind: 'long', max: 5 }];
  assert.equal(buildParams(long, { notes: '12345 ' }).ok, true); assert.deepEqual(buildParams(long, { notes: '123456' }), { ok: false, error: 'Notes: at most 5 characters.' });
  const j = buildParams(fields, { name: 'a', rate: '1', included: 'false', extra: '{' });
  assert.equal(j.ok === false && j.error, 'Extra: that value is not in the allowed form.');
});
test('dates, money and labels are written like the website', () => {
  assert.equal(when('2026-11-14T15:05:00Z'), 'Nov 14, 10:05');
  assert.equal(when(null), '');
  assert.equal(usd(123456), '$1,234.56');
  assert.equal(usd(-5), '-$0.05');
  assert.equal(money(123456, 'CAD'), '1,234.56 CAD'); assert.equal(money(-5, 'USD'), '-0.05 USD'); assert.equal(money(0, 'CAD'), '0.00 CAD');
  assert.equal(today(new Date('2026-12-26T03:00:00Z')), '2026-12-25');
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

test('a setting is shown with its limits, its choices and who has to agree', () => {
  const n = settingField({ key: 'k', value: 30, label: 'Days', grp: 'cards', kind: 'number', min: 1, max: 90, money: true });
  assert.deepEqual([n.kind, n.init, n.hint], ['digits', '30', 'From 1 to 90. A second Admin approves a change.']);
  const c = settingField({ key: 'k', value: 'old', label: 'Tone', grp: 'ai', kind: 'text', choices: ['short', { value: 'long', label: 'Long form' }] });
  assert.deepEqual(c.options, [['old', 'old'], ['short', 'Short'], ['long', 'Long form']]);
  const s = settingField({ key: 'k', value: false, label: 'On', grp: 'ai', kind: 'switch' });
  assert.deepEqual(buildParams([s], { value: 'true' }, { key: 'k' }), { ok: true, p: { key: 'k', value: true } });
});
test('a write says what the server said, and an address opens only a part the page has', () => {
  assert.match(saidBy({ waiting: true }, 'Saved'), /second Admin/);
  assert.equal(saidBy({ say: 'Two were sent.' }, 'Saved'), 'Two were sent.'); assert.equal(saidBy(null, 'Saved'), 'Saved');
  const parts: Array<[string, string]> = [['a', 'A'], ['b', 'B']];
  assert.equal(partOf(parts, 'b', 'a'), 'b'); assert.equal(partOf(parts, 'x', 'a'), 'a'); assert.equal(partOf(parts, undefined, 'a'), 'a');
});
test('the audit log has no code words', () => {
  assert.deepEqual(auditWords({ action: 'door', target_kind: 'door', target_id: 'admin_setting_set' }), { did: 'Admin setting set', on: '' });
  assert.deepEqual(auditWords({ action: 'row_update', target_kind: 'card_order', target_id: '7' }), { did: 'Changed', on: 'card order 7' });
});
test('a line of a report starts with its number and its name, a total with its words', () => {
  assert.deepEqual(ledgerLine(['Account', 'Name', 'Debit', 'Credit'], ['1010', 'Bank account', '5.00', '']), { title: '1010 Bank account', detail: 'Debit: 5.00' });
  assert.deepEqual(ledgerLine(['', 'Name', 'Amount'], ['', 'Total assets', '0.00']), { title: 'Total assets', detail: 'Amount: 0.00' });
  assert.deepEqual(ledgerLine(['Partner', 'Owed'], ['Total', '0.00']), { title: 'Total', detail: 'Owed: 0.00' });
});
