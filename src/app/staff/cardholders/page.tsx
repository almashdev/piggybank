import { DataList } from '@/features/portal/DataList';
import { cardholders, type Holder } from '@/features/portal/lists';
import type { Params } from '@/features/portal/list-query';
import { Head } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const [sp, me, rows] = await Promise.all([searchParams, requireStaff('/staff/cardholders'), read<Holder[]>('staff', 'cardholders')]);
  return (<>
    <Head title="Cardholders" purpose="People with a cardholder account. Open one for their balance, cards, cases and messages. Card numbers are never here: they stay at the issuer." topics={['support']} />
    <DataList def={cardholders} rows={rows} base="/staff/cardholders" sp={sp} empty="No cardholder has signed in yet." exportable={isAdmin(me)} />
  </>);
}
