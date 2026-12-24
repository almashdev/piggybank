import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldProblem, type Checked } from './field-problem.ts';

const f = (validity: Partial<Checked['validity']>, o: Partial<Checked> = {}): Checked => ({ name: 'x', type: 'text', value: '', validity: { valueMissing: false, typeMismatch: false, tooShort: false, tooLong: false, patternMismatch: false, rangeUnderflow: false, rangeOverflow: false, stepMismatch: false, badInput: false, ...validity }, ...o });
test('each stop has its own reason', () => {
  assert.equal(fieldProblem(f({ valueMissing: true })), 'fill this in.');
  assert.match(fieldProblem(f({ typeMismatch: true }, { type: 'email' })), /name@example\.com/);
  assert.match(fieldProblem(f({ typeMismatch: true }, { type: 'url' })), /https/);
  assert.equal(fieldProblem(f({ rangeUnderflow: true }, { min: '10' })), 'use 10 or more.');
  assert.equal(fieldProblem(f({ patternMismatch: true })), 'check what you typed.');
});
