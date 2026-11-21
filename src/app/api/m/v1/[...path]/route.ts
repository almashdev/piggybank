import { handle } from '@/server/mobile';

// The mobile API: bearer tokens, never cookies, so a web page cannot ride a session into it. No caching, no indexing.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
async function run(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const r = await handle(req, path);
  return Response.json(r.body, { status: r.status, headers: H });
}
export const GET = run, POST = run;
