import { DataList } from '@/features/portal/DataList';
import { visitors, type Visit } from '@/features/portal/lists';
import type { Params } from '@/features/portal/list-query';
import { Head, Tiles } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const [sp, v] = await Promise.all([searchParams, read<{ live: number; today: number; rows: Visit[] }>('staff', 'visitors')]);
  return (<>
    <Head title="Visitors" purpose="Who is on the site now and what they looked at. No names: a visitor is a random id until they become a lead." topics={['visitors']} />
    <Tiles items={[{ k: 'On the site now', v: v.live }, { k: 'Today', v: v.today }]} />
    <DataList def={visitors} rows={v.rows} base="/staff/visitors" sp={sp} empty="No visits recorded yet." />
  </>);
}
