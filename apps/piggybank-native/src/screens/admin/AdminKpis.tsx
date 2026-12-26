import { P } from '../../ui/ui';
import { Page, Tiles, rd } from './kit';

interface K { visitors: number; leads: number; hot_leads: number; won: number; cardholders: number; new_cardholders: number; chats: number; first_reply_min: number | null }
export function AdminKpis() {
  return <Page load={() => rd<K>('kpis')} blocks={(k) => [{ id: 'about', node: <P quiet>The numbers that matter, for the last 30 days. Practice records are left out.</P> }, { id: 't', node: <Tiles items={[
    { k: 'New visitors', v: k.visitors }, { k: 'Leads', v: k.leads }, { k: 'Hot leads', v: k.hot_leads }, { k: 'Leads won', v: k.won }, { k: 'Active cardholders', v: k.cardholders },
    { k: 'New cardholders', v: k.new_cardholders }, { k: 'Chats', v: k.chats }, { k: 'First chat reply (minutes)', v: k.first_reply_min ?? 0 }]} /> }]} />;
}
