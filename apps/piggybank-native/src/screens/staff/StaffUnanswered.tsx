import { door } from '../../session';
import { wait, when } from '../../staff';
import { StaffList, useGo } from './kit';

interface U { kind: 'chat' | 'support' | 'lead'; ref: string; href: string; label: string; since: string; waiting_min: number }
const KIND: Record<U['kind'], string> = { chat: 'Website chat', support: 'Cardholder message', lead: 'New lead' };

export function StaffUnanswered() {
  const go = useGo();
  return (
    <StaffList title="Unanswered" purpose="Every chat, cardholder message and new lead that waits for a person, the longest wait first. Open one, answer it, and it leaves this list."
      topics={['todos', 'chat', 'inbox', 'leads']} load={() => door.read<U[]>('staff', 'unanswered')} empty="Nothing is waiting. Nice."
      rows={(rows) => rows.map((r) => ({ id: r.kind + r.ref, title: `${KIND[r.kind]}: ${r.label}`, detail: `Since ${when(r.since)}`, trailing: wait(r.waiting_min), onPress: () => go(r.href) }))} />
  );
}
