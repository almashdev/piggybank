// The Telegram bot @piggybankcardsbot (CARD_SPEC 4). A thin client of the database: every rule (who may do what, the
// PIN, rate limits, single-use buttons) is decided there. This file takes one update to its end: buttons are always
// answered, a person's card number is masked before anything is stored, and what the bot cannot do gets a clear reply.
// The screens are in bot-screens.ts, groups in bot-groups.ts.
import { createHash, randomBytes } from 'node:crypto';
import { groupChat, maskCards, parseCallback, parseGroup, parseUpdate, type TgInbound } from '../../integrations/telegram/index.ts';
import { makeGroups } from './bot-groups.ts';
import { makeScreens, type BotDeps, type Expected, type Row } from './bot-screens.ts';

export { COMMANDS, type BotDeps, type Db } from './bot-screens.ts';
const REFUSALS = ['22023', '42501', 'P0002', '42883'];
const nb = (text: string, nonce: string) => ({ text, data: `n:${nonce}` });

export function makeBot(d: BotDeps) {
  const ui = makeScreens(d), group = makeGroups(d);

  /** A refusal from the database is a plain sentence; a fault of ours carries a reference the team can look up. */
  async function sorry(e: unknown): Promise<string> {
    const x = e as { code?: string; message?: string };
    if (x.code === '42501' && /No PiggyBank account/.test(x.message ?? '')) return 'Tap /start to open your PiggyBank account first.';
    if (REFUSALS.includes(x.code ?? '')) return x.message ?? 'That did not work.';
    if (x.code === '22P02' || x.code === '22003') return 'I could not read that. Check it and try again, or open /home.';
    const ref = randomBytes(3).toString('hex').toUpperCase();
    await d.db('site_error_log', { p: { kind: 'server', path: '/api/webhooks/telegram', message: `Bot ${ref}: ${x.code ?? (e as Error)?.name ?? 'error'}` } }).catch(() => undefined);
    return `Something went wrong on our side (reference ${ref}). Try again in a minute, or write here with that reference.`;
  }
  async function safe(chat: number, tg: number, fn: () => Promise<unknown>) { try { await fn(); } catch (e) { const t = await sorry(e); await ui.say(chat, t, /\bterms\b/i.test(t) ? await ui.setUp(tg) : undefined); } }

  /** A message for a person: kept for the team, then the bot says when someone answers. */
  async function support(msg: TgInbound, text: string, hidden: boolean) {
    const file = msg.media && msg.media !== 'other' ? msg.media : null;
    const caseNo = /\bPB-\d{6}\b/.exec(msg.reply_text ?? '')?.[0], body = file ? `📎 ${file.name === 'photo' ? 'Photo' : file.name}${text ? `\n${text}` : ''}` : text;
    if (caseNo) {
      await d.db('bot_case_reply', { p_tg: msg.user_id, p_no: caseNo, p_body: file ? `${text || 'A photo or file.'} (Sent with a file in the Telegram chat.)` : text });
      if (!file) return void await ui.say(msg.chat_id, `🛟 Added to case ${caseNo}. A person replies here.`);
    }
    const kept = await d.db<{ ignored?: boolean } | null>('tg_inbound', { p: { ...msg, media: undefined, reply_text: undefined, text: body, receipt: true } });
    if (kept?.ignored) return;
    const f = file ? await d.keepFile(msg.update_id, file) : null;
    if (f && !f.ok) return void await ui.say(msg.chat_id, `${f.say ?? 'I could not keep that file. Try again in a minute.'}${text ? ' Your words did arrive.' : ''}`);
    const receipt = await d.db<unknown>('bot_receipt', { p_chat: msg.chat_id });
    if (typeof receipt !== 'string') return;
    const id = await ui.say(msg.chat_id, receipt, hidden ? undefined : ui.quick());
    await d.db('tg_note_out', { p_chat: msg.chat_id, p_body: receipt, p_tg_message_id: id });
  }

  return {
    async handle(raw: unknown): Promise<'group' | 'dup' | 'limited' | 'ok' | 'ignored' | 'inbox'> {
      const grp = groupChat(raw);
      if (grp !== null) return group(grp, parseGroup(raw));
      const q = parseCallback(raw);
      if (q) {
        const g = await d.db<{ dup: boolean; limited?: boolean }>('bot_gate', { p_update_id: q.update_id, p_tg: q.user_id });
        if (g.dup) return 'dup';
        if (g.limited) { await d.tg.answerCallback(q.callback_id, 'Slow down a little and try again in a minute.'); return 'limited'; }
        if (q.data.startsWith('c:')) { await d.tg.answerCallback(q.callback_id); await safe(q.chat_id, q.user_id, () => ui.command(q.chat_id, q.user_id, q.data.slice(2), { username: q.username }, q.message_id)); return 'ok'; }
        const m = /^n:([0-9a-f]{32})$/.exec(q.data);
        if (!m) { await d.tg.answerCallback(q.callback_id); return 'ignored'; }
        let r: Row;
        try { r = await d.db<Row>('bot_callback', { p_tg: q.user_id, p_nonce: m[1] }); }
        catch (e) {
          // refused: the spinner stops, the message and its buttons stay as they are, and the reason is a new message
          const why = await sorry(e);
          await d.tg.answerCallback(q.callback_id, why.length <= 190 ? why : 'That did not work. The reason is below.');
          await ui.say(q.chat_id, why);
          return 'ok';
        }
        // a second tap leaves the result of the first one in place
        await d.tg.answerCallback(q.callback_id, r.stale ? (r.used ? 'Already done.' : 'This button has expired.') : undefined);
        // the message becomes its final state and its buttons go, so an old one cannot be tapped
        if (!r.stale) await safe(q.chat_id, q.user_id, () => ui.finish(q.chat_id, q.user_id, r, q.message_id));
        return 'ok';
      }
      const msg = parseUpdate(raw);
      if (!msg) return 'ignored';
      const g = await d.db<{ dup: boolean; limited?: boolean; staff?: boolean; expected?: Expected | null }>('bot_gate', { p_update_id: msg.update_id, p_tg: msg.user_id });
      if (g.dup) return 'dup';
      if (g.limited) { await ui.say(msg.chat_id, 'Slow down a little and try again in a minute.'); return 'limited'; }
      const asked = msg.text.trim();
      const acct = /^\/start (?:link|login)_([A-Za-z0-9_-]{20,56})$/.exec(asked);
      if (acct) {
        await d.db('tg_account_start', { p_token_hash: createHash('sha256').update(acct[1]!).digest('hex'), p_tg_user: msg.user_id });
        return 'ok';
      }
      if (/^\/a_[a-z_]+/.test(asked)) {
        const [c, ...a] = asked.split(/\s+/);
        await safe(msg.chat_id, msg.user_id, async () => {
          const r = await d.db<{ say: string; confirm?: string; cancel?: string }>('bot_admin', { p_tg: msg.user_id, p_cmd: c!.slice(1).replace(/@.*$/, ''), p_args: a.join(' ') });
          await ui.say(msg.chat_id, r.say, r.confirm && r.cancel ? [[nb('Confirm', r.confirm), nb('Cancel', r.cancel)]] : undefined);
        });
        return 'ok';
      }
      // a card number, CVV or PIN: out of the chat, out of our records, and the person is told
      const text = maskCards(asked), hidden = text !== asked;
      if (hidden) {
        const gone = msg.message_id ? await d.tg.deleteMessage(msg.chat_id, msg.message_id) : false;
        await ui.say(msg.chat_id, `⛔ ${gone ? 'I removed your message from this chat' : 'Please delete your message'}: it had card details in it. PiggyBank never needs your card number, CVV or PIN, here or anywhere.`);
      }
      if (text.startsWith('/') && !msg.media) { if (!hidden) await safe(msg.chat_id, msg.user_id, () => ui.command(msg.chat_id, msg.user_id, text, { username: msg.username, first: msg.first_name, raw: msg })); return 'ok'; }
      if (msg.media === 'other') { await ui.say(msg.chat_id, 'I can take text, photos and PDF files. Send it as one of those and a person looks at it.'); return 'ok'; }
      if (g.expected?.expects && !msg.media) { await safe(msg.chat_id, msg.user_id, () => ui.typed(msg.chat_id, msg.user_id, g.expected!, text)); return 'ok'; }
      // a 6-digit sign-in code from the older flow, then anything else: the support inbox, where the team answers
      if (/^[0-9]{6}$/.test(text) && (await d.db<{ handled: boolean }>('tg_account_code', { p_tg_user: msg.user_id, p_code: text })).handled) return 'ok';
      await safe(msg.chat_id, msg.user_id, () => support(msg, text, hidden));
      return 'inbox';
    }
  };
}
