import { agentRoute } from '@almash/kit/agents';
import { afterAgentCall } from '@/features/agents/after';
import { call } from '@/lib/db/repo';
import { sendTelegramQueue } from '@/server/jobs';
import { queueEmail } from '@/server/mail';

// The agents' one address (REQ-050, migration 0065): POST {op, args} with the agent's own key as a Bearer token. The database checks the
// key, the role, the tools and every rule. An answer that failed to leave now is sent by the minute tick, so it never fails the call.
export const dynamic = 'force-dynamic';
export const POST = agentRoute(async (hash, op, args) => {
  const out = await call('agent_op', { p_key_hash: hash, p_op: op, p_args: args });
  await afterAgentCall(op, args, out, { telegram: () => sendTelegramQueue(5), email: (to, body) => queueEmail('cardholder_support_reply', to, { body }) }).catch(() => undefined);
  return out;
});
