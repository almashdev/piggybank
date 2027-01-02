import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// docs/port/catalog.md (REQ-003): each feature of the reference platform has a state, and a proof that is there or a reason.
const ROOT = new URL('../../', import.meta.url);
const rows = readFileSync(new URL('docs/port/catalog.md', ROOT), 'utf8').split('\n').filter((l) => l.startsWith('| ') && !/^\| (Feature|\*\*)/.test(l)).map((l) => l.split(' | ').map((c) => c.replace(/^\| | \|$/g, '').trim()));
test('every feature has a known state, and a file that exists or a reason', () => {
  assert.ok(rows.length > 150, `${rows.length} features`);
  for (const [name, state, why = ''] of rows) {
    assert.ok(['Here', 'Partly', 'Not built', 'Not needed now', 'Does not fit'].includes(state!), `${name}: ${state}`);
    const file = /^`([^`:]+)(?::(\d+))?`/.exec(why), said = why.replace(/^`[^`]*`/, '').trim();
    if (state === 'Here' || state === 'Partly') {
      assert.ok(file && existsSync(new URL(file[1]!, ROOT)), `${name}: ${why}`);
      if (file[2]) assert.ok(readFileSync(new URL(file[1]!, ROOT), 'utf8').split('\n').length >= Number(file[2]), `${name}: line ${file[2]}`);
    }
    if (state !== 'Here') assert.ok(said.length > 10, `${name}: no reason`);
  }
});
