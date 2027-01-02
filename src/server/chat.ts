import { pageField } from '@almash/kit/track';
import 'server-only';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { fakeLlm } from '@/integrations/llm';
import { faqAll } from '@/features/site/faq';
import { siteData } from './site-data';
import { notAgain, planReply, safeReply, SYSTEM, turnsBefore } from '@/features/chat/guardrails';
import { ownFacts, visitorId } from './public';
import { siteSays } from './site-ai';

// The website chat. The browser keeps a random key in an httpOnly cookie; the database knows only its hash, so a chat
// can be read by the browser that started it and by the team, nobody else.
export const CHAT_COOKIE = 'pb_chat';
export interface ChatMsg { id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string }

export async function chatKey(create: boolean): Promise<string | null> {
  const jar = await cookies();
  const have = jar.get(CHAT_COOKIE)?.value;
  if (have && /^[A-Za-z0-9_-]{30,80}$/.test(have)) return have;
  if (!create) return null;
  const key = randomToken(32);
  jar.set(CHAT_COOKIE, key, { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/', maxAge: 30 * 86400 });
  return key;
}
/** `contact`: the person left an email or a Telegram name, so the panel does not ask again. */
export interface ChatThread { status: string; contact?: boolean; messages: ChatMsg[] }
export async function chatRead(after = 0): Promise<ChatThread> {
  return chatReadWith(await chatKey(false), after);
}
/** The same read for the app, which keeps its own random key on the phone instead of a cookie. */
export async function chatReadWith(key: string | null, after = 0): Promise<ChatThread> {
  if (!key) return { status: 'none', messages: [] };
  return (await call<ChatThread | null>('chat_read', { p_key_hash: sha256hex(key), p_after: after })) ?? { status: 'none', messages: [] };
}
/** Where the answer may go when the person has left: an email or a Telegram name, both optional. */
export async function chatContactWith(key: string | null, email: string, telegram: string): Promise<void> {
  await call('chat_contact', { p_key_hash: sha256hex(key ?? ''), p: { email: email.slice(0, 254), telegram: telegram.slice(0, 40), ip_key: await ipHash() } });
}
/** Store a visitor's message. When AI replies are on and this chat is still the AI's, plain code and then the website's AI
 *  answer from the published questions and facts only; anything they cannot or may not answer goes to an agent or a person. */
export async function chatSend(body: string, path: string): Promise<void> {
  return chatSendWith((await chatKey(true))!, await visitorId(), body, path);
}
export async function chatSendWith(key: string, vid: string | null, body: string, path: string): Promise<void> {
  const r = await call<{ chat_id: string; ai: boolean; mode: string; history: Array<{ sender: string; body: string }> }>('chat_send', {
    p_key_hash: sha256hex(key), p_body: body, p_ip_key: await ipHash(), p_vid: vid, p_path: pageField(path, 500) });
  if (!r.ai) return;
  const before = turnsBefore(r.history);
  // REQ-103: a card at risk or a refund skips the FAQ and the model: a fixed answer, then a person
  const plan = await planReply(body, async (question, whole) => {
    try {
      const facts = await ownFacts();
      const reply = await fakeLlm.reply({ system: SYSTEM, knowledge: [...faqAll(await siteData()).map((f) => ({ q: f.question, a: f.answer })), ...facts.map((f) => ({ q: f.label, a: `${f.label}: ${f.value}` }))],
        turns: [...r.history.map((m) => ({ role: m.sender === 'visitor' ? 'user' as const : 'assistant' as const, content: m.body })), { role: 'user' as const, content: question }] });
      // nothing in the FAQ matches: the website's AI on the same facts, then an agent or a person (REQ-142)
      // asked again: the answer we gave last did not help, so the next step answers
      return notAgain(before, safeReply(reply.text)) ?? safeReply((await siteSays(question, true, whole, before))?.reply);
    } catch { return null; }
  });
  await call('chat_ai_reply', { p_chat: r.chat_id, p_body: plan.body, p_handoff: plan.handoff });
}
