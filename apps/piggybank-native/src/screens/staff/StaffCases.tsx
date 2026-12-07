import { useState } from 'react';
import { Button, H1, Note, P } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { label, usd, when } from '../../staff';
import { Bubble, DoForm, Page, Section, StaffList, useGo } from './kit';

interface K { id: string; number: string; holder: string; type: string; reason: string; priority: string; status: string; first_reply_due: string; first_reply_at: string | null; decision_due: string; restricted: string; needs: string;
  outcome: string | null; return_status: string; return_cents: number | null; late: boolean; created_at: string; assignee: string | null; messages: Array<{ author: string; body: string; at: string; staff: string | null }> }

// Cases: account actions and support cases. The list opens one case, which has the site's reply, decide and record-the-return forms.
export function StaffCases({ id }: { id?: string }) {
  return id ? <CaseCard id={id} /> : <CaseList />;
}

function CaseList() {
  const [status, setStatus] = useState('active');
  const { push } = useNav();
  return (
    <StaffList title="Cases" purpose="Account actions and support cases. The person sees the case card at once; first human reply within the promised hours, a decision within 5 business days or a written update." topics={['cases']} deps={[status]}
      load={() => door.read<K[]>('staff', 'card_cases', { status, id: '' })} empty="No cases here. When a case opens it shows up at once, late ones first."
      filter={{ value: status, options: [['active', 'Open'], ['decided', 'Decided'], ['closed', 'Closed'], ['', 'All']], onChange: setStatus }}
      rows={(rows) => rows.map((k) => ({ id: k.id, title: `${k.late ? 'Late: ' : ''}${k.number} · ${label(k.type)} · ${k.priority.toUpperCase()}`, detail: `${label(k.status)} · ${label(k.reason)} · opened ${when(k.created_at)}${k.assignee ? ` · ${k.assignee}` : ''}`, trailing: label(k.status), onPress: () => push('StaffCases', { id: k.id }) }))} />
  );
}

function CaseCard({ id }: { id: string }) {
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  const go = useGo();
  return (
    <Page<K[]> load={() => door.read<K[]>('staff', 'card_cases', { status: '', id })} topics={['cases']} empty={{ title: 'That case was not found.' }}>
      {(rows, reload) => {
        const k = rows[0];
        if (!k) return <Note kind="bad">That case was not found.</Note>;
        return (<>
          <H1>{`${k.number} · ${label(k.type)} · ${k.priority.toUpperCase()}`}</H1>
          {k.late ? <Note kind="bad">Late</Note> : null}
          <P quiet>{`${label(k.status)} · ${label(k.reason)} · opened ${when(k.created_at)} · first reply ${k.first_reply_at ? `sent ${when(k.first_reply_at)}` : `due ${when(k.first_reply_due)}`} · decision due ${when(k.decision_due)}${k.assignee ? ` · ${k.assignee}` : ''}`}</P>
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${k.holder}`)} />
          <P>Restricted: {k.restricted}</P>
          <P>We need: {k.needs}</P>
          {k.messages.map((m, i) => <Bubble key={i} out={m.author !== 'user'} body={m.body} meta={`${m.author === 'user' ? 'Cardholder' : m.staff ?? 'System'} · ${when(m.at)}`} />)}
          {k.status !== 'closed' ? <Section title="Reply (the person sees it)"><DoForm name="card_case_reply" set={{ id: k.id }} submit="Send reply" done="Sent. The bot delivers it with your first name." onDone={reload}
            fields={[{ name: 'body', label: 'Reply (the person sees it)', kind: 'long', required: true, max: 4000 }, { name: 'needs', label: 'What we need now (optional)', max: 500 }, { name: 'waiting', label: 'Waiting on them?', kind: 'bool' }]} /></Section> : null}
          {admin && ['open', 'waiting_on_you'].includes(k.status) ? <Section title="Decide"><DoForm tier="admin" name="card_case_decide" set={{ id: k.id }} submit="Decide" done="Decided. The person sees it now." confirm="The person sees this decision at once." onDone={reload}
            fields={[{ name: 'outcome', label: 'Outcome', kind: 'select', required: true, options: [['restored', 'Restored: cards work again'], ['returned', 'Closed: return the balance'], ['legal_hold', 'Legal hold'], ['resolved', 'Resolved (support)']] },
              { name: 'decision', label: 'Decision, in a sentence the person can read', kind: 'long', required: true, min: 10, max: 1000 }]} /></Section> : null}
          {admin && k.return_status === 'pending' ? <Section title="Record the return"><DoForm tier="admin" name="card_case_returned" set={{ id: k.id }} submit={`Record the return of ${usd(k.return_cents)}`} done="Recorded." onDone={reload}
            fields={[{ name: 'ref', label: 'Transfer reference (for example the transaction hash)', required: true, min: 6, max: 140 }]} /></Section> : null}
        </>);
      }}
    </Page>
  );
}
