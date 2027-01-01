'use server';
import { redirect } from 'next/navigation';
import { deskAction } from '@almash/kit/agents';
import { dbMessage } from '@/lib/db/repo';
import { requireStaff, write } from '@/lib/server/session';

// The Agents page (migration 0066): ask an agent, cancel or run again, and for an Admin the switch and the extra instructions. The door
// checks the session and the role; its refusal comes back in words.
const DONE: Record<string, string> = { ask: 'Asked. The agent starts within a few minutes.', cancel: 'Cancelled.', retry: 'It runs again.', undo: 'Put back.', forget: 'Removed.', switch: 'Saved.', note: 'Saved.',
  answer: 'The agent tells them within a few minutes.', person_only: 'Only a person writes to them now.', agents_again: 'The agents may answer them again.' };
async function run(base: '/staff/agents' | '/admin/agents', f: FormData): Promise<never> {
  await requireStaff(base);
  const a = deskAction(f);
  let ok = false, m = 'That action is not available.';
  if (a) try { await write('staff', 'agents_do', { ...a.p, action: a.action }); ok = true; m = DONE[a.action] ?? 'Saved.'; } catch (e) { m = dbMessage(e); }
  redirect(`${base}?ok=${ok ? 1 : 0}&m=${encodeURIComponent(m)}`);
}
export async function staffAgentsAct(f: FormData): Promise<void> { await run('/staff/agents', f); }
export async function adminAgentsAct(f: FormData): Promise<void> { await run('/admin/agents', f); }
