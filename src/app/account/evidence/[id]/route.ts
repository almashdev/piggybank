import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { fileResponse, fileStore } from '@/server/files';

// The cardholder's own evidence file (the database checks the owner by the session).
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, h = await getHolder();
  if (!h || !/^[0-9a-f-]{36}$/.test(id)) return new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  const r = await call<{ key: string; type: string; label: string } | null>('ch_evidence_file', { p_sid: h.sid, p_id: id }).catch(() => null);
  const f = r ? await fileStore().get(r.key) : null;
  return f && r ? fileResponse(f, `${r.label}.${r.key.split('.').pop()}`) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
