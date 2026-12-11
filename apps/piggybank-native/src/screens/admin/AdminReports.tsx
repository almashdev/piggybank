import { Row } from '@almash/kit/native-app/ui';
import { Page, rd } from './kit';

interface R { day: string; visitors: number; leads: number; cardholders: number; chats: number }
export function AdminReports() {
  return <Page load={() => rd<R[]>('reports')} empty={{ title: 'No data yet.' }} blocks={(rows) => rows.map((r) => ({ id: r.day, find: r.day,
    node: <Row title={r.day} detail={`${r.visitors} new visitors, ${r.leads} leads, ${r.cardholders} new cardholders, ${r.chats} chats`} /> }))} />;
}
