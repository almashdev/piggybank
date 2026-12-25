import { getSession, isAdmin, write } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A signed copy, for an Admin with the second step. Every opening is in the audit log.
export const dynamic = 'force-dynamic';
const none = () => new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  if (!s || s.aal !== 'aal2' || !isAdmin(s) || !/^[0-9a-f-]{36}$/.test(id)) return none();
  const r = await write<{ key: string; name: string } | null>('admin', 'esign_file', { id }).catch(() => null);
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, r.name) : none();
}
