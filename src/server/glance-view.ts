import { safeGlance, sayer, type Board, type BoardRow, type GlanceLook, type GlanceView, type Live, type Vocab } from '@almash/kit/glance';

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
  waitOne: 'person waits for an answer', waitMany: 'people wait for an answer', todos: 'To do', leads: 'New leads', approvals: 'Approvals', postOne: 'post needs you', postMany: 'posts need you', noWork: 'Nothing is waiting'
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

function cardholder(f: Extract<GlanceFacts, { kind: 'cardholder' }>, now: number): { board: Board; live: Live[] } {
  const topups = [...f.topups].sort((a, b) => PRESSING.indexOf(a.status) - PRESSING.indexOf(b.status) || Date.parse(b.seen_at) - Date.parse(a.seen_at));
  const live: Live[] = topups.flatMap((d) => {
    const w = words(d), from = Date.parse(running(d) ? d.seen_at : d.status_at);
    if (now - from >= w.ms) return [];
    // a network that is quiet for two hours: the phone dims the card, it cannot vouch for the count any more
    return [{ kind: 'topup', id: d.id, icon: w.icon, title: w.title, step: w.step, short: w.short, startsAt: null, endsAt: null, staleAt: new Date(from + (running(d) ? 2 * HOUR : w.ms)).toISOString(), path: w.path }];
  });
  const topupRow = (d: Topup): BoardRow => { const w = words(d); return { title: say.topup, note: w.row, time: '', icon: w.icon, tone: w.tone, path: w.path }; };
  const needs: BoardRow[] = [
    ...topups.filter((d) => d.status === 'needs_ok').map(topupRow),
    ...f.cases.map((ref): BoardRow => ({ title: t('case', { ref }), note: say.needsAnswer, time: '', icon: 'chat', tone: 'warn', path: '/account/cases' })),
    ...(f.prices ? [{ title: say.price, note: say.ready, time: f.prices > 1 ? count(f.prices) : '', icon: 'done', tone: 'good', path: '/account/concierge' } satisfies BoardRow] : [])
  ];
  const lead = (value: string, label: string, r: BoardRow): Board['lead'] => ({ value, label, icon: r.icon, tone: r.tone, until: null, path: r.path });
  const going: Array<{ row: BoardRow; lead: Board['lead'] }> = [
    ...topups.filter((d) => d.status !== 'needs_ok').map((d) => { const row = topupRow(d), w = words(d); return { row, lead: lead(running(d) ? (d.have < d.need ? say.confirming : say.lastCheck) : w.short === say.topup ? say.small : w.short, say.yourTopup, row) }; }),
    ...(f.shipping ? [f.shipping].map((s) => { const row: BoardRow = { title: say.physical, note: say[s], time: '', icon: 'box', tone: 'brand', path: '/account/cards' }; return { row, lead: lead(say[s], say.yourPhysical, row) }; }) : []),
    ...(f.making ? [0].map(() => { const row: BoardRow = { title: say.newCard, note: say.making, time: '', icon: 'clock', tone: 'brand', path: '/account/cards' }; return { row, lead: lead(say.making, say.yourNewCard, row) }; }) : [])
  ];
  const asks = needs.length - (f.prices ? 1 : 0) + f.prices;
  const rows = [...needs, ...going.map((g) => g.row), ...(f.updates ? [{ title: say.updates, note: '', time: count(f.updates), icon: 'chat', tone: 'quiet', path: '/account/updates' } satisfies BoardRow] : [])].slice(0, 3);
  const top = needs[0] ? { value: count(asks), label: asks === 1 ? say.needOne : say.needMany, icon: 'alert', tone: 'warn', until: null, path: needs[0].path } satisfies Board['lead']
    : going[0]?.lead ?? { value: say.allSet, label: say.nothingWaits, icon: 'done', tone: 'good', until: null, path: '/account' };
  return { board: { title: say.mine, path: top.path, lead: top, rows, nothing: say.nothing }, live };
}

function staff(f: Extract<GlanceFacts, { kind: 'staff' }>): { board: Board; live: Live[] } {
  const row = (n: number | undefined, title: string, icon: BoardRow['icon'], tone: BoardRow['tone'], path: string): BoardRow[] => (n ? [{ title, note: '', time: count(n), icon, tone, path }] : []);
  const [n, one, many, icon, path] = f.role === 'growth' ? [f.posts ?? 0, say.postOne, say.postMany, 'calendar', '/staff/social'] as const : [f.waiting ?? 0, say.waitOne, say.waitMany, 'chat', '/staff/inbox'] as const;
  const rows = f.role === 'growth' ? [] : [...row(f.approvals, say.approvals, 'key', 'warn', '/admin/cards'), ...row(f.leads, say.leads, 'person', 'brand', '/staff/leads'), ...row(f.todos, say.todos, 'done', 'brand', '/staff/todos')];
  return { board: { title: say.team, path: n ? path : f.role === 'growth' ? path : '/staff', lead: { value: count(n), label: n === 1 ? one : many, icon, tone: n ? 'warn' : 'good', until: null, path }, rows, nothing: say.noWork }, live: [] };
}

/** The phone's view of one sign-in, with everything that may not be on a Lock Screen taken out. An ended one is empty, so its card ends. */
export function glanceView(f: GlanceFacts, now = Date.now()): { view: GlanceView; refused: string[] } {
  const v = f.kind === 'cardholder' ? cardholder(f, now) : f.kind === 'staff' ? staff(f) : { board: null, live: [] };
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
