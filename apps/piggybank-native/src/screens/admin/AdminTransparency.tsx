import { Row } from '@almash/kit/native-app/ui';
import { when } from '../../admin-form';
import { Form, Page, Section, Tiles, rd } from './kit';

interface A { month: string; balances_cents: number; points_cents: number; held_cents: number; attested_by: string; has_file: boolean; published_at: string }
interface D { attestations: A[]; notice_days: number; channel: string | null; subscribers: number; coming: Array<{ id: number; what: string; old: string | null; new: string | null; effective_at: string; announced: boolean; cancel: boolean }> }
const usd = (c: number) => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// The monthly balance statement and the changes of terms ahead. The PDF is added on the website, where the document is.
export function AdminTransparency() {
  return <Page load={() => rd<D>('transparency')}
    blocks={(d, reload) => [
      { id: 'tiles', node: <Tiles items={[{ k: 'Statements published', v: d.attestations.length }, { k: 'Changes ahead', v: d.coming.length }, { k: 'Status emails', v: d.subscribers }, { k: 'Status channel', v: d.channel ? `@${d.channel}` : 'Not set', warn: !d.channel }]} /> },
      { id: 'new', node: <Section title="Publish a month" hint="The amounts go on the public page at once. Saving the same month again replaces it. Add the PDF on the website."><Form fields={[{ key: 'month', label: 'Month (YYYY-MM)', required: true }, { key: 'balances_usd', label: 'Cardholder balances (USD)', required: true },
        { key: 'points_usd', label: 'Points owed (USD)', required: true }, { key: 'held_usd', label: 'Held for cardholders (USD)', required: true }, { key: 'attested_by', label: 'Who checked the numbers', required: true }, { key: 'note', label: 'Note (public, optional)', kind: 'long' }]}
        name="attestation_save" submit="Publish" done="Published. It is on the transparency page now." onDone={reload} /></Section> },
      ...d.attestations.map((a) => ({ id: `a-${a.month}`, find: a.month, node: <Row title={a.month.slice(0, 7)} detail={`Balances ${usd(a.balances_cents)}, points ${usd(a.points_cents)}, held ${usd(a.held_cents)}. ${a.attested_by}${a.has_file ? ', with a document' : ''}`} trailing={when(a.published_at)} /> })),
      { id: 'coming', node: <Section title={d.coming.length ? 'Changes of terms ahead' : 'No change of terms is waiting.'} hint={`A change that is worse for cardholders waits ${d.notice_days} days. Everyone is told, and it starts by itself.`} /> },
      ...d.coming.map((c) => ({ id: `c-${c.id}`, find: c.what, node: <Section title={c.what} hint={`${c.old && c.new ? `${c.old} to ${c.new}, ` : ''}starts ${when(c.effective_at)}, cardholders told: ${c.announced ? 'yes' : 'going out'}`}>
        {c.cancel ? <Form fields={[]} name="terms_cancel" set={{ id: c.id }} submit="Cancel the change" done="Cancelled. The old value stays." onDone={reload} /> : null}</Section> }))]} />;
}
