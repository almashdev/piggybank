// Telegram Bot API adapter: interface, real client, fake. The bot token stays on the server. The fake records what
// would be sent, for tests and local work (PB_FAKE_INTEGRATIONS=1 or no token). Every outgoing text and document
// passes the PAN guard: a Luhn-valid 13 to 19 digit number is never sent (Telegram chats are not end-to-end encrypted
// and stay on every device), the send is refused instead.
import { appendFileSync } from 'node:fs';
import { containsPan } from '../issuer/normalize.ts';

export interface TgSendResult { ok: boolean; messageId?: number; error?: string }
/** Inline keyboard: rows of at most 3; a button has callback data (a single-use nonce, "n:<hex>"), an https URL, text to
 *  copy, or an address that opens inside Telegram (app: the Mini App). */
export type TgButton = { text: string; data: string } | { text: string; url: string } | { text: string; copy: string } | { text: string; app: string };
/** code: parts of the text shown in the tap-to-copy style. replyTo: the message this one answers. */
export interface TgSendOptions { buttons?: TgButton[][]; editMessageId?: number; code?: string[]; replyTo?: number }
export type TgMember = 'admin' | 'member' | 'left' | 'unknown';
export interface TgProfile { commands: Array<{ command: string; description: string }>; description: string; short: string; menu: { text: string; url: string } }
export interface Telegram {
  sendMessage(chatId: string | number, text: string, o?: TgSendOptions): Promise<TgSendResult>;
  answerCallback(callbackId: string, text?: string): Promise<boolean>;
  /** plain: the words of a PDF, for the card number check (the file's own bytes are full of other long numbers) */
  sendDocument(chatId: string | number, name: string, bytes: Uint8Array, caption?: string, plain?: string): Promise<TgSendResult>;
  sendPhoto(chatId: string | number, png: Uint8Array, caption: string): Promise<TgSendResult>;
  deleteMessage(chatId: string | number, messageId: number): Promise<boolean>;
  /** a file a person sent, up to maxBytes; null when it is gone or too large */
  getFile(fileId: string, maxBytes: number): Promise<Uint8Array | null>;
  leaveChat(chatId: string | number): Promise<boolean>;
  setWebhook(url: string, secret: string): Promise<boolean>;
  setProfile(p: TgProfile): Promise<boolean>;
  /** Is the bot answering: Telegram knows it, and Telegram's own messages to our webhook get through. */
  health(): Promise<{ ok: boolean; error?: string }>;
  /** A public channel the bot can see, by "@name" or id; null when it cannot. */
  channel(ref: string): Promise<{ id: number; handle: string | null } | null>;
  member(chatId: number, userId: number): Promise<TgMember>;
  /** minutes 0: may write again */
  mute(chatId: number, userId: number, minutes: number): Promise<boolean>;
  ban(chatId: number, userId: number): Promise<boolean>;
}
export interface TgMedia { file_id: string; name: string; size: number }
export interface TgInbound { update_id: number; chat_id: number; user_id: number; username?: string; first_name?: string; text: string; message_id?: number;
  /** a photo or file, or "other" for what the bot cannot read (voice, video, sticker) */
  media?: TgMedia | 'other'; reply_text?: string }
export interface TgCallback { update_id: number; callback_id: string; user_id: number; chat_id: number; message_id: number; data: string; username?: string }

