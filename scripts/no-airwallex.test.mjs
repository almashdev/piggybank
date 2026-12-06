// REQ-072: PiggyBank has no Airwallex at all (owner, Dec 6). Fails when the word appears in the repository's own files
// (code, settings, env examples, docs, migrations) or when anything imports the kit payments module that carries the adapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const SELF = new Set(['scripts/no-airwallex.test.mjs', 'docs/owner/requirements.md']);
const files = execSync('git ls-files -z', { encoding: 'utf8' }).split('\0').filter((f) => f && !SELF.has(f) && !/package-lock\.json$/.test(f));

test('no file names Airwallex', () => {
  const hits = files.filter((f) => { try { return /airwallex/i.test(readFileSync(f, 'utf8')) || /airwallex/i.test(f); } catch { return false; } });
  assert.deepEqual(hits, [], `Airwallex must not appear in PiggyBank (REQ-072): ${hits.join(', ')}`);
});

test('nothing imports the kit payments module', () => {
  const hits = files.filter((f) => /\.(ts|tsx|mjs|js)$/.test(f) && /@almash\/kit\/payments/.test(readFileSync(f, 'utf8')) && f !== 'scripts/no-airwallex.test.mjs');
  assert.deepEqual(hits, [], `PiggyBank takes no card payments through the kit payments module: ${hits.join(', ')}`);
});
