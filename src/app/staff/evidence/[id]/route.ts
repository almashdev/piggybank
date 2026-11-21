import { getSession, read } from '@/lib/server/session';
import { fileResponse, fileStore } from '@/server/files';

// A dispute evidence file for the team (signed in with the second step; each opening is in the audit log).
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  if (!s || s.aal !== 'aal2' || !/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  const r = await read<{ key: string; type: string; label: string } | null>('staff', 'card_evidence_file', { id }).catch(() => null);
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `${r.label}.${r.key.split('.').pop()}`) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
