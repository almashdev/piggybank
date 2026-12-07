import { Linking } from 'react-native';
import { Row } from '@almash/kit/native-app/ui';
import { when, type FieldDef } from '../../admin-form';
import { Form, Page, Section, Status, rd } from './kit';

interface Job { id: string; slug: string; title: string; team: string | null; location: string; kind: string; summary: string; body: string; status: string }
interface C { postings: Job[]; applications: Array<{ id: string; title: string; name: string; email: string; telegram: string | null; link: string | null; note: string | null; status: string; created_at: string }>; synced_at: string | null }
const fields = (j?: Job): FieldDef[] => [
  ...(j ? [] : [{ key: 'slug', label: 'Address slug (like support-agent)', required: true } as FieldDef]),
  { key: 'title', label: 'Title', required: true, init: j?.title }, { key: 'team', label: 'Team', init: j?.team ?? '' }, { key: 'location', label: 'Location', init: j?.location ?? 'Remote' }, { key: 'kind', label: 'Kind', init: j?.kind ?? 'Full time' },
  { key: 'summary', label: 'Summary (20 to 300 characters, no pay figures)', required: true, init: j?.summary }, { key: 'body', label: 'Full text', kind: 'long', init: j?.body ?? '' },
  { key: 'status', label: 'Status', kind: 'select', options: [['draft', 'draft'], ['open', 'open'], ['closed', 'closed']], init: j?.status ?? 'draft' }];
export function AdminCareers() {
  return <Page load={() => rd<C>('careers')} empty={{ title: 'No roles yet' }}
    create={{ title: 'New role', render: (close) => <Form fields={fields()} name="job_posting_save" submit="Save role" onDone={close} /> }}
    blocks={(c, reload) => [
      { id: 'intro', node: <Section title="Careers" hint="Roles shown on the careers page and in the careers feed, and the applications that came in. Pay is never written in a posting: tell applicants directly." /> },
      ...c.postings.map((j) => ({ id: j.id, find: `${j.title} ${j.team ?? ''}`, node: <Section title={j.title}><Status s={j.status} /><Form fields={fields(j)} name="job_posting_save" set={{ id: j.id }} submit="Save changes" reset={false} onDone={reload} /></Section> })),
      ...c.applications.map((a) => ({ id: `a-${a.id}`, find: `${a.title} ${a.name} ${a.email}`, node: (
        <Section title={`${a.name}, ${a.title}`} hint={`${a.telegram ?? ''} ${when(a.created_at)}`.trim()}>
          <Row title={a.email} detail={a.note ?? undefined} onPress={() => Linking.openURL(`mailto:${a.email}`)} />
          <Form fields={[{ key: 'status', label: 'Status', kind: 'select', options: ['new', 'reviewing', 'interview', 'offer', 'hired', 'declined'].map((s) => [s, s] as [string, string]), init: a.status }]} name="job_application_set" set={{ id: a.id }} submit="Set status" reset={false} onDone={reload} />
        </Section>) }))]} />;
}
