import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import * as app from './dates.ts';
import * as web from '../../../src/lib/dates.ts';

const TIMES = ['2026-12-31T05:00:00Z', '2026-12-31T15:05:00Z', '2027-01-01T02:00:00Z', '2026-07-01T04:00:00Z', '2026-07-01T03:59:00Z'];
const all = () => TIMES.map((t) => [app.when(t), app.dueWhen(t), app.longDay(t), app.day(t), app.clock(t), app.isoDay(t)]);

test('the app writes a date as the website does', () => {
  for (const t of TIMES) { assert.equal(app.when(t), web.whenToronto(t)); assert.equal(app.dueWhen(t), web.dueToronto(t)); assert.equal(app.longDay(t), web.longDate(t)); }
  assert.equal(app.isoDay('2027-01-01T02:00:00Z'), '2026-12-31');
  assert.equal(app.dueWhen('2026-12-31T05:00:00Z'), 'Dec 30'); assert.equal(app.when('2026-12-24'), 'Dec 24'); assert.equal(app.when('x'), ''); assert.equal(app.when(null), '');
});
test('an iPhone that puts its words together in another way, or says 24:00, and an Android 14 that turns the order around, gets the same dates', () => {
  const was = all(), P = Date.prototype, { toLocaleDateString: d, toLocaleTimeString: t, toLocaleString: s } = P;
  try {
    P.toLocaleDateString = function (...a: any[]) { const w: string = d.apply(this, a as any); return a[0] === 'en-CA' ? w.replace(/(\d+)-(\d+)-(\d+)/, '$2/$3/$1') : w.replace(/\//g, '\u200e/'); }; P.toLocaleTimeString = function (...a: any[]) { return t.apply(this, a as any).replace(/^00/, '24'); };
    P.toLocaleString = () => 'Dec 31 at 00:00';
    assert.deepEqual(all(), was);
  } finally { Object.assign(P, { toLocaleDateString: d, toLocaleTimeString: t, toLocaleString: s }); }
});
test('no page asks the phone for the words of a date', () => {
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(dir, f.name)] : []));
  const bad = files(import.meta.dirname).filter((f) => /month: '(short|long)'|dateStyle|timeStyle|weekday: '|(toLocaleDateString|DateTimeFormat)\('en-CA'/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, [], 'write it with src/dates.ts');
});

test('times are written one way, 14:05: no page takes the kit\'s line with "2:05 p.m."', () => {
  assert.doesNotMatch(readFileSync(join(import.meta.dirname, 'screens/public/PageScreen.tsx'), 'utf8'), /SavedLine/, 'write it with savedAt');
});
