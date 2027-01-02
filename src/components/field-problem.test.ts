import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldName, fieldProblem, isWrong, type Checked } from './field-problem.ts';

const f = (validity: Partial<Checked['validity']>, o: Partial<Checked> = {}): Checked => ({ name: 'x', type: 'text', value: '', validity: { valueMissing: false, typeMismatch: false, tooShort: false, tooLong: false, patternMismatch: false, rangeUnderflow: false, rangeOverflow: false, stepMismatch: false, badInput: false, ...validity }, ...o });
test('each stop has its own reason', () => {
  assert.equal(fieldProblem(f({ valueMissing: true })), 'fill this in.');
  assert.match(fieldProblem(f({ typeMismatch: true }, { type: 'email' })), /name@example\.com/);
  assert.match(fieldProblem(f({ typeMismatch: true }, { type: 'url' })), /https/);
  assert.equal(fieldProblem(f({ rangeUnderflow: true }, { min: '10' })), 'use 10 or more.');
  assert.equal(fieldProblem(f({ patternMismatch: true })), 'check what you typed.');
});
test('an email address the browser lets through is stopped with what is missing', () => {
  const mail = (value: string) => ({ ...f({}, { type: 'email', value }), checkValidity: () => true });
  assert.equal(isWrong(mail('sam@gmailcom')), true);
  assert.equal(fieldProblem(mail('sam@gmailcom')), 'missing a dot after the @.');
  assert.equal(isWrong(mail('sam@example.test')), false);
  assert.equal(isWrong(mail('')), false);   // an empty field that may stay empty
  assert.equal(isWrong({ type: 'text', value: 'sam@gmailcom', checkValidity: () => true }), false);
});

test('a field is named by the words of its label, never by what stands in it', () => {
  type B = { nodeName: string; nodeValue: string | null; childNodes: B[] };
  const t = (v: string): B => ({ nodeName: '#text', nodeValue: v, childNodes: [] }), el = (nodeName: string, ...childNodes: B[]): B => ({ nodeName, nodeValue: null, childNodes });
  const named = (label: B | null, aria: string | null = null) => fieldName({ name: 'x', labels: label ? [label] : [], getAttribute: () => aria });
  const list = el('SELECT', el('OPTION', t('Choose')), el('OPTION', t('INV-000001: 100.00 due')));
  assert.equal(named(el('LABEL', el('SPAN', t('It is for')), list)), 'It is for');
  assert.equal(named(el('LABEL', t('Status '), list)), 'Status', 'words without a span');
  assert.equal(named(el('LABEL', t('Full text'), el('TEXTAREA', t('All that was written before')))), 'Full text');
  assert.equal(named(el('LABEL', el('INPUT'), t(' '), el('SPAN', t('I agree to the '), el('A', t('terms'))))), 'I agree to the terms');
  assert.equal(named(el('LABEL', list), 'Country'), 'Country'); assert.equal(named(null, 'Country'), 'Country'); assert.equal(named(null), 'x');
});
