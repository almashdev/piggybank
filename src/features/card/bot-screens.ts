// What each command and button of the Telegram bot shows. Every rule is the database's; this file words it. Copy rules:
// amount and merchant first, short text then buttons (3 a row at most), emoji only as a status marker, one message edited
// in place, two steps for money, and no card number, PIN or CVV anywhere. Times are Toronto times, as on the website.
import { stop as oneStop } from '@almash/kit/time';
import type { Telegram, TgButton } from '../../integrations/telegram/index.ts';
import { lastMonths, monthName, typedAmount, typedDays, typedMonth } from './amount.ts';
import { at, future, label, pts, usd } from './format.ts';
import { cardWord } from './words.ts';
import { appLink, signedLink } from './links.ts';
import { qrPng } from './qr-png.ts';

export type Db = <T = unknown>(fn: string, args: Record<string, unknown>) => Promise<T>;
export type Row = Record<string, unknown>;
export interface BotDeps {
  db: Db; tg: Telegram; origin: string;
  /** a rate from the provider and the deposit address, both made on the server */
  quote: (tg: number, asset: string, usd: number) => Promise<Row>;
  /** month as YYYY-MM; null when nothing happened in it. plain: the words in it, for the card number check. */
  statement: (tg: number, month: string, fmt: 'csv' | 'pdf') => Promise<{ name: string; bytes: Uint8Array; plain: string } | null>;
  /** keeps a photo or file someone sent for the team; the sentence says why not */
  keepFile: (updateId: number, f: { file_id: string; name: string; size: number }) => Promise<{ ok: boolean; say?: string }>;
  officialHandles: () => Promise<string[]>;
}
export interface User { username?: string; first?: string; raw?: unknown }
/** Something the person was asked to type. */
export interface Expected { expects: string; p: Row }

export const SAFE = 'PiggyBank will never ask for your PIN, CVV or Telegram code.';
export const COMMANDS: Array<{ command: string; description: string }> = [
  { command: 'home', description: 'Main menu' }, { command: 'balance', description: 'Balance, pending and points' }, { command: 'topup', description: 'Top up with crypto' },
  { command: 'cards', description: 'Your cards, limits and names' }, { command: 'freeze', description: 'Freeze one card or all of them' }, { command: 'lost', description: 'Lost or stolen card' },
  { command: 'tx', description: 'Recent payments and disputes' }, { command: 'spend', description: 'This month' }, { command: 'statement', description: 'A month as PDF or CSV' },
  { command: 'rewards', description: 'Points and redeem' }, { command: 'tier', description: 'Your tier' }, { command: 'refer', description: 'Invite friends' },
  { command: 'newcard', description: 'New virtual card' }, { command: 'pause', description: 'Holiday pause' }, { command: 'concierge', description: 'Ask for a service and pay it' },
  { command: 'alerts', description: 'Notifications and daily digest' }, { command: 'support', description: 'Talk to our team' }, { command: 'status', description: 'Service status' },
  { command: 'verify', description: 'Is this account really PiggyBank?' }, { command: 'settings', description: 'Security and settings' }
];
const REASONS: Array<[string, string]> = [['not_me', 'I did not make it'], ['not_received', 'Never arrived'], ['not_as_described', 'Not as described'], ['double_charge', 'Charged twice'], ['wrong_amount', 'Wrong amount'], ['cancelled_subscription', 'Cancelled before']];
const TOPICS: Record<string, string> = { account: 'Account', card: 'Shipping', cases: 'Cases', concierge: 'Concierge', funding: 'Top-ups', news: 'News', rewards: 'Rewards', support: 'Support', transactions: 'Low balance' };
const COMPONENT: Record<string, string> = { degraded: 'slow', partial_outage: 'partly down', major_outage: 'down', maintenance: 'planned work' };

interface Card { id: string; label: string; kind: string; status: string; frozen_by: string | null; per_tx_usd: number | null; daily_usd: number | null; monthly_usd: number | null; spent_today: number; spent_month: number }
interface CardList { cards: Card[]; tier: { name: string; virtual_max: number; disposable: boolean; tx_usd: number; day_usd: number; month_usd: number }; pause_until: string | null }
interface Tx { id: string; at: string; kind: string; status: string; merchant: string; merchant_id: string | null; category: string; amount_cents: number; card: string | null; decline_code: string | null;
  decline: { reason: string; fix: string; action: string } | null; points: number; dispute: { status: string } | null; dispute_until: string | null }
interface Cg { id: string; status: string; offer: string; amount: number | null; expires_at: string | null; created_at: string; business: string; asks?: Array<{ question: string; answer: string | null }> }

const cb = (text: string, cmd: string): TgButton => ({ text, data: `c:${cmd}`.slice(0, 64) });
const nb = (text: string, nonce: string): TgButton => ({ text, data: `n:${nonce}` });
const rows = <T,>(a: T[], n: number): T[][] => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const s1 = (n: number, one: string, many = `${one}s`) => `${pts(n)} ${n === 1 ? one : many}`;
const uuid = (s: string | undefined): string => { if (!s || !/^[0-9a-f-]{36}$/.test(s)) throw Object.assign(new Error('That button is out of date. Open the list again.'), { code: '22023' }); return s; };
const progress = (v: number, max: number) => { const p = max > 0 ? Math.min(10, Math.round((v / max) * 10)) : 10; return `${'▰'.repeat(p)}${'▱'.repeat(10 - p)}`; };
const markOf = (t: Tx) => (t.status === 'declined' ? '⛔' : t.status === 'pending' ? '⏳' : t.amount_cents > 0 ? '✅' : '🐷');

/** A card's state in words a person uses. */
export function cardState(c: Pick<Card, 'status' | 'frozen_by'>): string {
  if (c.status === 'frozen') return ({ user: 'frozen by you', lost: 'frozen as lost', pause: 'paused', issuer: 'frozen by the card issuer' } as Record<string, string>)[c.frozen_by ?? 'user'] ?? 'frozen by PiggyBank';
  return c.status === 'active' ? 'working' : cardWord(c.status).toLowerCase();
}

