import { agentRoute } from '@almash/kit/agents';
import { askedIn } from '@almash/kit/chat';
import { afterAgentCall } from '@/features/agents/after';
import { call } from '@/lib/db/repo';
import { sendTelegramQueue } from '@/server/jobs';
import { queueEmail } from '@/server/mail';
import { siteSays } from '@/server/site-ai';

// The agents' one address (REQ-050, migration 0066): POST {op, args} with the agent's own key as a Bearer token. The database checks the
// key, the role, the tools and every rule. An answer that failed to leave now is sent by the minute tick, so it never fails the call.
export const dynamic = 'force-dynamic';
const supportEmail = (to: string, body: string) => queueEmail('cardholder_support_reply', to, { body });
export const POST = agentRoute(async (hash, op, args) => {
  const out = await call('agent_op', { p_key_hash: hash, p_op: op, p_args: args });
  await afterAgentCall(op, args, out, { telegram: () => sendTelegramQueue(5), email: supportEmail }).catch(() => undefined);
  return out;
}, {}, (m) => supportEmail(String(m.answer.email), String(m.answer.body)), // the email of a fixed text ("we have your message", 0123)
  // before an agent starts: the site's own code, then its AI, answer a form, an email or a message when the facts hold the answer (REQ-142)
  async ({ record }) => { const text = askedIn(record); return text ? siteSays(text) : null; });