const name = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
function mediaOf(m: Obj): TgInbound['media'] {
  const photo = Array.isArray(m.photo) ? obj(m.photo.at(-1)) : null, doc = m.document ? obj(m.document) : null, f = photo ?? doc;
  if (f && typeof f.file_id === 'string') return { file_id: f.file_id.slice(0, 200), name: photo ? 'photo' : name(doc?.file_name, 80) ?? 'file', size: typeof f.file_size === 'number' ? f.file_size : 0 };
  return ['voice', 'video', 'video_note', 'audio', 'sticker', 'animation', 'contact', 'location', 'poll', 'dice'].some((k) => k in m) ? 'other' : undefined;
}
/** One private message from a webhook update (text, photo or file), or null for anything else (groups, edits, channels). */
export function parseUpdate(raw: unknown): TgInbound | null {
  const u = obj(raw), m = obj(u.message), chat = obj(m.chat), from = obj(m.from);
  const media = mediaOf(m), text = typeof m.text === 'string' ? m.text : typeof m.caption === 'string' ? m.caption : '';
  if (typeof u.update_id !== 'number' || (!text.trim() && !media)) return null;
  if (chat.type !== 'private' || typeof chat.id !== 'number' || typeof from.id !== 'number' || from.is_bot === true) return null;
  const reply = obj(m.reply_to_message).text;
  return {
    update_id: u.update_id, chat_id: chat.id, user_id: from.id, text: text.slice(0, 4096),
    username: name(from.username, 64), first_name: name(from.first_name, 120),
    message_id: typeof m.message_id === 'number' ? m.message_id : undefined,
    ...(media ? { media } : {}), ...(typeof reply === 'string' ? { reply_text: reply.slice(0, 4096) } : {})
  };
}
export interface TgGroupEvent { update_id: number; chat_id: number; title: string; kind: 'added' | 'removed' | 'moved' | 'join' | 'message'; user_id: number; name: string; text: string; links: boolean;
  message_id?: number; to?: number; /** the bot was not in the group before (added is also sent when its rights change) */ first?: boolean; /** an admin who writes as the group itself */ as_group?: boolean; target?: { id: number; name: string } }
/** What happened in a group: the bot came or went, someone joined, or a message. */
export function parseGroup(raw: unknown): TgGroupEvent | null {
  const u = obj(raw), mine = u.my_chat_member ? obj(u.my_chat_member) : null, m = mine ?? obj(u.message), chat = obj(m.chat), from = obj(m.from);
  if (typeof u.update_id !== 'number' || typeof chat.id !== 'number' || (chat.type !== 'group' && chat.type !== 'supergroup')) return null;
  const who = (x: Obj) => name(x.first_name, 60) ?? 'A member';
  const base = { update_id: u.update_id, chat_id: chat.id, title: name(chat.title, 200) ?? '', user_id: typeof from.id === 'number' ? from.id : 0, name: who(from), text: '', links: false };
  const out = (x: unknown) => ['left', 'kicked'].includes(String(obj(x).status));
  if (mine) return out(mine.new_chat_member) ? { ...base, kind: 'removed' } : { ...base, kind: 'added', ...(!mine.old_chat_member || out(mine.old_chat_member) ? { first: true } : {}) };
  if (typeof m.migrate_to_chat_id === 'number') return { ...base, kind: 'moved', to: m.migrate_to_chat_id };
  const mid = typeof m.message_id === 'number' ? { message_id: m.message_id } : {};
  const joined = Array.isArray(m.new_chat_members) ? m.new_chat_members.map(obj).find((x) => x.is_bot !== true && typeof x.id === 'number') : null;
  if (joined) return { ...base, ...mid, kind: 'join', user_id: joined.id as number, name: who(joined) };
  const text = typeof m.text === 'string' ? m.text : typeof m.caption === 'string' ? m.caption : '', ents = [...(Array.isArray(m.entities) ? m.entities : []), ...(Array.isArray(m.caption_entities) ? m.caption_entities : [])].map(obj);
  const re = obj(obj(m.reply_to_message).from);
  return { ...base, ...mid, kind: 'message', text: text.slice(0, 4096), links: ents.some((e) => e.type === 'url' || e.type === 'text_link') || /(^|[^\w@.])t\.me\/\w/i.test(text),
    ...(obj(m.sender_chat).id === chat.id ? { as_group: true } : {}), ...(typeof re.id === 'number' && re.is_bot !== true ? { target: { id: re.id, name: who(re) } } : {}) };
}
/** A button press in a private chat. */
export function parseCallback(raw: unknown): TgCallback | null {
  const u = raw as { update_id?: unknown; callback_query?: { id?: unknown; data?: unknown; from?: { id?: unknown; is_bot?: unknown; username?: unknown }; message?: { message_id?: unknown; chat?: { id?: unknown; type?: unknown } } } };
  const q = u?.callback_query;
  if (typeof u?.update_id !== 'number' || !q || typeof q.id !== 'string' || typeof q.data !== 'string' || typeof q.from?.id !== 'number' || q.from.is_bot === true) return null;
  if (q.message?.chat?.type !== 'private' || typeof q.message.chat.id !== 'number' || typeof q.message.message_id !== 'number') return null;
  return { update_id: u.update_id, callback_id: q.id.slice(0, 80), user_id: q.from.id, chat_id: q.message.chat.id, message_id: q.message.message_id, data: q.data.slice(0, 64), username: name(q.from.username, 64) };
}
/** The id of a group or channel an update comes from, or null for a private chat. */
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

