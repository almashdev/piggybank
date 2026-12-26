import { P, Row } from '../../ui/ui';
import { niceDate } from '../../dates';
import { Page, rd } from './kit';

interface R { day: string; visitors: number; leads: number; cardholders: number; chats: number }
export function AdminReports() {
  return <Page load={() => rd<R[]>('reports')} blocks={(rows) => [{ id: 'about', node: <P quiet>{`One row a day for the last 30 days. Practice records are left out.${rows.length ? '' : ' No data yet.'}`}</P> }, ...rows.map((r) => ({ id: r.day, find: niceDate(r.day),
    node: <Row title={niceDate(r.day)} detail={`${r.visitors} new visitors, ${r.leads} leads, ${r.cardholders} new cardholders, ${r.chats} chats`} /> }))]} />;
}
