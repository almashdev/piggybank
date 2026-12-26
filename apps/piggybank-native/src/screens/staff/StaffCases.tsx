import { useState } from 'react';
import { View } from 'react-native';
import { Badge, Button, H1, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { label, usd, when } from '../../staff';
import { Bubble, DoForm, Page, ReplyForm, Section, StaffList, Status, useGo } from './kit';
import { useDesk, type From } from './desk';

interface K { id: string; number: string; holder: string; type: string; reason: string; priority: string; status: string; first_reply_due: string; first_reply_at: string | null; decision_due: string; restricted: string; needs: string;
  outcome: string | null; return_status: string; return_cents: number | null; late: boolean; created_at: string; assignee: string | null; messages: Array<{ author: string; body: string; at: string; staff: string | null }> }

// Cases: account actions and support cases. The list opens one case, which has the site's reply, decide and record-the-return forms.
export function StaffCases({ id, status, from }: { id?: string; status?: string; from?: From }) {
  return id ? <CaseCard id={id} from={from} /> : <CaseList first={status} />;
}
const TABS: Array<[string, string]> = [['active', 'Open'], ['late', 'Late'], ['decided', 'Decided'], ['closed', 'Closed'], ['', 'All']];
const Priority = ({ p }: { p: string }) => <Badge kind={p.toLowerCase() === 'p1' ? 'bad' : 'quiet'}>{p.toUpperCase()}</Badge>;
/** The two promised times: the first reply, then the decision. */
const times = (k: K) => `first reply ${k.first_reply_at ? `sent ${when(k.first_reply_at)}` : `due ${when(k.first_reply_due)}`} · decision due ${when(k.decision_due)}`;

function CaseList({ first }: { first?: string }) {
  const [status, setStatus] = useState(TABS.some(([k]) => k === first) ? first! : 'active');
  const { push } = useNav();
  return (
    <StaffList title="Cases" purpose="Account actions and support cases, late ones first. The person sees the case card at once." topics={['cases']} deps={[status]}
      load={() => door.read<K[]>('staff', 'card_cases', { status, id: '' })} empty="No cases here. When a case opens it shows up at once, late ones first."
      filter={{ value: status, options: TABS, onChange: setStatus }}
      rows={(rows) => rows.map((k) => ({ id: k.id, title: `${k.number} · ${label(k.type)}`, lead: <Priority p={k.priority} />, detail: `${label(k.status)} · ${label(k.reason)}${k.assignee ? ` · ${k.assignee}` : ''}\n${times(k)}`, ...(k.late ? { state: 'Late', tone: 'bad' as const } : {}),
        onPress: () => push('StaffCases', { id: k.id, from: { show: 'waiting', channel: 'case' } }) }))} />
  );
}

function CaseCard({ id, from }: { id: string; from?: From }) {
  const desk = useDesk('case', id, from);
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  const go = useGo();
  return (
    <Page<K[]> load={() => door.read<K[]>('staff', 'card_cases', { status: '', id })} topics={['cases']} empty={{ title: 'That case was not found.' }}>
      {(rows, reload) => {
        const k = rows[0];
        if (!k) return <Note kind="bad">That case was not found.</Note>;
        return (<>
          <H1>{`${k.number} · ${label(k.type)}`}</H1>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Priority p={k.priority} /><Status s={k.status} />{k.late ? <Status s="late" /> : null}</View>
          {desk.person?.holder ? <P>{desk.person.holder.name}</P> : null}
          <P quiet>{`${label(k.reason)} · opened ${when(k.created_at)} · ${times(k)}${k.assignee ? ` · ${k.assignee}` : ''}`}</P>
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${k.holder}`)} />
          <P>Restricted: {k.restricted}</P>
          <P>We need: {k.needs}</P>
          {k.messages.map((m, i) => <Bubble key={i} out={m.author !== 'user'} body={m.body} meta={`${m.author === 'user' ? 'Cardholder' : m.staff ?? 'System'} · ${when(m.at)}`} />)}
          {k.status !== 'closed' ? <Section title="Reply" hint="The bot delivers it with your first name."><ReplyForm who={desk.person?.lead?.name} caseNo={k.number} name="card_case_reply" set={{ id: k.id }} submit="Send reply" done="Sent." onDone={reload} next={desk.next}
            fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 4000 }, { name: 'needs', label: 'What we need now (optional)', max: 500 }, { name: 'waiting', label: 'Waiting on them?', kind: 'bool', options: [['false', 'No, we still have work to do'], ['true', 'Yes, the next step is theirs']] }]} /></Section> : null}
          {admin && ['open', 'waiting_on_you'].includes(k.status) ? <Section title="Decide this case"><DoForm tier="admin" name="card_case_decide" set={{ id: k.id }} submit="Decide this case" done="Saved. The person sees the decision now; sending back a larger balance first waits for a second Admin, under Approvals."
            confirm="The person sees the decision at once. Restored cards work again right away; a returned balance closes the account side and waits for you to send the money. A balance above the limit in Settings goes to a second Admin first." onDone={reload}
            fields={[{ name: 'outcome', label: 'Outcome', kind: 'select', required: true, options: [['', 'Choose the outcome'], ['restored', 'Restored: cards work again'], ['returned', 'Closed: return the balance'], ['legal_hold', 'Legal hold'], ['resolved', 'Resolved (support)']] },
              { name: 'decision', label: 'Decision, in a sentence the person can read', kind: 'long', required: true, min: 10, max: 1000 }]} /></Section> : null}
          {admin && k.return_status === 'pending' ? <Section title="Record the return"><DoForm tier="admin" name="card_case_returned" set={{ id: k.id }} submit={`Record the return of ${usd(k.return_cents)}`} done="Recorded." confirm="Do this only after the money has left our wallet. The person is told that it was sent." onDone={reload}
            fields={[{ name: 'ref', label: 'Transfer reference (for example the transaction hash)', required: true, min: 6, max: 140 }]} /></Section> : null}
        </>);
      }}
    </Page>
  );
}
