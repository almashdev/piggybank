// Telegram Bot API adapter: interface, real client, fake. The bot token stays on the server. The fake records what
// would be sent, for tests and local work (PB_FAKE_INTEGRATIONS=1 or no token). Every outgoing text and document
// passes the PAN guard: a Luhn-valid 13 to 19 digit number is never sent (Telegram chats are not end-to-end encrypted
// and stay on every device), the send is refused instead.
import { containsPan } from '../issuer/normalize.ts';

export interface TgSendResult { ok: boolean; messageId?: number; error?: string }
/** Inline keyboard: rows of at most 3; a button has callback data (a single-use nonce, "n:<hex>") or an https URL. */
export type TgButton = { text: string; data: string } | { text: string; url: string };
export interface TgSendOptions { buttons?: TgButton[][]; editMessageId?: number }
export interface Telegram {
  sendMessage(chatId: string | number, text: string, o?: TgSendOptions): Promise<TgSendResult>;
  answerCallback(callbackId: string, text?: string): Promise<boolean>;
  sendDocument(chatId: string | number, name: string, bytes: Uint8Array, caption?: string): Promise<TgSendResult>;
  leaveChat(chatId: string | number): Promise<boolean>;
  setWebhook(url: string, secret: string): Promise<boolean>;
  setCommands(commands: Array<{ command: string; description: string }>): Promise<boolean>;
  /** Is the bot answering: Telegram knows it, and Telegram's own messages to our webhook get through. */
  health(): Promise<{ ok: boolean; error?: string }>;
  /** A public channel the bot can see, by "@name" or id; null when it cannot. */
  channel(ref: string): Promise<{ id: number; handle: string | null } | null>;
}
export interface TgInbound { update_id: number; chat_id: number; user_id: number; username?: string; first_name?: string; text: string; message_id?: number }
export interface TgCallback { update_id: number; callback_id: string; user_id: number; chat_id: number; message_id: number; data: string; username?: string }

const name = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
/** One private text message from a webhook update, or null for anything else (groups, edits, stickers, channels). */
export function parseUpdate(raw: unknown): TgInbound | null {
  const u = raw as { update_id?: unknown; message?: { message_id?: unknown; text?: unknown; chat?: { id?: unknown; type?: unknown }; from?: { id?: unknown; is_bot?: unknown; username?: unknown; first_name?: unknown } } };
  const m = u?.message;
  if (typeof u?.update_id !== 'number' || !m || typeof m.text !== 'string' || !m.text.trim()) return null;
  if (m.chat?.type !== 'private' || typeof m.chat.id !== 'number' || typeof m.from?.id !== 'number' || m.from.is_bot === true) return null;
  return {
    update_id: u.update_id, chat_id: m.chat.id, user_id: m.from.id, text: m.text.slice(0, 4096),
    username: name(m.from.username, 64), first_name: name(m.from.first_name, 120),
    message_id: typeof m.message_id === 'number' ? m.message_id : undefined
  };
}
/** A button press in a private chat. */
export function parseCallback(raw: unknown): TgCallback | null {
  const u = raw as { update_id?: unknown; callback_query?: { id?: unknown; data?: unknown; from?: { id?: unknown; is_bot?: unknown; username?: unknown }; message?: { message_id?: unknown; chat?: { id?: unknown; type?: unknown } } } };
  const q = u?.callback_query;
  if (typeof u?.update_id !== 'number' || !q || typeof q.id !== 'string' || typeof q.data !== 'string' || typeof q.from?.id !== 'number' || q.from.is_bot === true) return null;
  if (q.message?.chat?.type !== 'private' || typeof q.message.chat.id !== 'number' || typeof q.message.message_id !== 'number') return null;
  return { update_id: u.update_id, callback_id: q.id.slice(0, 80), user_id: q.from.id, chat_id: q.message.chat.id, message_id: q.message.message_id, data: q.data.slice(0, 64), username: name(q.from.username, 64) };
}
/** A message in a group or channel: the bot works only in private chats, so it says so and leaves. */
export function groupChat(raw: unknown): number | null {
  const u = raw as { message?: { chat?: { id?: unknown; type?: unknown; username?: unknown } }; my_chat_member?: { chat?: { id?: unknown; type?: unknown; username?: unknown } } };
  const c = u?.message?.chat ?? u?.my_chat_member?.chat;
  // our own public channel is where updates are posted: the bot stays in it
  const own = (process.env.TELEGRAM_CHANNEL_ID ?? '').trim().replace(/^@/, '').toLowerCase();
  if (c?.type === 'channel' && own && (String(c.id) === own || (typeof c.username === 'string' && c.username.toLowerCase() === own))) return null;
  return c && typeof c.id === 'number' && (c.type === 'group' || c.type === 'supergroup' || c.type === 'channel') ? c.id : null;
}

/** The deep link for the "Open the bot" button. Telegram allows A-Z a-z 0-9 _ - in the start value, up to 64. */
export const botLink = (bot: string, token?: string): string => `https://t.me/${encodeURIComponent(bot)}${token ? `?start=${encodeURIComponent(token)}` : ''}`;

const keyboard = (b?: TgButton[][]) => (b?.length ? { inline_keyboard: b.map((row) => row.slice(0, 3).map((x) => ('url' in x ? { text: x.text, url: x.url } : { text: x.text, callback_data: x.data }))) } : undefined);
const guard = (text: string): TgSendResult | null => (containsPan(text) ? { ok: false, error: 'refused: the message carried a card number' } : null);

