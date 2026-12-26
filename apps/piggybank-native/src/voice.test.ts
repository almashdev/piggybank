import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spoken } from './voice.ts';

test('voice fills words, dates and choices, never a secret, a code or a wallet address', () => {
  const f = (label: string, kind?: string, options?: Array<[string, string]>) => ({ key: label, label, kind, options });
  const got = spoken([f('Name'), f('Note', 'long'), f('Points', 'digits'), f('Day', 'date'), f('Kind', 'select', [['', 'Any'], ['a', 'Audit']]), f('Password'), f('Wallet address'), f('Promo code'), f('Page', 'url'), f('On', 'check')], (x) => x.key);
  assert.deepEqual(got.map((x) => [x.id, x.kind]), [['Name', 'text'], ['Note', 'long'], ['Points', 'number'], ['Day', 'date'], ['Kind', 'select']]);
  assert.deepEqual(got[4]!.options, [{ value: 'a', label: 'Audit' }]);
});
