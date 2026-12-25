import '@/styles/learn.css';
import '@/styles/access.css';
import '@/styles/bot.css';
import '@/styles/team.css';
import '@/styles/growth.css';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { gateAllows } from '@almash/kit/src/learn/index.ts';
import { PortalShell } from '@/features/portal/ui';
import { read, requireAgreement, requireStaff } from '@/lib/server/session';
import { learn, LEARN } from '@/features/learn/server';
import { GROWTH_HOME, growthMayOpen } from '@/features/growth/role';
import { PushKeep } from '@/components/push';
import { vapidPublicKey } from '@/integrations/push';
import { publicSettings } from '@/server/public';

export const metadata = { title: 'PiggyBank team', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const s = await requireStaff('/staff');
  // the academy gate (off unless an Admin turns it on): until their path is passed, only the academy and the guide open
  const path = (await headers()).get('x-path') ?? '/staff';
  // a growth person has a desk of their own; the database refuses the rest
  if (s.role === 'growth' && !growthMayOpen(path)) redirect(GROWTH_HOME);
  if (!gateAllows(path, LEARN) && (await learn.gate(s.sid).catch(() => null))?.blocked) redirect(LEARN.academy);
  // the academy opens only after the staff agreement is signed; checked here, above the loading boundary, so it answers 307
  if (path === LEARN.academy || path.startsWith(`${LEARN.academy}/`)) await requireAgreement();
  // a new version of the staff agreement after an earlier signature: one screen with one tap (REQ-178, migration 0043)
  if (path !== '/staff/agreement') {
    const a = await read<{ required: boolean; signed: boolean; signed_before?: boolean }>('staff', 'agreement').catch(() => null);
    if (a?.required && !a.signed && a.signed_before) redirect('/staff/agreement');
  }
  const pushKey = (await publicSettings()).push_on ? vapidPublicKey() : '';
  return <PortalShell s={s}>{pushKey && <PushKeep publicKey={pushKey} as="staff" who={s.staff_id} />}{children}</PortalShell>;
}
