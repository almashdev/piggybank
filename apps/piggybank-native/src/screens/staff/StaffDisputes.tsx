import { useState } from 'react';
import { View } from 'react-native';
import { Button, Note, P } from '../../ui/ui';
import { space } from '../../ui/theme';
import { useNav } from '../../nav';
import { door } from '../../session';
import { label, usd, when } from '../../staff';
import { DoForm, Head, Page, Section, StaffList, Status, useGo } from './kit';
import { FileLink } from './files';

interface D { id: string; number: number; holder: string; reason: string; details: string; status: string; amount_cents: number; merchant: string; deadline_at: string | null; created_at: string; events: Array<{ status: string; note: string; at: string }>; files: Array<{ id: string; label: string; type: string; bytes: number; at: string }> }

// Disputes: card disputes. Always free for the cardholder; no credit while open; money back only on a win.
const OPEN = ['submitted', 'sent', 'merchant_response'];
const isLate = (d: D) => d.status === 'submitted' && !!d.deadline_at && Date.parse(d.deadline_at) < Date.now();
const facts = (d: D) => `${label(d.reason)} · opened ${when(d.created_at)}${d.deadline_at ? ` · deadline ${when(d.deadline_at)}` : ''}`;
export function StaffDisputes({ id, status }: { id?: string; status?: string }) {
  return id ? <DisputeCard id={id} /> : <DisputeList first={status} />;
}
function DisputeList({ first }: { first?: string }) {
  const { push } = useNav();
  const [show, setShow] = useState(first === 'done' || first === 'all' ? first : 'open');
  return (
    <StaffList title="Disputes" purpose="Card disputes: always free for the cardholder, with no credit while open. Money goes back only on a win: the card network event credits it." topics={['cases']}
      load={() => door.read<D[]>('staff', 'card_disputes')} empty="No disputes here." filter={{ value: show, options: [['open', 'Open'], ['done', 'Finished'], ['all', 'All']], onChange: setShow }}
      rows={(rows) => rows.filter((d) => show === 'all' || OPEN.includes(d.status) === (show === 'open')).map((d) => ({ id: d.id, title: `Dispute ${d.number} · ${usd(d.amount_cents)} at ${d.merchant}`, detail: facts(d), ...(isLate(d) ? { state: 'Late', tone: 'bad' as const } : { trailing: label(d.status) }), onPress: () => push('StaffDisputes', { id: d.id }) }))} />
  );
}

function DisputeCard({ id }: { id: string }) {
  const go = useGo();
  return (
    <Page<D[]> load={() => door.read<D[]>('staff', 'card_disputes')} topics={['cases']}>
      {(rows, reload) => {
        const d = rows.find((x) => x.id === id);
        if (!d) return <Note kind="bad">That dispute was not found.</Note>;
        return (<>
          <Head title={`Dispute ${d.number} · ${usd(d.amount_cents)} at ${d.merchant}`} purpose={facts(d)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Status s={d.status} />{isLate(d) ? <Status s="late" /> : null}</View>
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${d.holder}`)} />
          {d.details ? <P>{d.details}</P> : null}
          {(d.events ?? []).map((e, i) => <P key={i}>{`${when(e.at)} · ${label(e.status)}: ${e.note}`}</P>)}
          {(d.files ?? []).length > 0 ? <Section title="Evidence" hint="Opening a file is recorded in the audit log.">
            {d.files.map((f) => <FileLink key={f.id} kind="evidence" id={f.id} title={`${f.label} (${f.type === 'application/pdf' ? 'PDF' : 'Image'}, ${Math.max(1, Math.round(f.bytes / 1024))} KB, ${when(f.at)})`} />)}
          </Section> : null}
          {OPEN.includes(d.status) ? <Section title="Update"><DoForm name="card_dispute_note" set={{ id: d.id }} submit="Update" done="Updated. The person is told." reset={false} onDone={reload}
            fields={[{ name: 'status', label: 'Status', kind: 'select', initial: d.status, options: [['submitted', 'Submitted'], ['sent', 'Sent to the network'], ['merchant_response', 'Merchant answered'], ['lost', 'Lost']] }, { name: 'note', label: 'Note the person sees', required: true, min: 3, max: 400 }]} /></Section> : null}
        </>);
      }}
    </Page>
  );
}
