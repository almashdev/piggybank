import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldProblem, isWrong, type Checked } from './field-problem.ts';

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
