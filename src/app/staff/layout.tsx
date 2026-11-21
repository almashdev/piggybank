import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { gateAllows } from '@kit/learn/index.ts';
import { PortalShell } from '@/features/portal/ui';
import { requireAgreement, requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';

export const metadata = { title: 'PiggyBank team', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff('/staff');
  // the academy gate (off unless an Admin turns it on): until their path is passed, only the academy and the guide open
  const path = (await headers()).get('x-path') ?? '/staff';
  if (!gateAllows(path, LEARN) && (await learn.gate(s.staff_id).catch(() => null))?.blocked) redirect(LEARN.academy);
  // the academy opens only after the staff agreement is signed; checked here, above the loading boundary, so it answers 307
  if (path === LEARN.academy || path.startsWith(`${LEARN.academy}/`)) await requireAgreement();
  return <PortalShell s={s}>{children}</PortalShell>;
}
