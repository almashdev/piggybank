import { label, when } from '../../admin-form';
import { useNav } from '../../nav';
import { Button, P } from '../../ui/ui';
import { Act, Form, Page, Section, Status, rd } from './kit';

interface H { jobs: Array<{ job: string; at: string; ok: boolean; ms: number; error: string | null; worked_at: string | null; did: number | null }>; owner_steps: Array<{ n: number; title: string; needed_for: string; how: string; done_at: string | null }>; schema: number; audit_chain_ok: boolean }
interface B { id: string; at: string; path: string | null; what: string; status: string; by: string | null }
export function AdminHealth() {
  const { push } = useNav();
  return <Page load={async () => { const [h, b] = await Promise.all([rd<H>('health'), rd<B[]>('bugs')]); if (!h.ok) return h; if (!b.ok) return b; return { ok: true as const, data: { h: h.data, b: b.data } }; }}
    blocks={({ h, b }, reload) => [
      { id: 'intro', node: <Section title="Health and owner steps" hint="Background jobs, the steps only the owner can do, and bug reports from the team."><P>{`Database at schema ${h.schema}. Audit log chain: ${h.audit_chain_ok ? 'intact' : 'BROKEN'}.`}</P></Section> },
      ...(h.jobs.length ? h.jobs.map((j) => ({ id: `j-${j.job}`, find: j.job, node: <Section title={label(j.job)} hint={`Last run ${when(j.at)}, took ${j.ms} ms${j.worked_at ? `. Last had work ${when(j.worked_at)} (${j.did})` : ''}`}><Status s={j.ok ? 'ok' : 'failed'} />{j.error ? <P quiet>{j.error}</P> : null}</Section> }))
        : [{ id: 'nojobs', node: <Section title="No job has run yet" hint="The minute tick starts with the server." /> }]),
      ...h.owner_steps.map((s) => ({ id: `s-${s.n}`, find: s.title, node: (
        <Section title={s.title} hint={`For ${s.needed_for}`}><P>{s.how}</P>{s.done_at ? <><P quiet>{`Done ${when(s.done_at)}`}</P><Act title="Undo" name="owner_step_done" p={{ n: s.n, done: false }} onDone={reload} /></> : <Act kind="primary" title="Mark done" name="owner_step_done" p={{ n: s.n, done: true }} onDone={reload} />}</Section>) })),
      { id: 'bugs', find: 'bug reports', node: <Section title="Bug reports" hint="Every report the team sent, with its pictures and its status."><Button title="Open the bug reports" kind="quiet" onPress={() => push('StaffBugReports')} /></Section> },
      ...b.map((x) => ({ id: `b-${x.id}`, find: `${x.what} ${x.path ?? ''} ${x.by ?? ''}`, node: (
        <Section title={x.what} hint={`${when(x.at)}, ${x.by ?? ''} ${x.path ?? ''}`.trim()}><Status s={x.status} />
          <Form fields={[{ key: 'status', label: 'Status', kind: 'select', options: [['open', 'open'], ['fixed', 'fixed'], ['closed', 'closed']], init: x.status }]} name="bug_set_status" set={{ id: x.id }} submit="Set" reset={false} onDone={reload} /></Section>) }))]} />;
}
