import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointsFor, pointsValue } from './points.ts';

test('points are worth half a cent, 1.25 times more on concierge orders', () => {
  assert.equal(pointsValue(2000, 0.5), 1000);
  assert.equal(pointsValue(2001, 0.5), 1000);
  assert.equal(pointsValue(2000, 0.625), 1250);
  assert.equal(pointsFor(2500, 0.625), 4000);
  assert.equal(pointsFor(2501, 0.625), 4002);
});
