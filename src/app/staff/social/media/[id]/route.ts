import { getSession, read } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A post's file for the team (preview and download for the by-hand TikTok task). Staff with the second step and the social role only.
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  const gone = () => new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!s || s.aal !== 'aal2' || !/^[0-9a-f-]{36}$/.test(id)) return gone();
  const r = await (new URL(req.url).searchParams.has('more') ? read<{ key: string; type: string; title?: string } | null>('staff', 'social_media_more', { media: id }) : read<{ key: string; type: string; title?: string } | null>('staff', 'social_media_file', { id })).catch(() => null);
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `${r.title ?? 'file'}.${r.key.split('.').pop()}`) : gone();
}
