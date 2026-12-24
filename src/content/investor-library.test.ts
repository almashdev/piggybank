import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { LIBRARY, READING } from './investor-library.ts';

test('the four documents the invitation names can be read', () => {
  assert.deepEqual(READING.map((d) => d.slug), ['business-plan', 'forecast', 'features', 'pitch-deck']);
});
test('every table with money or people in it says to confirm or names its source, and sources exist', () => {
  for (const d of LIBRARY) for (const p of d.parts) {
    const cells = (p.table?.rows ?? []).flatMap((r) => r.slice(1));
    if (!p.source && cells.length) assert.ok(cells.every((c) => !/^\$?\d/.test(c)), `${d.title}, ${p.h}: a number without a source`);
    for (const f of p.source?.match(/docs\/[\w/.-]+\.md/g) ?? []) assert.ok(existsSync(new URL(`../../${f}`, import.meta.url)), `${f} is not there`);
    for (const r of p.table?.rows ?? []) assert.equal(r.length, p.table!.head.length, `${d.title}, ${p.h}`);
  }
});
