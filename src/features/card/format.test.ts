import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, pts, usd } from './format.ts';

test('money is shown one way, long numbers included', () => {
  assert.equal(usd(123456789), '$1,234,567.89');
  assert.equal(usd(-4218), '-$42.18');
  assert.equal(usd(0), '$0.00');
  assert.equal(pts(1234567), '1,234,567');
});
test('a CSV cell cannot run as a formula', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('-42.18'), '"-42.18"');
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`);
});
