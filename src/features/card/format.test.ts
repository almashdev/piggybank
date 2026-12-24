import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell } from './format.ts';

test('a cell that could run in a spreadsheet is made text; a plain number stays a number', () => {
  for (const x of ['=1+1', '+1', '-2+3', '-1|cmd', '-5 USD', '@SUM(A1)', '\t=1']) assert.equal(csvCell(x), `"'${x}"`);
  for (const x of ['-12.50', '-3', '7.00']) assert.equal(csvCell(x), `"${x}"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""');
});
