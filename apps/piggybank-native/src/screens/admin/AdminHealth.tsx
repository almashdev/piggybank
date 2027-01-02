import { Linking } from 'react-native';
import { longDay } from '../../dates';
import { siteBase } from '../../session';
import { label, when } from '../../admin-form';
import { useNav } from '../../nav';
import { Button, P, Row } from '../../ui/ui';
import { Act, Fold, Page, Section, rd } from './kit';

interface H { jobs: Array<{ job: string; at: string; ok: boolean; ms: number; error: string | null; worked_at: string | null; did: number | null }>; owner_steps: Array<{ n: number; title: string; needed_for: string; how: string; done_at: string | null }>; schema: number; audit_chain_ok: boolean; slow_pages?: { day: string; pages: Array<{ route: string; ms: number; openings: number }> } | null; page_walk?: { night: string; pages: number; ms: number; finished_at: string | null; faults: Array<{ path: string; kind: string; target: string; detail: string; first_at: string }> } | null }
type Job = H['jobs'][number];
const JobRow = ({ j }: { j: Job }) => <Row title={label(j.job)} detail={`Last run ${when(j.at)}, took ${j.ms} ms${j.worked_at ? `. Last had work ${when(j.worked_at)} (${j.did})` : ''}${j.error ? `. ${j.error}` : ''}`} state={j.ok ? 'OK' : 'Failed'} tone={j.ok ? 'ok' : 'bad'} />;
export function AdminHealth() {
  const { push } = useNav();
  return <Page load={() => rd<H>('health')} blocks={(h, reload) => {
    const failed = h.jobs.filter((j) => !j.ok), open = h.owner_steps.filter((s) => !s.done_at), done = h.owner_steps.filter((s) => s.done_at);
    return [
      { id: 'intro', node: <Section title="Health and owner steps" hint="Background jobs and the steps only the owner can do. Bug reports from the team have their own page."><P>{`Database at schema ${h.schema}. Audit log chain: ${h.audit_chain_ok ? 'intact' : 'broken, look at the audit log now'}.`}</P>
        <Button title="Open bug reports" kind="quiet" onPress={() => push('StaffBugReports')} /></Section> },
      { id: 'jobs', node: <Section title="Background jobs" hint={!h.jobs.length ? 'No job has run yet. Jobs start within a minute of the server.' : failed.length ? `${failed.length === 1 ? '1 job failed' : `${failed.length} jobs failed`} on the last run. Each one tries again by itself.` : `All ${h.jobs.length} jobs ran well.`}>
        {failed.map((j) => <JobRow key={j.job} j={j} />)}
        {h.jobs.length ? <Fold title={`Every job (${h.jobs.length})`}>{() => h.jobs.map((j) => <JobRow key={j.job} j={j} />)}</Fold> : null}</Section> },
      ...(h.slow_pages?.pages.length ? [{ id: 'slow', node: <Section title="Slow team pages">{h.slow_pages.pages.map((x) => <Row key={x.route} title={x.route} detail={`A quarter of ${x.openings} openings took longer than ${(x.ms / 1000).toFixed(1)} seconds`} />)}</Section> }] : []),
      { id: 'walk', node: <Section title="Public pages at night" hint={!h.page_walk ? 'The site has not walked its public pages yet. It does so each night after 02:00, Toronto time.' : `${longDay(h.page_walk.night)}: ${h.page_walk.pages} pages looked at${h.page_walk.pages ? `, ${h.page_walk.ms} ms each on average` : ''}${h.page_walk.finished_at ? '.' : '. The walk was not finished.'}${h.page_walk.faults.length ? '' : ' No page has a problem.'}`}>
        {(h.page_walk?.faults ?? []).map((f) => <Row key={f.path + f.kind + f.target} title={f.path} detail={`${f.target ? `${f.detail}: ${f.target}` : f.detail}. Since ${when(f.first_at)}`} onPress={() => void Linking.openURL(`${siteBase}${f.path}`)} />)}</Section> },
      { id: 'steps', node: <Section title="Owner steps" hint={open.length ? undefined : 'Every owner step is done.'} /> },
      ...open.map((s) => ({ id: `s-${s.n}`, find: s.title, node: <Section title={s.title} hint={`For ${s.needed_for}`}><P>{s.how}</P><Act kind="primary" title="Mark done" name="owner_step_done" p={{ n: s.n, done: true }} done="Marked done." onDone={reload} /></Section> })),
      ...(done.length ? [{ id: 'done-h', node: <Section title={`Done (${done.length})`} /> }] : []),
      ...done.map((s) => ({ id: `s-${s.n}`, find: s.title, node: <Section title={s.title} hint={`Done ${when(s.done_at)}`}><Act title="Undo" name="owner_step_done" p={{ n: s.n, done: false }} done="Open again." onDone={reload} /></Section> }))];
  }} />;
}
