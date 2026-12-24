import { getSession, read } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A photo a cardholder sent to support, for the team (signed in with the second step; each opening is in the audit log).
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  const r = s?.aal === 'aal2' && /^[0-9a-f-]{36}$/.test(id) ? await read<{ key: string } | null>('staff', 'support_photo', { id }).catch(() => null) : null;
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `support-photo.${r.key.split('.').pop()}`) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
