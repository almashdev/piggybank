import { useState } from 'react';
import { door } from '../../session';
import { label, leadName, when } from '../../staff';
import { useNav } from '../../nav';
import { StaffList } from './kit';

export interface Lead {
  person_only?: boolean; id: string; created_at: string; name: string | null; email: string | null; telegram_username: string | null; has_telegram: boolean; message: string | null; source: string; form: string | null; path: string | null; visitor: string | null; status: string; owner_id: string | null; owner: string | null; score: number; level: string; is_test: boolean }

export function StaffLeads({ status: first }: { status?: string }) {
  const [status, setStatus] = useState(first ?? 'open');
  const { push } = useNav();
  return (
    <StaffList title="Leads" purpose="Everyone who started the bot or left an email, newest first. Claim a lead to own it." topics={['leads']} deps={[status]}
      load={() => door.read<Lead[]>('staff', 'leads', { status })} empty="No leads here yet. They appear when someone starts the bot or sends a form."
      filter={{ value: status, options: [['open', 'Open'], ['mine', 'Mine'], ['new', 'New'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All']], onChange: setStatus }}
      rows={(rows) => rows.map((l) => ({ id: l.id, title: leadName(l), detail: `${label(l.level)} ${l.score} · ${label(l.status)} · from ${l.source}${l.form ? ` (${l.form})` : ''}${l.is_test ? ', test' : ''} · ${l.owner ?? 'no owner'}`, trailing: when(l.created_at), onPress: () => push('StaffLeadsItem', { id: l.id }) }))} />
  );
}
