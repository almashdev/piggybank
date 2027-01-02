import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inTurn } from './turn.ts';

test('a file of a carousel does not pass an earlier one that is still to go', async () => {
  const jobs = [{ born: 1, state: 'waiting' }, { born: 2, state: 'sending' }];
  const sent: number[] = [];
  const send = inTurn(() => ({ group: () => jobs as never, wake: () => {} }), async (j) => { sent.push(j.born); return {}; });
  const go = (born: number) => send({ born, group: 'g' } as never, {} as never);
  await assert.rejects(go(2));
  jobs[0]!.state = 'refused';   // it holds nobody up
  await go(2);
  assert.deepEqual(sent, [2]);
});
