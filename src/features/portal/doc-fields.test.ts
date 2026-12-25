import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fieldsOf } from './doc-fields.ts';
test('a document asks for its own fields once, in order, and never for the ones we fill', () => {
  assert.deepEqual(fieldsOf('# Offer\nDear {{name}}, you start on {{ start_date }} as {{role}}. {{role}}. {{date}}'), ['start_date', 'role']);
  assert.deepEqual(fieldsOf('No fields {here}'), []);
});
