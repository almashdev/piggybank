import { safeGlance, sayer, type Board, type BoardChoice, type BoardRow, type GlanceLook, type GlanceView, type Live, type Vocab } from '@almash/kit/glance';

// What the phone shows outside the app (REQ-120): the widget and the Lock Screen and Dynamic Island card, from the facts of
// app.glance_facts (0093). A Lock Screen is public, so every text is one of these phrases with a case number or a count in it; the
// kit takes out anything else. An amount, a coin, a name or an address has no way in. Pure: the app's route and the minute tick share it.
const say = {
  mine: 'My card', team: 'Team', allSet: 'All set', nothingWaits: 'Nothing waits for you', nothing: 'No top-up or order in progress',
  needOne: 'thing needs you', needMany: 'things need you', needsAnswer: 'Needs your answer', case: 'Case {ref}', price: 'Concierge price', ready: 'Ready for your answer', updates: 'New updates',
  topup: 'Top-up', yourTopup: 'Your top-up', confirming: 'Confirming', steps: '{n} of {n} confirmations', short: '{n} of {n}', lastCheck: 'Last check', allIn: 'All confirmations are in', onHold: 'On hold', checking: 'Safe, we are checking it',
  credited: 'Credited', onCard: 'It is on your card', small: 'Under the minimum', joins: 'It joins your next top-up', back: 'Going back', backTo: 'It goes back to you', sentBack: 'It was sent back to you',
  seen: 'Your top-up is on its way', done: 'Your top-up is credited', held: 'Your top-up is on hold', answer: 'Your top-up needs your answer', answerStep: 'Open the app to choose', yourAnswer: 'Your answer', smallTitle: 'Your top-up is under the minimum', backTitle: 'Your top-up goes back',
  physical: 'Physical card', yourPhysical: 'Your physical card', ordered: 'Ordered', engraving: 'Being engraved', shipped: 'On its way', newCard: 'New card', yourNewCard: 'Your new card', making: 'Being made',
  waitOne: 'person waits for an answer', waitMany: 'people wait for an answer', todos: 'To do', leads: 'New leads', approvals: 'Approvals', posts: 'Posts', postOne: 'post needs you', postMany: 'posts need you', noWork: 'Nothing is waiting',
  // Edit Widget > Show, and the chip in the corner of a widget that shows something else
  topups: 'Top-ups', cases: 'Cases', concierge: 'Concierge', orders: 'New cards', noTopup: 'No top-up in progress', noCase: 'No case waits for you', noPrice: 'No price waits for you', noCard: 'No card on its way', caseOne: 'case needs you', caseMany: 'cases need you', priceOne: 'price to answer', priceMany: 'prices to answer',
  todoOne: 'thing to do', todoMany: 'things to do', leadOne: 'new lead', leadMany: 'new leads', okOne: 'approval waits', okMany: 'approvals wait', waiting: 'Waiting', chip: '{n} due'
} as const;
export const VOCAB: Vocab = { phrases: say };
const t = sayer(VOCAB);
/** "3 of 20 confirmations": the same slot twice. */
const two = (phrase: string, a: number, b: number) => phrase.replace('{n}', String(a)).replace('{n}', String(b));

export interface Topup { id: string; status: 'detected' | 'confirming' | 'held' | 'needs_ok' | 'dust' | 'credited' | 'refund_requested' | 'refunded'; have: number; need: number; seen_at: string; status_at: string }
export type GlanceFacts =
  | { kind: 'none' }
  | { kind: 'cardholder'; topups: Topup[]; cases: string[]; prices: number; shipping: 'ordered' | 'engraving' | 'shipped' | null; making: number; updates: number }
  | { kind: 'staff'; role: string; waiting?: number; todos?: number; leads?: number; approvals?: number; posts?: number };