const KEYS = (x: TgButton) => ('url' in x ? { url: x.url } : 'copy' in x ? { copy_text: { text: x.copy.slice(0, 256) } } : 'app' in x ? { web_app: { url: x.app } } : { callback_data: x.data });
const keyboard = (b?: TgButton[][]) => (b?.length ? { inline_keyboard: b.map((row) => row.slice(0, 3).map((x) => ({ text: x.text, ...KEYS(x) }))) } : undefined);
/** The code style for parts of a text: offsets in UTF-16 units, as Telegram counts and JavaScript does. */
export const codeEntities = (text: string, parts: string[] = []) => parts.flatMap((p) => { const at = p ? text.indexOf(p) : -1; return at < 0 ? [] : [{ type: 'code', offset: at, length: p.length }]; });
/** The card numbers in a text: 13 to 19 digits that pass the Luhn check, alone or in groups split by one space or dash. The
 *  groups are tried together and apart, so a number with its CVV typed right after it is found too. */
export function cardNumbers(text: string): string[] {
  const out: string[] = [];
  for (const run of text.matchAll(/(?<![0-9A-Za-z.])\d(?:[ -]?\d){12,}(?![0-9A-Za-z])/g)) {
    const g = [...run[0].matchAll(/\d+/g)];
    for (let i = 0; i < g.length; i++) for (let j = i, len = 0; j < g.length; j++) {
      len += g[j]![0].length;
      if (len > 19 || (j > i && Math.max(g[i]![0].length, g[j]![0].length) >= 13)) break;
      const part = run[0].slice(g[i]!.index, g[j]!.index + g[j]![0].length);
      if (len >= 13 && containsPan(part)) { out.push(part); i = j; break; }
    }
  }
  return out;
}
/** A coin amount with many decimals and a wallet address are long numbers too, and are not card numbers: they are left out of the check. */
export const hasCardNumber = (text: string): boolean => cardNumbers(text.replace(/(?<![\d -])\d{1,9}\.\d+/g, ' x ').replace(/(?<![A-Za-z0-9])(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{26,}(?![A-Za-z0-9])/g, ' x ')).length > 0;
/** Card numbers, and a CVV or PIN named as one, taken out of what a person wrote. Returns the text itself when there were none. */
export function maskCards(text: string): string {
  return cardNumbers(text).reduce((s, n) => s.replaceAll(n, '[card number hidden]'), text)
    .replace(/\b(cvv2?|cvc2?|pin|security code)(\W{0,3}(?:is|code|number)?\W{0,3})\d{3,6}\b/gi, '$1$2[hidden]');
}
const guard = (text: string): TgSendResult | null => (hasCardNumber(text) ? { ok: false, error: 'refused: the message carried a card number' } : null);
/** Telegram takes a web_app button and a menu button only on https (a local run has http). */
const https = (u: string) => u.startsWith('https://');

export function realTelegram(token: string, fetcher: typeof fetch = fetch): Telegram {
  const api = async (method: string, body: Record<string, unknown> | FormData) => {
    const r = await fetcher(`https://api.telegram.org/bot${token}/${method}`, body instanceof FormData ? { method: 'POST', body, signal: AbortSignal.timeout(15_000) }
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: { message_id?: number } & Record<string, unknown> } };
  };
  const result = ({ status, json }: Awaited<ReturnType<typeof api>>): TgSendResult => (json.ok ? { ok: true, messageId: json.result?.message_id }
    // 403: the person blocked the bot; no retry will help
    : { ok: false, error: `${status === 403 ? 'blocked: ' : ''}${json.description ?? `telegram answered ${status}`}` });
  const yes = async (method: string, body: Record<string, unknown>): Promise<boolean> => { try { return (await api(method, body)).json.ok === true; } catch { return false; } };
  return {
    async sendMessage(chatId, text, o) {
      const refused = guard(text); if (refused) return refused;
      try {
        const ents = codeEntities(text, o?.code), body = { chat_id: chatId, text, disable_web_page_preview: true, ...(ents.length ? { entities: ents } : {}) };
        if (o?.editMessageId) {
          const r = await api('editMessageText', { ...body, message_id: o.editMessageId, reply_markup: keyboard(o.buttons) ?? { inline_keyboard: [] } });
          // the same words again: Telegram refuses, and the person already sees them
          return /message is not modified/.test(r.json.description ?? '') ? { ok: true, messageId: o.editMessageId } : result(r);
        }
        return result(await api('sendMessage', { ...body, ...(keyboard(o?.buttons) ? { reply_markup: keyboard(o?.buttons) } : {}), ...(o?.replyTo ? { reply_parameters: { message_id: o.replyTo, allow_sending_without_reply: true } } : {}) }));
      } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async answerCallback(id, text) { try { return (await api('answerCallbackQuery', { callback_query_id: id, ...(text ? { text: text.slice(0, 190) } : {}) })).json.ok === true; } catch { return false; } },
    async sendDocument(chatId, file, bytes, caption, plain) {
      const refused = guard(`${caption ?? ''} ${plain ?? Buffer.from(bytes).toString('latin1')}`); if (refused) return refused;
      const fd = new FormData();
      fd.set('chat_id', String(chatId)); if (caption) fd.set('caption', caption.slice(0, 1000));
      fd.set('document', new Blob([new Uint8Array(bytes)]), file);
      try { return result(await api('sendDocument', fd)); } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async sendPhoto(chatId, png, caption) {
      const refused = guard(caption); if (refused) return refused;
      const fd = new FormData();
      fd.set('chat_id', String(chatId)); fd.set('caption', caption.slice(0, 1000)); fd.set('photo', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'qr.png');
      try { return result(await api('sendPhoto', fd)); } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    deleteMessage: (chatId, id) => yes('deleteMessage', { chat_id: chatId, message_id: id }),
    async getFile(fileId, maxBytes) {
      try {
        const f = (await api('getFile', { file_id: fileId })).json.result as { file_path?: string; file_size?: number } | undefined;
        if (!f?.file_path || (f.file_size ?? 0) > maxBytes) return null;
        const r = await fetcher(`https://api.telegram.org/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(20_000) });
        const b = r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
        return b && b.length <= maxBytes ? b : null;
      } catch { return null; }
    },
    leaveChat: (chatId) => yes('leaveChat', { chat_id: chatId }),
    setWebhook: (url, secret) => yes('setWebhook', { url, secret_token: secret, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }),
    async setProfile(p) {
      const all = [await yes('setMyCommands', { commands: p.commands, scope: { type: 'all_private_chats' } }), await yes('setMyDescription', { description: p.description }), await yes('setMyShortDescription', { short_description: p.short }),
        !https(p.menu.url) || await yes('setChatMenuButton', { menu_button: { type: 'web_app', text: p.menu.text, web_app: { url: p.menu.url } } })];
      return all.every(Boolean);
    },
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
    },
    async member(chatId, userId) {
      try {
        const s = String((((await api('getChatMember', { chat_id: chatId, user_id: userId })).json.result ?? {}) as { status?: string }).status ?? '');
        return s === 'creator' || s === 'administrator' ? 'admin' : s === 'left' || s === 'kicked' ? 'left' : s ? 'member' : 'unknown';
      } catch { return 'unknown'; }
    },
    mute: (chatId, userId, minutes) => yes('restrictChatMember', { chat_id: chatId, user_id: userId, use_independent_chat_permissions: false,
      permissions: minutes > 0 ? { can_send_messages: false } : { can_send_messages: true, can_send_other_messages: true, can_add_web_page_previews: true, can_invite_users: true },
      ...(minutes > 0 ? { until_date: Math.floor(Date.now() / 1000) + minutes * 60 } : {}) }),
    ban: (chatId, userId) => yes('banChatMember', { chat_id: chatId, user_id: userId, revoke_messages: true })
  };
}

/** The fake Telegram transport for tests and local work: it records everything, and applies the same PAN guard. With
 *  PB_FAKE_TELEGRAM_LOG=<file> each call is also written there as one JSON line, for a test in another process. */
export class FakeTelegram implements Telegram {
  sent: Array<{ chatId: string | number; text: string; buttons?: TgButton[][]; edit?: number; code?: string[]; replyTo?: number }> = [];
  answers: Array<{ id: string; text?: string }> = [];
  documents: Array<{ chatId: string | number; name: string; size: number; caption?: string }> = [];
  photos: Array<{ chatId: string | number; size: number; caption: string }> = [];
  deleted: Array<{ chatId: string | number; id: number }> = [];
  left: Array<string | number> = [];
  muted: Array<{ chatId: number; user: number; minutes: number }> = [];
  banned: Array<{ chatId: number; user: number }> = [];
  profile: TgProfile | null = null;
  webhook: string | null = null;
  /** group admins, by user id */
  admins = new Set<number>();
  files = new Map<string, Uint8Array>();
  failWith: string | null = null;
  private log(kind: string, v: Record<string, unknown>) { const f = process.env.PB_FAKE_TELEGRAM_LOG; if (f) appendFileSync(f, `${JSON.stringify({ kind, ...v })}\n`); }
  async sendMessage(chatId: string | number, text: string, o?: TgSendOptions): Promise<TgSendResult> {
    const refused = guard(text); if (refused) return refused;
    if (this.failWith) return { ok: false, error: this.failWith };
    this.sent.push({ chatId, text, ...(o?.buttons?.length ? { buttons: o.buttons } : {}), ...(o?.editMessageId ? { edit: o.editMessageId } : {}), ...(o?.code?.length ? { code: o.code } : {}), ...(o?.replyTo ? { replyTo: o.replyTo } : {}) });
    const id = o?.editMessageId ?? this.sent.length;
    this.log('message', { id, ...this.sent.at(-1)! });
    return { ok: true, messageId: id };
  }
  async answerCallback(id: string, text?: string) { this.answers.push({ id, ...(text ? { text } : {}) }); this.log('answer', { id, text }); return true; }
  async sendDocument(chatId: string | number, file: string, bytes: Uint8Array, caption?: string, plain?: string): Promise<TgSendResult> {
    const refused = guard(`${caption ?? ''} ${plain ?? Buffer.from(bytes).toString('latin1')}`); if (refused) return refused;
    this.documents.push({ chatId, name: file, size: bytes.length, ...(caption ? { caption } : {}) });
    this.log('document', this.documents.at(-1)!);
    return { ok: true, messageId: 1000 + this.documents.length };
  }
  async sendPhoto(chatId: string | number, png: Uint8Array, caption: string): Promise<TgSendResult> {
    const refused = guard(caption); if (refused) return refused;
    this.photos.push({ chatId, size: png.length, caption }); this.log('photo', this.photos.at(-1)!);
    return { ok: true, messageId: 2000 + this.photos.length };
  }
  async deleteMessage(chatId: string | number, id: number) { this.deleted.push({ chatId, id }); this.log('delete', { chatId, id }); return true; }
  async getFile(fileId: string, maxBytes: number) {
    // a run in another process names its file by its bytes: "b64:<base64>"
    const b = this.files.get(fileId) ?? (fileId.startsWith('b64:') ? new Uint8Array(Buffer.from(fileId.slice(4), 'base64')) : null);
    return b && b.length <= maxBytes ? b : null;
  }
  async leaveChat(chatId: string | number) { this.left.push(chatId); this.log('leave', { chatId }); return true; }
  async setWebhook(url: string) { this.webhook = url; return true; }
  async setProfile(p: TgProfile) { this.profile = p; this.log('profile', { ...p }); return true; }
  async health() { return this.failWith ? { ok: false, error: this.failWith } : { ok: true }; }
  async channel(ref: string) { return this.failWith ? null : { id: -1009000000001, handle: /^-?\d+$/.test(ref) ? null : ref.replace(/^@/, '') }; }
  async member(_chat: number, user: number): Promise<TgMember> { return this.admins.has(user) ? 'admin' : 'member'; }
  async mute(chatId: number, user: number, minutes: number) { this.muted.push({ chatId, user, minutes }); this.log('mute', { chatId, user, minutes }); return true; }
  async ban(chatId: number, user: number) { this.banned.push({ chatId, user }); this.log('ban', { chatId, user }); return true; }
}

const g = globalThis as { __pbFakeTg?: FakeTelegram };
export function telegram(): Telegram {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.PB_FAKE_INTEGRATIONS === '1' || !token) return (g.__pbFakeTg ??= new FakeTelegram());
  return realTelegram(token);
}
