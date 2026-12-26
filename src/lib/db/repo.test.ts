import test from 'node:test';
import assert from 'node:assert/strict';
import { DbError, dbMessage } from './repo.ts';

test('a rule the database raised with its own wording reaches the person, whatever code it used', () => {
  for (const code of ['42501', '22023', 'P0001', 'P0002']) assert.equal(dbMessage(new DbError('Pick a time in the future.', code)), 'Pick a time in the future.');
});
test('anything else is a plain sentence, never the driver text', () => {
  assert.equal(dbMessage(new DbError('relation "x" is broken', 'XX000')), 'Something went wrong. Try again.');
  assert.equal(dbMessage(new DbError('duplicate key value violates', '23505')), 'That already exists.');
  assert.equal(dbMessage(new DbError('duplicate key value violates unique constraint "promo_code_pkey"', '23505')), 'That code is used already. Choose another one.');
  assert.equal(dbMessage(new DbError('That email already belongs to an investor.', '23505', 'exec_stmt_raise')), 'That email already belongs to an investor.');
  assert.equal(dbMessage(undefined), 'Something went wrong. Try again.');
});
test('a value the table refuses names the box, never the rule', () => {
  const check = (t: string, c: string) => dbMessage(new DbError(`new row for relation "${t}" violates check constraint "${t}_${c}_check"`, '23514'));
  assert.equal(check('seo_fact', 'subject'), 'Check the subject: it is empty, too short, too long or not in the right form.');
  assert.match(check('business', 'from_local'), /^Check the part before the @:/);
  assert.match(check('job_posting', 'title'), /^Check the title:/);
  assert.equal(check('pay_address', 'token_hash'), 'One of the boxes is empty or not in the right form. Check each one and try again.');
  assert.equal(dbMessage(new DbError('new row for relation "bill" violates check constraint "bill_check1"', '23514')), 'One of the boxes is empty or not in the right form. Check each one and try again.');
  assert.equal(dbMessage(new DbError('null value in column "body" of relation "incident_update" violates not-null constraint', '23502')), 'Fill in the body.');
  assert.equal(dbMessage(new DbError('invalid input syntax for type numeric: "z"', '22P02')), '"z" is not a number.');
  assert.equal(dbMessage(new DbError('invalid input syntax for type uuid: "z"', '22P02')), 'One of the boxes is empty or not in the right form. Check each one and try again.');
  assert.equal(dbMessage(new DbError('invalid input syntax for type date: "tomorrowish"', '22007')), 'That is not a date we can read. Use the form 2026-12-31.');
});
