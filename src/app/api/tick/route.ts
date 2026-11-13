import { safeEqual } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { runTick } from '@/server/jobs';

// The minute tick on demand (the server's own timer normally runs it). Needs the tick secret; refused without one.
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const secret = env.tickSecret();
  if (secret.length < 16 || !safeEqual(req.headers.get('x-tick-secret') ?? '', secret)) return new Response('refused', { status: 401, headers: { 'cache-control': 'no-store' } });
  const results = await runTick(new Date(), new URL(req.url).searchParams.get('all') === '1');
  return Response.json({ ok: results.every((r) => r.ok), jobs: results.map((r) => ({ name: r.name, ok: r.ok, ms: r.ms })) });
}
