import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyList, listHref, pageOf, toCsv, type ListRules } from './list-query.ts';

interface R { n: string; v: number | null; s: string }
const rows: R[] = [{ n: 'Beta', v: 10, s: 'new' }, { n: 'alpha', v: 9, s: 'won' }, { n: 'Gamma', v: null, s: 'new' }];
const rules: ListRules<R> = { cols: [{ label: 'Name', text: (r) => r.n, sort: 'name' }, { label: 'Value', text: (r) => r.v, sort: 'value' }], filters: [{ name: 'state', label: 'State', options: [['new', 'New'], ['won', 'Won']], test: (r, v) => r.s === v }] };
const names = (x: R[]) => x.map((r) => r.n).join(',');
test('search, filter and sort come from the address', () => {
  assert.equal(names(applyList(rows, rules, { q: 'BET' })), 'Beta');
  assert.equal(names(applyList(rows, rules, { state: 'new' })), 'Beta,Gamma');
  assert.equal(names(applyList(rows, rules, { state: 'unknown' })), 'Beta,alpha,Gamma');
  assert.equal(names(applyList(rows, rules, { sort: 'name' })), 'alpha,Beta,Gamma');
});
test('numbers sort as numbers and empty values stay last both ways', () => {
  assert.equal(names(applyList(rows, rules, { sort: 'value' })), 'alpha,Beta,Gamma');
  assert.equal(names(applyList(rows, rules, { sort: '-value' })), 'Beta,alpha,Gamma');
});
test('a list shows 50 rows a page and a page out of range is the nearest one', () => {
  const many = Array.from({ length: 120 }, (_, i) => i);
  assert.deepEqual([pageOf(many, {}).rows.length, pageOf(many, { page: '3' }).rows.length, pageOf(many, { page: '99' }).page, pageOf(many, { page: 'x' }).page], [50, 20, 3, 1]);
});
test('a new filter goes back to page 1 and keeps the rest', () => {
  assert.equal(listHref('/x', { status: 'open', page: '3', q: 'a b' }, { state: 'new' }, ['status', 'q', 'page', 'state']), '/x?status=open&q=a+b&state=new');
  assert.equal(listHref('/x', { page: '3' }, { page: '2' }, ['page']), '/x?page=2');
});
test('a CSV cell never runs as a formula', () => {
  assert.equal(toCsv([{ n: '=1+1', v: -5, s: '' }], rules.cols), '"Name","Value"\r\n"\'=1+1","-5"\r\n');
  assert.ok(toCsv([{ n: '-1+cmd', v: 1, s: '' }], rules.cols).includes('"\'-1+cmd"'));
});
