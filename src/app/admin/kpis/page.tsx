import { Head, Tiles } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface K { visitors: number; leads: number; hot_leads: number; won: number; cardholders: number; new_cardholders: number; chats: number; first_reply_min: number | null }
export default async function Page() {
  const k = await read<K>('admin', 'kpis');
  return (<>
    <Head title="KPIs" purpose="The numbers that matter, for the last 30 days. Practice records are left out." topics={['alerts']} />
    {/* density-allow: a page of figures only */}
    <Tiles items={[
      { k: 'New visitors', v: k.visitors }, { k: 'Leads', v: k.leads }, { k: 'Hot leads', v: k.hot_leads }, { k: 'Leads won', v: k.won },
      { k: 'Active cardholders', v: k.cardholders }, { k: 'New cardholders', v: k.new_cardholders }, { k: 'Chats', v: k.chats },
      { k: 'First chat reply (minutes)', v: k.first_reply_min ?? 0 }
    ]} />
  </>);
}
