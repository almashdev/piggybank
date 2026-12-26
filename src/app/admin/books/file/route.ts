import { revalidatePath } from 'next/cache';
import { readForm } from '@/lib/server/body';
import { getSession, read, write } from '@/lib/server/session';
import { BILL_MAX, billFile, saveBill } from '@/server/bills';
import { fileResponse } from '@/server/files';

// A receipt or a bill: added with its picture or PDF, and opened again by an Admin (src/server/bills.ts, shared with the app).
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store' }, err = (error: string, status: number) => Response.json({ error }, { status, headers: H });
const admin = async () => { const s = await getSession(); return s && s.aal === 'aal2' && (s.role === 'admin' || s.role === 'super_admin') ? s : null; };
const door = <T,>(kind: 'read' | 'do', name: string, p: Record<string, unknown>) => (kind === 'read' ? read<T>('admin', name, p) : write<T>('admin', name, p));
export async function POST(req: Request) {
  if (!(await admin())) return err('Sign in first.', 401);
  const fd = await readForm(req, BILL_MAX + 1048576);
  if (fd === 'large') return err('The file is larger than 15 MB.', 413);
  const file = fd?.get('file');
  if (!fd || !(file instanceof File)) return err('Choose the receipt or the bill.', 400);
  const r = await saveBill(door, (k) => String(fd.get(k) ?? ''), fd.get('tax_claim') === 'on', new Uint8Array(await file.arrayBuffer()));
  if ('error' in r) return err(r.error, r.status);
  revalidatePath('/admin/books');
  return Response.json(r, { headers: H });
}
export async function GET(req: Request) {
  const f = (await admin()) ? await billFile(door, new URL(req.url).searchParams.get('id') ?? '') : null;
  return f ? fileResponse(f, f.name) : new Response('Not found.', { status: 404, headers: H });
}
