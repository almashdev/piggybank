import { AgentsPage } from '@/features/agents/AgentsPage';
import { requireAdmin } from '@/lib/server/session';
import { adminAgentsAct } from '@/server/actions/agents';

export const metadata = { title: 'Agents', robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; m?: string }> }) {
  await requireAdmin('/admin/agents');
  return <AgentsPage act={adminAgentsAct} sp={await searchParams} />;
}
