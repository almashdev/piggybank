import { readForm } from '@/lib/server/body';
import { getHolder } from '@/server/account';
import { photoMaxMb, saveSupportPhoto } from '@/server/support-photo';
import { once } from '@/server/uploads';

// A message to support with a photo. Text alone goes through the page's form.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' };
export async function POST(req: Request) {
  const h = await getHolder();
  if (!h) return Response.json({ error: 'Sign in first.' }, { status: 401, headers: H });
  if (h.view_as) return Response.json({ error: 'This is a read-only view. Nothing was changed.' }, { status: 403, headers: H });
  const maxMb = await photoMaxMb();
  const fd = await readForm(req, (maxMb + 1) * 1048576), file = fd === 'large' ? null : fd?.get('file');
  if (fd === 'large') return Response.json({ error: `The file is larger than ${maxMb} MB.` }, { status: 413, headers: H });
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: 'Choose a photo.' }, { status: 400, headers: H });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const r = await once(h.id, 'support-photo', req, () => saveSupportPhoto(h, bytes, String(fd?.get('body') ?? '')));
  return 'error' in r ? Response.json({ error: r.error }, { status: r.status, headers: H }) : Response.json(r, { headers: H });
}
