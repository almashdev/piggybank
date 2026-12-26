import { P } from '../../ui/ui';
import { door } from '../../session';
import { agentState, when } from '../../staff';
import { DoForm, Head, Page, Section, Status } from './kit';

interface Role { role: string; label: string; enabled: boolean; has_key: boolean; preview_only: boolean; note: string | null; waiting: number | null; academy: { sections: number; passed: number; trained: boolean }; done_7d: number; handed_back_7d: number; failed_7d: number }
interface Item { id: string; number: string; role: string; title: string; status: 'queued' | 'running' | 'done' | 'handed_back' | 'failed' | 'cancelled'; outcome: string | null; created_at: string; finished_at: string | null; asked_by: string | null; calls: unknown[] | null }
interface Change { id: string; meta: string; what: string; label: string | null; lines: string[]; undo: boolean; end: string | null }
interface D { admin: boolean; roles: Role[]; items: Item[]; changes?: Change[] }
const WORDS = { queued: 'waiting', running: 'working', done: 'done', handed_back: 'needs a person', failed: 'failed', cancelled: 'cancelled' } as const;

// The site's Agents page (/staff/agents and /admin/agents): a person asks the agent of their role, an Admin sees every agent, switches it
// and gives it extra instructions. The database decides what each person sees and may do.
export function StaffAgents() {
  return (
    <Page load={() => door.read<D>('staff', 'agents')} topics={['todos']}>
      {(d, reload) => {
        const on = d.roles.filter((r) => r.enabled);
        return (<>
          <Head title="Agents" purpose="Each agent works in one staff role. It answers from our records and gives a person anything about money, access or an upset customer." />
          {on.length === 0 ? <P quiet>{`No agent is switched on. ${d.admin ? 'Switch one on below when it has passed its academy.' : 'An Admin switches them on.'}`}</P> : (
            <Section title="Ask an agent">
              <DoForm name="agents_do" set={{ action: 'ask' }} submit="Ask" done="Asked. The agent starts within a few minutes." onDone={reload}
                fields={[{ name: 'role', label: 'Agent', kind: 'select', required: true, options: on.map((r) => [r.role, r.label]) }, { name: 'title', label: 'What should it do', required: true, min: 3, max: 200 }, { name: 'detail', label: 'Details (optional)', kind: 'long', max: 4000 }]} />
            </Section>)}
          {d.roles.map((r) => (
            <Section key={r.role} title={r.label} hint={agentState(r)}>
              <P quiet>{`Last 7 days: ${r.done_7d} done, ${r.handed_back_7d} given to a person, ${r.failed_7d} failed.${r.waiting !== null ? ` Waiting now: ${r.waiting}.` : ''}${r.preview_only ? ' It prepares changes and never makes them.' : ''}`}</P>
              {d.admin && (r.enabled || (r.has_key && r.academy.trained)) ? <DoForm name="agents_do" set={{ action: 'switch', role: r.role, on: !r.enabled }} submit={r.enabled ? 'Switch off' : 'Switch on'} kind="quiet" onDone={reload} /> : null}
              {d.admin ? <DoForm name="agents_do" set={{ action: 'note', role: r.role }} submit="Save instructions" kind="quiet" reset={false} onDone={reload} fields={[{ name: 'note', label: 'Extra instructions', kind: 'long', max: 2000, initial: r.note ?? '' }]} /> : null}
            </Section>))}
          <Head title={d.admin ? 'What the agents did' : 'Your requests'} />
          {d.items.length === 0 ? <P quiet>Nothing yet.</P> : d.items.map((i) => (
            <Section key={i.id} title={i.title} hint={`${i.number}, ${d.roles.find((r) => r.role === i.role)?.label ?? i.role}${i.asked_by ? `, asked by ${i.asked_by}` : ''}, ${when(i.finished_at ?? i.created_at)}`}>
              <Status s={WORDS[i.status]} />
              {i.outcome ? <P>{i.outcome}</P> : null}
              {i.status === 'queued' || i.status === 'running' ? <DoForm name="agents_do" set={{ action: 'cancel', id: i.id }} submit="Cancel" kind="quiet" onDone={reload} /> : null}
              {d.admin && (i.status === 'failed' || i.status === 'handed_back') ? <DoForm name="agents_do" set={{ action: 'retry', id: i.id }} submit="Run again" kind="quiet" onDone={reload} /> : null}
            </Section>))}
          {d.admin && d.changes ? <Head title="What the agents changed" /> : null}
          {d.admin && d.changes?.length === 0 ? <P quiet>No changes yet.</P> : null}
          {d.changes?.map((c) => (
            <Section key={c.id} title={c.label ? `${c.what}: ${c.label}` : c.what} hint={c.meta}>
              {c.lines.map((x) => <P key={x}>{x}</P>)}
              {c.end ? <P quiet>{c.end}</P> : null}
              {c.undo ? <DoForm name="agents_do" set={{ action: 'undo', id: c.id }} submit="Undo" done="Put back." kind="quiet" onDone={reload} /> : null}
            </Section>))}
        </>);
      }}
    </Page>
  );
}
