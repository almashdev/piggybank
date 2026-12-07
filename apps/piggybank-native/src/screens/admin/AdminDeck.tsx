import { Row } from '@almash/kit/native-app/ui';
import { adminApi } from '../../admin-api';
import { Page, Section } from './kit';

// The investor deck (Owner and Admin): slides, then the updates written from the release notes.
type Slide = { kind: 'title'; title: string; subtitle?: string; note?: string } | { kind: 'points'; title: string; points: string[]; note?: string } | { kind: 'text'; title: string; body: string; note?: string }
  | { kind: 'figures'; title: string; figures: Array<{ label: string; value: string; source: string }>; note?: string } | { kind: 'updates'; title: string; count?: number; note?: string };
interface Upd { id: string; title: string; date: string | null; summary: string; points: string[] }
interface D { deck: { business: string; title: string; asOf?: string; slides: Slide[] }; updates: Upd[] }
const body = (s: Slide, u: Upd[]): string => s.kind === 'title' ? s.subtitle ?? '' : s.kind === 'points' ? s.points.map((p) => `- ${p}`).join('\n') : s.kind === 'text' ? s.body
  : s.kind === 'figures' ? s.figures.map((f) => `${f.label}: ${f.value} (source: ${f.source})`).join('\n') : u.length ? u.slice(0, s.count ?? 3).map((x) => `${x.title}${x.date ? ` (${x.date})` : ''}: ${x.summary}`).join('\n') : 'No release notes yet.';
export function AdminDeck() {
  return <Page load={() => adminApi.post<D>('/admin/deck')} blocks={({ deck, updates }) => [
    { id: 'intro', node: <Section title={deck.title} hint={deck.asOf ? `As of ${deck.asOf}` : undefined} /> },
    ...deck.slides.map((s, i) => ({ id: `s-${i}`, find: `${s.title} ${body(s, updates)}`, node: <Section title={`${i + 1} of ${deck.slides.length}: ${s.title}`} hint={body(s, updates) || undefined}>{s.note ? <Row title={`Notes: ${s.note}`} /> : null}</Section> })),
    { id: 'upd-h', node: <Section title="Investor updates" hint="Written from the release notes in docs/releases, newest first." /> },
    ...(updates.length === 0 ? [{ id: 'none', node: <Row title="No release notes yet." /> }] : updates.map((u) => ({ id: `u-${u.id}`, find: `${u.title} ${u.summary}`, node: <Section title={u.title} hint={`${u.date ?? ''} ${u.summary}`.trim()}>{u.points.map((p, i) => <Row key={i} title={p} />)}</Section> })))]} />;
}
