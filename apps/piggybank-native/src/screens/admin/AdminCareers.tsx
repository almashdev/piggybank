import { Linking } from 'react-native';
import { P, Row } from '../../ui/ui';
import { adminApi } from '../../admin-api';
import { label, when, type FieldDef } from '../../admin-form';
import { torontoStamp } from '../../staff';
import { FileLink } from '../staff/files';
import { Act, Fold, Form, Page, Section, Status, rd } from './kit';

interface Job { id: string; slug: string; title: string; team: string | null; location: string; kind: string; summary: string; body: string; status: string }
interface C { postings: Job[]; applications: Array<{ id: string; title: string; name: string; email: string; telegram: string | null; link: string | null; note: string | null; status: string; created_at: string }>; synced_at: string | null }
const fields = (j?: Job): FieldDef[] => [
  ...(j ? [] : [{ key: 'slug', label: 'Short name in the link (like support-agent)', required: true } as FieldDef]),
  { key: 'title', label: 'Title', required: true, init: j?.title }, { key: 'team', label: 'Team', init: j?.team ?? '' }, { key: 'location', label: 'Location', init: j?.location ?? 'Remote' }, { key: 'kind', label: 'Kind', init: j?.kind ?? 'Full time' },
  { key: 'summary', label: 'Summary (20 to 300 characters, no pay figures)', required: true, init: j?.summary }, { key: 'body', label: 'Full text', kind: 'long', init: j?.body ?? '' },
  { key: 'status', label: 'Status', kind: 'select', options: [['draft', 'Draft'], ['open', 'Open'], ['closed', 'Closed']], init: j?.status ?? 'draft' }];
interface I { id: string; application: string; name: string; title: string; starts_at: string; minutes: number; place: string; status: string; notes: string | null; result: string | null }
const RESULTS: Array<[string, string]> = [['yes', 'Yes, go on with them'], ['maybe', 'Maybe'], ['no', 'No']];

/** Invite to an interview, or move one: the person gets the time by email. */
const Meet = ({ app, i, onDone }: { app: string; i?: I; onDone: () => void }) => <Form fields={[{ key: 'at', label: 'Day and time (Toronto time)', kind: 'datetime', required: true, init: i ? torontoStamp(i.starts_at) : '' },
  { key: 'minutes', label: 'Minutes (10 to 240)', kind: 'digits', required: true, init: String(i?.minutes ?? 30) }, { key: 'place', label: 'Video link or place', required: true, init: i?.place ?? '' }]}
  set={i ? { id: i.id } : { application: app }} call={(p) => adminApi.post('/admin/careers/interview', p)} submit={i ? 'Send the new time' : 'Send the invitation'} done="Saved." reset={false} onDone={onDone} />;

export function AdminCareers() {
  return <Page load={async () => { const [c, m] = await Promise.all([rd<C>('careers'), rd<I[]>('interviews')]); return !c.ok ? c : { ...c, data: { c: c.data, meets: m.ok ? m.data : [] } }; }}
    create={{ title: 'Add a role', render: (close) => <Form fields={fields()} name="job_posting_save" submit="Save role" onDone={close} /> }}
    blocks={({ c, meets }, reload) => {
      const next = meets.filter((i) => i.status === 'planned'), past = meets.filter((i) => i.status !== 'planned');
      return [
        { id: 'intro', node: <Section title="Careers" hint="Roles on the careers page and in the careers feed, and the applications. Pay is never written in a posting: tell applicants directly. Open roles also show on the company careers page." /> },
        { id: 'meet-h', node: <Section title="Interviews" hint={next.length ? undefined : 'No interview is planned. Invite someone from the applications below.'} /> },
        ...next.map((i) => ({ id: `i-${i.id}`, find: `${i.name} ${i.title}`, node: (
          <Section title={i.name} hint={`${i.title}. ${when(i.starts_at)}, Toronto time, ${i.minutes} minutes`}>
            {/^https:\/\/\S+$/.test(i.place) ? <Row title={i.place} onPress={() => Linking.openURL(i.place)} /> : <P>{i.place}</P>}
            <FileLink title="Add to calendar" kind="interview" id={i.id} />
            <Form fields={[{ key: 'notes', label: 'Notes', kind: 'long', max: 4000 }, { key: 'result', label: 'Result', kind: 'select', options: RESULTS, required: true }]} name="interview_result" set={{ id: i.id }} submit="Save the result" done="Result saved." onDone={reload} />
            <Fold title="Move or cancel it">{(close) => <><Meet app={i.application} i={i} onDone={() => { close(); void reload(); }} />
              <Act title="Cancel the interview" call={() => adminApi.post('/admin/careers/interview-cancel', { id: i.id })} done="Cancelled." confirm={`${i.name} is told by email.`} onDone={() => { close(); void reload(); }} /></>}</Fold>
          </Section>) })),
        ...past.map((i) => ({ id: `i-${i.id}`, find: `${i.name} ${i.title}`, node: <Row title={`${i.name}, ${i.title}`} detail={`${when(i.starts_at)}${i.notes ? `. ${i.notes}` : ''}`} trailing={label(i.result ?? i.status)} /> })),
        { id: 'roles-h', node: <Section title="Roles" hint={c.postings.length ? undefined : 'No roles yet.'} /> },
        ...c.postings.map((j) => ({ id: j.id, find: `${j.title} ${j.team ?? ''}`, node: <Section title={j.title}><Status s={j.status} /><Fold title="Change this role">{(close) => <Form fields={fields(j)} name="job_posting_save" set={{ id: j.id }} submit="Save changes" reset={false} onDone={() => { close(); void reload(); }} />}</Fold></Section> })),
        { id: 'apps-h', node: <Section title="Applications" hint={c.applications.length ? undefined : 'No applications yet.'} /> },
        ...c.applications.map((a) => ({ id: `a-${a.id}`, find: `${a.title} ${a.name} ${a.email}`, node: (
          <Section title={`${a.name}, ${a.title}`} hint={`${a.telegram ? `${a.telegram}, ` : ''}${when(a.created_at)}`}>
            <Row title={a.email} detail={a.note ?? undefined} onPress={() => Linking.openURL(`mailto:${a.email}`)} />
            <Form fields={[{ key: 'status', label: 'Status', kind: 'select', options: ['new', 'reviewing', 'interview', 'offer', 'hired', 'declined'].map((s) => [s, label(s)] as [string, string]), init: a.status }]} name="job_application_set" set={{ id: a.id }} submit="Set" reset={false} onDone={reload} />
            {next.some((i) => i.application === a.id) ? <P quiet>Interview planned.</P> : ['hired', 'declined'].includes(a.status) ? null : <Fold title="Invite to an interview">{(close) => <Meet app={a.id} onDone={() => { close(); void reload(); }} />}</Fold>}
          </Section>) }))];
    }} />;
}
