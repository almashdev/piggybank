import { Linking } from 'react-native';
import { Row } from '@almash/kit/native-app/ui';
import { Act, Section } from '../admin/kit';
import { inv } from './state';

export interface Item { id: string; title: string; version: number; updated_on: string; archived?: boolean }
export interface Library { kinds: Array<{ key: string; label: string; items: Item[] }> }
export interface Feed { id: string; title: string; date: string | null; points: string[] }
export interface Me { id: string; name: string; email: string; unread: number; notices: Array<{ item: string; version: number; title: string; at: string; read: boolean }> }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (s: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? ''); return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : ''; };

/** One document: a PDF opens through a private link that works for 5 minutes, a deck through its own https link. */
export function OpenDoc({ item }: { item: { id: string; title: string; version: number; updated_on: string } }) {
  return <Act title={`Open ${item.title}, version ${item.version}, updated ${longDate(item.updated_on)}`} kind="quiet" call={() => inv<{ url: string }>('/investor/document', { item: item.id })} done="Opened." onDone={(r) => { Linking.openURL((r as { url: string }).url); }} />;
}
export const FeedRows = ({ feed }: { feed: Feed[] }) => (
  <>{feed.length === 0 ? <Row title="No updates yet." /> : feed.map((u) => <Section key={u.id} title={u.title} hint={u.date ? longDate(u.date) : undefined}>{u.points.map((p, i) => <Row key={i} title={p} />)}</Section>)}</>
);
