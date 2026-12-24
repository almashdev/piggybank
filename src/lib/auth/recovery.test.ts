import test from 'node:test';
import assert from 'node:assert/strict';
import { holderRecoveryCode } from './recovery.ts';

test('a cardholder recovery code is read however it was typed', () => {
  assert.equal(holderRecoveryCode(' AB12C 34DE5 0f0f0-1a2b3 '), 'ab12c-34de5-0f0f0-1a2b3');
  assert.equal(holderRecoveryCode('ab12c34de5'), 'ab12c-34de5'); // the older, shorter codes keep working
  for (const x of ['', 'ab12c', 'ab12c-34de5-0f0f0', 'zzzzz-zzzzz']) assert.equal(holderRecoveryCode(x), null);
});
