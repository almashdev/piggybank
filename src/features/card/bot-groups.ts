// The bot in Telegram groups. It stays only where a linked team admin added it; anywhere else it says so and leaves. The
// guard (welcome, links, flood) is off until a group admin turns it on. The limits live in the database, per group; whether
// someone is a group admin is asked of Telegram, and only when the guard or a command needs to know.
import type { TgGroupEvent } from '../../integrations/telegram/index.ts';
import type { BotDeps } from './bot-screens.ts';

const COMMANDS = new Set(['guard', 'welcome', 'links', 'flood', 'warn', 'mute', 'unmute', 'ban']);
interface Todo { known?: boolean; guard?: boolean; why?: 'flood' | 'link'; say?: string | null; delete?: boolean; mute?: number; unmute?: boolean; ban?: boolean }
export function makeGroups(d: BotDeps) {
  return async function group(chat: number, e: TgGroupEvent | null): Promise<'group' | 'dup'> {
    const leave = async () => { await d.tg.sendMessage(chat, 'I only work in a private chat. Message me directly.'); await d.tg.leaveChat(chat); return 'group' as const; };
    if (!e) return leave();   // a channel
    const gate = await d.db<{ dup?: boolean }>('bot_gate', { p_update_id: e.update_id, p_tg: chat });
    if (gate.dup) return 'dup';
    const p = { chat_id: chat, title: e.title, user_id: e.user_id, name: e.name, kind: e.kind, links: e.links, ...(e.to ? { to: e.to } : {}) };
    const r = await d.db<Todo>('bot_group', { p });
    if (!r.known) return leave();
    if (e.kind === 'added') { if (e.first) await d.tg.sendMessage(chat, 'Hello. I can greet new members and hold back links and floods. That is off now: a group admin turns it on with /guard on. I need the right to delete messages and restrict members.'); return 'group'; }
    if (r.say) await d.tg.sendMessage(chat, r.say);
    if (e.kind !== 'message') return 'group';
    const isAdmin = async () => e.as_group || (await d.tg.member(chat, e.user_id)) === 'admin';
    const [, cmd, arg] = /^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]+))?$/i.exec(e.text.trim()) ?? [];
    if (cmd && COMMANDS.has(cmd.toLowerCase())) {
      if (!await isAdmin()) return 'group';
      if (e.target && ['mute', 'ban', 'warn'].includes(cmd.toLowerCase()) && (await d.tg.member(chat, e.target.id)) === 'admin') { await d.tg.sendMessage(chat, 'That person is an admin here.'); return 'group'; }
      await apply(chat, await d.db<Todo>('bot_group_cmd', { p: { chat_id: chat, cmd: cmd.toLowerCase(), arg: arg ?? '', target: e.target?.id ?? null, target_name: e.target?.name ?? null } }), e.target?.id);
      return 'group';
    }
    if (r.why && !await isAdmin()) await apply(chat, await d.db<Todo>('bot_group_act', { p_chat: chat, p_user: e.user_id, p_name: e.name, p_why: r.why }), e.user_id, e.message_id);
    return 'group';
  };
  async function apply(chat: number, r: Todo, user?: number, message?: number) {
    let ok = true;
    if (r.delete && message) ok = await d.tg.deleteMessage(chat, message) && ok;
    if (user && r.mute) ok = await d.tg.mute(chat, user, r.mute) && ok;
    if (user && r.unmute) ok = await d.tg.mute(chat, user, 0) && ok;
    if (user && r.ban) ok = await d.tg.ban(chat, user) && ok;
    if (!ok) { await d.tg.sendMessage(chat, 'I could not do that. Give me the rights to delete messages and restrict members in the group settings.'); return; }
    if (r.say) await d.tg.sendMessage(chat, r.say);
  }
}