export function makeScreens(d: BotDeps) {
  const page = (text: string, path: string): TgButton => ({ text, url: `${d.origin}${path}` });
  /** Sends or edits. A refused send (the card number guard) or a lost message never ends in silence. */
  async function say(chat: number, text: string, buttons?: TgButton[][], edit?: number, code?: string[]): Promise<number | null> {
    const o = { ...(buttons?.length ? { buttons } : {}), ...(code?.length ? { code } : {}) };
    let r = await d.tg.sendMessage(chat, text, { ...o, ...(edit ? { editMessageId: edit } : {}) });
    if (!r.ok && r.error?.startsWith('refused')) r = await d.tg.sendMessage(chat, 'I cannot show this one here. It is in your account.', { buttons: [[page('Open my account', '/account')]] });
    else if (!r.ok && edit && !r.error?.startsWith('blocked')) r = await d.tg.sendMessage(chat, text, o);
    return r.ok ? r.messageId ?? null : null;
  }
  /** Buttons that open the website signed in: one one-time link for the whole message, each to its own page. */
  async function web(tg: number): Promise<(text: string, path: string) => TgButton> {
    const t = await d.db<unknown>('bot_web_link', { p_tg: tg, p_next: '/account' }).catch(() => null);
    return (text, path) => (typeof t === 'string' ? { text, url: signedLink(d.origin, t, path) } : page(text, path));
  }
  const inApp = (text: string, path: string): TgButton[] => (d.origin.startsWith('https://') ? [{ text, app: appLink(d.origin, path) }] : []);
  /** One-tap buttons for one message (they end together). Cancel may carry the action that takes an offer back. */
  const menu = (tg: number, items: Array<{ op: string; p?: Row }>) => d.db<string[]>('bot_menu', { p_tg: tg, p_items: items });
  const get = <T>(tg: number, op: string, p: Row = {}) => d.db<T>('bot_get', { p_tg: tg, p_op: op, p });
  const act = (tg: number, op: string, p: Row = {}) => d.db<Row>('bot_do', { p_tg: tg, p_op: op, p });
  const ask = (tg: number, expects: string, p: Row = {}) => d.db('bot_expect', { p_tg: tg, p_expects: expects, p });
  const STOP: TgButton = cb('Cancel', '/cancel');
  const homeMenu = (): TgButton[][] => [[cb('💰 Balance', '/balance'), cb('➕ Top up', '/topup'), cb('💳 Cards', '/cards')], [cb('🎁 Rewards', '/rewards'), cb('🛎 Concierge', '/concierge'), cb('⋯ More', '/more')]];
  const moreMenu = (): TgButton[][] => [[cb('Payments', '/tx'), cb('This month', '/spend'), cb('Statement', '/statement')], [cb('Tier', '/tier'), cb('Refer', '/refer'), cb('Pause', '/pause')],
    [cb('Alerts', '/alerts'), cb('Support', '/support'), cb('Settings', '/settings')], [cb('Service status', '/status'), cb('Lost card', '/lost'), cb('Menu', '/home')]];
  const quick = (): TgButton[][] => [[cb('Payment declined', '/help decline'), cb('Top-up missing', '/help topup'), cb('Lost card', '/lost')]];

  const cardsOf = async (tg: number) => get<CardList>(tg, 'cards');
  const oneCard = async (tg: number, id: string) => {
    const l = await cardsOf(tg), c = l.cards.find((x) => x.id === uuid(id));
    if (!c) throw Object.assign(new Error('That card was not found.'), { code: 'P0002' });
    return { l, c };
  };
  /** The result of a write: its words, a one-time link when the PIN is needed, and what to do next. */
  async function outcome(tg: number, r: Row): Promise<{ text: string; buttons?: TgButton[][]; code?: string[] }> {
    if (r.needs_web) {
      const link = await web(tg);
      return { text: `${String(r.say ?? 'This needs your PIN on the website.')}\n\n${SAFE}`, buttons: [[link('Open the secure page', `/account/confirm?t=${String(r.token)}`)]] };
    }
    const text = String(r.say ?? (r.ok === false ? r.error ?? 'That did not work.' : '✅ Done.')), p = (r.in ?? {}) as Row;
    if (r.ok === false) return { text };
    switch (r.op) {
      case 'card_freeze': case 'lost_freeze': case 'not_me': case 'fraud_no': return { text, buttons: [[cb('Cards', '/cards'), cb('It is lost', '/lost'), cb('Support', '/support')]] };
      case 'card_limits': case 'card_rename': case 'card_unfreeze': return { text, buttons: [[cb('Back to the card', `/card ${String(p.card)}`)]] };
      case 'card_new': case 'pause_set': case 'pause_end': return { text, buttons: [[cb('Cards', '/cards')]] };
      case 'tier_buy': return { text, buttons: [[cb('My tier', '/tier')]] };
      case 'redeem': {
        const [undo] = typeof r.id === 'string' ? await menu(tg, [{ op: 'redeem_undo', p: { id: r.id } }]) : [];
        return { text: `${text}\nYou can take it back for 10 minutes while the money is unspent.`, buttons: [[...(undo ? [nb('Undo', undo)] : []), cb('Rewards', '/rewards')]] };
      }
      case 'redeem_undo': return { text, buttons: [[cb('Rewards', '/rewards')]] };
      case 'lost_gone': {
        const recent = ((r.recent ?? []) as Tx[]).slice(0, 6);
        return { text: `${text}${recent.length ? `\n${recent.map((t, i) => `${i + 1}. ${usd(t.amount_cents)} ${t.merchant} · ${at(t.at)}`).join('\n')}\nTap one that is not yours.` : ''}`,
          buttons: [...rows(recent.map((t, i) => cb(`${i + 1}. ${cut(t.merchant, 14)}`, `/t ${t.id}`)), 3), [cb('Cards', '/cards'), cb('Support', '/support')]] };
      }
      case 'dispute_open': { const link = await web(tg); return { text: `${text}\nYou can add photos or a receipt on its page.`, buttons: [[link('Add proof', `/account/transactions/${String(p.tx)}`), link('My disputes', '/account/cases')]] }; }
      case 'concierge_ask': case 'concierge_answer': case 'concierge_cancel': case 'concierge_pay': return { text, buttons: [[cb('Concierge', '/concierge')]] };
      case 'sessions_end': return { text, buttons: [[cb('Settings', '/settings')]] };
      default: return { text };
    }
  }
  /** After Confirm on a quote: the address, ready to copy, a QR code, and one message that follows the transfer. */
  async function address(chat: number, tg: number, r: Row, edit?: number) {
    const q = r.quote as Row, addr = String(q.address), send = String(q.send);
    const text = `Step 1 of 3: send ${send} ${String(q.symbol)}\non ${String(q.network)} to\n${addr}\n\n⚠️ ${String(q.warning)}\n${usd(q.net_cents as number)} lands on your card (fee ${usd(q.fee_cents as number)}). This message follows your transfer.`;
    const id = await say(chat, text, [[{ text: 'Copy address', copy: addr }, { text: 'Copy amount', copy: send }], [cb('Menu', '/home')]], edit, [addr]);
    if (id) await d.db('bot_track', { p_tg: tg, p_quote: q.id, p_message: id });
    await d.tg.sendPhoto(chat, qrPng(addr), `Scan to send ${send} ${String(q.symbol)} on ${String(q.network)}. Check the first and last letters of the address in your wallet.`);
  }
  async function finish(chat: number, tg: number, r: Row, edit?: number) {
    if ((r.quote as Row | undefined)?.address) return address(chat, tg, r, edit);
    const o = await outcome(tg, r);
    await say(chat, o.text, o.buttons, edit, o.code);
  }
  /** Money: what it does first, then Confirm. */
  async function prepare(chat: number, tg: number, op: string, p: Row, yes: string, back: TgButton, edit?: number) {
    const r = await d.db<{ ok?: boolean; confirm?: string; cancel?: string; say?: string; error?: string }>('bot_prepare', { p_tg: tg, p_op: op, p });
    if (!r.confirm || !r.cancel) return void await say(chat, r.say ?? r.error ?? 'That did not work.', [[back]], edit);
    await say(chat, `${r.say ?? 'Confirm this?'}\nThe buttons work for one minute.`, [[nb(yes, r.confirm), nb('Cancel', r.cancel)]], edit);
  }
  async function quoteFor(chat: number, tg: number, asset: string, amount: number, edit?: number) {
    const r = await d.quote(tg, asset, amount), q = r.quote as Row | undefined;
    if (!q) return void await say(chat, String(r.say ?? r.error ?? 'That did not work.'), [[cb('Pick another coin', '/topup')]], edit);
    const [yes, no] = await menu(tg, [{ op: 'quote_confirm', p: { id: q.id } }, { op: 'cancel', p: { op: 'quote_cancel', p: { id: q.id } } }]);
    await say(chat, `You send ${String(q.send)} ${String(q.symbol)} on ${String(q.network)}\nFunding fee ${Number(q.fee_bps) / 100}% · ${usd(q.fee_cents as number)}\nArrives on your card: ${usd(q.net_cents as number)}\nRate held until ${at(String(q.expires_at)).split(', ').at(-1)} (Toronto time). Your wallet pays its network fee.`,
      [[nb(`Confirm · ${usd(q.net_cents as number)}`, yes!), nb('Cancel', no!)], [cb('Other amount', `/topup ${asset}`), cb('Other coin', `/topup ${amount}`)]], edit);
  }
  async function showCard(chat: number, tg: number, id: string, edit?: number) {
    const { l, c } = await oneCard(tg, id), t = l.tier, lim = (v: number | null, max: number) => usd(Math.round(Math.min(v ?? max, max) * 100)), link = await web(tg);
    const live = c.status === 'active' || c.status === 'frozen', first: TgButton[] = [];
    if (c.status === 'active') first.push(nb('🧊 Freeze', (await menu(tg, [{ op: 'card_freeze', p: { card: c.id } }]))[0]!));
    else if (c.status === 'frozen' && (c.frozen_by === 'user' || c.frozen_by === 'lost')) first.push(nb('✅ Unfreeze', (await menu(tg, [{ op: 'card_unfreeze', p: { card: c.id } }]))[0]!));
    else if (c.status === 'frozen' && c.frozen_by === 'pause') first.push(cb('End the pause', '/pause'));
    else if (c.status === 'frozen') first.push(link('See why', '/account/cases'));
    if (live) first.push(cb('Limits', `/lim ${c.id}`));
    const second = [cb('Rename', `/name ${c.id}`), ...(live ? [link('Card details', `/account/cards/${c.id}/reveal`)] : []), ...(c.status === 'active' ? [cb('Will it work?', `/try ${c.id}`)] : [])];
    await say(chat, `💳 ${c.label} · ${c.kind === 'disposable' ? 'single-use' : c.kind} · ${cardState(c)}\nSpent today ${usd(c.spent_today)} · this month ${usd(c.spent_month)}\nLimits: ${lim(c.per_tx_usd, t.tx_usd)} a payment, ${lim(c.daily_usd, t.day_usd)} a day, ${lim(c.monthly_usd, t.month_usd)} a month`,
      [first, second, [cb('All cards', '/cards'), cb('It is lost', '/lost')]].filter((r) => r.length), edit);
  }
  async function showTx(chat: number, tg: number, id: string, edit?: number) {
    const t = await get<Tx>(tg, 'tx', { tx: uuid(id) }), link = await web(tg), mine = ['limit_exceeded', 'mcc_blocked_user', 'merchant_blocked', 'channel_disabled'].includes(t.decline_code ?? '');
    const row: TgButton[] = [];
    if (t.decline?.action === 'topup') row.push(cb('➕ Top up', '/topup'));
    // the button is left out when this action is not on
    if (mine) { const n = await menu(tg, [{ op: 'allow_once', p: { tx: t.id } }]).catch(() => null); if (n?.[0]) row.push(nb('Allow it once', n[0])); }
    if (t.kind === 'purchase' && t.status === 'settled' && !t.dispute && future(t.dispute_until)) row.push(cb('Dispute', `/d ${t.id}`));
    if (t.kind === 'purchase' && t.status === 'pending') row.push(nb('Not me: freeze', (await menu(tg, [{ op: 'not_me', p: { tx: t.id } }]))[0]!));
    if (t.merchant_id && t.status !== 'declined') row.push(cb('Block this shop', `/bm ${t.id}`));
    row.push(cb('Ask support', `/st ${t.id}`));
    const how = t.status === 'declined' && t.decline ? `\n${t.decline.reason}\nFix: ${t.decline.fix}` : `\n${[t.card, t.category, t.points ? s1(t.points, 'point') : ''].filter(Boolean).join(' · ')}`;
    await say(chat, `${markOf(t)} ${usd(t.amount_cents)} · ${t.merchant}\n${label(t.status)} · ${at(t.at)}${how}${t.dispute ? `\nDispute: ${t.dispute.status.replace(/_/g, ' ')}` : ''}`,
      [...rows(row, 3), [link('Open its page', `/account/transactions/${t.id}`), cb('All payments', '/tx')]], edit);
  }
  async function disputeSummary(chat: number, tg: number, tx: string, n: number, details: string, edit?: number) {
    const t = await get<Tx>(tg, 'tx', { tx: uuid(tx) }), r = REASONS[n];
    if (!r) return showTx(chat, tg, tx, edit);
    const [yes, no] = await menu(tg, [{ op: 'dispute_open', p: { tx, reason: r[0], details } }, { op: 'cancel' }]);
    await say(chat, `Dispute ${usd(Math.abs(t.amount_cents))} at ${t.merchant}?\nReason: ${r[1].toLowerCase()}.${details ? `\nYour words: ${cut(details, 300)}` : ''}\nIt is free. The money comes back only if the dispute is won.${r[0] === 'not_me' ? ' We also freeze the card.' : ''}`,
      [[nb('Send the dispute', yes!), nb('Cancel', no!)]], edit);
  }
  async function showAlerts(chat: number, tg: number, edit?: number) {
    const a = await get<{ low_cents: number; quiet_from: number | null; quiet_to: number | null; digest: boolean; topics: Array<{ topic: string; on: boolean }> }>(tg, 'alerts');
    const quiet = a.quiet_from === null ? 'off' : `${a.quiet_from}:00 to ${a.quiet_to}:00`;
    await say(chat, `🔔 What comes to this chat\nPayments, top-ups and security always do. Tap to switch the rest.\nQuiet hours: ${quiet} · Low balance alert: ${a.low_cents > 0 ? `under ${usd(a.low_cents)}` : 'off'}\nDaily digest: ${a.digest ? 'on, each morning after a day with activity' : 'off'}`,
      [...rows(a.topics.map((t) => cb(`${t.on ? '✅' : '⬜'} ${TOPICS[t.topic] ?? label(t.topic)}`, `/alerts ${t.topic} ${t.on ? 'off' : 'on'}`)), 3), [cb(`${a.digest ? '✅' : '⬜'} Daily digest`, `/alerts digest ${a.digest ? 'off' : 'on'}`), cb('Quiet hours', '/alerts quiet'), cb('Low balance', '/alerts low')]], edit);
  }
  const wrongAmount = async (chat: number, tg: number, e: Expected) => { await ask(tg, e.expects, e.p); await say(chat, 'I read amounts like 100, $100 or 1,000. Type one, or tap Cancel.', [[STOP]]); };

  /** The answer to something the bot asked for. */
  async function typed(chat: number, tg: number, e: Expected, text: string): Promise<void> {
    const p = e.p, usdIn = typedAmount(text);
    switch (e.expects) {
      case 'topup_amount': return usdIn ? quoteFor(chat, tg, String(p.asset), usdIn) : wrongAmount(chat, tg, e);
      case 'redeem_points': {
        const n = Number(text.replace(/,/g, '').replace(/\s*(points?|pts)$/i, ''));
        if (!Number.isInteger(n) || n <= 0) { await ask(tg, e.expects, p); return void await say(chat, 'Type how many points, like 2,500, or tap Cancel.', [[STOP]]); }
        return prepare(chat, tg, 'redeem', { points: n }, `Redeem ${pts(n)}`, cb('Rewards', '/rewards'));
      }
      case 'card_name': {
        if (text.length > 30) { await ask(tg, e.expects, p); return void await say(chat, 'Keep the name to 30 letters. Type a shorter one, or tap Cancel.', [[STOP]]); }
        await act(tg, 'card_rename', { card: p.card, nickname: text });
        return showCard(chat, tg, String(p.card));
      }
      case 'card_limit': {
        const none = /^(0|tier|none)$/i.test(text);
        if (!none && !usdIn) return wrongAmount(chat, tg, e);
        const { c } = await oneCard(tg, String(p.card)), now: Row = { per_tx_usd: c.per_tx_usd, daily_usd: c.daily_usd, monthly_usd: c.monthly_usd };
        const r = await act(tg, 'card_limits', { card: c.id, ...now, [String(p.which)]: none ? null : usdIn });
        return r.needs_web ? finish(chat, tg, r) : showCard(chat, tg, c.id);
      }
      case 'try_amount': {
        if (!usdIn) return wrongAmount(chat, tg, e);
        const r = await get<{ works?: boolean; action?: string; say: string }>(tg, 'will_it_work', { card: p.card, amount: usdIn });
        return void await say(chat, `${r.works ? '✅' : '⛔'} ${r.say}`, [[...(r.action === 'topup' ? [cb('➕ Top up', '/topup')] : []), cb('Another price', `/try ${String(p.card)}`), cb('The card', `/card ${String(p.card)}`)]]);
      }
      case 'low_balance': {
        const off = /^(0|off)$/i.test(text);
        if (!off && !usdIn) return wrongAmount(chat, tg, e);
        await act(tg, 'low_balance', { usd: off ? 0 : usdIn });
        return showAlerts(chat, tg);
      }
      case 'quiet_hours': {
        const m = /^(\d{1,2})(?::00)?\s*(?:to|-|until|\s)\s*(\d{1,2})(?::00)?$/i.exec(text);
        if (!m || Number(m[1]) > 23 || Number(m[2]) > 23) { await ask(tg, e.expects, p); return void await say(chat, 'Type two hours from 0 to 23, like 22 to 8, or tap Cancel.', [[STOP]]); }
        await act(tg, 'alerts_set', { quiet_from: m[1], quiet_to: m[2] });
        return showAlerts(chat, tg);
      }
      case 'statement_month': {
        const m = typedMonth(text);
        if (!m) { await ask(tg, e.expects, p); return void await say(chat, 'Type a month like 2026-03 or March 2026, or tap Cancel.', [[STOP]]); }
        return command(chat, tg, `/statement ${m}`, {});
      }
      case 'dispute_details': return disputeSummary(chat, tg, String(p.tx), Number(p.reason), cut(text, 1000));
      case 'support_about': return finish(chat, tg, { ...(await act(tg, 'support_open', { tx: p.tx, body: text })), op: 'support_open' });
      case 'concierge_note': return finish(chat, tg, { ...(await act(tg, 'concierge_ask', { offer: p.offer, note: cut(text, 2000) })), op: 'concierge_ask' });
      case 'concierge_answer': return finish(chat, tg, { ...(await act(tg, 'concierge_answer', { id: p.id, text: cut(text, 1000) })), op: 'concierge_answer' });
      default: return void await say(chat, 'What would you like to do?', homeMenu());
    }
  }

  async function command(chat: number, tg: number, text: string, user: User, edit?: number): Promise<void> {
    const [cmd0, ...rest] = text.trim().split(/\s+/), cmd = (cmd0 ?? '').toLowerCase().replace(/@.*$/, ''), arg = rest.join(' ');
    const out = async (t: string, b?: TgButton[][], code?: string[]) => { await say(chat, t, b, edit, code); };
    switch (cmd) {
      case '/start': {
        const ref = /^ref_([a-z0-9]{6,12})$/.exec(arg)?.[1] ?? null;
        // the lead and its visit (the site's Telegram button carries a start token); the greeting below is the only one
        const inb = user.raw ? await d.db<{ welcome?: string } | null>('tg_inbound', { p: { ...(user.raw as Row), welcome: false } }) : null;
        const s = await d.db<{ new: boolean; terms_ok: boolean; pin_set: boolean; closed?: boolean }>('bot_start', { p_tg: tg, p_username: user.username ?? null, p_first_name: user.first ?? null, p_ref: ref });
        if (s.closed) return out('This account is closed. Write here if you think that is wrong, and a person looks at it.');
        const ready = s.terms_ok && s.pin_set, link = ready ? null : await web(tg);
        const hello = `🐷 ${s.new ? inb?.welcome ?? 'Your PiggyBank account is ready.' : 'Welcome back to PiggyBank.'}\nThis is the only official bot. We never message you first and never ask for your PIN, CVV or Telegram code.${ready ? '' : '\nNext: accept the terms and set your 6-digit PIN. It takes a minute and no password.'}`;
        const id = await say(chat, hello, link ? [[link('Set up my account', '/account')], ...(inApp('Set up inside Telegram', '/account').length ? [inApp('Set up inside Telegram', '/account')] : [])] : homeMenu());
        await d.db('tg_note_out', { p_chat: chat, p_body: hello, p_tg_message_id: id });
        return;
      }
      case '/home': return out('🐷 What would you like to do?', homeMenu());
      case '/cancel': return out('Cancelled. Nothing changed.', homeMenu());
      case '/more': return out('More', moreMenu());
      case '/balance': {
        const h = await get<Record<string, number | string | null>>(tg, 'home');
        const next = h.next_tier_name ? `\n${usd(Math.max(Number(h.next_tier_cents) - Number(h.spend_90d_cents), 0))} more spend for ${h.next_tier_name}` : '';
        return out(`💰 ${usd(h.balance_cents)} available\n⏳ ${usd(h.pending_cents)} pending\n🎁 ${s1(Number(h.points_available ?? 0), 'point')} (${usd(h.points_value_cents)}) · ${pts(h.points_pending)} pending\n${h.tier_name}${next}`, [[cb('➕ Top up', '/topup'), cb('💳 Cards', '/cards'), cb('Payments', '/tx')]]);
      }
      case '/topup': {
        const f = await get<{ fee_bps: number; assets: Array<{ id: string; symbol: string; network_label: string; maintenance: string | null }> }>(tg, 'funding');
        const first = (rest[0] ?? '').toLowerCase(), bySymbol = f.assets.filter((a) => a.symbol.toLowerCase() === first), open = f.assets.filter((a) => !a.maintenance);
        let asset = f.assets.find((a) => a.id === first) ?? (bySymbol.length === 1 ? bySymbol[0] : undefined);
        const money = rest.slice(asset || bySymbol.length ? 1 : 0).join(' '), amount = money ? typedAmount(money) : null;
        const name = (a: { symbol: string; network_label: string }) => `${a.symbol} ${a.network_label.replace(/ \(.*\)/, '').replace('BNB Smart Chain', 'BNB Chain')}`;
        if (asset?.maintenance) { const m = asset; asset = undefined; await out(`${name(m)} is paused: ${m.maintenance}. Pick another coin.`, rows(open.map((a) => cb(name(a), `/topup ${a.id}${amount ? ` ${amount}` : ''}`)), 3)); return; }
        if (!asset) {
          if (rest.length && !amount && !bySymbol.length) return out('I did not find that coin or amount. Pick a coin first, or send something like /topup 100.', rows(open.map((a) => cb(name(a), `/topup ${a.id}`)), 3));
          const s = await get<{ last: { asset: string; symbol: string; network: string; usd: number } | null }>(tg, 'topup_start');
          const again = s.last && !rest.length ? [[cb(`🔁 Again: ${usd(Math.round(s.last.usd * 100))} with ${name({ symbol: s.last.symbol, network_label: s.last.network })}`, `/topup ${s.last.asset} ${s.last.usd}`)]] : [];
          return out(`➕ Pick a coin and network${amount ? ` for ${usd(Math.round(amount * 100))}` : ''}. The ${f.fee_bps / 100}% funding fee is shown before you send.`, [...again, ...rows((bySymbol.length ? bySymbol.filter((a) => !a.maintenance) : open).map((a) => cb(name(a), `/topup ${a.id}${amount ? ` ${amount}` : ''}`)), 3)]);
        }
        if (amount) return quoteFor(chat, tg, asset.id, amount, edit);
        await ask(tg, 'topup_amount', { asset: asset.id });
        const n = (v: number) => cb(`$${pts(v)}`, `/topup ${asset!.id} ${v}`);
        return out(`${money ? 'I read amounts like 100, $100 or 1,000.\n' : ''}How much should land on your card with ${name(asset)}? Tap one, or type any amount in dollars.`, [[n(50), n(100), n(250)], [n(500), n(1000), STOP]]);
      }
      case '/cards': {
        const c = await cardsOf(tg), live = c.cards.filter((x) => x.status !== 'terminated'), from = Math.max(Number(arg) || 0, 0), show = live.slice(from, from + 6);
        if (!live.length) { const link = await web(tg); return out('No cards yet. Your first one is made when you accept the terms.', [[link('Open my account', '/account')]]); }
        const nav = [...(from > 0 ? [cb('Earlier cards', `/cards ${Math.max(from - 6, 0)}`)] : []), ...(live.length > from + 6 ? [cb('More cards', `/cards ${from + 6}`)] : [])];
        return out(`${show.map((x) => `💳 ${x.label} · ${cardState(x)}`).join('\n')}\nTap a card for its limits, name and freeze.`, [...show.map((x) => [cb(x.label, `/card ${x.id}`)]), ...(nav.length ? [nav] : []), [cb('New card', '/newcard'), cb('🧊 Freeze', '/freeze'), cb('Pause', '/pause')]]);
      }
      case '/card': return showCard(chat, tg, rest[0]!, edit);
      case '/name': { await oneCard(tg, rest[0]!); await ask(tg, 'card_name', { card: rest[0] }); return out('What should this card be called? Type a name of up to 30 letters.', [[STOP]]); }
      case '/lim': {
        const { l, c } = await oneCard(tg, rest[0]!), t = l.tier, which = { tx: ['per_tx_usd', 'one payment', t.tx_usd], day: ['daily_usd', 'a day', t.day_usd], month: ['monthly_usd', 'a month', t.month_usd] }[rest[1] ?? ''] as [string, string, number] | undefined;
        if (!which) return out('Which limit?', [[cb('One payment', `/lim ${c.id} tx`), cb('A day', `/lim ${c.id} day`), cb('A month', `/lim ${c.id} month`)], [cb('Back to the card', `/card ${c.id}`)]]);
        await ask(tg, 'card_limit', { card: c.id, which: which[0] });
        return out(`Type the most for ${which[1]} in dollars, like 200. ${l.tier.name} allows up to ${usd(which[2] * 100)}; type 0 to use that.\nA lower limit works at once. A higher one asks for your PIN on the website.`, [[STOP]]);
      }
      case '/try': { const { c } = await oneCard(tg, rest[0]!); await ask(tg, 'try_amount', { card: c.id }); return out(`What is the price? Type it in dollars and I check ${c.label}: limits, blocks and balance. Nothing is paid.`, [[STOP]]); }
      case '/newcard': {
        const { tier } = await cardsOf(tg), kinds = [['Virtual', 'virtual'], ...(tier.disposable ? [['Single-use', 'disposable']] : [])] as Array<[string, string]>;
        const n = await menu(tg, kinds.map(([, kind]) => ({ op: 'card_new', p: { kind } })));
        return out(`Make a new card?${tier.disposable ? '' : ' Single-use cards come with Truffle and Vault.'}`, [[...kinds.map(([t], i) => nb(t, n[i]!)), cb('Cancel', '/cards')]]);
      }
      case '/freeze': {
        const live = (await cardsOf(tg)).cards.filter((x) => x.status === 'active');
        if (live.length > 1 && !edit && arg.toLowerCase() !== 'all') {
          const n = await menu(tg, [{ op: 'card_freeze' }, ...live.slice(0, 9).map((x) => ({ op: 'card_freeze', p: { card: x.id } }))]);
          return out('Freeze which card? Payments stop at once.', [[nb(`🧊 All ${live.length} cards now`, n[0]!)], ...live.slice(0, 9).map((x, i) => [nb(x.label, n[i + 1]!)])]);
        }
        const o = await outcome(tg, { ...(await act(tg, 'card_freeze')), op: 'card_freeze' });
        return void await say(chat, o.text, o.buttons);
      }
      case '/lost': {
        const r = await act(tg, 'lost_freeze', { why: 'lost' }), live = (await cardsOf(tg)).cards.filter((k) => k.status !== 'terminated').slice(0, 6);
        const recent = (await get<{ rows: Tx[] }>(tg, 'txs', { limit: 5 })).rows.filter((t) => t.status !== 'declined');
        const n = live.length ? await menu(tg, live.map((x) => ({ op: 'lost_gone', p: { card: x.id } }))) : [];
        return void await say(chat, `${Number(r.frozen) > 0 ? String(r.say) : '🧊 Your cards are frozen.'}\nFound it? Unfreeze it in Cards. Gone for good? End it here and a new one is made.${recent.length ? `\nCheck your latest payments:\n${recent.map((t) => `${usd(t.amount_cents)} ${t.merchant} · ${at(t.at)}`).join('\n')}` : ''}`,
          [...live.map((x, i) => [nb(`Gone: end ${x.label}`, n[i]!)]), [cb('Found it', '/cards'), cb('A payment is not mine', '/tx')]]);
      }
      case '/pause': {
        if (arg) {
          const days = typedDays(arg);
          if (!days) return out('Pause for whole days, like /pause 5.', [[cb('Choose', '/pause')]]);
          const o = await outcome(tg, { ...(await act(tg, 'pause_set', { days })), op: 'pause_set' });
          return out(o.text, o.buttons);
        }
        const until = (await cardsOf(tg)).pause_until, on = future(until), n = await menu(tg, [...[1, 3, 7, 14, 30].map((days) => ({ op: 'pause_set', p: { days } })), ...(on ? [{ op: 'pause_end' }] : [])]);
        const b = [1, 3, 7, 14, 30].map((v, i) => nb(s1(v, 'day'), n[i]!));
        return on ? out(`🧊 Your cards are paused until ${at(until)} (Toronto time). End it now, or start again from today:`, [[nb('End the pause', n[5]!)], b.slice(0, 3), b.slice(3)])
          : out('Pause every card for how long? They wake up on their own. You can also type /pause 5.', [b.slice(0, 3), b.slice(3)]);
      }
      case '/tx': {
        const off = Math.max(Number(arg) || 0, 0), r = await get<{ total: number; rows: Tx[] }>(tg, 'txs', { limit: 6, offset: off });
        if (!r.rows.length) return out('No payments yet. Your first tap shows up here in seconds.', [[cb('➕ Top up', '/topup')]]);
        const nav = [...(off > 0 ? [cb('Newer', `/tx ${Math.max(off - 6, 0)}`)] : []), ...(r.total > off + 6 ? [cb('Older', `/tx ${off + 6}`)] : []), cb('Statement', '/statement')];
        return out(`${r.rows.map((t, i) => `${off + i + 1}. ${markOf(t)} ${usd(t.amount_cents)} ${t.merchant} · ${at(t.at)}`).join('\n')}\nTap one to dispute it, block the shop or ask.`,
          [...rows(r.rows.filter((t) => t.id).map((t, i) => cb(`${off + i + 1}. ${cut(t.merchant, 13)}`, `/t ${t.id}`)), 3), nav]);
      }
      case '/t': return showTx(chat, tg, rest[0]!, edit);
      case '/bm': {
        const t = await get<Tx>(tg, 'tx', { tx: uuid(rest[0]) }), [yes, no] = await menu(tg, [{ op: 'merchant_block', p: { tx: t.id } }, { op: 'cancel' }]);
        return out(`Block ${t.merchant} on this card? New payments there stop. You can unblock it on the website.`, [[nb('Block it', yes!), nb('Cancel', no!)]]);
      }
      case '/d': return out('What went wrong with this payment?', [...rows(REASONS.map(([, t], i) => cb(t, `/dr ${uuid(rest[0])} ${i}`)), 2), [cb('Back', `/t ${rest[0]}`)]]);
      case '/dr': { await ask(tg, 'dispute_details', { tx: uuid(rest[0]), reason: Number(rest[1]) }); return out('Tell me what happened in one message. It helps you win.', [[cb('Skip this', `/dc ${rest[0]} ${rest[1]}`), cb('Back', `/d ${rest[0]}`)]]); }
      case '/dc': return disputeSummary(chat, tg, uuid(rest[0]), Number(rest[1]), '', edit);
      case '/st': { await ask(tg, 'support_about', { tx: uuid(rest[0]) }); return out('Write what happened with this payment in one message. A person answers.', [[STOP]]); }
      case '/spend': {
        const s = await get<{ total_cents: number; previous_cents: number; categories: Array<{ category: string; cents: number }>; merchants: Array<{ merchant: string; cents: number }> }>(tg, 'spend'), link = await web(tg);
        return out(`🐷 This month ${usd(s.total_cents)} (last month ${usd(s.previous_cents)})\n${s.categories.slice(0, 3).map((c) => `${c.category} ${usd(c.cents)}`).join(' · ') || 'No spend yet'}${s.merchants.length ? `\nMost at: ${s.merchants.slice(0, 3).map((m) => m.merchant).join(', ')}` : ''}`, [[link('Open analytics', '/account/transactions'), cb('Payments', '/tx')]]);
      }
      case '/statement': {
        const month = rest[0] ? typedMonth(/^(csv|pdf)$/i.test(rest.at(-1)!) ? rest.slice(0, -1).join(' ') : arg) : null, fmt = /^(csv|pdf)$/i.exec(rest.at(-1) ?? '')?.[0].toLowerCase() as 'csv' | 'pdf' | undefined;
        if (rest[0] === 'other') { await ask(tg, 'statement_month'); return out('Which month? Type it like 2026-03 or March 2026.', [[STOP]]); }
        if (!month) return out(`${rest[0] ? 'I read months like 2026-03 or March 2026.\n' : ''}Which month?`, [...rows(lastMonths(6).map((m) => cb(monthName(m), `/statement ${m}`)), 3), [cb('An older month', '/statement other')]]);
        if (!fmt) return out(`Your ${monthName(month)} statement: PDF to keep, or CSV for a spreadsheet?`, [[cb('PDF', `/statement ${month} pdf`), cb('CSV', `/statement ${month} csv`), cb('Other month', '/statement')]]);
        const f = await d.statement(tg, month, fmt);
        if (!f) return out(`Nothing happened on your card in ${monthName(month)}.`, [[cb('Other month', '/statement')]]);
        const r = await d.tg.sendDocument(chat, f.name, f.bytes, `Your ${monthName(month)} statement.`, f.plain);
        if (!r.ok) { const link = await web(tg); return out('The statement could not be sent here. Download it in your account.', [[link('Payments', '/account/transactions')]]); }
        return out(`Your ${monthName(month)} statement is below.`, [[cb('Other month', '/statement'), cb('Menu', '/home')]]);
      }
      case '/rewards': {
        const r = await get<{ available: number; pending: number; value_cents: number; min: number; point_cents: number; hold: string | null; redemptions?: Array<{ id: string; kind: string; status: string; points: number; undo_until: string | null }> }>(tg, 'rewards'), link = await web(tg);
        const ok = r.available >= r.min && !r.hold, amounts = ok ? [...new Set([r.min, 5000, 10000, 25000])].filter((n) => n >= r.min && n < r.available).slice(0, 3) : [];
        const last = r.redemptions?.find((x) => x.kind === 'statement_credit' && x.status === 'done' && future(x.undo_until)), undo = last ? await menu(tg, [{ op: 'redeem_undo', p: { id: last.id } }]) : [];
        return out(`🎁 ${s1(r.available, 'point')} ready (${usd(r.value_cents)})\n⏳ ${pts(r.pending)} pending${r.available < r.min ? `\nUnlocks at ${pts(r.min)} points (${pts(r.min - r.available)} to go)` : ''}${r.hold ? `\nOn review: ${r.hold}` : ''}${ok ? '\nHow many to turn into card balance?' : ''}`,
          [...rows([...amounts.map((n) => cb(`${pts(n)} → ${usd(Math.floor(n * (r.point_cents ?? 0.5)))}`, `/redeem ${n}`)), ...(ok ? [cb(`All → ${usd(r.value_cents)}`, `/redeem ${r.available}`), cb('Other amount', '/redeem')] : [])], 2),
            ...(last && undo[0] ? [[nb(`Undo the last ${pts(last.points)}`, undo[0])]] : []), [cb('Use at Concierge', '/concierge'), link('All rewards', '/account/rewards')]]);
      }
      case '/redeem': {
        const n = Number(arg.replace(/,/g, ''));
        if (!arg) { await ask(tg, 'redeem_points'); return out('How many points? Type a number, like 2,500.', [[STOP]]); }
        if (!Number.isInteger(n) || n <= 0) return out('Type how many points, like /redeem 2500.', [[cb('Rewards', '/rewards')]]);
        return prepare(chat, tg, 'redeem', { points: n }, `Redeem ${pts(n)}`, cb('Rewards', '/rewards'), edit);
      }
      case '/tier': {
        const t = await get<{ tier: string; spend_90d_cents: number; vault_left: number; tiers: Array<{ key: string; name: string; rank: number; rate: number; qualify_cents: number; price_cents: number | null }> }>(tg, 'tier'), link = await web(tg);
        const cur = t.tiers.find((x) => x.key === t.tier)!, next = t.tiers.find((x) => x.rank === cur.rank + 1);
        return out(`🐷 ${cur.name} · ${s1(cur.rate, 'point')} per dollar${next ? `\n${progress(t.spend_90d_cents, next.qualify_cents)} ${usd(t.spend_90d_cents)} of ${usd(next.qualify_cents)} in 90 days for ${next.name}` : ''}${t.tier !== 'vault' ? `\nVault cards left: ${t.vault_left} of 100` : ''}`,
          [[...(next?.price_cents ? [cb(`Get ${next.name} · ${usd(next.price_cents)}`, `/buytier ${next.key}`)] : []), link('Compare tiers', '/account/tier')]]);
      }
      case '/buytier': return prepare(chat, tg, 'tier_buy', { tier: arg.toLowerCase() }, 'Buy it', cb('My tier', '/tier'), edit);
      case '/refer': {
        const r = await get<{ code: string; bps: number; invited: number; active: number; month_cents: number; lifetime_cents: number }>(tg, 'refer'), link = await web(tg);
        const inv = `https://t.me/${(await d.officialHandles())[0] ?? 'piggybankcardsbot'}?start=ref_${r.code}`;
        return out(`🐷 Earn ${r.bps / 100}% of what friends spend, for life, paid to your card within 2 weeks.\n${inv}\nInvited ${r.invited} · active ${r.active} · this month ${usd(r.month_cents)} · paid ${usd(r.lifetime_cents)}`,
          [[{ text: 'Share my link', url: `https://t.me/share/url?url=${encodeURIComponent(inv)}&text=${encodeURIComponent('A crypto card you top up from your wallet:')}` }, { text: 'Copy my link', copy: inv }], [link('Details', '/account/referral')]]);
      }
      case '/concierge': {
        const c = await get<{ offers: Array<{ id: string; title: string; summary: string }>; requests: Cg[] }>(tg, 'concierge'), open = c.requests.filter((r) => r.status === 'requested' || r.status === 'quoted');
        if (!c.offers.length && !open.length) return out('🛎 Concierge has no open offers right now. Write here what you need and a person looks for it.', [[cb('Support', '/support')]]);
        return out(`🛎 Pick a service and say what you need. A price comes back here; you pay only if you like it.${open.length ? `\n${open.map((r) => `${r.status === 'quoted' ? '✅' : '⏳'} ${r.offer}: ${r.status === 'quoted' ? `${usd(Math.round(Number(r.amount) * 100))}, waiting for you` : r.asks?.some((a) => !a.answer) ? 'a question for you' : 'price on its way'}`).join('\n')}` : ''}`,
          [...open.map((r) => [cb(cut(`${r.status === 'quoted' ? 'See the price' : 'My request'}: ${r.offer}`, 40), `/cg ${r.id}`)]), ...rows(c.offers.map((o) => cb(cut(o.title, 28), `/co ${o.id}`)), 2)]);
      }
      case '/co': {
        const c = await get<{ offers: Array<{ id: string; title: string; summary: string; business: string }> }>(tg, 'concierge'), o = c.offers.find((x) => x.id === uuid(rest[0]));
        if (!o) return out('That offer is closed. Pick another one.', [[cb('Concierge', '/concierge')]]);
        await ask(tg, 'concierge_note', { offer: o.id });
        const [plain] = await menu(tg, [{ op: 'concierge_ask', p: { offer: o.id } }]);
        return out(`🛎 ${o.title} · ${o.business}\n${cut(o.summary, 400)}\nWhat do you need? Write dates, people and budget in one message.`, [[nb('Ask without a note', plain!), cb('Back', '/concierge')]]);
      }
      case '/cg': case '/cgp': {
        const c = await get<{ requests: Cg[]; points: number; min: number; x: number; point_cents: number }>(tg, 'concierge'), r = c.requests.find((x) => x.id === uuid(rest[0]));
        if (!r) return out('That request is closed.', [[cb('Concierge', '/concierge')]]);
        const cents = Math.round(Number(r.amount ?? 0) * 100), need = Math.ceil(cents / (c.point_cents * c.x)), use = Math.min(c.points, need);
        if (cmd === '/cgp') return prepare(chat, tg, 'concierge_pay', { id: r.id, ...(rest[1] === 'p' ? { points: use } : {}) }, `Pay ${usd(cents)}`, cb('Back', `/cg ${r.id}`), edit);
        const [stop] = r.status === 'requested' || r.status === 'quoted' ? await menu(tg, [{ op: 'concierge_cancel', p: { id: r.id } }]) : [];
        const open = r.status === 'requested' ? r.asks?.find((a) => !a.answer) : undefined;
        if (open) { await ask(tg, 'concierge_answer', { id: r.id }); return out(`🛎 ${r.business} asks about ${r.offer}:\n${open.question}\nType your answer here. Never send a card number, a PIN or an identity document.`, [[nb('Cancel the request', stop!), cb('Back', '/concierge')]]); }
        if (r.status === 'requested') return out(`⏳ ${r.offer}\nAsked ${oneStop(at(r.created_at))} The price comes here as soon as it is ready.`, [[nb('Cancel the request', stop!), cb('Back', '/concierge')]]);
        if (r.status !== 'quoted') return out(`${r.status === 'paid' ? '✅' : '⏳'} ${r.offer}: ${label(r.status).toLowerCase()}.`, [[cb('Concierge', '/concierge')]]);
        const link = await web(tg);
        return out(`🛎 ${r.offer}: ${usd(cents)}\nHeld until ${at(r.expires_at)} (Toronto time).${use >= c.min ? `\nYour points count for more here: ${pts(use)} of them cover ${usd(Math.min(Math.floor(use * c.point_cents * c.x), cents))}.` : ''}`,
          [[cb('Pay from balance', `/cgp ${r.id}`), ...(use >= c.min ? [cb('Use points', `/cgp ${r.id} p`)] : [])], [link('Pay with crypto', '/account/concierge'), nb('No, thanks', stop!)]]);
      }
      case '/alerts': {
        const [what, to] = rest;
        if (what === 'quiet') { if (to === 'off') { await act(tg, 'alerts_set', { quiet_from: '', quiet_to: '' }); return showAlerts(chat, tg, edit); } await ask(tg, 'quiet_hours'); return out('When should it be quiet? Type two hours, like 22 to 8. Payments and security still reach you.', [[cb('No quiet hours', '/alerts quiet off'), cb('Back', '/alerts')]]); }
        if (what === 'low') { await ask(tg, 'low_balance'); return out('Tell you under which balance? Type dollars, like 25, or 0 for no alert.', [[cb('Back', '/alerts')]]); }
        if (what && (to === 'on' || to === 'off')) await act(tg, 'alerts_set', what === 'digest' ? { digest: to === 'on' } : { topic: what, on: to === 'on' });
        return showAlerts(chat, tg, edit);
      }
      case '/support': { const link = await web(tg); return out('🛟 Write your question here, with photos if they help (cover card numbers). Our team replies in this chat. Simple questions may get an automated answer first, and you can ask for a person at any time.\nSupport never messages you first and never asks for your PIN or card details.', [...quick(), [cb('🧊 Freeze a card', '/freeze'), link('My cases', '/account/cases')]]); }
      case '/help': {
        if (arg === 'decline') {
          const t = (await get<{ rows: Tx[] }>(tg, 'txs', { limit: 1, status: 'declined' })).rows[0];
          if (!t) return out('I see no declined payment on your cards. If a shop says no, the payment did not reach us: check the number, the date and the ZIP code there. Or write here what happened.', [[cb('My cards', '/cards'), cb('Support', '/support')]]);
          return showTx(chat, tg, t.id, edit);
        }
        if (arg === 'topup') {
          const f = await get<{ deposits: Array<{ amount: string; symbol: string; network: string; confirmations: number; needed: number; status: string; net_cents: number | null; at: string }>; quotes: Row[] }>(tg, 'funding');
          const line = (x: (typeof f.deposits)[number]) => `${x.status === 'credited' ? '✅' : '⏳'} ${x.amount} ${x.symbol} · ${x.status === 'credited' ? `${usd(x.net_cents)} on your card` : x.status === 'confirming' || x.status === 'detected' ? `${Math.min(x.confirmations, x.needed)} of ${x.needed} confirmations` : x.status === 'dust' ? 'under the least amount, joins your next one' : x.status === 'held' ? 'being checked, see your cases' : x.status === 'needs_ok' ? 'waiting for your choice' : 'going back to you'}`;
          return out(f.deposits.length ? `${f.deposits.slice(0, 3).map(line).join('\n')}\nNot in this list? Write here with the coin, the network and the transaction ID from your wallet.` : 'No transfer has reached your addresses yet. Check in your wallet that it is sent and confirmed. If it is, write here with the coin, the network and the transaction ID.', [[cb('➕ Top up', '/topup'), cb('Support', '/support')]]);
        }
        return command(chat, tg, '/support', user, edit);
      }
      case '/status': {
        const s = await d.db<{ components: Array<{ name: string; status: string }> }>('status_public', {}), down = s.components.filter((c) => !['operational', 'unknown'].includes(c.status));
        return out(down.length ? `⏳ ${down.map((c) => `${c.name}: ${COMPONENT[c.status] ?? c.status.replace(/_/g, ' ')}`).join('\n')}` : '✅ Everything is working.', [[page('Status page', '/status')]]);
      }
      case '/verify': {
        const h = arg.replace(/^(?:https?:\/\/)?(?:t\.me\/)?@?/, '').replace(/[/?].*$/, '').toLowerCase();
        if (!h) return out('Send /verify @handle and I will tell you whether it is an official PiggyBank account.');
        if (!/^[a-z0-9_]{3,40}$/.test(h)) return out('That is not a Telegram handle. Send it like /verify @handle.');
        return out((await d.officialHandles()).includes(h) ? `✅ @${h} is an official PiggyBank account.` : `⛔ @${h} is NOT PiggyBank. Do not send it money or codes. Our support never messages you first.`);
      }
      case '/settings': {
        const link = await web(tg), [end] = await menu(tg, [{ op: 'sessions_end' }]);
        return out('Security and settings. The links open your account signed in; they work once, for 10 minutes.', [[link('PIN and codes', '/account/security'), link('Email and sign-in', '/account/settings')], [cb('Alerts', '/alerts'), nb('Sign out the website', end!)], ...(inApp('Open inside Telegram', '/account').length ? [inApp('Open inside Telegram', '/account')] : [])]);
      }
      case '/web': { const link = await web(tg); return out('Your account on the web. This link works once, for 10 minutes.', [[link('Open my account', '/account')]]); }
      default: return out('I did not get that. Here is the menu.', homeMenu());
    }
  }
  const setUp = async (tg: number): Promise<TgButton[][]> => [[(await web(tg))('Set up my account', '/account')]];
  return { say, command, typed, finish, quick, setUp };
}
