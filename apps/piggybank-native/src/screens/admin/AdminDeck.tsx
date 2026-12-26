import { P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import type { Block as Part } from '../../blocks';
import { niceDate } from '../../dates';
import { useNav } from '../../nav';
import { Title } from '../investor/InvestorRead';
import { BlockView } from '../public/BlockRenderer';
import { Page, Section } from './kit';

// The investor deck (Owner and Admin): slides, then the updates written from the release notes.
type Slide = { kind: 'title'; title: string; subtitle?: string; note?: string } | { kind: 'points'; title: string; points: string[]; note?: string } | { kind: 'text'; title: string; body: string; note?: string }
  | { kind: 'figures'; title: string; figures: Array<{ label: string; value: string; source: string }>; note?: string } | { kind: 'updates'; title: string; count?: number; note?: string };
interface Upd { id: string; title: string; date: string | null; summary: string; points: string[] }
interface D { deck: { business: string; title: string; asOf?: string; slides: Slide[] }; updates: Upd[]; /** absent while an older website answers */ library?: Array<{ slug: string; title: string }> }
const body = (s: Slide, u: Upd[]): string => s.kind === 'title' ? s.subtitle ?? '' : s.kind === 'points' ? s.points.map((p) => `- ${p}`).join('\n') : s.kind === 'text' ? s.body
  : s.kind === 'figures' ? s.figures.map((f) => `${f.label}: ${f.value} (source: ${f.source})`).join('\n') : u.length ? u.slice(0, s.count ?? 3).map((x) => `${x.title}${x.date ? ` (${niceDate(x.date)})` : ''}: ${x.summary}`).join('\n') : 'No release notes yet.';
/** One document of the investors' library, as they read it, with the source of each part. */
function Paper({ slug }: { slug: string }) {
  const { title } = useNav();
  return <Page load={() => adminApi.post<{ title: string; blocks: Part[] }>('/admin/deck/read', { slug })} deps={[slug]} empty={{ title: 'That document was not found' }} blocks={(d) => [
    { id: 'title', node: <Title text={d.title} set={title} /> }, ...d.blocks.map((b, i) => ({ id: String(i), find: JSON.stringify(b), node: <BlockView b={b} path={`/admin/deck/${slug}`} /> }))]} />;
}
export function AdminDeck({ slug }: { slug?: string }) { return slug ? <Paper slug={slug} /> : <Slides />; }
function Slides() {
  const { push } = useNav();
  return <Page load={() => adminApi.post<D>('/admin/deck')} blocks={({ deck, updates, library = [] }) => [
    { id: 'intro', node: <Section title={deck.title} hint={deck.asOf ? `As of ${niceDate(deck.asOf)}` : undefined}>{library.map((d) => <Row key={d.slug} title={d.title} onPress={() => push('AdminDeck', { slug: d.slug })} />)}</Section> },
    ...deck.slides.map((s, i) => ({ id: `s-${i}`, find: `${s.title} ${body(s, updates)}`, node: <Section title={`${i + 1} of ${deck.slides.length}: ${s.title}`} hint={body(s, updates) || undefined}>{s.note ? <P quiet>{`Notes: ${s.note}`}</P> : null}</Section> })),
    { id: 'upd-h', node: <Section title="Investor updates" hint="Written from the release notes, newest first." /> },
    ...(updates.length === 0 ? [{ id: 'none', node: <Row title="No release notes yet." /> }] : updates.map((u) => ({ id: `u-${u.id}`, find: `${u.title} ${u.summary}`, node: <Section title={u.title} hint={`${u.date ? `${niceDate(u.date)}. ` : ''}${u.summary}`}>{u.points.map((p, i) => <P key={i}>{`• ${p}`}</P>)}</Section> })))]} />;
}
