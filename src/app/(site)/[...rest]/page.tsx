import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { call } from '@/lib/db/repo';

// Any address no page owns: a saved redirect (Admin, SEO) answers 301 or 302; everything else is a real 404.
export const metadata = { robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ rest: string[] }> }) {
  const path = `/${(await params).rest.join('/')}`.toLowerCase();
  if (path.length > 300 || !/^\/[a-z0-9/_.-]*$/.test(path)) notFound();
  let r: { to: string; code: number } | null = null;
  try { r = await call<{ to: string; code: number } | null>('redirect_for', { p_path: path }); } catch { r = null; }
  if (r?.to) { if (r.code === 302) redirect(r.to); permanentRedirect(r.to); }
  notFound();
}
