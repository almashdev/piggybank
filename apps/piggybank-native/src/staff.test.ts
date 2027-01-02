import test from 'node:test';
import assert from 'node:assert/strict';
import { agentState, cutLine, dueDay, fillReply, firstName, formValues, hasGap, label, leadName, left, torontoStamp, stars, usd, wait, when } from './staff.ts';
import { decode, htmlBlocks } from './html.ts';

test('wait and left read like the site', () => {
  assert.equal(wait(5), '5 min'); assert.equal(wait(125), '2 h 5 min');
  assert.equal(left(-90), 'overdue by 1 h 30 min'); assert.equal(left(45), '45 min left');
});
test('an agent says what is missing first', () => {
  const a = { enabled: false, has_key: true, academy: { sections: 4, passed: 1, trained: false } };
  assert.match(agentState({ ...a, has_key: false }), /key/); assert.match(agentState(a), /1 of 4/); assert.match(agentState({ ...a, enabled: true }), /^Paused/);
  assert.equal(agentState({ enabled: true, has_key: true, academy: { sections: 4, passed: 4, trained: true } }), 'On');
});
test('words and money', () => {
  assert.equal(label('unusual_activity'), 'Unusual activity'); assert.equal(usd(-12345), '-$123.45'); assert.equal(stars(4), '★★★★☆');
  assert.equal(leadName({ name: null, email: null, telegram_username: 'x' }), '@x'); assert.equal(leadName({ name: null, email: null, telegram_username: null }), 'Telegram lead');
  assert.equal(when('nope'), ''); assert.equal(when(null), '');
});
test('formValues converts like the site action', () => {
  const f = [{ name: 'title', required: true, max: 5 }, { name: 'n', kind: 'number' as const }, { name: 'on', kind: 'bool' as const }];
  assert.deepEqual(formValues(f, { title: 'abc', n: '4', on: 'true' }), { ok: true, p: { title: 'abc', n: 4, on: true } });
  assert.equal(formValues(f, { title: '' }).ok, false);
  assert.equal(formValues(f, { title: 'abcdef' }).ok, false);
  assert.equal(formValues(f, { title: 'a', n: 'x' }).ok, false);
  assert.deepEqual(formValues(f, { title: 'a' }), { ok: true, p: { title: 'a', on: false } });
});
test('html entities decode', () => { assert.equal(decode('a &amp; b &lt;x&gt; &#65;'), 'a & b <x> A'); });
test('guide html becomes blocks', () => {
  const b = htmlBlocks('<section><h2 class="gd-h2">Start <b>here</b></h2><p class="gd-p">Open the <b class="gd-ui">Today</b> page &amp; read.</p><ul><li>One</li><li>Two</li></ul><ol start="3"><li><span class="gd-n">3</span><div>Third</div></li></ol><aside class="gd-box gd-box--warn"><span class="gd-lbl">Careful</span><div>Never share a PIN.</div></aside><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><img src="/g/a.webp" alt="Pic"></section>');
  assert.deepEqual(b[0], { k: 'h', level: 2, spans: [{ t: 'Start ' }, { t: 'here', b: true }] });
  assert.equal(b[1]?.k, 'p');
  assert.deepEqual(b.filter((x) => x.k === 'li').map((x) => x.k === 'li' && x.n), [null, null, 3]);
  assert.deepEqual(b.find((x) => x.k === 'box'), { k: 'box', warn: true, label: 'Careful', spans: [{ t: 'Never share a PIN.' }] });
  assert.deepEqual(b.filter((x) => x.k === 'row').map((x) => x.k === 'row' && x.cells), [['A', 'B'], ['1', '2']]);
  assert.deepEqual(b[b.length - 1], { k: 'img', src: '/g/a.webp', alt: 'Pic' });
});
import { routeFor } from './staff.ts';
test('a numbered guide step shows its number once', () => {
  const b = htmlBlocks('<ol><li><span class="gd-n">1</span><div>Sign in</div></li></ol><div class="gd-flow"><span class="gd-n" aria-hidden="true">2</span>Open Today</div>');
  assert.ok(!JSON.stringify(b).includes('1Sign') && !JSON.stringify(b).includes('2Open'), JSON.stringify(b));
});
test('routeFor opens the screen a site link points to', () => {
  assert.deepEqual(routeFor('/staff/leads/7f3a'), { name: 'StaffLeadsItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('https://piggybank.cards/staff/cases?id=abc'), { name: 'StaffCases', params: { id: 'abc' } });
  assert.deepEqual(routeFor('/staff/inbox/-100123'), { name: 'StaffInboxItem', params: { chat: '-100123' } });
  assert.deepEqual(routeFor('/staff/inbox?open=telegram:-100123'), { name: 'StaffInboxItem', params: { chat: '-100123' } });
  assert.deepEqual(routeFor('/staff/inbox?show=all&open=chat%3A7f3a'), { name: 'StaffChatItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('/staff/inbox?open=email:7f3a'), { name: 'StaffMailItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('/staff/inbox?open=support:7f3a'), { name: 'StaffCardholdersItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('/staff/inbox?open=case:7f3a'), { name: 'StaffCases', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('/staff/inbox?open=social:7f3a'), { name: 'StaffSocial', params: { msg: '7f3a' } });
  assert.deepEqual(routeFor('/staff/inbox?open=lead:7f3a'), { name: 'StaffLeadsItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('/staff/cardholders/7f3a?tab=history'), { name: 'StaffCardholdersItem', params: { id: '7f3a', tab: 'history' } });
  assert.deepEqual(routeFor('/staff/inbox?channel=chat'), { name: 'StaffInbox', params: { channel: 'chat' } });
  assert.deepEqual(routeFor('/staff/cardholders/7f3a?tab=money'), { name: 'StaffCardholdersItem', params: { id: '7f3a', tab: 'money' } });
  assert.deepEqual(routeFor('/staff/social?view=inbox'), { name: 'StaffSocial', params: { view: 'inbox' } });
  assert.deepEqual(routeFor('/staff/documents'), { name: 'StaffDocuments', params: {} }); assert.deepEqual(routeFor('/staff/documents/7f3a'), { name: 'StaffDocumentsItem', params: { id: '7f3a' } });
  assert.equal(routeFor('/admin/cards'), null); assert.equal(routeFor('/staff'), null); assert.equal(routeFor(null), null);
});

test('a tapped alert lands on the matching tab', async () => {
  const { tapTab } = await import('./pushTap.ts');
  assert.equal(tapTab('/staff/leads/7'), 'leads'); assert.equal(tapTab('/staff/inbox/9'), 'inbox'); assert.equal(tapTab('/staff/chat'), 'chat');
  assert.equal(tapTab('/staff/todos'), 'today'); assert.equal(tapTab('/staff/cases'), 'more'); assert.equal(tapTab('/admin/usage'), 'today');
});
test('a growth person sees and opens only the pages of the role', async () => {
  const { growthPlace, mayOpen, GROWTH_SCREENS } = await import('./growthRole.ts'), { placeOf } = await import('./links.ts');
  const web = (await import('node:fs')).readFileSync(new URL('../../../src/features/growth/role.ts', import.meta.url), 'utf8');
  const { default: parity } = await import('../parity.json', { with: { type: 'json' } }) as unknown as { default: { pages?: Record<string, string> } & Record<string, unknown> };
  const pages = (parity.pages ?? parity) as Record<string, string>;
  for (const [, page] of web.matchAll(/\['(\/staff\/[a-z-]+)'/g)) { const s = pages[page!]; assert.ok(!s || s.startsWith('none') || GROWTH_SCREENS.includes(s), `${page} ${s}`); }
  assert.equal(mayOpen({ role: 'growth' }, 'StaffCardholders'), false); assert.equal(mayOpen({ role: 'support' }, 'StaffCardholders'), true);
  const at = (u: string) => { const p = placeOf(u); assert.ok(p?.k === 'go'); return growthPlace(p); };
  assert.deepEqual(at('/staff'), { k: 'go', portal: 'team', tab: 'growth' });
  assert.deepEqual(at('/staff/leads'), { k: 'go', portal: 'team', tab: 'growth' });
  assert.deepEqual(at('/staff/visitors'), { k: 'go', portal: 'team', tab: 'visitors' });
  assert.deepEqual(at('/staff/growth'), { k: 'go', portal: 'team', tab: 'growth' });
  assert.deepEqual(at('/staff/growth?view=ai'), { k: 'go', portal: 'team', tab: 'growth', name: 'StaffGrowth', params: { view: 'ai' } });
  assert.equal(mayOpen({ role: 'support' }, 'StaffGrowth'), false); assert.equal(mayOpen({ role: 'admin' }, 'StaffGrowth'), true); assert.equal(mayOpen({ role: 'growth' }, 'StaffTownhall'), true); assert.equal(mayOpen({ role: 'growth' }, 'StaffInbox'), false);
  const both = { role: 'support', roles: ['support', 'growth'] };
  for (const s of ['StaffGrowth', 'StaffInbox', 'StaffLeads', 'StaffSocial']) assert.equal(mayOpen(both, s), true, s);
  assert.equal(at('/staff/social?view=inbox').tab, 'social'); assert.equal(at('/staff/guide').tab, 'more');
});
test('the live map: one dot a place, counts only, nothing for an unknown place', async () => {
  const { dotsOf } = await import('./live-dots.ts');
  const p = (o: object) => ({ lat: 45.5, lng: -73.6, city: 'Montréal', country: 'CA', live: false, level: null, at: '2026-12-24T10:00:00Z', ...o });
  const d = dotsOf([p({}), p({ city: 'Laval', at: '2026-12-22T10:00:00Z' }), p({ live: true, level: 'hot' }), p({ lat: 51.5, lng: -0.1, city: 'London', country: 'GB' }), p({ lat: null, lng: null, city: null })], Date.parse('2026-12-24T12:00:00Z'));
  assert.deepEqual(d.map((x) => [x.name, x.live, x.day, x.hot, Math.round(x.x), Math.round(x.y)]), [['London', 0, 1, 0, 360, 77], ['Montréal', 1, 2, 1, 213, 89]]);
});
test('a saved reply goes under what was typed, and an empty part is seen before it is sent', () => {
  assert.equal(fillReply('', 'Hi {name}, case {case}.', { name: 'Pat', case: 'C-7' }), 'Hi Pat, case C-7.');
  assert.equal(fillReply('Hello', 'Hi {name}', { name: '$&' }), 'Hello\n\nHi $&');
  assert.ok(hasGap(fillReply('', 'Case {case}', { name: 'Pat' }))); assert.ok(!hasGap('Use {this}'));
  assert.deepEqual(['Pat Lee', '', null, 'a@example.test', 'Telegram user'].map(firstName), ['Pat', 'there', 'there', 'there', 'there']);
});
test('a moment fills a date field in Toronto time, also at midnight', () => {
  assert.equal(torontoStamp('2026-12-24T14:30:00Z'), '2026-12-24T09:30'); assert.equal(torontoStamp('2026-07-01T04:00:00Z'), '2026-07-01T00:00');
});
test('a due day and a cut message read as words', () => {
  assert.match(dueDay('2026-12-23'), /Dec 23,? 2026/);
  assert.equal(cutLine('Short.', 140), 'Short.'); assert.equal(cutLine(null, 140), undefined); assert.equal(cutLine('Open Security an', 16), 'Open Security...');
});
test('a typing mistake in an email address is told before it is sent', () => {
  const f = [{ name: 'email', kind: 'email' as const, required: true }];
  assert.deepEqual(formValues(f, { email: 'sam@gmailcom' }), { ok: false, error: 'Missing a dot after the @.' });
  assert.deepEqual(formValues(f, { email: ' sam@example.test ' }), { ok: true, p: { email: 'sam@example.test' } });
});
