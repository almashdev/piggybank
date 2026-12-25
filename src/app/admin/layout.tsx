import '@/styles/learn.css';
import '@/styles/access.css';
import '@/styles/team.css';
import '@/styles/growth.css';
import { PortalShell } from '@/features/portal/ui';
import { requireAdmin } from '@/lib/server/session';

export const metadata = { title: 'PiggyBank admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell s={await requireAdmin('/admin')}>{children}</PortalShell>;
}
