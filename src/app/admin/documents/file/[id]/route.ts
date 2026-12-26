import { getSession, isAdmin, write } from '@/lib/server/session';
import { signedFile } from '@/server/esign';
import { fileResponse } from '@/server/files';

// A signed copy, for an Admin with the second step. Every opening is in the audit log.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, s = await getSession();
  const f = s && s.aal === 'aal2' && isAdmin(s) ? await signedFile((name, p) => write('admin', name, p), id) : null;
  return f ? fileResponse(f, f.name) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
