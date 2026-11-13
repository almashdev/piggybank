import { DbError, dbMessage } from '@/lib/db/repo';
import { chatRead, chatSend } from '@/server/chat';

// The website chat: POST one message, GET the thread (only what is newer than ?after=). The cookie is the key.
export const dynamic = 'force-dynamic';
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
export async function GET(req: Request) {
  const after = Number(new URL(req.url).searchParams.get('after') ?? 0);
  try { return json(await chatRead(Number.isFinite(after) && after > 0 ? Math.floor(after) : 0)); } catch { return json({ status: 'none', messages: [] }); }
}
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { body?: unknown; path?: unknown };
  if (typeof b.body !== 'string') return json({ error: 'Write a message.' }, 400);
  try { await chatSend(b.body, typeof b.path === 'string' ? b.path : '/'); }
  catch (e) { return json({ error: e instanceof DbError ? dbMessage(e) : 'Something went wrong. Try again.' }, e instanceof DbError && e.code === '22023' ? 422 : 500); }
  return json(await chatRead(0));
}
