// Telegram Bot API adapter: interface, real client, fake. The bot token stays on the server. The fake records what
// would be sent, for tests and local work (PB_FAKE_INTEGRATIONS=1 or no token).
export interface TgSendResult { ok: boolean; messageId?: number; error?: string }
export interface Telegram {
  sendMessage(chatId: string | number, text: string): Promise<TgSendResult>;
  setWebhook(url: string, secret: string): Promise<boolean>;
}
export interface TgInbound { update_id: number; chat_id: number; user_id: number; username?: string; first_name?: string; text: string; message_id?: number }

/** One private text message from a webhook update, or null for anything else (groups, edits, stickers, channels). */
export function parseUpdate(raw: unknown): TgInbound | null {
  const u = raw as { update_id?: unknown; message?: { message_id?: unknown; text?: unknown; chat?: { id?: unknown; type?: unknown }; from?: { id?: unknown; is_bot?: unknown; username?: unknown; first_name?: unknown } } };
  const m = u?.message;
  if (typeof u?.update_id !== 'number' || !m || typeof m.text !== 'string' || !m.text.trim()) return null;
  if (m.chat?.type !== 'private' || typeof m.chat.id !== 'number' || typeof m.from?.id !== 'number' || m.from.is_bot === true) return null;
  return {
    update_id: u.update_id, chat_id: m.chat.id, user_id: m.from.id, text: m.text.slice(0, 4096),
    username: typeof m.from.username === 'string' ? m.from.username.slice(0, 64) : undefined,
    first_name: typeof m.from.first_name === 'string' ? m.from.first_name.slice(0, 120) : undefined,
    message_id: typeof m.message_id === 'number' ? m.message_id : undefined
  };
}

/** The deep link for the "Open the bot" button. Telegram allows A-Z a-z 0-9 _ - in the start value, up to 64. */
export const botLink = (bot: string, token?: string): string => `https://t.me/${encodeURIComponent(bot)}${token ? `?start=${encodeURIComponent(token)}` : ''}`;

export function realTelegram(token: string, fetcher: typeof fetch = fetch): Telegram {
  const api = async (method: string, body: Record<string, unknown>) => {
    const r = await fetcher(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: { message_id?: number } } };
  };
  return {
    async sendMessage(chatId, text) {
      try {
        const { status, json } = await api('sendMessage', { chat_id: chatId, text, disable_web_page_preview: true });
        if (json.ok) return { ok: true, messageId: json.result?.message_id };
        // 403: the person blocked the bot; no retry will help
        return { ok: false, error: `${status === 403 ? 'blocked: ' : ''}${json.description ?? `telegram answered ${status}`}` };
      } catch (e) { return { ok: false, error: (e as Error).message }; }
    },
    async setWebhook(url, secret) {
      const { json } = await api('setWebhook', { url, secret_token: secret, allowed_updates: ['message'], drop_pending_updates: false });
      return json.ok === true;
    }
  };
}

export class FakeTelegram implements Telegram {
  sent: Array<{ chatId: string | number; text: string }> = [];
  failWith: string | null = null;
  async sendMessage(chatId: string | number, text: string): Promise<TgSendResult> {
    if (this.failWith) return { ok: false, error: this.failWith };
    this.sent.push({ chatId, text });
    return { ok: true, messageId: this.sent.length };
  }
  async setWebhook() { return true; }
}

const g = globalThis as { __pbFakeTg?: FakeTelegram };
export function telegram(): Telegram {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (process.env.PB_FAKE_INTEGRATIONS === '1' || !token) return (g.__pbFakeTg ??= new FakeTelegram());
  return realTelegram(token);
}
