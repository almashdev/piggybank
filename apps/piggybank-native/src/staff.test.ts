import test from 'node:test';
import assert from 'node:assert/strict';
import { formValues, label, leadName, left, stars, usd, wait, when } from './staff.ts';
import { decode, htmlBlocks } from './html.ts';

test('wait and left read like the site', () => {
  assert.equal(wait(5), '5 min'); assert.equal(wait(125), '2 h 5 min');
  assert.equal(left(-90), 'overdue by 1 h 30 min'); assert.equal(left(45), '45 min left');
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
test('routeFor opens the screen a site link points to', () => {
  assert.deepEqual(routeFor('/staff/leads/7f3a'), { name: 'StaffLeadsItem', params: { id: '7f3a' } });
  assert.deepEqual(routeFor('https://piggybank.cards/staff/cases?id=abc'), { name: 'StaffCases', params: { id: 'abc' } });
  assert.deepEqual(routeFor('/staff/inbox/-100123'), { name: 'StaffInboxItem', params: { chat: '-100123' } });
  assert.deepEqual(routeFor('/staff/social?view=inbox'), { name: 'StaffSocial', params: { view: 'inbox' } });
  assert.equal(routeFor('/admin/cards'), null); assert.equal(routeFor('/staff'), null); assert.equal(routeFor(null), null);
});

test('a tapped team alert opens its page, or the alerts list', async () => {
  const { staffTapUrl, tapTarget, holdTap, takeTap } = await import('./pushTap.ts');
  assert.equal(staffTapUrl({ url: '/staff/leads/7' }), '/staff/leads/7');
  assert.equal(staffTapUrl({ url: '/admin/usage' }), '/admin/usage');
  assert.equal(staffTapUrl({ url: '/account' }), null);
  assert.equal(staffTapUrl(null), null);
  assert.deepEqual(tapTarget('/staff/leads/7'), { name: 'StaffLeadsItem', params: { id: '7' } });
  assert.deepEqual(tapTarget('/admin/usage'), { name: 'StaffAlerts', params: {} });
  holdTap('/staff/chat/3');
  assert.equal(takeTap(), '/staff/chat/3'); assert.equal(takeTap(), null);
});

test('a tapped alert lands on the matching tab', async () => {
  const { tapTab } = await import('./pushTap.ts');
  assert.equal(tapTab('/staff/leads/7'), 'leads'); assert.equal(tapTab('/staff/inbox/9'), 'inbox'); assert.equal(tapTab('/staff/chat'), 'chat');
  assert.equal(tapTab('/staff/todos'), 'today'); assert.equal(tapTab('/staff/cases'), 'more'); assert.equal(tapTab('/admin/usage'), 'today');
});

test('the live map: one dot a place, counts only, nothing for an unknown place', async () => {
  const { dotsOf } = await import('./live-dots.ts');
  const p = (o: object) => ({ lat: 45.5, lng: -73.6, city: 'Montréal', country: 'CA', live: false, level: null, at: '2026-12-24T10:00:00Z', ...o });
  const d = dotsOf([p({}), p({ city: 'Laval', at: '2026-12-22T10:00:00Z' }), p({ live: true, level: 'hot' }), p({ lat: 51.5, lng: -0.1, city: 'London', country: 'GB' }), p({ lat: null, lng: null, city: null })], Date.parse('2026-12-24T12:00:00Z'));
  assert.deepEqual(d.map((x) => [x.name, x.live, x.day, x.hot, Math.round(x.x), Math.round(x.y)]), [['London', 0, 1, 0, 360, 77], ['Montréal', 1, 2, 1, 213, 89]]);
});
