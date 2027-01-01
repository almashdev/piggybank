import { Fragment } from 'react';
import { P } from '../../ui/ui';
import { STATUS_WORDS, SOURCE_WORDS, type AgentItem } from '@almash/kit/agents/model';
import { door } from '../../session';
import { agentState, when } from '../../staff';
import { DoForm, Fold, Head, Page, Section, Status } from './kit';

interface Role { role: string; label: string; enabled: boolean; has_key: boolean; preview_only: boolean; note: string | null; waiting: number | null; academy: { sections: number; passed: number; trained: boolean }; done_7d: number; handed_back_7d: number; failed_7d: number; lessons?: Array<{ id: string; lesson: string; at: string }> | null }
interface Change { id: string; meta: string; what: string; label: string | null; lines: string[]; undo: boolean; end: string | null }
interface D { admin: boolean; roles: Role[]; items: AgentItem[]; changes?: Change[]; answers?: boolean }
const FIRST = 8;

// The site's Agents page (/staff/agents and /admin/agents): a person asks the agent of their role, an Admin sees every agent, switches it
// and gives it extra instructions. The database decides what each person sees and may do.
export function StaffAgents() {
  return (
    <Page load={() => door.read<D>('staff', 'agents')} topics={['todos']}>
      {(d, reload) => {
        const on = d.roles.filter((r) => r.enabled);
        return (<>
          <Head title="Agents" purpose={d.admin ? 'One agent for each staff role: what waits, what each run did, and the switch.' : 'The agent of your role: ask it for something, and see what came of it.'} />
          <P quiet>Each agent works in one staff role. It answers from our records, previews every change first, and gives a person anything about money, access or an upset customer.</P>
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
              {r.lessons?.length ? <Fold title={`Learned from your team: ${r.lessons.length}`}>{() => r.lessons!.map((l) => <Fragment key={l.id}><P>{l.lesson}</P>
                <DoForm name="agents_do" set={{ action: 'forget', id: l.id }} submit="Remove this rule" done="Removed." kind="quiet" reset={false} onDone={reload} fields={[]} /></Fragment>)}</Fold> : null}
            </Section>))}
          {d.admin && d.changes ? <><Head title="What the agents changed" />{d.changes.length === 0 ? <P quiet>No changes yet.</P> : null}<Changes rows={d.changes.slice(0, FIRST)} reload={reload} />
            {d.changes.length > FIRST ? <Fold title={`Show ${d.changes.length - FIRST} older changes`}>{() => <Changes rows={d.changes!.slice(FIRST)} reload={reload} />}</Fold> : null}</> : null}
          <Head title={d.admin ? 'What the agents did' : 'Your requests, and what your agent gave to a person'} />
          {d.items.length === 0 ? <P quiet>Nothing yet.</P> : d.items.map((i) => (
            <Section key={i.id} title={i.title} hint={`${i.number}, ${d.roles.find((r) => r.role === i.role)?.label ?? i.role}${SOURCE_WORDS[i.source] ? `, ${SOURCE_WORDS[i.source]}` : ''}${i.asked_by ? ` (${i.asked_by})` : ''}, ${when(i.finished_at ?? i.created_at)}`}>
              <Status s={STATUS_WORDS[i.status].toLowerCase()} />
              {i.outcome ? <P>{i.outcome}</P> : null}
              {i.calls?.length ? <Fold title={`${i.calls.length} ${i.calls.length === 1 ? 'step' : 'steps'}`}>{() => i.calls!.map((c, n) => <P key={n}>{`${n + 1}. ${c.tool.replace(/_/g, ' ')}: ${c.state}`}</P>)}</Fold> : null}
              {i.status === 'queued' || i.status === 'running' ? <DoForm name="agents_do" set={{ action: 'cancel', id: i.id }} submit="Cancel" done="Cancelled." kind="quiet" onDone={reload} /> : null}
              {d.answers && i.source === 'inbox' && (i.status === 'failed' || i.status === 'handed_back') ? <Fold title="Decide, and let the agent answer">{(close) => <><P quiet>The agent tells the customer in its own words. A refund, a credit or a lower price you write to them yourself.</P>
                <DoForm name="agents_do" set={{ action: 'answer', id: i.id }} submit="Send to the agent" done="The agent tells them within a few minutes." onDone={() => { close(); reload(); }} fields={[{ name: 'note', label: 'What you decided', kind: 'long', required: true, min: 3, max: 1000 }]} /></>}</Fold> : null}
              {d.answers && i.source === 'inbox' ? <>{i.person_only ? <P quiet>Only a person writes to them.</P> : null}<DoForm name="agents_do" set={{ action: i.person_only ? 'agents_again' : 'person_only', id: i.id }} submit={i.person_only ? 'Let agents answer again' : 'Only a person writes to them'} done={i.person_only ? 'The agents may answer them again.' : 'Only a person writes to them now.'} kind="quiet" onDone={reload} /></> : null}
              {d.admin && (i.status === 'failed' || i.status === 'handed_back') ? <DoForm name="agents_do" set={{ action: 'retry', id: i.id }} submit="Run again" done="It runs again." kind="quiet" onDone={reload} /> : null}
            </Section>))}
        </>);
      }}
    </Page>
  );
}

function Changes({ rows, reload }: { rows: Change[]; reload: () => void }) {
  return <>{rows.map((c) => (
    <Section key={c.id} title={c.label && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/.test(c.label) ? `${c.what}: ${c.label}` : c.what} hint={c.meta}>
      {c.lines.map((x) => <P key={x}>{x}</P>)}
      {c.end ? <P quiet>{c.end}</P> : null}
      {c.undo ? <DoForm name="agents_do" set={{ action: 'undo', id: c.id }} submit="Undo" done="Put back." confirm="This puts back what it was before." kind="quiet" onDone={reload} /> : null}
    </Section>))}</>;
}
