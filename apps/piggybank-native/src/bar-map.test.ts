import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layBar, layItems, planFor, unnamed } from '@almash/kit/src/native-app/bar-map.ts';
import { BAR_MAP, mapFor, pathOf, sideOf } from './bar-map.ts';
import { GROWTH_SCREENS } from './growthRole.ts';
import { TITLES } from './titles.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url).pathname, 'utf8');
const tabs = ['public', 'account', 'staff', 'admin', 'investor'].flatMap((f) => {
  const s = read(`./portals/${f}.tsx`);
  return s.split('PortalDef = ').slice(1).flatMap((part) => { const id = /\{ id: '(\w+)'/.exec(part)![1]!; return [...part.slice(part.indexOf('tabs:')).matchAll(/\{ id: '(\w+)'|tab\('(\w+)'/g)].map((m) => `${id}:${m[1] ?? m[2]}`); });
});
const all = (p: { lead?: string[]; main: string[]; more?: string[] }) => [...(p.lead ?? []), ...p.main, ...(p.more ?? [])];

test('every tab and every screen has its buttons on purpose', () => {
  assert.ok(tabs.length >= 26, tabs.join(' '));
  assert.deepEqual(unnamed(BAR_MAP, [...tabs, 'gate', ...Object.keys(TITLES).map(pathOf)]), []);
  // no plan for a tab that is gone
  assert.deepEqual(Object.keys(BAR_MAP).filter((k) => k.includes(':') && !tabs.includes(k)), []);
});
test('what the bar had before is still there: the change of portal on every tab, the chat and the sign-in on every public one', () => {
  for (const t of tabs) assert.deepEqual(planFor(BAR_MAP, { tab: t }).lead, ['portals'], t);
  for (const t of tabs.filter((x) => x.startsWith('explore:'))) assert.deepEqual(layBar(planFor(BAR_MAP, { tab: t }), () => true, true).main, ['signin', 'chat', 'search'], t);
  for (const t of tabs.filter((x) => /^(team|admin):/.test(x))) assert.ok(layBar(planFor(BAR_MAP, { tab: t }), (k) => k !== 'primary' && k !== 'filter', true).main.includes('alerts'), t);
});
test('on a phone and in half a window at most three buttons stand in the bar, so the title has room, and none is lost', () => {
  for (const column of [382, 391, 402, 440]) for (const at of [...tabs.map((tab) => ({ tab })), ...Object.keys(TITLES).map((n) => ({ path: pathOf(n) }))]) for (const lead of [true, false]) {
    const tab = 'tab' in at, has = (k: string) => k !== 'page' && (k !== 'portals' || lead);
    const narrow = layBar(planFor(mapFor(column, lead), at), has, tab), wide = layBar(planFor(BAR_MAP, at), has, tab);
    assert.ok(Number(lead) + narrow.main.length + Number(!!narrow.more.length) <= 3, JSON.stringify([at, lead, narrow]));
    assert.deepEqual([...narrow.lead, ...narrow.main, ...narrow.more].sort(), [...wide.lead, ...wide.main, ...wide.more].sort());
  }
  assert.equal(mapFor(783, true), BAR_MAP);
  // unread alerts: their number is seen on every tab of the team
  for (const tab of tabs.filter((x) => /^(team|admin):/.test(x))) assert.deepEqual(layBar(planFor(mapFor(382, true, true), { tab }), () => true, true).main, ['alerts'], tab);
});
test('there is no phone line: no screen has a Call button', () => {
  for (const [k, p] of Object.entries(BAR_MAP)) for (const b of ['call', 'callthem']) assert.ok(!all(p).includes(b), `${k} ${b}`);
  assert.doesNotMatch(read('./bar.tsx') + read('./shell.tsx'), /phone:|tel:/);
});
test('a customer and a visitor never see a button of the team, and a page has none for itself', () => {
  for (const [k, p] of Object.entries(BAR_MAP)) if (k !== 'tab' && sideOf(k.startsWith('/') ? { path: k } : { tab: k }) !== 'team') for (const b of ['todo', 'alerts', 'bug']) assert.ok(!all(p).includes(b), `${k} ${b}`);
  for (const [s, b] of [['StaffAlerts', 'alerts'], ['StaffTodos', 'todo'], ['StaffSearch', 'search'], ['StaffGuide', 'help'], ['StaffBug', 'bug'], ['Support', 'help'], ['Search', 'search']] as const) assert.ok(!all(planFor(BAR_MAP, { path: pathOf(s) })).includes(b), s);
});
test('a button nobody has draws nothing: no empty round button on an iPhone', () => {
  const laid = layItems(planFor(BAR_MAP, { tab: 'explore:home' }), [], { portals: null, signin: null, chat: null, search: { label: 'Search' } }, true, false);
  assert.deepEqual(laid, { lead: [], main: [{ label: 'Search' }], more: [] });
});
test('a growth person gets the guide and the bug report, not the pages of the desk', () => {
  assert.match(read('./shell.tsx'), /mayOpen\(staff\.role, screen\)/);
  for (const s of ['StaffGuide', 'StaffBug', 'StaffBugReport']) assert.ok(GROWTH_SCREENS.includes(s), s);
  for (const s of ['StaffTodos', 'StaffAlerts', 'StaffSearch']) assert.ok(!GROWTH_SCREENS.includes(s), s);
});
