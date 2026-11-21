import Link from 'next/link';
import { Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { label } from '@/features/card/format';
import type { Ship } from '@/features/card/types';

// The team's view of physical card orders (the Admin portal moves them along and opens addresses).
export const metadata = { title: 'Physical cards' };
export default async function Page() {
  const rows = await read<Ship[]>('staff', 'card_shipments');
  return (<>
    <Head title="Physical cards" purpose="Every physical card order and where it is. Admins ship them and open the sealed address; you answer the cardholder's questions." topics={['cases']} />
    <section className="panel"><Table rows={rows} rowKey={(r) => r.id} empty="No physical card orders yet." cols={[{ label: 'Ordered', cell: (r) => when(r.at) }, { label: 'Card', cell: (r) => `${label(r.tier)}${r.vault_number ? ` No. ${String(r.vault_number).padStart(3, '0')}` : ''}` },
      { label: 'To', cell: (r) => r.country ?? '' }, { label: 'Status', cell: (r) => `${label(r.status)}${r.tracking ? ` · ${r.tracking}` : ''}` }, { label: '', cell: (r) => <Link href={`/staff/cardholders/${r.holder}`}>Cardholder</Link> }]} /></section>
  </>);
}
