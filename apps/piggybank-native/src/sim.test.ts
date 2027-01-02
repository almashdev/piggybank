import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { placeOf } from './links.ts';
import { drag, innerScreen, sized, spot, trouble, tabSpot, words } from '../scripts/sim/screen.mjs';

// The Simulator pictures (scripts/sim): what a finger looks for on a screen, and that nothing of it reaches a phone build.
const root = join(import.meta.dirname, '..'), flows = join(root, '../../.github/workflows');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const n = (type: string, AXLabel: string, x: number, y: number, width: number, height: number, more: object = {}) => ({ type, role: `AX${type}`, AXLabel, AXValue: null, enabled: true, frame: { x, y, width, height }, children: [], ...more });
const screen = (...children: object[]) => [{ type: 'Application', AXLabel: 'PiggyBank', frame: { x: 0, y: 0, width: 400, height: 800 }, children }];

test('a tab is the one at the edge, not the title with the same word, and its badge is part of its name', () => {
  assert.deepEqual(spot(screen(n('Button', 'More, 3 new', 320, 740, 80, 56), n('StaticText', 'More', 170, 60, 60, 20)), 'More', { tab: true }), { x: 360, y: 768 });
  assert.deepEqual(spot(screen(n('StaticText', 'More', 170, 60, 60, 20), n('Other', 'More', 0, 300, 84, 62)), 'More', { tab: true }), { x: 42, y: 331 });
});
test("the iPhone Duo is filmed on its inner screen, found in simctl's refusal", () => {
  assert.equal(innerScreen('Cannot choose between 2 displays. Specify one with --display:\n    --display=3  LCD-1 (primary-1) 2007x2853\n    --display=1  LCD (primary) 1398x2034\n'), '3');
  assert.equal(innerScreen('Recording started'), null);
});
test('everything the screen says, one line for each thing', () => {
  assert.equal(words(screen(n('StaticText', 'Fees', 0, 0, 9, 9))), 'PiggyBank\nFees');
});
test('a box to type in is found by its label, and never the label itself', () => {
  assert.deepEqual(spot(screen(n('StaticText', 'Email', 20, 100, 60, 20), n('TextField', 'Email', 20, 125, 360, 48)), 'Email', { field: true }), { x: 200, y: 149, bottom: 173, value: '' });
  assert.equal(spot(screen(n('StaticText', 'Email', 20, 100, 60, 20)), 'Email', { field: true }), null);
});
test('what is off the screen, switched off or called something longer is not pressed', () => {
  assert.equal(spot(screen(n('Button', 'Pay', 20, 900, 60, 40), n('Button', 'Pay', 20, 100, 60, 40, { enabled: false }), n('Button', 'Payment', 20, 200, 60, 40)), 'Pay'), null);
  assert.deepEqual(spot(screen(n('Button', 'Team. Change portal', 300, 50, 80, 44)), 'Team'), { x: 340, y: 72 });
});
test('an error on a page is seen, and a good page is not called an error', () => {
  assert.equal(trouble(screen(n('StaticText', 'This page did not open', 0, 0, 10, 10))), 'This page did not open');
  assert.equal(trouble(screen(n('StaticText', '$0.00', 0, 0, 10, 10))), null);
  assert.equal(trouble(screen(n('StaticText', 'Website crash: TypeError: x is undefined for a page', 0, 0, 10, 10))), null);
  assert.equal(trouble(screen(n('StaticText', 'Hello undefined', 0, 0, 10, 10))), 'Hello undefined');
  assert.deepEqual(drag(screen()), [240, 560, 240, 240]);
});
test('no phone build signs a made-up person in: the start page and the server address are changed on the picture Mac only', () => {
  assert.equal(JSON.parse(read('package.json')).main, 'index.ts');
  assert.equal(JSON.parse(read('app.json')).expo.extra.apiBase, 'https://piggybank.cards/api/m/v1');
  assert.match(read('.easignore'), /^scripts\/$/m);
  assert.equal(spawnSync(process.execPath, ['scripts/sim/prepare.mjs'], { cwd: root, env: { ...process.env, CI: '1', EAS_BUILD: 'true' } }).status, 2);
  for (const f of readdirSync(flows)) { const s = readFileSync(join(flows, f), 'utf8'); if (/sim\/prepare/.test(s)) { assert.equal(f, 'apps-native-mac.yml'); assert.doesNotMatch(s, /secrets\.[A-Z]|eas-cli/); } }
});
test('every page the seed names for a person opens its own screen, not the list or tab around it', () => {
  const pages = [...read('scripts/sim/seed.mjs').matchAll(/['`]((?:staff|admin|investor\/read|account)\/[^'`\s]+)['`]/g)].map((m) => m[1]!.replace(/\$\{[^}]+\}/g, '4c7717f4-30aa-4f98-b298-3d150ca539d8'));
  assert.ok(pages.length > 25);
  for (const p of pages) { const at = placeOf(`/${p}`); assert.ok(at?.k === 'go' && at.name && !(p.startsWith('admin/') && at.name === 'StaffAlerts'), p); }
});

