import 'server-only';
import { siteAiOf } from '@almash/kit/ai';
import { siteAnswer, type Turn } from '@almash/kit/chat';
import { call } from '@/lib/db/repo';
import { piggyChat } from '@/features/chat/brand';
import { faqAll } from '@/features/site/faq';
import { ownFacts } from './public';
import { siteData } from './site-data';

// The website's AI (REQ-142): the second step of every automatic answer, after the site's own code and before the agents and a person. It says only
// what our facts say; the database checks its words (app.site_words_error). Null when no model is set.
// The day's limit is counted by app.chat_send for the chat, and here for a form or an email.
export async function siteSays(text: string, waits = false, whole = text, history: Turn[] = []): Promise<Awaited<ReturnType<typeof siteAnswer>>> {
  let ai = siteAiOf(process.env, (body) => call<string | null>('site_words_error', { p_body: body }));
  if (ai && !waits && !(await call<boolean>('usage_allow', { p_meter: 'ai' }).catch(() => false))) ai = null;
  const [d, facts] = await Promise.all([siteData(), ownFacts()]);
  return siteAnswer(piggyChat(faqAll(d), facts), ai, { text, whole, waits, history });
}
