import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MENU, currentItem, menuFor } from './menu.ts';

test('every menu entry is a page that exists, once', () => {
  const app = new URL('../../app', import.meta.url).pathname, seen = new Set<string>();
  for (const i of MENU.flatMap((g) => g.items)) {
    assert.ok(existsSync(`${app}${i.h.split('?')[0]}/page.tsx`), `${i.h} has no page`);
    assert.ok(!seen.has(i.h), `${i.h} is listed twice`); seen.add(i.h);
  }
});
test('support sees no Admin page, an admin sees no Team, the super admin sees all', () => {
  const of = (r: string) => menuFor({ role: r }).flatMap((g) => g.items.map((i) => i.h));
  assert.deepEqual(of('support').filter((h) => h.startsWith('/admin')), []);
  assert.ok(of('support').includes('/staff/social') && !of('admin').includes('/staff/social'));
  assert.deepEqual(of('growth'), ['/staff/growth', '/staff/social', '/staff/visitors', '/staff/documents', '/staff/agents', '/staff/townhall', '/staff/notifications', '/staff/guide', '/staff/academy', '/staff/bug-reports', '/staff/passkeys']);
  // two roles: the menu of Support and the growth desk, and still no Admin page (0151)
  const both = menuFor({ role: 'support', roles: ['support', 'growth'] }).flatMap((g) => g.items.map((i) => i.h));
  assert.deepEqual(both.filter((h) => !of('support').includes(h)), ['/staff/growth']);
  for (const h of of('growth')) assert.ok(both.includes(h), h);
  assert.ok(!of('admin').includes('/admin/staff') && of('super_admin').includes('/admin/staff'));
});
test('exactly one entry is the current page', () => {
  const g = menuFor({ role: 'super_admin' });
  assert.equal(currentItem(g, '/staff'), '/staff');
  assert.equal(currentItem(g, '/staff/leads/abc'), '/staff/leads');
  assert.equal(currentItem(g, '/admin/cards', 'view=approvals'), '/admin/cards?view=approvals');
  assert.equal(currentItem(g, '/admin/cards', 'view=rules'), '/admin/cards');
  assert.equal(currentItem(g, '/admin/cards/simulator'), '/admin/cards');
  assert.equal(currentItem(g, '/staff/search'), null);
});
