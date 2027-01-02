import { Button, H2, P } from '../../ui/ui';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { torontoStamp, when } from '../../staff';
import { FileLink } from './files';
import { openLink } from './links';
import { DoForm, Fold, Head, Page, Section, Status, type FormField } from './kit';

interface T { id: string; title: string; starts_at: string; link: string | null; agenda: string | null; notes: string | null; status: string }
const fields = (t?: T): FormField[] => [
  { name: 'title', label: 'Title', required: true, min: 3, max: 120, initial: t?.title }, { name: 'at', label: 'Day and time (Toronto time)', kind: 'datetime', required: true, initial: t ? torontoStamp(t.starts_at) : undefined },
  { name: 'link', label: 'Video link', kind: 'url', placeholder: 'https://', max: 400, initial: t?.link ?? '' }, { name: 'agenda', label: 'Agenda, one point a line', kind: 'long', max: 6000, initial: t?.agenda ?? '' },
  ...(t ? [{ name: 'notes', label: 'Notes: what was said and decided', kind: 'long' as const, max: 12000, initial: t.notes ?? '' },
    { name: 'status', label: 'Status', kind: 'select' as const, options: [['planned', 'Planned'], ['done', 'Done'], ['cancelled', 'Cancelled']] as Array<[string, string]>, initial: t.status }] : [])];

// The team's townhall: when, the video link, the agenda, and the notes afterwards. Everyone reads it, an Admin writes it.
export function StaffTownhall() {
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <Page<T[]> load={() => door.read<T[]>('staff', 'townhalls')}>
      {(rows, reload) => {
        const next = rows.filter((t) => t.status === 'planned'), past = rows.filter((t) => t.status !== 'planned');
        const form = (close: () => void, t?: T) => <DoForm tier="admin" name="townhall_save" set={t ? { id: t.id } : {}} fields={fields(t)} submit={t ? 'Save' : 'Plan it'} done="Saved. The team sees it here." reset={!t} onDone={() => { close(); reload(); }} />;
        const one = (t: T) => (
          <Section key={t.id} title={t.title} hint={`${when(t.starts_at)}, Toronto time`}>
            <Status s={t.status} />
            {t.link && t.status === 'planned' ? <Button title="Join the call" onPress={() => openLink(t.link)} /> : null}
            {t.status === 'planned' ? <FileLink title="Add to calendar" kind="townhall" id={t.id} /> : null}
            {t.agenda ? <><H2>Agenda</H2>{t.agenda.split('\n').filter((l) => l.trim()).map((l, i) => <P key={i}>{`• ${l.replace(/^[-*]\s*/, '')}`}</P>)}</> : null}
            {t.notes ? <><H2>Notes</H2><P>{t.notes}</P></> : null}
            {admin ? <Fold title={t.status === 'planned' ? 'Edit, or add the notes' : 'Edit'}>{(close) => form(close, t)}</Fold> : null}
          </Section>);
        return (<>
          <Head title="Townhall" purpose="The whole team in one call: what happened, what is next, and your questions. The notes stay here." />
          {next.length ? next.map(one) : <P quiet>No townhall is planned.</P>}
          {admin ? <Fold title="Plan a townhall">{(close) => form(close)}</Fold> : null}
          {past.length ? <><H2>Earlier townhalls</H2>{past.map(one)}</> : null}
        </>);
      }}
    </Page>
  );
}