const HOUR = 3600_000;
const count = (n: number) => String(Math.min(n, 9999));
/** What a top-up says, by its state in the database. `ms`: how long its card may stay, from when the state began. */
function words(d: Topup): { title: string; step: string; short: string; row: string; icon: Live['icon']; tone: BoardRow['tone']; path: string; ms: number } {
  switch (d.status) {
    case 'detected': case 'confirming': return d.have < d.need
      ? { title: say.seen, step: two(say.steps, d.have, d.need), short: two(say.short, d.have, d.need), row: two(say.steps, d.have, d.need), icon: 'chain', tone: 'brand', path: '/account/topup', ms: 8 * HOUR }
      : { title: say.seen, step: say.allIn, short: say.lastCheck, row: say.lastCheck, icon: 'chain', tone: 'brand', path: '/account/topup', ms: 8 * HOUR };
    case 'needs_ok': return { title: say.answer, step: say.answerStep, short: say.yourAnswer, row: say.needsAnswer, icon: 'alert', tone: 'warn', path: '/account/topup', ms: 8 * HOUR };
    case 'held': return { title: say.held, step: say.checking, short: say.onHold, row: say.checking, icon: 'clock', tone: 'warn', path: '/account/cases', ms: HOUR };
    case 'credited': return { title: say.done, step: say.onCard, short: say.credited, row: say.credited, icon: 'done', tone: 'good', path: '/account', ms: HOUR / 6 };
    case 'dust': return { title: say.smallTitle, step: say.joins, short: say.topup, row: say.small, icon: 'alert', tone: 'warn', path: '/account/topup', ms: HOUR };
    default: return { title: say.backTitle, step: d.status === 'refunded' ? say.sentBack : say.backTo, short: say.back, row: say.back, icon: 'route', tone: 'warn', path: '/account/topup', ms: HOUR };
  }
}
const running = (d: Topup) => d.status === 'detected' || d.status === 'confirming';
const PRESSING = ['needs_ok', 'confirming', 'detected', 'held', 'refund_requested', 'refunded', 'dust', 'credited'];

