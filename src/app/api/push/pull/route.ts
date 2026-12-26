import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { readJson } from '@/lib/server/body';

// The service worker was woken by a push (which carries no text). It asks here what to show, with its own endpoint
// as the key: only that browser and this server know it. Each notice is handed out once.
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const b = ((await readJson(req)) ?? {}) as { endpoint?: unknown };
  if (typeof b.endpoint !== 'string' || b.endpoint.length > 1000 || !b.endpoint.startsWith('https://')) return Response.json({ notices: [] }, { headers: { 'cache-control': 'no-store' } });
  const notices = await call<Array<{ title: string; body: string | null; url: string; quiet: boolean }>>('push_pull', { p_hash: sha256hex(b.endpoint) }).catch(() => []);
  return Response.json({ notices }, { headers: { 'cache-control': 'no-store' } });
}
