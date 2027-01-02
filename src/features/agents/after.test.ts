import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterAgentCall } from './after.ts';

const run = async (op: string, args: Record<string, unknown>, out: unknown) => {
  const sent: string[] = [];
  await afterAgentCall(op, args, out, { telegram: async () => { sent.push('telegram'); }, email: async (to, body) => { sent.push(`${to}: ${body}`); } });
  return sent;
};

test('a confirmed answer leaves the site; a preview, a refusal and a read send nothing', async () => {
  const card = { ok: true, result: { email: 'kim@example.test', body: 'Hello' } };
  assert.deepEqual(await run('call', { tool: 'reply_telegram', confirm: true }, { ok: true, result: { id: 5 } }), ['telegram']);
  assert.deepEqual(await run('call', { tool: 'reply_cardholder', confirm: true }, card), ['kim@example.test: Hello']);
  assert.deepEqual(await run('call', { tool: 'reply_cardholder' }, { ok: true, preview: true, would_answer: card.result }), []);
  assert.deepEqual(await run('call', { tool: 'reply_cardholder', confirm: true }, { ok: true, refused: true, message: 'No' }), []);
  assert.deepEqual(await run('call', { tool: 'cardholder_messages', confirm: true }, card), []);
  assert.deepEqual(await run('finish', { tool: 'reply_telegram', confirm: true }, { ok: true, result: {} }), []);
});

test('the tools this file names exist, and every agent tool that writes to a person is one it or the database sends', () => {
  const a = JSON.parse(readFileSync(new URL('../../../docs/agents/agents.json', import.meta.url), 'utf8')) as { roles: Array<{ role: string; tools: Array<{ tool: string; name: string; body_key?: string }> }> };
  const writes = a.roles.flatMap((r) => r.tools).filter((t) => t.body_key).map((t) => `${t.tool}:${t.name}`).sort();
  assert.deepEqual(writes, ['lead_answer:lead_answer', 'reply_cardholder:cardholder_reply', 'reply_chat:chat_reply', 'reply_email:mail_reply', 'reply_telegram:inbox_reply', 'social_post_fix:social_edit', 'social_reply:social_inbox_reply']);
});
