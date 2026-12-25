import { readForm } from '@/lib/server/body';
import { getHolder } from '@/server/account';
import { photoMaxMb, saveSupportPhoto } from '@/server/support-photo';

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
  const r = await saveSupportPhoto(h, new Uint8Array(await file.arrayBuffer()), String(fd?.get('body') ?? ''));
  return Response.json(r, { status: 'error' in r ? 400 : 200, headers: H });
}
