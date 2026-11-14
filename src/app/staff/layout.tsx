import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { gateAllows } from '@kit/learn/index.ts';
import { PortalShell } from '@/features/portal/ui';
import { requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';

export const metadata = { title: 'PiggyBank team', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff('/staff');
  // the academy gate (off unless an Admin turns it on): until their path is passed, only the academy and the guide open
  const path = (await headers()).get('x-path') ?? '/staff';
  if (!gateAllows(path, LEARN) && (await learn.gate(s.staff_id).catch(() => null))?.blocked) redirect(LEARN.academy);
  return <PortalShell s={s}>{children}</PortalShell>;
}
