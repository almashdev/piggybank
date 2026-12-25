// The Telegram bot @piggybankcardsbot (CARD_SPEC 4). A thin client of the database: every rule (who may do what, the
// PIN, rate limits, single-use buttons) is decided there. This file reads an update, calls the database and writes the
// reply. Copy rules: amount and merchant first, at most 4 lines then buttons, at most 3 buttons a row, emoji only as a
// status marker, messages edited in place to their final state. No card number, PIN or full address ever goes out
// (the transport's PAN guard refuses one anyway).
import { groupChat, parseCallback, parseUpdate, type Telegram, type TgButton } from '../../integrations/telegram/index.ts';

export type Db = <T = unknown>(fn: string, args: Record<string, unknown>) => Promise<T>;
export interface BotDeps {
  db: Db; tg: Telegram; origin: string;
  /** a rate from the provider and the deposit address, both on the server */
  quote: (tg: number, asset: string, usd: string) => Promise<Record<string, unknown>>;
  statementCsv: (tg: number) => Promise<{ name: string; bytes: Uint8Array } | null>;
  officialHandles: () => Promise<string[]>;
}
const FOOT = '\n\nPiggyBank will never ask for your PIN, CVV or Telegram code.';
export const COMMANDS: Array<{ command: string; description: string }> = [
  { command: 'home', description: 'Main menu' }, { command: 'balance', description: 'Balance, pending and points' }, { command: 'topup', description: 'Top up with crypto' },
  { command: 'cards', description: 'Your cards' }, { command: 'freeze', description: 'Freeze all cards now' }, { command: 'lost', description: 'Lost or stolen card' },
  { command: 'tx', description: 'Recent payments' }, { command: 'spend', description: 'This month' }, { command: 'statement', description: 'This month as a file' },
  { command: 'rewards', description: 'Points and redeem' }, { command: 'tier', description: 'Your tier' }, { command: 'refer', description: 'Invite friends' },
  { command: 'newcard', description: 'New virtual card' }, { command: 'pause', description: 'Holiday pause' }, { command: 'concierge', description: 'Concierge' },
  { command: 'alerts', description: 'Notifications' }, { command: 'support', description: 'Talk to our team' }, { command: 'status', description: 'Service status' },
  { command: 'verify', description: 'Is this account really PiggyBank?' }, { command: 'settings', description: 'Security and settings' }
];
const usd = (c: unknown) => { const n = Number(c ?? 0); return `${n < 0 ? '-' : ''}$${(Math.abs(n) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; };
const num = (n: unknown) => Number(n ?? 0).toLocaleString('en-US');
const nb = (t: string, nonce: string): TgButton => ({ text: t, data: `n:${nonce}` });
const cb = (t: string, cmd: string): TgButton => ({ text: t, data: `c:${cmd}`.slice(0, 64) });

export function makeBot(d: BotDeps) {
  const url = (t: string, path: string): TgButton => ({ text: t, url: `${d.origin}${path}` });
  const say = (chat: number, text: string, buttons?: TgButton[][], edit?: number) => d.tg.sendMessage(chat, text, { ...(buttons?.length ? { buttons } : {}), ...(edit ? { editMessageId: edit } : {}) });
  const webLink = async (tg: number, next = '/account') => url('Open my account', `/account/tg?t=${await d.db<string>('bot_web_link', { p_tg: tg, p_next: next })}`);
  const homeMenu = (): TgButton[][] => [[cb('💰 Balance', '/balance'), cb('➕ Top up', '/topup'), cb('💳 Cards', '/cards')], [cb('🎁 Rewards', '/rewards'), cb('🛎 Concierge', '/concierge'), cb('⋯ More', '/more')]];
  const more = (): TgButton[][] => [[cb('Payments', '/tx'), cb('This month', '/spend'), cb('Statement', '/statement')], [cb('Tier', '/tier'), cb('Refer', '/refer'), cb('Pause', '/pause')], [cb('Support', '/support'), cb('Status', '/status'), cb('Settings', '/settings')]];
  /** A result of a write: its sentence, or the one-time web link when the PIN is needed. */
  const outcome = (r: Record<string, unknown>): { text: string; buttons?: TgButton[][] } => {
    if (r.needs_web) return { text: String(r.say ?? 'This needs your PIN on the website.') + FOOT, buttons: [[url('Open the secure page', `/account/confirm?t=${String(r.token)}`)]] };
    const q = r.quote as Record<string, unknown> | undefined;
    if (q?.address) return { text: `✅ Send ${String(q.send)} ${String(q.symbol)} on ${String(q.network)}\n${String(q.address)}\n${String(q.warning)}\n${usd(q.net_cents)} lands on your card (fee ${usd(q.fee_cents)}).` };
    return { text: String(r.say ?? (r.ok === false ? r.error ?? 'That did not work.' : '✅ Done.')) };
  };

  async function command(chat: number, tg: number, text: string, user: { username?: string; first?: string; raw?: unknown }, edit?: number): Promise<void> {
    const [cmd0, ...rest] = text.trim().split(/\s+/);
    const cmd = (cmd0 ?? '').toLowerCase().replace(/@.*$/, ''), arg = rest.join(' ');
    const get = <T>(op: string, p: Record<string, unknown> = {}) => d.db<T>('bot_get', { p_tg: tg, p_op: op, p });
    const doOp = (op: string, p: Record<string, unknown> = {}) => d.db<Record<string, unknown>>('bot_do', { p_tg: tg, p_op: op, p });
    switch (cmd) {
      case '/start': {
        const ref = /^ref_([a-z0-9]{6,12})$/.exec(arg)?.[1] ?? null;
        // the lead and its visit (the site's Telegram button carries a start token) and the configured welcome, as before
        if (user.raw) await d.db('tg_inbound', { p: user.raw });
        const s = await d.db<{ new: boolean; terms_ok: boolean; pin_set: boolean; closed?: boolean }>('bot_start', { p_tg: tg, p_username: user.username ?? null, p_first_name: user.first ?? null, p_ref: ref });
        if (s.closed) return void say(chat, 'This account is closed. Message /support if you think that is wrong.');
        const hello = `🐷 ${s.new ? 'Your PiggyBank account is ready' : 'Welcome back to PiggyBank'}.\nThis is the only official bot. We never message you first and never ask for your PIN, CVV or Telegram code.`;
        if (!s.terms_ok || !s.pin_set) return void say(chat, `${hello}\nNext: accept the terms and set your 6-digit PIN on the website (one tap, no password).`, [[await webLink(tg, '/account')]]);
        return void say(chat, hello, homeMenu());
      }
      case '/home': return void say(chat, '🐷 What would you like to do?', homeMenu(), edit);
      case '/more': return void say(chat, 'More', more(), edit);
      case '/balance': {
        const h = await get<Record<string, number | string | null>>('home');
        const next = h.next_tier_name ? `\n${usd(Math.max(Number(h.next_tier_cents) - Number(h.spend_90d_cents), 0))} more spend for ${h.next_tier_name}` : '';
        return void say(chat, `💰 ${usd(h.balance_cents)} available\n⏳ ${usd(h.pending_cents)} pending\n🎁 ${num(h.points_available)} pts (${usd(h.points_value_cents)}) · ${num(h.points_pending)} pending\n${h.tier_name}${next}`, [[cb('➕ Top up', '/topup'), cb('💳 Cards', '/cards')]], edit);
      }
      case '/topup': {
        const [asset, amount] = rest;
        const f = await get<{ fee_bps: number; assets: Array<{ id: string; symbol: string; network_label: string; maintenance: string | null }> }>('funding');
        if (!asset) return void say(chat, `➕ Pick a coin and network. The ${f.fee_bps / 100}% funding fee is shown before you send.`,
          chunk(f.assets.filter((a) => !a.maintenance).slice(0, 9).map((a) => cb(`${a.symbol} ${a.network_label.replace(/ \(.*\)/, '')}`, `/topup ${a.id}`)), 3), edit);
        if (!amount) return void say(chat, 'How much should land on your card?', [[cb('$50', `/topup ${asset} 50`), cb('$100', `/topup ${asset} 100`), cb('$250', `/topup ${asset} 250`)], [cb('$500', `/topup ${asset} 500`), cb('$1,000', `/topup ${asset} 1000`)]], edit);
        const r = await d.quote(tg, asset, amount);
        const q = r.quote as Record<string, unknown> | undefined;
        if (!q) return void say(chat, outcome(r).text, undefined, edit);
        const n = await d.db<{ confirm: string; cancel: string }>('bot_buttons', { p_tg: tg, p_op: 'quote_confirm', p: { id: q.id } });
        return void say(chat, `You send ${String(q.send)} ${String(q.symbol)}\nFunding fee ${Number(q.fee_bps) / 100}% · -${usd(q.fee_cents)}\nArrives on card ${usd(q.net_cents)}\nRate locked for 15 minutes · your wallet pays its network fee`,
          [[nb(`Confirm · ${usd(q.net_cents)} to card`, n.confirm), nb('Cancel', n.cancel)]], edit);
      }
      case '/cards': {
        const c = await get<{ cards: Array<{ id: string; label: string; status: string; frozen_by: string | null; kind: string }> }>('cards');
        const live = c.cards.filter((x) => x.status !== 'terminated');
        if (!live.length) return void say(chat, 'No cards yet. Your first one is made when you accept the terms.', [[await webLink(tg)]]);
        const rows: TgButton[][] = [];
        for (const x of live.slice(0, 6)) {
          const n = await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: x.status === 'active' ? 'card_freeze' : 'card_unfreeze', p: { card: x.id } });
          rows.push([nb(`${x.status === 'active' ? '🧊 Freeze' : '✅ Unfreeze'} ${x.label}`, n.confirm), url('Details', `/account/cards/${x.id}/reveal`)]);
        }
        return void say(chat, live.map((x) => `💳 ${x.label} · ${x.kind} · ${x.status}`).join('\n'), rows, edit);
      }
      case '/newcard': {
        const a = await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: 'card_new', p: { kind: 'virtual' } }), b = await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: 'card_new', p: { kind: 'disposable' } });
        return void say(chat, 'Which card?', [[nb('Virtual', a.confirm), nb('Single-use', b.confirm)]], edit);
      }
      case '/freeze': { const r = await doOp('card_freeze', {}); return void say(chat, `${outcome(r).text}\nUnfreeze needs your PIN on the website: /cards`); }
      case '/lost': {
        const r = await doOp('lost_freeze', { why: 'lost' });
        const c = await get<{ cards: Array<{ id: string; label: string; status: string }> }>('cards');
        const rows: TgButton[][] = [[url('Found it: unfreeze', '/account/cards')]];
        for (const x of c.cards.filter((k) => k.status !== 'terminated').slice(0, 4)) rows.push([nb(`It is gone: end ${x.label}`, (await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: 'lost_gone', p: { card: x.id } })).confirm)]);
        return void say(chat, `${outcome(r).text}\nFound it, or is it gone for good?`, rows);
      }
      case '/pause': {
        const days = Number(arg);
        if (days > 0) return void say(chat, outcome(await doOp('pause_set', { days })).text);
        const rows = [await Promise.all([1, 3, 7].map(async (n) => nb(`${n} ${n === 1 ? 'day' : 'days'}`, (await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: 'pause_set', p: { days: n } })).confirm))),
          await Promise.all([14, 30].map(async (n) => nb(`${n} days`, (await d.db<{ confirm: string }>('bot_buttons', { p_tg: tg, p_op: 'pause_set', p: { days: n } })).confirm)))];
        return void say(chat, 'Pause every card for how long? They wake up on their own.', rows, edit);
      }
      case '/tx': {
        const off = Math.max(Number(arg) || 0, 0);
        const r = await get<{ total: number; rows: Array<{ amount_cents: number; merchant: string; status: string; at: string }> }>('txs', { limit: 10, offset: off });
        if (!r.rows.length) return void say(chat, 'No payments yet. Your first tap will show up here in seconds.', [[cb('➕ Top up', '/topup')]], edit);
        const lines = r.rows.map((t) => `${t.status === 'declined' ? '⛔' : t.status === 'pending' ? '⏳' : t.amount_cents > 0 ? '✅' : '🐷'} ${usd(t.amount_cents)} ${t.merchant} · ${t.at.slice(5, 10)}`);
        const nav = [...(off > 0 ? [cb('Newer', `/tx ${Math.max(off - 10, 0)}`)] : []), ...(r.total > off + 10 ? [cb('Older', `/tx ${off + 10}`)] : []), url('Dispute or block', '/account/transactions')];
        return void say(chat, lines.join('\n'), [nav], edit);
      }
      case '/spend': {
        const s = await get<{ total_cents: number; previous_cents: number; categories: Array<{ category: string; cents: number }>; merchants: Array<{ merchant: string; cents: number }> }>('spend');
        return void say(chat, `🐷 This month ${usd(s.total_cents)} (last month ${usd(s.previous_cents)})\n${s.categories.slice(0, 3).map((c) => `${c.category} ${usd(c.cents)}`).join(' · ') || 'No spend yet'}\nTop: ${s.merchants.slice(0, 3).map((m) => m.merchant).join(', ') || 'none'}`, [[url('Open analytics', '/account/transactions')]], edit);
      }
      case '/statement': {
        const f = await d.statementCsv(tg);
        if (!f) return void say(chat, 'No statement yet.');
        const r = await d.tg.sendDocument(chat, f.name, f.bytes, 'This month. The PDF is in your account.');
        if (!r.ok) return void say(chat, 'The statement could not be sent here. Download it in your account.', [[url('Payments', '/account/transactions')]]);
        return;
      }
      case '/rewards': {
        const r = await get<{ available: number; pending: number; value_cents: number; min: number; hold: string | null }>('rewards');
        const rows: TgButton[][] = [];
        if (r.available >= r.min && !r.hold) {
          const p = await d.db<{ confirm?: string; cancel?: string; say?: string }>('bot_prepare', { p_tg: tg, p_op: 'redeem', p: { points: r.available } });
          if (p.confirm && p.cancel) rows.push([nb(`Redeem ${num(r.available)} → ${usd(r.value_cents)}`, p.confirm), nb('Cancel', p.cancel)]);
        }
        rows.push([url('Concierge 1.25x', '/account/concierge'), url('All rewards', '/account/rewards')]);
        const lock = r.available < r.min ? `\nUnlocks at ${num(r.min)} pts (${num(r.min - r.available)} to go)` : '';
        return void say(chat, `🎁 ${num(r.available)} pts ready (${usd(r.value_cents)})\n⏳ ${num(r.pending)} pending${lock}${r.hold ? `\nOn review: ${r.hold}` : ''}`, rows, edit);
      }
      case '/tier': {
        const t = await get<{ tier: string; spend_90d_cents: number; vault_left: number; tiers: Array<{ key: string; name: string; rank: number; rate: number; qualify_cents: number; price_cents: number | null }> }>('tier');
        const cur = t.tiers.find((x) => x.key === t.tier)!, next = t.tiers.find((x) => x.rank === cur.rank + 1);
        const rows: TgButton[][] = [];
        if (next?.price_cents) { const p = await d.db<{ confirm?: string; cancel?: string; say?: string }>('bot_prepare', { p_tg: tg, p_op: 'tier_buy', p: { tier: next.key } }); if (p.confirm && p.cancel) rows.push([nb(`Upgrade · ${usd(next.price_cents)}`, p.confirm), nb('Cancel', p.cancel)]); }
        rows.push([url('Compare tiers', '/account/tier')]);
        const bar = next ? progress(t.spend_90d_cents, next.qualify_cents) : '';
        return void say(chat, `🐷 ${cur.name} · ${cur.rate} pts per $1${next ? `\n${bar} ${usd(t.spend_90d_cents)} of ${usd(next.qualify_cents)} for ${next.name}` : ''}${t.tier !== 'vault' ? `\nVault cards left: ${t.vault_left} of 100` : ''}`, rows, edit);
      }
      case '/refer': {
        const r = await get<{ code: string; bps: number; invited: number; active: number; month_cents: number; lifetime_cents: number }>('refer');
        const me = (await d.officialHandles())[0] ?? 'piggybankcardsbot';
        return void say(chat, `🐷 Earn ${r.bps / 100}% of what friends spend, for life, paid to your card within 2 weeks.\nhttps://t.me/${me}?start=ref_${r.code}\nInvited ${r.invited} · active ${r.active} · this month ${usd(r.month_cents)} · paid ${usd(r.lifetime_cents)}`, [[url('Details', '/account/referral')]], edit);
      }
      case '/concierge': return void say(chat, '🛎 Concierge: flights, stays, food, rides and more at 25% off. Ask in your account and pay from your balance or with points at 1.25x.', [[url('Open concierge', '/account/concierge')]], edit);
      case '/alerts': return void say(chat, 'Payments, top-ups and security alerts always reach you. Choose the rest, and quiet hours, in Settings.', [[await webLink(tg, '/account/settings')]], edit);
      case '/support': return void say(chat, '🛟 Write your question here in one message and our team replies in this chat. Simple questions may get an automated answer first, and you can ask for a person at any time. Support never messages you first and never asks for your PIN or card details.', [[cb('Freeze my cards', '/freeze'), url('My cases', '/account/cases')]], edit);
      case '/status': {
        const s = await d.db<{ overall: number; components: Array<{ name: string; status: string }> }>('status_public', {});
        const down = s.components.filter((c) => c.status !== 'operational');
        return void say(chat, down.length ? `⏳ ${down.map((c) => `${c.name}: ${c.status.replace(/_/g, ' ')}`).join('\n')}` : '✅ Everything is working.', [[url('Status page', '/status')]], edit);
      }
      case '/verify': {
        const h = arg.replace(/^@/, '').toLowerCase();
        if (!h) return void say(chat, 'Send /verify @handle and I will tell you whether it is an official PiggyBank account.');
        const ok = (await d.officialHandles()).includes(h);
        return void say(chat, ok ? `✅ @${h} is an official PiggyBank account.` : `⛔ @${h} is NOT PiggyBank. Do not send it money or codes. Our support never messages you first.`);
      }
      case '/settings': case '/web': return void say(chat, 'Your PIN, recovery codes, sessions and email are on the website. This link works once, for 10 minutes.', [[await webLink(tg, cmd === '/settings' ? '/account/security' : '/account')]], edit);
      default: return void say(chat, 'I did not get that. Here is the menu.', homeMenu());
    }
  }

  return {
    async handle(raw: unknown): Promise<'group' | 'dup' | 'limited' | 'ok' | 'ignored' | 'inbox'> {
      const grp = groupChat(raw);
      if (grp !== null) { await d.tg.sendMessage(grp, 'I only work in a private chat. Message me directly.'); await d.tg.leaveChat(grp); return 'group'; }
      const q = parseCallback(raw);
      if (q) {
        const g = await d.db<{ dup: boolean; limited?: boolean }>('bot_gate', { p_update_id: q.update_id, p_tg: q.user_id });
        if (g.dup) return 'dup';
        if (g.limited) { await d.tg.answerCallback(q.callback_id, 'Slow down a little and try again in a minute.'); return 'limited'; }
        if (q.data.startsWith('c:')) { await d.tg.answerCallback(q.callback_id); await safe(q.chat_id, () => command(q.chat_id, q.user_id, q.data.slice(2), { username: q.username }, q.message_id)); return 'ok'; }
        const m = /^n:([0-9a-f]{32})$/.exec(q.data);
        if (!m) { await d.tg.answerCallback(q.callback_id); return 'ignored'; }
        await safe(q.chat_id, async () => {
          const r = await d.db<Record<string, unknown>>('bot_callback', { p_tg: q.user_id, p_nonce: m[1] });
          await d.tg.answerCallback(q.callback_id, r.stale ? 'This button has expired.' : undefined);
          const o = outcome(r);
          // the message becomes its final state and its buttons go, so a stale one cannot be tapped
          await say(q.chat_id, o.text, o.buttons, q.message_id);
        });
        return 'ok';
      }
      const msg = parseUpdate(raw);
      if (!msg) return 'ignored';
      const g = await d.db<{ dup: boolean; limited?: boolean; staff?: boolean }>('bot_gate', { p_update_id: msg.update_id, p_tg: msg.user_id });
      if (g.dup) return 'dup';
      if (g.limited) { await say(msg.chat_id, 'Slow down a little and try again in a minute.'); return 'limited'; }
      const text = msg.text.trim();
      const acct = /^\/start (?:link|login)_([A-Za-z0-9_-]{20,56})$/.exec(text);
      if (acct) { await d.db('tg_account_start', { p_token_hash: await sha256hexAsync(acct[1]!), p_tg_user: msg.user_id }); return 'ok'; }
      if (/^\/a_[a-z_]+/.test(text)) {
        const [c, ...a] = text.split(/\s+/);
        await safe(msg.chat_id, async () => {
          const r = await d.db<{ say: string; confirm?: string; cancel?: string }>('bot_admin', { p_tg: msg.user_id, p_cmd: c!.slice(1).replace(/@.*$/, ''), p_args: a.join(' ') });
          await say(msg.chat_id, r.say, r.confirm && r.cancel ? [[nb('Confirm', r.confirm), nb('Cancel', r.cancel)]] : undefined);
        });
        return 'ok';
      }
      if (text.startsWith('/')) { await safe(msg.chat_id, () => command(msg.chat_id, msg.user_id, text, { username: msg.username, first: msg.first_name, raw: msg })); return 'ok'; }
      // a 6-digit sign-in code from the older flow, then anything else: the support inbox, where the team answers
      if (/^[0-9]{6}$/.test(text) && (await d.db<{ handled: boolean }>('tg_account_code', { p_tg_user: msg.user_id, p_code: text })).handled) return 'ok';
      await d.db('tg_inbound', { p: msg });
      return 'inbox';
    }
  };

  /** A refusal from the database is a plain sentence; with no account yet the person is sent to /start. */
  async function safe(chat: number, fn: () => Promise<void>) {
    try { await fn(); } catch (e) {
      const x = e as { code?: string; message?: string };
      const text = x.code === '42501' && /No PiggyBank account/.test(x.message ?? '') ? 'Tap /start to open your PiggyBank account first.'
        : ['22023', '42501', 'P0002', '42883'].includes(x.code ?? '') ? (x.message ?? 'That did not work.') : 'Something went wrong on our side. Try again in a minute, or check /status.';
      await say(chat, text);
    }
  }
}

const chunk = <T,>(a: T[], n: number): T[][] => { const o: T[][] = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
const progress = (v: number, max: number) => { const p = max > 0 ? Math.min(10, Math.round((v / max) * 10)) : 10; return `${'▰'.repeat(p)}${'▱'.repeat(10 - p)}`; };
async function sha256hexAsync(s: string): Promise<string> { const { createHash } = await import('node:crypto'); return createHash('sha256').update(s).digest('hex'); }
