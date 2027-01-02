import assert from 'node:assert/strict';
import { test } from 'node:test';
import { glanceView, readCard, readPhone, VOCAB, type GlanceFacts, type Topup } from './glance-view.ts';

const now = Date.parse('2026-12-25T12:00:00Z'), ago = (min: number) => new Date(now - min * 60_000).toISOString();
const topup = (o: Partial<Topup> = {}): Topup => ({ id: '3f0f4a52-0000-4000-8000-000000000001', status: 'confirming', have: 3, need: 20, seen_at: ago(5), status_at: ago(5), ...o });
const holder = (o: object = {}): GlanceFacts => ({ kind: 'cardholder', topups: [], cases: [], prices: 0, shipping: null, making: 0, updates: 0, ...o });
const see = (f: GlanceFacts) => { const { view, refused } = glanceView(f, now); assert.deepEqual(refused, [], JSON.stringify(f)); return view; };

test('a top-up is followed from the first confirmation to the end, and only its real state is said', () => {
  const step = (o: Partial<Topup>) => { const v = see(holder({ topups: [topup(o)] })); return v.live[0] ? `${v.live[0].step} | ${v.live[0].path}` : null; };
  assert.equal(step({}), '3 of 20 confirmations | /account/topup');
  assert.equal(step({ status: 'detected', have: 0 }), '0 of 20 confirmations | /account/topup');
  assert.equal(step({ have: 20 }), 'All confirmations are in | /account/topup');
  assert.equal(step({ status: 'needs_ok' }), 'Open the app to choose | /account/topup');
  assert.equal(step({ status: 'held' }), 'Safe, we are checking it | /account/cases');
  assert.equal(step({ status: 'credited' }), 'It is on your card | /account');
  assert.equal(step({ status: 'refund_requested' }), 'It goes back to you | /account/topup');
  assert.equal(step({ status: 'refunded' }), 'It was sent back to you | /account/topup');
  assert.equal(step({ status: 'dust' }), 'It joins your next top-up | /account/topup');
  // the end stays for a moment, and no card outlives Apple's 8 hours
  assert.equal(step({ status: 'credited', status_at: ago(11) }), null);
  assert.equal(step({ seen_at: ago(8 * 60) }), null);
  assert.equal(see(holder({ topups: [topup({ seen_at: ago(8 * 60) })] })).board!.lead!.value, 'Confirming');
});
test('what needs the person comes first, then what is in progress, then nothing', () => {
  const b = see(holder({ topups: [topup(), topup({ id: '3f0f4a52-0000-4000-8000-000000000002', status: 'needs_ok' })], cases: ['PB-000123'], shipping: 'shipped', updates: 4 })).board!;
  assert.equal(`${b.lead!.value} ${b.lead!.label}`, '2 things need you');
  assert.deepEqual(b.rows.map((r) => `${r.title}: ${r.note}`), ['Top-up: Needs your answer', 'Case PB-000123: Needs your answer', 'Top-up: 3 of 20 confirmations']);
  assert.equal(see(holder({ prices: 1 })).board!.lead!.label, 'thing needs you');
  const post = see(holder({ shipping: 'engraving', making: 1 })).board!;
  assert.equal(`${post.lead!.label}: ${post.lead!.value}`, 'Your physical card: Being engraved'); assert.equal(post.rows.length, 2);
  assert.equal(see(holder({ making: 1 })).board!.lead!.value, 'Being made');
  const none = see(holder()).board!; assert.equal(none.lead!.value, 'All set'); assert.deepEqual(none.rows, []);
});
test('every state of every role passes the check of the Lock Screen, with no amount in it', () => {
  const all = ['detected', 'confirming', 'held', 'needs_ok', 'dust', 'credited', 'refund_requested', 'refunded'] as const;
  for (const status of all) for (const shipping of ['ordered', 'engraving', 'shipped', null]) {
    const v = see(holder({ topups: [topup({ status, have: 1000, need: 1000 }), topup({ status, have: 999, need: 1000 })], shipping, making: 2, updates: 12_000, prices: 3, cases: ['PB-1234567'] }));
    assert.doesNotMatch(JSON.stringify([v.board, v.more, v.live.map((l) => [l.title, l.step, l.short])]), /[$€@]|\d\.\d|usdt|btc|0x/i);
  }
  for (const p of Object.values(VOCAB.phrases)) assert.doesNotMatch(p, /[$@]|balance|amount|[\u2013\u2014]/i, p);
});
test('the team sees its open work, Growth only its posts, and nobody of the team gets a card', () => {
  const v = see({ kind: 'staff', role: 'admin', waiting: 1, todos: 4, leads: 2, approvals: 1 });
  assert.equal(`${v.board!.lead!.value} ${v.board!.lead!.label}`, '1 person waits for an answer'); assert.equal(v.board!.lead!.path, '/staff/inbox');
  assert.deepEqual(v.board!.rows.map((r) => `${r.title} ${r.time} ${r.path}`), ['Approvals 1 /admin/cards', 'New leads 2 /staff/leads', 'To do 4 /staff/todos']); assert.deepEqual(v.live, []);
  const g = see({ kind: 'staff', role: 'growth', posts: 3 }).board!;
  assert.equal(`${g.lead!.value} ${g.lead!.label} ${g.path}`, '3 posts need you /staff/social'); assert.deepEqual(g.rows, []);
});
test('Edit Widget lists the subjects of the person, and the chip says what waits elsewhere', () => {
  const say = (f: GlanceFacts) => see(f).more!.map((m) => `${m.name}: ${m.board.lead.value} ${m.board.lead.label}, ${m.board.rows.length}, ${m.board.chip?.text ?? '-'}`);
  assert.deepEqual(say(holder()), ['Top-ups: All set No top-up in progress, 0, -', 'New cards: All set No card on its way, 0, -', 'Cases: All set No case waits for you, 0, -', 'Concierge: All set No price waits for you, 0, -']);
  assert.deepEqual(say(holder({ topups: [topup(), topup({ status: 'needs_ok' })], cases: ['PB-000123'], prices: 2, shipping: 'shipped', making: 1 })),
    ['Top-ups: Your answer Your top-up, 2, 3 due', 'New cards: On its way Your physical card, 2, 4 due', 'Cases: 1 case needs you, 1, 3 due', 'Concierge: 2 prices to answer, 1, 2 due']);
  const admin: GlanceFacts = { kind: 'staff', role: 'admin', waiting: 5, todos: 1, leads: 2, approvals: 1200 };
  assert.deepEqual(say(admin), ['Approvals: 1200 approvals wait, 3, -', 'New leads: 2 new leads, 3, 99 due', 'To do: 1 thing to do, 3, 99 due']);
  assert.equal(see(admin).board!.chip!.text, '99 due'); assert.equal(see({ ...admin, approvals: 0 }).board!.chip, undefined);
  // Support never reads of approvals, and Growth has one subject
  assert.deepEqual(say({ kind: 'staff', role: 'support', waiting: 0, todos: 0, leads: 0, approvals: 3 }), ['New leads: 0 new leads, 0, -', 'To do: 0 things to do, 0, -']);
  assert.deepEqual(say({ kind: 'staff', role: 'growth', posts: 3 }), []);
  // Support with Growth has the posts beside the desk
  assert.deepEqual(say({ kind: 'staff', role: 'support', waiting: 0, todos: 0, leads: 0, posts: 2 }), ['New leads: 0 new leads, 1, -', 'Posts: 2 posts need you, 0, -', 'To do: 0 things to do, 1, -']);
});
test('an ended sign-in shows nothing, so its card ends', () => { const v = see({ kind: 'none' }); assert.deepEqual([v.board, v.more, v.live], [null, [], []]); });
test('what a phone says about itself is read strictly', () => {
  const t = 'a'.repeat(40);
  assert.deepEqual(readPhone({ token: t, platform: 'ios', app: '1.1.0', start: 'ab'.repeat(32), draws: true, who: 'cardholder:x' }), { token: t, platform: 'ios', app: '1.1.0', start: 'ab'.repeat(32), draws: true });
  assert.deepEqual(readPhone({ token: 'short', platform: 'x', app: 'one', start: 'zz' }), { token: null, platform: 'ios', app: null, start: null, draws: true });
  assert.deepEqual(readPhone(null).token, null);
  assert.deepEqual(readCard({ token: t, over: 'swiped', key: 'x' }), { token: t, over: 'swiped' });
  assert.deepEqual(readCard({ token: t, key: 'topup:3f0f', activity: 'A1', live: null }), { token: t, key: 'topup:3f0f', activity: 'A1', live: null });
  assert.equal(readCard({ token: t, key: 'topup: x', activity: 'A1' }), null); assert.equal(readCard({}), null);
});
