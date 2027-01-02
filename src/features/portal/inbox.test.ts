import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { cameFrom, channelWords, inboxHref, LEAD_FORMS, LEAD_SOURCES, parseOpen } from './inbox.ts';

test('only a real conversation opens', () => {
  assert.deepEqual(parseOpen('telegram:555010077'), { channel: 'telegram', ref: '555010077' });
  assert.deepEqual(parseOpen('case:00000000-0000-4000-8000-000000000001'), { channel: 'case', ref: '00000000-0000-4000-8000-000000000001' });
  assert.equal(parseOpen('email:00000000-0000-4000-8000-000000000001')?.channel, 'email');
  assert.equal(parseOpen('lead:00000000-0000-4000-8000-000000000001')?.channel, 'lead');
  for (const bad of [undefined, '', 'telegram:abc', 'chat:1', 'email:1', 'toString:1', 'case:x y']) assert.equal(parseOpen(bad), null, String(bad));
});
test('the address keeps the filter and leaves out what is the default', () => {
  assert.equal(inboxHref({}), '/staff/inbox');
  assert.equal(inboxHref({ show: 'waiting', open: 'telegram:1' }), '/staff/inbox?open=telegram:1');
  assert.equal(inboxHref({ show: 'all', channel: 'chat' }), '/staff/inbox?show=all&channel=chat');
  assert.equal(inboxHref({ q: 'top up', open: 'telegram:1' }), '/staff/inbox?q=top+up&open=telegram:1');
});
test('every form and source of a lead has a plain name', () => {
  const root = new URL('../../../', import.meta.url), files = (dir: string, end: RegExp): string[] => readdirSync(new URL(dir, root), { recursive: true }).map(String).filter((f) => end.test(f) && !/\.test\./.test(f)).map((f) => readFileSync(new URL(`${dir}/${f}`, root), 'utf8'));
  const code = [...files('src', /\.tsx?$/), ...files('apps/piggybank-native/src', /\.tsx?$/)].join('\n'), sql = files('db/migrations', /\.sql$/).join('\n'), forms = new Set<string>();
  const take = (text: string, re: RegExp) => { for (const m of text.matchAll(re)) forms.add(m[1]!); };
  take(code, /<LeadForm\b[^>]*?\bform="([^"]+)"/g); take(code, /t: 'form', form: '[^']+', as: '([^']+)'/g); take(code, /body\.form, \d+\) \|\| '([^']+)'/g); take(code, /b\.as \?\? \(b\.form === 'lead' \? '([^']+)'/g); take(code, /b\.as \?\? \(b\.form === 'lead' \? '[^']+' : '([^']+)'/g);
  for (const m of sql.matchAll(/lead_capture\((?:p \|\| )?jsonb_build_object\(([^;]*?)\);/g)) take(m[1]!.replace(/'source', '[a-z_]+'/, ''), /'form', '([a-z_]+)'/g);
  take(sql, /insert into pb\.lead \([^)]*\bsource, form\b[^)]*\)\s*values \([^;]*?'(?:form|telegram|email|game|staff)', '([a-z_]+)'/g); take(sql, /values \([^;]*?'unfinished_form', p\.about, '([a-z_]+)'/g);
  assert.ok(['home', 'contact', 'licensing', 'licensing_call', 'chat', 'game', 'bot', 'inbox', 'unfinished'].every((f) => forms.has(f)), `the search lost one: ${[...forms].join(' ')}`);
  assert.deepEqual([...forms].filter((f) => !LEAD_FORMS[f]), [], 'name these in LEAD_FORMS (src/features/portal/inbox.ts and apps/piggybank-native/src/desk.ts)');
  const sources = [...sql.matchAll(/lead_source_check check \(source in \(([^)]*)\)/g)].at(-1)![1]!.match(/[a-z_]+/g)!;
  assert.deepEqual(sources.filter((x) => !LEAD_SOURCES[x]), [], 'name these in LEAD_SOURCES');
  assert.equal(cameFrom({ source: 'form', form: 'licensing_call' }), 'Call booking'); assert.equal(cameFrom({ source: 'form', form: 'somebody_typed_this' }), 'Website form'); assert.equal(cameFrom({ source: 'staff' }), 'Added by the team');
});
test('a row of Social says its platform', () => {
  assert.equal(channelWords({ channel: 'social', place: 'Instagram' }), 'Instagram'); assert.equal(channelWords({ channel: 'social' }), 'Social'); assert.equal(channelWords({ channel: 'support', also: ['telegram'] }), 'Support, Telegram');
});
