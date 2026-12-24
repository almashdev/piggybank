import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STALE_BUILD, recoveryFor, reloadIfStale } from './recover.ts';
import { isAppReport } from './app-report.ts';

test('a page of an older deploy or a server render that failed reloads once a minute at most', () => {
  assert.equal(recoveryFor({ message: 'Server Action "abc" was not found on the server.' }, 0, 100_000), 'reload');
  assert.equal(recoveryFor({ message: 'ChunkLoadError: Loading chunk 12 failed.' }, 0, 100_000), 'reload');
  assert.equal(recoveryFor({ message: 'Minified React error #441' }, 0, 100_000), 'reload');
  assert.equal(recoveryFor({ message: 'Failed to find Server Action "x"' }, 90_000, 100_000), 'none');
  assert.equal(recoveryFor({ message: 'Cannot read properties of undefined' }, 0, 100_000), 'none');
});
test('outside the browser nothing reloads', () => {
  assert.ok(STALE_BUILD.test('UnrecognizedActionError'));
  assert.equal(reloadIfStale(new Error('Failed to find Server Action "x"')), false);
});
test('an error report of our phone app is told from any other call with the same web library name', () => {
  assert.equal(isAppReport({ kind: 'client_error', message: 'App 1.0.0 android: TypeError: x is not a function' }), true);
  assert.equal(isAppReport({ kind: 'client_error', message: 'App 1.0.0 ios: Unknown error' }), true);
  assert.equal(isAppReport({ kind: 'client_error', message: 'TypeError: x is not a function' }), false);
  assert.equal(isAppReport({ kind: 'page_view', message: 'App 1.0.0 android: x' }), false);
  assert.equal(isAppReport(null), false);
});
