import { Button, Note, P } from '@almash/kit/native-app/ui';
import { useNav } from '../../nav';
import { door } from '../../session';
import { label, usd, when } from '../../staff';
import { DoForm, Head, Page, Section, StaffList, useGo } from './kit';
import { FileLink } from './files';

interface D { id: string; number: number; holder: string; reason: string; details: string; status: string; amount_cents: number; merchant: string; deadline_at: string; created_at: string; events: Array<{ status: string; note: string; at: string }>; files: Array<{ id: string; label: string; type: string; bytes: number; at: string }> }

// Disputes: card disputes. Always free for the cardholder; no credit while open; money back only on a win.
export function StaffDisputes({ id }: { id?: string }) {
  const { push } = useNav();
  if (id) return <DisputeCard id={id} />;
  return (
    <StaffList title="Disputes" purpose="Card disputes. Always free for the cardholder; no credit while open; money back only on a win (the card network event credits it)." topics={['cases']}
      load={() => door.read<D[]>('staff', 'card_disputes')} empty="No disputes yet."
      rows={(rows) => rows.map((d) => ({ id: d.id, title: `#${d.number} · ${usd(d.amount_cents)} at ${d.merchant}`, detail: `${label(d.status)} · ${label(d.reason)} · opened ${when(d.created_at)}`, trailing: label(d.status), onPress: () => push('StaffDisputes', { id: d.id }) }))} />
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
          <Head title={`#${d.number} · ${usd(d.amount_cents)} at ${d.merchant}`} purpose={`${label(d.status)} · ${label(d.reason)} · opened ${when(d.created_at)}`} />
          <Button title="Open the cardholder" kind="quiet" onPress={() => go(`/staff/cardholders/${d.holder}`)} />
          {d.details ? <P>{d.details}</P> : null}
          {(d.events ?? []).map((e, i) => <P key={i}>{`${when(e.at)} · ${label(e.status)}: ${e.note}`}</P>)}
          {(d.files ?? []).length > 0 ? <Section title="Evidence" hint="Opening a file is recorded in the audit log.">
            {d.files.map((f) => <FileLink key={f.id} kind="evidence" id={f.id} title={`${f.label} (${f.type === 'application/pdf' ? 'PDF' : 'Image'}, ${Math.max(1, Math.round(f.bytes / 1024))} KB, ${when(f.at)})`} />)}
          </Section> : null}
          {['submitted', 'sent', 'merchant_response'].includes(d.status) ? <Section title="Update"><DoForm name="card_dispute_note" set={{ id: d.id }} submit="Update" done="Updated. The person is told." reset={false} onDone={reload}
            fields={[{ name: 'status', label: 'Status', kind: 'select', initial: d.status, options: [['submitted', 'Submitted'], ['sent', 'Sent to the network'], ['merchant_response', 'Merchant answered'], ['lost', 'Lost']] }, { name: 'note', label: 'Note the person sees', required: true, min: 3, max: 400 }]} /></Section> : null}
        </>);
      }}
    </Page>
  );
}
