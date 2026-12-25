// What a sent answer still needs outside the database, the same as after a person's reply (src/server/actions/portal.ts): the bot sends a
// Telegram answer now, and a cardholder's answer is emailed. Only a confirmed call that the database accepted counts.
export interface Senders { telegram: () => Promise<unknown>; email: (to: string, body: string) => Promise<unknown> }
export async function afterAgentCall(op: string, args: Record<string, unknown>, out: unknown, send: Senders): Promise<void> {
  const r = (out as { ok?: boolean; result?: { email?: unknown; body?: unknown } } | null);
  if (op !== 'call' || args.confirm !== true || !r?.ok || !r.result) return;
  if (args.tool === 'reply_telegram') await send.telegram();
  if (args.tool === 'reply_cardholder' && typeof r.result.email === 'string' && typeof r.result.body === 'string') await send.email(r.result.email, r.result.body);
}
