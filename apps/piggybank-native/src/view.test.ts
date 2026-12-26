import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardToken, setViewing, viewing } from './view.ts';
import { limitFor } from './net.ts';

test('the card pages ask as the person looked at while a view lasts, and as the phone\'s own person before and after', async () => {
  const token = cardToken(async () => 'own');
  assert.equal(await token(), 'own');
  setViewing({ id: 'a', name: 'a@example.test', token: 'view' });
  assert.equal(await token(), 'view');
  assert.equal(viewing()?.id, 'a');
  setViewing(null);
  assert.equal(await token(), 'own');
  assert.equal(await cardToken(async () => null)(), null);
});
test('starting a view is a write: it is in the audit log, so it is not asked again by itself', () => { assert.equal(limitFor('https://x.test/api/m/v1/staff/view-as', 'POST').write, true); });
