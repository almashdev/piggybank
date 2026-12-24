import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choicesOf, limitText, shown, type Setting } from './setting-field.ts';

const s = (x: Partial<Setting>): Setting => ({ key: 'a', value: 1, label: 'A', grp: 'g', kind: 'number', updated_at: '', ...x });
test('limits are said in words, and nothing is said when the database gives none', () => {
  assert.equal(limitText(s({})), '');
  assert.equal(limitText(s({ min: 0, max: 10 })), 'From 0 to 10.');
  assert.equal(limitText(s({ min: 0 })), 'At least 0.');
  assert.equal(limitText(s({ max: 5, two_person: true })), 'At most 5. A second Admin approves a change.');
});
test('choices come as words, pairs or objects', () => {
  assert.deepEqual(choicesOf(s({ choices: ['off', 'live'] })), [['off', 'Off'], ['live', 'Live']]);
  assert.deepEqual(choicesOf(s({ choices: [['a', 'one']] })), [['a', 'One']]);
  assert.deepEqual(choicesOf(s({ choices: null })), []);
});
test('a value reads back the way the form sends it', () => {
  assert.equal(shown(s({ kind: 'switch', value: false })), 'false');
  assert.equal(shown(s({ kind: 'list', value: ['a'] })), '["a"]');
  assert.equal(shown(s({ kind: 'text', value: null })), '');
});
