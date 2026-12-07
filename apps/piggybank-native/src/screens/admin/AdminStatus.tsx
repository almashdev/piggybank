import { Row } from '@almash/kit/native-app/ui';
import { label, when, type FieldDef } from '../../admin-form';
import { Form, Page, Section, rd } from './kit';

interface S { components: Array<{ key: string; name: string; status: string; uptime_90d: number | null }>; open: Array<{ id: string; component: string; title: string; status: string; impact: string; auto: boolean; started_at: string }> }
const STATES: Array<[string, string]> = [['investigating', 'Investigating'], ['identified', 'Identified'], ['monitoring', 'Monitoring'], ['resolved', 'Resolved']];
export function AdminStatus() {
  return <Page load={() => rd<S>('card_status', {}, 'staff')} empty={{ title: 'No components.' }}
    blocks={(s, reload) => {
      const open: FieldDef[] = [{ key: 'component', label: 'Component', kind: 'select', options: s.components.map((c) => [c.key, c.name] as [string, string]), required: true }, { key: 'impact', label: 'Impact', kind: 'select', options: [['minor', 'Minor'], ['major', 'Major']], init: 'minor' },
        { key: 'title', label: 'Title (public)', required: true }, { key: 'body', label: 'First update (public)', kind: 'long', required: true }];
      return [
        { id: 'intro', node: <Section title="Status page" hint="What the public status page shows. Checks run every minute and open or close incidents by themselves; write updates here (or /a_incident in the bot)." /> },
        ...s.components.map((c) => ({ id: `c-${c.key}`, find: c.name, node: <Row title={c.name} detail={`${label(c.status)}, 90 days: ${c.uptime_90d === null ? 'no checks yet' : `${c.uptime_90d}%`}`} /> })),
        ...s.open.map((i) => ({ id: `i-${i.id}`, find: `${i.title} ${i.component}`, node: (
          <Section title={i.title} hint={`${i.component}, ${i.impact}, ${label(i.status)}${i.auto ? ', opened by the checks' : ''}, ${when(i.started_at)}`}>
            <Form fields={[{ key: 'status', label: 'Status', kind: 'select', options: STATES, init: i.status }, { key: 'body', label: 'Update (public)', kind: 'long', required: true }]} tier="staff" name="card_incident_update" set={{ id: i.id }} submit="Post update" done="Posted." onDone={reload} />
          </Section>) })),
        ...(s.open.length === 0 ? [{ id: 'none', node: <Section title="No open incidents." /> }] : []),
        { id: 'open', node: <Section title="Open an incident"><Form fields={open} tier="staff" name="card_incident_open" submit="Open incident" done="Opened. It is on the public page now." onDone={reload} /></Section> }];
    }} />;
}