test('the finger of the films comes with the kit of the app, and a run without it stops at once', () => {
  for (const f of ['bin/sim-hand.mjs', 'assets/sim-hand/Hand.swift', 'assets/sim-hand/project.yml']) assert.ok(existsSync(join(root, 'node_modules/@almash/kit', f)), f);
  const mac = readFileSync(join(flows, 'apps-native-mac.yml'), 'utf8');
  assert.match(mac, /node_modules\/@almash\/kit" bin\/sim-hand\.mjs assets\/sim-hand\n/); assert.match(mac, /HAND="\$GITHUB_WORKSPACE\/app\/bin\/sim-hand\.mjs"/);
  const r = spawnSync(process.execPath, ['scripts/sim/look.mjs', '--kind', 'iphone', '--app', 'x', '--people', 'http://127.0.0.1:1', '--out', 'x', '--only', 'proofs'], { cwd: root, encoding: 'utf8', env: { ...process.env, HAND: '/nowhere' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /the finger is not at HAND/);
});
test('without a reader, the tabs of the iPhone Duo are found by their place', () => {
  assert.deepEqual([0, 4].map((i) => tabSpot(false, i, 5)), [{ x: 38, y: 618 }, { x: 344, y: 618 }]);
  assert.deepEqual([0, 3].map((i) => tabSpot(true, i, 4)), [{ x: 46, y: 47 }, { x: 46, y: 233 }]);
});

test('a staff form that names no keyboard still gets the keys its label asks for', () => {
  assert.match(read('src/ui/ui.tsx'), /\{\.\.\.typingFor\(p\.label\)\} \{\.\.\.p\} \{\.\.\.labelKeys\(p\)\}/);   // after the field's own props, or "default" wins
});
test('a field for an amount has the key for the decimal point: 0.05 can be typed on an iPhone', () => {
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
  const bad = files.flatMap((f) => [...read(join('src', f)).matchAll(/<Field [^>]*keyboardType="(?:number-pad|numeric)"[^>]*/g)].map((m) => m[0]).filter((t) => /amount|price|dollar|usd|budget|rate|coin|fee/i.test(t)).map(() => f));
  assert.deepEqual(bad, [], 'use decimal-pad');
});

test('the right half of an open iPhone Duo does not change its bar under a finger: the first tap on a button there counts', () => {
  assert.doesNotMatch(read('src/nav.tsx'), /ShouldSetResponderCapture/, 'a page becomes the chosen one after the touch (onTouchEnd), never at its start');
});

test('one tap works while the keyboard is up: every list and page that scrolls hands the tap on', () => {
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
  const bad = files.filter((f) => read(join('src', f)).split('\n').some((l) => /<(ScrollView|FlatList(<T>)?) [^>]*[a-zA-Z]+=/.test(l) && !/keyboardShouldPersistTaps|\{\.\.\.pane\}/.test(l)));
  assert.deepEqual(bad, [], 'add keyboardShouldPersistTaps="handled"');
});

test('a thing in the right half of the open iPhone Duo is found although the reader still gives the folded size', () => {
  const t = [{ type: 'Application', AXLabel: 'PiggyBank', frame: { x: 0, y: 0, width: 466, height: 678 }, children: [n('Slider', 'How many points', 510, 300, 320, 40)] }];
  assert.equal(spot(t, 'How many points'), null);
  const open = sized(t, [['open', '--duration', 1], ['rotate', 'landscape']]);
  assert.deepEqual(spot(open, 'How many points'), { x: 670, y: 320 });
  assert.ok(drag(open)[0] > 951 / 2, 'the finger moves the page, not the list beside it');
  assert.equal(sized(t, [['open'], ['rotate', 'portrait']])[0].frame.width, 669);
  assert.equal(sized(open, [['close']])[0].frame.width, 466);
  assert.equal(sized(t, []), t);
});