type Shown = { board: Board; more: BoardChoice[]; live: Live[] };
function cardholder(f: Extract<GlanceFacts, { kind: 'cardholder' }>, now: number): Shown {
  const topups = [...f.topups].sort((a, b) => PRESSING.indexOf(a.status) - PRESSING.indexOf(b.status) || Date.parse(b.seen_at) - Date.parse(a.seen_at));
  const live: Live[] = topups.flatMap((d) => {
    const w = words(d), from = Date.parse(running(d) ? d.seen_at : d.status_at);
    if (now - from >= w.ms) return [];
    // a network that is quiet for two hours: the phone dims the card, it cannot vouch for the count any more
    return [{ kind: 'topup', id: d.id, icon: w.icon, title: w.title, step: w.step, short: w.short, startsAt: null, endsAt: null, staleAt: new Date(from + (running(d) ? 2 * HOUR : w.ms)).toISOString(), path: w.path }];
  });
  const topupRow = (d: Topup): BoardRow => { const w = words(d); return { title: say.topup, note: w.row, time: '', icon: w.icon, tone: w.tone, path: w.path }; };
  const asked = topups.filter((d) => d.status === 'needs_ok');
  const cases = f.cases.map((ref): BoardRow => ({ title: t('case', { ref }), note: say.needsAnswer, time: '', icon: 'chat', tone: 'warn', path: '/account/cases' }));
  const prices: BoardRow[] = f.prices ? [{ title: say.price, note: say.ready, time: f.prices > 1 ? count(f.prices) : '', icon: 'done', tone: 'good', path: '/account/concierge' }] : [];
  const needs = [...asked.map(topupRow), ...cases, ...prices];
  const lead = (value: string, label: string, r: BoardRow): Board['lead'] => ({ value, label, icon: r.icon, tone: r.tone, until: null, path: r.path });
  type Going = { row: BoardRow; lead: Board['lead'] };
  const topupGoing = (d: Topup): Going => { const row = topupRow(d), w = words(d); return { row, lead: lead(running(d) ? (d.have < d.need ? say.confirming : say.lastCheck) : w.short === say.topup ? say.small : w.short, say.yourTopup, row) }; };
  const cards: Going[] = [
    ...(f.shipping ? [f.shipping].map((s) => { const row: BoardRow = { title: say.physical, note: say[s], time: '', icon: 'box', tone: 'brand', path: '/account/cards' }; return { row, lead: lead(say[s], say.yourPhysical, row) }; }) : []),
    ...(f.making ? [0].map(() => { const row: BoardRow = { title: say.newCard, note: say.making, time: '', icon: 'clock', tone: 'brand', path: '/account/cards' }; return { row, lead: lead(say.making, say.yourNewCard, row) }; }) : [])
  ];
  const going = [...topups.filter((d) => d.status !== 'needs_ok').map(topupGoing), ...cards];
  const asks = asked.length + cases.length + f.prices;
  const rows = [...needs, ...going.map((g) => g.row), ...(f.updates ? [{ title: say.updates, note: '', time: count(f.updates), icon: 'chat', tone: 'quiet', path: '/account/updates' } satisfies BoardRow] : [])].slice(0, 3);
  const top = needs[0] ? { value: count(asks), label: asks === 1 ? say.needOne : say.needMany, icon: 'alert', tone: 'warn', until: null, path: needs[0].path } satisfies Board['lead']
    : going[0]?.lead ?? { value: say.allSet, label: say.nothingWaits, icon: 'done', tone: 'good', until: null, path: '/account' };
  // one subject each. The chip says how much waits for the person somewhere else
  const one = (name: string, path: string, first: Board['lead'] | undefined, list: BoardRow[], nothing: string, own: number): BoardChoice => ({ name, board: {
    title: name, path, lead: first ?? { value: say.allSet, label: nothing, icon: 'done', tone: 'good', until: null, path }, rows: list.slice(0, 3), nothing,
    ...(asks > own ? { chip: { text: t('chip', { n: Math.min(asks - own, 99) }), tone: 'warn' } } : {}) } });
  const counted = (n: number, single: string, many: string, r?: BoardRow) => r && lead(count(n), n === 1 ? single : many, r);
  const more = [
    one(say.topups, '/account/topup', topups[0] && topupGoing(topups[0]).lead, topups.map(topupRow), say.noTopup, asked.length),
    one(say.orders, '/account/cards', cards[0]?.lead, cards.map((c) => c.row), say.noCard, 0),
    one(say.cases, '/account/cases', counted(cases.length, say.caseOne, say.caseMany, cases[0]), cases, say.noCase, cases.length),
    one(say.concierge, '/account/concierge', counted(f.prices, say.priceOne, say.priceMany, prices[0]), prices, say.noPrice, f.prices)
  ];
  return { board: { title: say.mine, path: top.path, lead: top, rows, nothing: say.nothing }, more, live };
}

