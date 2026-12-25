import { readForm } from '@/lib/server/body';
import { getHolder } from '@/server/account';
import { saveEvidence } from '@/server/evidence';
import { photoMaxMb } from '@/server/support-photo';
import { once } from '@/server/uploads';

// A dispute evidence file from the cardholder (src/server/evidence.ts decides). The page sends several, one request each.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
const err = (error: string, status: number) => Response.json({ error }, { status, headers: H });
export async function POST(req: Request) {
  const h = await getHolder();
  if (!h) return err('Sign in first.', 401);
  if (h.view_as) return err('This is a read-only view. Nothing was changed.', 403);
  const maxMb = await photoMaxMb(), fd = await readForm(req, (maxMb + 1) * 1048576);
  if (fd === 'large') return err(`The file is larger than ${maxMb} MB.`, 413);
  const file = fd?.get('file'), id = String(fd?.get('id') ?? '');
  if (!(file instanceof File) || !/^[0-9a-f-]{36}$/.test(id)) return err('Choose a file to upload.', 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = await once(h.id, 'dispute-evidence', req, () => saveEvidence(h, id, bytes, String(fd?.get('label') ?? '')));
  return 'error' in r ? err(r.error, r.status) : Response.json(r, { headers: H });
}
