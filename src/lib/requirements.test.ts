import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// docs/owner/requirements.md (REQ-013): each instruction has one number, and says how it stands and how it is proven.
const items = readFileSync(new URL('../../docs/owner/requirements.md', import.meta.url), 'utf8').split(/^### /m).slice(1).filter((x) => x.startsWith('REQ-'));
test('each requirement has its own number, a status, a proof, a test and a Done when', () => {
  const ids = items.map((x) => x.slice(0, 7));
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], 'the same number twice');
  for (const x of items) for (const part of ['Status', 'Proof', 'Test', 'Rule', 'Done when']) assert.match(x, new RegExp(`^- ${part}: \\S`, 'm'), `${x.slice(0, 7)} has no ${part}`);
});
