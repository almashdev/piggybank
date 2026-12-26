import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardToken, endsNow, setViewing, viewing } from './view.ts';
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
test('a session that ends counts only for the pages that use it now', () => {
  assert.equal(endsNow('Bearer own'), true);
  setViewing({ id: 'a', name: 'a@example.test', token: 'view2' });
  assert.equal(endsNow('Bearer view2'), true);
  assert.equal(endsNow('Bearer own'), false);
  setViewing(null);
  assert.equal(endsNow('Bearer view2'), false, 'a late answer to the closed view leaves the person signed in');
  assert.equal(endsNow('Bearer own'), true);
});
