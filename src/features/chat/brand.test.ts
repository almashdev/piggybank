import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asks } from './asks.ts';

test('plain code answers only a message that holds every word of the question (REQ-142)', () => {
  assert.ok(asks('How do I add money?').test('Hi, how can I add some money'));
  assert.ok(!asks('How do I add money?').test('Please add me to the list'));
});
