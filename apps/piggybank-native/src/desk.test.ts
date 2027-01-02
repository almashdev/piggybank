import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASIDE, CHANNELS, LEAD_FORMS, LEAD_SOURCES, cameFrom, channelWords, KIND, SHOW, addDays, clip, dayOf, deskScreen, dueIs, holderName, isLate, nextUp, pageName, todoOrder, waited, weekOf, workWhen, type Thread, type Todo, type Work } from './desk.ts';
import * as webInbox from '../../../src/features/portal/inbox.ts';
import * as webWeek from '../../../src/features/social/week.ts';

const read = (p: string) => readFileSync(new URL(`../../../src/${p}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-26T15:00:00Z'), ago = (min: number) => new Date(NOW - min * 60000).toISOString();
const T = (x: Partial<Thread>): Thread => ({ channel: 'chat', ref: 'a', who: 'A', line: null, last_at: ago(1), since: ago(1), due: null, status: 'open', owner: null, mine: false, ...x });

test('the working list has the words, the filters and the waits of the website', () => {
  const page = read('app/staff/page.tsx');
  for (const [k, l] of Object.entries(KIND)) assert.ok(page.includes(`${k}: '${l}'`), k);
  for (const [k, l] of SHOW) assert.ok(page.includes(`['${k}', '${l}'`), l);
  assert.deepEqual([waited(ago(5), NOW), waited(ago(125), NOW), waited(ago(3000), NOW), waited(null)], ['5 min', '2 h', '2 days', '']);
  const w = { since: ago(180), due: null, late: false };
  assert.equal(workWhen(w, NOW), 'waiting 3 h');
  assert.match(workWhen({ ...w, due: ago(60), late: true }, NOW), /^due (?!.*waiting)/);
  assert.match(workWhen({ ...w, due: ago(-60) }, NOW), /^due .*, waiting 3 h$/);
  assert.equal(workWhen({ ...w, due: '2026-12-25T05:00:00Z', late: true }, NOW), 'due Dec 24');   // the end of the day that was chosen
  const rows = [{ late: true }, { money: true }, { action: 'Reply' }, { kind: 'lead' }] as unknown as Work[];
  assert.deepEqual(SHOW.map(([, , f]) => rows.filter(f).length), [4, 1, 1, 1, 1]);
});
test('the inbox: the channels of the website, each opens the screen that answers it, and who is next', () => {
  assert.deepEqual(CHANNELS, webInbox.CHANNELS);
  assert.deepEqual(ASIDE, webInbox.ASIDE);
  assert.deepEqual(LEAD_FORMS, webInbox.LEAD_FORMS); assert.deepEqual(LEAD_SOURCES, webInbox.LEAD_SOURCES);
  for (const f of ['cameFrom', 'channelWords'] as const) assert.equal(String(webInbox[f]), String({ cameFrom, channelWords }[f]));
  assert.deepEqual((Object.keys(CHANNELS) as Array<keyof typeof CHANNELS>).map((c) => deskScreen(c, '7').name), ['StaffInboxItem', 'StaffMailItem', 'StaffChatItem', 'StaffCardholdersItem', 'StaffCases', 'StaffSocial', 'StaffLeadsItem']);
  const rows = [T({ ref: '1' }), T({ ref: '2' }), T({ ref: '3', since: null }), T({ ref: '4', channel: 'case' })];
  assert.equal(nextUp(rows, 'chat', '1')?.ref, '2');
  assert.equal(nextUp(rows, 'chat', '2')?.ref, '4');   // the answered one is passed over
  assert.equal(nextUp(rows, 'case', '4')?.ref, '1');   // the last one goes back to the longest wait
  assert.equal(nextUp(rows, 'chat', 'gone')?.ref, '1');
  assert.equal(nextUp([rows[0]!], 'chat', '1'), null);
  assert.equal(nextUp([T({ ref: '1', refs: ['chat:1', 'support:9'] }), T({ ref: '2' })], 'support', '9')?.ref, '2');   // another conversation of the same person is not the next person
});
test('to-dos: late by the Toronto day, late ones first, then the due day, then the newest', () => {
  const t = (id: string, due: string | null, created_at = ago(1), done_at: string | null = null): Todo => ({ id, title: id, url: null, source: 'x', due, created_at, done_at, held: null });
  assert.equal(isLate(t('a', '2026-12-25'), NOW), true); assert.equal(isLate(t('a', '2026-12-26'), NOW), false); assert.equal(isLate(t('a', '2026-12-25', ago(1), ago(0)), NOW), false);
  assert.equal(isLate(t('a', '2026-12-26'), Date.parse('2026-12-27T03:00:00Z')), false);   // still the 26th in Toronto
  assert.deepEqual([t('old', null, ago(9)), t('new', null), t('soon', '2026-12-27'), t('late', '2026-12-20')].sort(todoOrder).map((x) => x.id), ['late', 'soon', 'new', 'old']);
  assert.deepEqual(['late', 'today', 'later', 'none', ''].map((v) => dueIs(t('a', '2026-12-26'), v, NOW)), [false, true, false, false, true]);
});
test('a cardholder and a page have the same name as on the website', () => {
  assert.equal(holderName({ email: null, telegram: 'life_test' }), '@life_test'); assert.equal(holderName({ email: 'a@example.test', telegram: 'x' }), 'a@example.test');
  assert.equal(holderName({ email: null, erased_at: ago(1) }), 'Deleted account'); assert.equal(holderName({ email: null }), 'Telegram cardholder'); assert.equal(holderName({ email: null, merged_into: 'x' }), 'Joined account'); assert.equal(holderName({ email: null, merged_into: 'x', erased_at: ago(1) }), 'Deleted account');
  assert.equal(pageName('/'), 'Home page'); assert.equal(pageName('/fees'), '/fees'); assert.equal(pageName(null, 'Chat'), 'Chat');
  assert.equal(clip('one two three', 9), 'one two...'); assert.equal(clip('short'), 'short');
});
test('the weeks of the social queue are the website\'s', () => {
  for (const d of ['2026-12-21T12:00:00Z', '2026-12-27T18:00:00Z', '2027-01-01T15:00:00Z']) assert.equal(weekOf(d), webWeek.weekOf(d));
  assert.equal(addDays('2026-12-28', 7), webWeek.addDays('2026-12-28', 7)); assert.equal(dayOf('2026-12-21', true), webWeek.dayOf('2026-12-21', true));
});
