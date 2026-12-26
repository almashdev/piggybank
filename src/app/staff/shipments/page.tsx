import { DataList } from '@/features/portal/DataList';
import { shipments } from '@/features/portal/lists';
import type { Params } from '@/features/portal/list-query';
import { Head } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';
import type { Ship } from '@/features/card/types';

// The team's view of physical card orders (the Admin portal moves them along and opens addresses).
export const metadata = { title: 'Physical cards' };
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const [sp, me, rows] = await Promise.all([searchParams, requireStaff('/staff/shipments'), read<Ship[]>('staff', 'card_shipments')]);
  return (<>
    <Head title="Physical cards" purpose="Every physical card order and where it is." more="Admins ship them and open the sealed address. You answer the cardholder's questions." topics={['cases']} />
    <DataList def={shipments} rows={rows} base="/staff/shipments" sp={sp} empty="No physical card orders yet." exportable={isAdmin(me)} />
  </>);
}
