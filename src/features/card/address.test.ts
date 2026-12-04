import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { addressFrom, openAddress, sealAddress } from './address.ts';

test('a sealed address opens only for the same person, and fits the column format', () => {
  const k = randomBytes(32), a = { name: 'Test Person', line1: '1 Example Street', city: 'Exampletown', region: 'ON', postal: 'A1A 1A1', country: 'CA' };
  const s = sealAddress(k, 'holder-1', a);
  assert.match(s, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.doesNotMatch(s, /Example/);
  assert.deepEqual(openAddress(k, 'holder-1', s), a);
  assert.throws(() => openAddress(k, 'holder-2', s));
});
test('the form takes messy input and names what is missing', () => {
  assert.deepEqual(addressFrom({ name: '  Test   Person ', line1: '1 Example St', city: 'X', postal: 'a1a 1a1', country: 'ca' }), { name: 'Test Person', line1: '1 Example St', city: 'X', region: '', postal: 'A1A 1A1', country: 'CA' });
  assert.deepEqual(addressFrom({ name: '', line1: '', city: 'X', postal: '1', country: 'CA' }), { error: 'Add the name on the parcel, the street address.' });
});