function staff(f: Extract<GlanceFacts, { kind: 'staff' }>): Shown {
  type Work = { n: number; name: string; one: string; many: string; icon: BoardRow['icon']; tone: BoardRow['tone']; path: string };
  const growth = f.role === 'growth', admin = f.role === 'admin' || f.role === 'super_admin';
  const first: Work = growth ? { n: f.posts ?? 0, name: say.team, one: say.postOne, many: say.postMany, icon: 'calendar', tone: 'warn', path: '/staff/social' }
    : { n: f.waiting ?? 0, name: say.waiting, one: say.waitOne, many: say.waitMany, icon: 'chat', tone: 'warn', path: '/staff/inbox' };
  const rest: Work[] = growth ? [] : [
    ...(admin ? [{ n: f.approvals ?? 0, name: say.approvals, one: say.okOne, many: say.okMany, icon: 'key', tone: 'warn', path: '/admin/cards' } satisfies Work] : []),
    { n: f.leads ?? 0, name: say.leads, one: say.leadOne, many: say.leadMany, icon: 'person', tone: 'brand', path: '/staff/leads' },
    ...(typeof f.posts === 'number' ? [{ n: f.posts, name: say.posts, one: say.postOne, many: say.postMany, icon: 'calendar', tone: 'warn', path: '/staff/social' } satisfies Work] : []),
    { n: f.todos ?? 0, name: say.todos, one: say.todoOne, many: say.todoMany, icon: 'done', tone: 'brand', path: '/staff/todos' }
  ];
  // the thing chosen is first and large, the other open work stands under it
  const board = (title: string, w: Work, others: Work[], path: string): Board => ({
    title, path, lead: { value: count(w.n), label: w.n === 1 ? w.one : w.many, icon: w.icon, tone: w.n ? w.tone : 'good', until: null, path: w.path },
    rows: others.filter((x) => x.n).map((x): BoardRow => ({ title: x.name, note: '', time: count(x.n), icon: x.icon, tone: x.tone, path: x.path })), nothing: say.noWork,
    ...(admin && f.approvals && w.name !== say.approvals ? { chip: { text: t('chip', { n: Math.min(f.approvals, 99) }), tone: 'warn' } } : {}) });
  return { board: board(say.team, first, rest, first.n || growth ? first.path : '/staff'), more: rest.map((w) => ({ name: w.name, board: board(w.name, w, [first, ...rest.filter((o) => o !== w)], w.path) })), live: [] };
}

/** The phone's view of one sign-in, with everything that may not be on a Lock Screen taken out. An ended one is empty, so its card ends. */
export function glanceView(f: GlanceFacts, now = Date.now()): { view: GlanceView; refused: string[] } {
  const v = f.kind === 'cardholder' ? cardholder(f, now) : f.kind === 'staff' ? staff(f) : { board: null, more: [], live: [] };
  return safeGlance({ at: new Date(now).toISOString(), ...v }, VOCAB);
}

/** The card's colours when the server starts it: the app's own (apps/piggybank-native/src/theme.ts; a test keeps them the same). The brand is dark only. */
const dark = { bg: '#15151D', card: '#1E1E29', text: '#F4F3F7', dim: '#B6B3C2', brand: '#FF4FA3', good: '#4ADE80', warn: '#FFD23F', bad: '#FF7A7A' };
export const LOOK: GlanceLook = { name: 'PiggyBank', scheme: 'piggybank', symbol: 'creditcard.fill', light: dark, dark };
/** The first app version that can draw a card. */
export const GLANCE_MIN_APP = '1.1.0';

// ---------------------------------------------------------------- what a phone may say about itself (the app's POST)
const obj = (b: unknown): Record<string, unknown> => (b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
const text = (v: unknown, n: number): string | null => (typeof v === 'string' && v.length > 0 && v.length <= n && !/\s/.test(v) ? v : null);
const hex = (v: unknown): string | null => { const s = text(v, 600); return s && /^[0-9a-f]{20,600}$/i.test(s) ? s : null; };
/** No token (a Simulator, no alert service): the view is still answered, nothing is kept. */
export function readPhone(b: unknown) {
  const o = obj(b), token = text(o.token, 4096);
  return { token: token && token.length >= 20 ? token : null, platform: o.platform === 'android' ? 'android' : 'ios', app: /^\d{1,4}(\.\d{1,4}){1,2}$/.test(String(o.app)) ? String(o.app) : null, start: hex(o.start), draws: o.draws !== false };
}
export function readCard(b: unknown): Record<string, unknown> | null {
  const o = obj(b), token = text(o.token, 4096);
  if (!token || token.length < 20) return null;
  if (o.over === 'swiped' || o.over === 'done') return { token, over: o.over };
  const key = text(o.key, 100), activity = text(o.activity, 80);
  return key && /^[a-z][a-z_]{1,23}:[A-Za-z0-9-]{1,64}$/.test(key) && activity ? { token, key, activity, live: hex(o.live) } : null;
}
