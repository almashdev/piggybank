import '@almash/kit/agents/agents.css';
import './agents.css';
import type { AgentOverview } from '@almash/kit/agents';
import { AgentsPanel } from '@almash/kit/agents/view';
import { Head } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

// One page for the staff and the Admin portal (REQ-050): what a person may see and do comes from the database, by their role.
export async function AgentsPage({ act, sp }: { act: (f: FormData) => Promise<void>; sp: { ok?: string; m?: string } }) {
  const d = await read<AgentOverview>('staff', 'agents');
  return (<>
    <Head title="Agents" purpose={d.admin ? 'One agent for each staff role: what waits, what each run did, and the switch.' : 'The agent of your role: ask it for something, and see what came of it.'} />
    <AgentsPanel d={d} act={act} notice={sp.m ? { text: sp.m.slice(0, 300), bad: sp.ok !== '1' } : null} />
  </>);
}
