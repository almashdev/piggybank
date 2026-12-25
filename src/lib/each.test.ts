import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forEachRow } from './each.ts';

test('one row that fails does not stop the others, and the failure is still reported', async () => {
  const done: number[] = [];
  await assert.rejects(forEachRow([1, 2, 3], async (n) => { if (n === 1) throw new Error('file is locked'); done.push(n); }), /file is locked/);
  assert.deepEqual(done, [2, 3]);
  await forEachRow([], async () => { throw new Error('never'); });
});
