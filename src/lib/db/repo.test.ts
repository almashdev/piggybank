import test from 'node:test';
import assert from 'node:assert/strict';
import { DbError, dbMessage } from './repo.ts';

test('a rule the database raised with its own wording reaches the person, whatever code it used', () => {
  for (const code of ['42501', '22023', 'P0001', 'P0002']) assert.equal(dbMessage(new DbError('Pick a time in the future.', code)), 'Pick a time in the future.');
});
test('anything else is a plain sentence, never the driver text', () => {
  assert.equal(dbMessage(new DbError('relation "x" is broken', 'XX000')), 'Something went wrong. Try again.');
  assert.equal(dbMessage(new DbError('duplicate key value violates', '23505')), 'That already exists.');
  assert.equal(dbMessage(new DbError('That email already belongs to an investor.', '23505', 'exec_stmt_raise')), 'That email already belongs to an investor.');
  assert.equal(dbMessage(undefined), 'Something went wrong. Try again.');
});