export function realTelegram(token: string, fetcher: typeof fetch = fetch): Telegram {
  const api = async (method: string, body: Record<string, unknown> | FormData) => {
    const r = await fetcher(`https://api.telegram.org/bot${token}/${method}`, body instanceof FormData ? { method: 'POST', body, signal: AbortSignal.timeout(15_000) }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: { message_id?: number } } };
  };
  const result = ({ status, json }: Awaited<ReturnType<typeof api>>): TgSendResult => (json.ok ? { ok: true, messageId: json.result?.message_id }
    // 403: the person blocked the bot; no retry will help
    : { ok: false, error: `${status === 403 ? 'blocked: ' : ''}${json.description ?? `telegram answered ${status}`}` });
  return {
    async sendMessage(chatId, text, o) {
      const refused = guard(text); if (refused) return refused;
      try {
        if (o?.editMessageId) return result(await api('editMessageText', { chat_id: chatId, message_id: o.editMessageId, text, disable_web_page_preview: true, reply_markup: keyboard(o.buttons) ?? { inline_keyboard: [] } }));
        return result(await api('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true, ...(keyboard(o?.buttons) ? { reply_markup: keyboard(o?.buttons) } : {}) }));
      } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async answerCallback(id, text) { try { return (await api('answerCallbackQuery', { callback_query_id: id, ...(text ? { text: text.slice(0, 190) } : {}) })).json.ok === true; } catch { return false; } },
    async sendDocument(chatId, file, bytes, caption) {
      const refused = guard(`${caption ?? ''} ${Buffer.from(bytes).toString('latin1')}`); if (refused) return refused;
      const fd = new FormData();
      fd.set('chat_id', String(chatId)); if (caption) fd.set('caption', caption.slice(0, 1000));
      fd.set('document', new Blob([new Uint8Array(bytes)]), file);
      try { return result(await api('sendDocument', fd)); } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async leaveChat(chatId) { try { return (await api('leaveChat', { chat_id: chatId })).json.ok === true; } catch { return false; } },
    async setWebhook(url, secret) {
      const { json } = await api('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query', 'my_chat_member'], drop_pending_updates: true });
      return json.ok === true;
    },
    async setCommands(commands) { return (await api('setMyCommands', { commands })).json.ok === true; },
    async health() {
      try {
        const me = await api('getMe', {});
        if (me.json.ok !== true) return { ok: false, error: me.json.description ?? `telegram answered ${me.status}` };
        const w = (await api('getWebhookInfo', {})).json.result as { url?: string; last_error_date?: number; pending_update_count?: number } | undefined;
        if (!w?.url) return { ok: false, error: 'the webhook is not set' };
        // an old error with nothing waiting is over
        if ((w.pending_update_count ?? 0) > 0 && w.last_error_date && Date.now() / 1000 - w.last_error_date < 300) return { ok: false, error: 'messages to the bot are not arriving' };
        return { ok: true };
      } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async channel(ref) {
      const { json } = await api('getChat', { chat_id: /^-?\d+$/.test(ref) ? Number(ref) : `@${ref.replace(/^@/, '')}` });
      const c = json.result as { id?: number; type?: string; username?: string } | undefined;
      return json.ok && c?.type === 'channel' && typeof c.id === 'number' ? { id: c.id, handle: c.username ?? null } : null;
    }
  };
}

/** The fake Telegram transport for tests and local work: it records everything, and applies the same PAN guard. */
export class FakeTelegram implements Telegram {
  sent: Array<{ chatId: string | number; text: string; buttons?: TgButton[][]; edit?: number }> = [];
  answers: Array<{ id: string; text?: string }> = [];
  documents: Array<{ chatId: string | number; name: string; size: number; caption?: string }> = [];
  left: Array<string | number> = [];
  commands: Array<{ command: string; description: string }> = [];
  failWith: string | null = null;
  async sendMessage(chatId: string | number, text: string, o?: TgSendOptions): Promise<TgSendResult> {
    const refused = guard(text); if (refused) return refused;
    if (this.failWith) return { ok: false, error: this.failWith };
    this.sent.push({ chatId, text, ...(o?.buttons?.length ? { buttons: o.buttons } : {}), ...(o?.editMessageId ? { edit: o.editMessageId } : {}) });
    return { ok: true, messageId: o?.editMessageId ?? this.sent.length };
  }
  async answerCallback(id: string, text?: string) { this.answers.push({ id, ...(text ? { text } : {}) }); return true; }
  async sendDocument(chatId: string | number, file: string, bytes: Uint8Array, caption?: string): Promise<TgSendResult> {
    const refused = guard(`${caption ?? ''} ${Buffer.from(bytes).toString('latin1')}`); if (refused) return refused;
    this.documents.push({ chatId, name: file, size: bytes.length, ...(caption ? { caption } : {}) });
    return { ok: true, messageId: 1000 + this.documents.length };
  }
  async leaveChat(chatId: string | number) { this.left.push(chatId); return true; }
  async setWebhook() { return true; }
  async setCommands(c: Array<{ command: string; description: string }>) { this.commands = c; return true; }
  async health() { return this.failWith ? { ok: false, error: this.failWith } : { ok: true }; }
  async channel(ref: string) { return this.failWith ? null : { id: -1009000000001, handle: /^-?\d+$/.test(ref) ? null : ref.replace(/^@/, '') }; }
}

const g = globalThis as { __pbFakeTg?: FakeTelegram };
export function telegram(): Telegram {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.PB_FAKE_INTEGRATIONS === '1' || !token) return (g.__pbFakeTg ??= new FakeTelegram());
  return realTelegram(token);
}
