import { PortalShell } from '@/features/portal/ui';
import { requireStaff } from '@/lib/server/session';

export const metadata = { title: 'PiggyBank team', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell s={await requireStaff('/staff')}>{children}</PortalShell>;
}
