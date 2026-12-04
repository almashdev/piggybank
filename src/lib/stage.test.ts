import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { simulatorAllowed, stageOf } from './stage.ts';

test('the simulator is never available in production, whatever is switched on', () => {
  assert.equal(stageOf({ NODE_ENV: 'production' }), 'production');
  assert.equal(stageOf({ NODE_ENV: 'production', PB_STAGE: 'anything' }), 'production');
  assert.equal(simulatorAllowed(stageOf({ NODE_ENV: 'production', PB_SIMULATOR: '1' } as never), 'fake'), false);
  assert.equal(simulatorAllowed('production', 'fake'), false);
  assert.equal(simulatorAllowed('staging', 'fake'), true);
  assert.equal(simulatorAllowed('dev', 'fake'), true);
  assert.equal(simulatorAllowed('staging', 'live'), false);
  assert.equal(stageOf({ NODE_ENV: 'production', PB_STAGE: 'staging' }), 'staging');
});
test('no production switch for the simulator is left in the code', () => {
  const src = readFileSync(new URL('../server/card.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /PB_SIMULATOR/);
  assert.match(src, /simulatorAllowed\(stageOf\(\)/);
});
