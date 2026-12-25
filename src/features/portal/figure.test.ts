import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { longestWord } from './figure.ts';

test('the longest word of a figure', () => {
  assert.equal(longestWord('$123,456.78'), 11); assert.equal(longestWord('none yet'), 4); assert.equal(longestWord(1204), 4); assert.equal(longestWord(''), 1); assert.equal(longestWord(null), 4);
});
test('every size of a tile figure is a largest size: the width of the tile and the length decide below it', () => {
  const css = ['src/app/globals.css', 'src/styles/team.css', 'src/styles/growth.css', 'src/styles/comms.css'].map((f) => readFileSync(new URL(`../../../${f}`, import.meta.url), 'utf8')).join('\n');
  const rules = [...css.matchAll(/([^{}]*\.tiles? b[^{}]*)\{([^}]*)\}/g)].map((m) => m[2]!);
  assert.ok(rules.length >= 5);
  assert.deepEqual(rules.filter((r) => /font-size/.test(r)).length, 1);
  assert.match(rules.find((r) => /font-size/.test(r))!, /font-size: max\(0\.75rem, min\(var\(--fig, 1\.75rem\), calc\(100cqi \/ \(var\(--n, 4\) \* 0\.62\)\)\)\)/);
});
