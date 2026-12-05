import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNotes } from '../../../packages/kit/src/whatsnew/notes.ts';
import { STAFF_NOTES } from './notes.ts';

test('the staff release notes are well formed', () => { assert.deepEqual(checkNotes(STAFF_NOTES), []); });
