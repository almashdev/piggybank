import { DbError, dbMessage } from '@/lib/db/repo';
import { MAX_PUBLIC_BODY, readBody } from '@/lib/server/body';
import { chatContactWith, chatKey, chatRead, chatSend } from '@/server/chat';

// The website chat: POST one message (or how to reach the person), GET the thread (only what is newer than ?after=). The cookie is the key.
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
export async function GET(req: Request) {
  const after = Number(new URL(req.url).searchParams.get('after') ?? 0);
  try { return json(await chatRead(Number.isFinite(after) && after > 0 ? Math.floor(after) : 0)); } catch { return json({ status: 'none', messages: [] }); }
}
export async function POST(req: Request) {
  const raw = await readBody(req, MAX_PUBLIC_BODY);
  if (raw === null) return json({ error: 'That message is too long. Send a shorter one.' }, 413);
  let b: { body?: unknown; path?: unknown; email?: unknown; telegram?: unknown } = {};
  try { b = (JSON.parse(raw.toString('utf8')) ?? {}) as typeof b; } catch { /* no message in it: answered below */ }
  const contact = typeof b.email === 'string' || typeof b.telegram === 'string';
  if (!contact && typeof b.body !== 'string') return json({ error: 'Write a message.' }, 400);
  try {
    if (contact) await chatContactWith(await chatKey(false), typeof b.email === 'string' ? b.email : '', typeof b.telegram === 'string' ? b.telegram : '');
    else await chatSend(String(b.body), typeof b.path === 'string' ? b.path : '/');
  }
  catch (e) { return json({ error: e instanceof DbError ? dbMessage(e) : 'Something went wrong. Try again.' }, e instanceof DbError && e.code === '22023' ? 422 : 500); }
  return json(await chatRead(0));
}
