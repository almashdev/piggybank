import { Linking, View } from 'react-native';
import { space } from '../../ui/theme';
import { Row } from '../../ui/ui';
import { useNav } from '../../nav';
import { Act, Section } from '../admin/kit';
import { BlockView } from '../public/BlockRenderer';
import { inv } from './state';

export interface Item { id: string; title: string; version: number; updated_on: string; archived?: boolean }
export interface Library { kinds: Array<{ key: string; label: string; items: Item[] }> }
/** A document written on the site, read in the app: the business plan, the forecast, the feature deck, the pitch deck and the guide. */
export interface Reading { slug: string; title: string; lead: string; asOf: string }
export interface Feed { id: string; title: string; date: string | null; points: string[] }
export interface Me { id: string; name: string; email: string; unread: number; notices: Array<{ item: string; version: number; title: string; at: string; read: boolean }> }
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDate = (s: string | null | undefined) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? ''); return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : ''; };

/** One document: a PDF opens through a private link that works for 5 minutes, a deck through its own https link. */
export function OpenDoc({ item }: { item: { id: string; title: string; version: number; updated_on: string } }) {
  return <Act title={`Open ${item.title}, version ${item.version}, updated ${longDate(item.updated_on)}`} kind="quiet" call={() => inv<{ url: string }>('/investor/document', { item: item.id })} done="Opened." onDone={(r) => { Linking.openURL((r as { url: string }).url); }} />;
}
export function ReadHere({ reading }: { reading: Reading[] | undefined }) {
  const { push } = useNav();
  return reading?.length ? <Section title="Read here">{reading.map((d) => <Row key={d.slug} title={d.title} detail={`${d.lead} As of ${longDate(d.asOf)}.`} onPress={() => push('InvestorRead', { slug: d.slug })} />)}</Section> : null;
}
export const FeedRows = ({ feed }: { feed: Feed[] }) => (
  <View style={{ gap: space.m }}>{feed.length === 0 ? <Row title="No updates yet." /> : feed.map((u) => <Section key={u.id} title={u.title} hint={u.date ? longDate(u.date) : undefined}><BlockView b={{ t: 'list', items: u.points }} path="/investor" /></Section>)}</View>
);
