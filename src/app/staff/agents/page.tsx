import { AgentsPage } from '@/features/agents/AgentsPage';
import { staffAgentsAct } from '@/server/actions/agents';

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; m?: string }> }) {
  return <AgentsPage act={staffAgentsAct} sp={await searchParams} />;
}
