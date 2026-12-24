import { getSession, read } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A photo or file a person sent to the bot, for the team (the database checks the session and the role).
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession(), none = () => new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  if (!/^[0-9a-f-]{36}$/.test(id) || s?.aal !== 'aal2') return none();
  const r = await read<{ key: string; name: string; type: string } | null>('staff', 'inbox_file', { id }).catch(() => null);
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `${r.name.replace(/\.[A-Za-z0-9]{1,5}$/, '')}.${r.key.split('.').pop()}`) : none();
}
