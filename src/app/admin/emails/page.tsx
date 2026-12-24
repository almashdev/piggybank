import { Badge, Head, Table, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import catalogue from '../../../../emails/catalogue.json';

interface E { rows: Array<{ id: string; code: string; category: string; status: string; attempts: number; provider: string | null; last_error: string | null; created_at: string; sent_at: string | null; to_masked: string }>; suppressed: number }
export default async function Page() {
  const e = await read<E>('admin', 'emails');
  return (<>
    <Head title="Emails" purpose="Every email the site sends, in the PiggyBank theme, and what happened to each one. Addresses are masked here." />
    <Tiles items={[{ k: 'Waiting or retrying', v: e.rows.filter((r) => r.status === 'queued').length }, { k: 'Failed', v: e.rows.filter((r) => r.status === 'failed').length, warn: e.rows.some((r) => r.status === 'failed') }, { k: 'Suppressed addresses', v: e.suppressed }]} />
    <h2>Outbox</h2>
    <Table rows={e.rows} rowKey={(r) => r.id} empty="No email has been queued yet." cols={[{ label: 'Email', cell: (r) => r.code.replace(/_/g, ' ') }, { label: 'To', cell: (r) => r.to_masked }, { label: 'Status', cell: (r) => <Badge s={r.status} /> },
      { label: 'By', cell: (r) => r.provider ?? '' }, { label: 'Queued', cell: (r) => when(r.created_at) }, { label: 'Problem', cell: (r) => r.last_error ?? '' }]} />
    <h2>Catalogue</h2>
    <Table rows={catalogue} rowKey={(c) => c.code} empty="" cols={[{ label: 'Code', cell: (c) => c.code.replace(/_/g, ' ') }, { label: 'Goes to', cell: (c) => c.to }, { label: 'Kind', cell: (c) => c.category }, { label: 'Sent when', cell: (c) => c.when }]} />
  </>);
}
