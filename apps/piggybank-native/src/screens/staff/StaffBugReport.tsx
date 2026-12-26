import { useEffect, useState } from 'react';
import { useAuth } from '../../auth';
import { SEVERITY, STATUS } from '../../bugs';
import { when } from '../../staff';
import { Button, Field, H1, Note, P, Picture, Skeleton, success } from '../../ui/ui';
import { staffApi, type Bug } from './api';
import { Choice, Page, Section } from './kit';

// One bug report: what was said, its pictures, and where it stands. An Admin sets the status here; the database checks who asks.
export function StaffBugReport({ id }: { id: string }) {
  const { staff } = useAuth();
  const admin = staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <Page<Bug> load={() => staffApi.bugReport(id)} deps={[id]}>
      {(b, reload) => (<>
        <H1>{b.number}</H1>
        <P quiet>{`${STATUS[b.status]}. ${SEVERITY[b.severity]}, from ${b.reporter?.name ?? 'the team'}, ${when(b.created_at)}, on ${b.page_path}.`}</P>
        <Section title="What happened"><P>{b.happened}</P>{b.expected ? <P>{`Expected: ${b.expected}`}</P> : null}{b.steps ? <P>{`Steps: ${b.steps}`}</P> : null}</Section>
        {b.screenshot_count ? <Section title="Pictures">{Array.from({ length: b.screenshot_count }, (_, n) => <Shot key={n} id={b.id} n={n} alt={`Picture ${n + 1} of ${b.number}`} />)}</Section> : null}
        {b.client_logs?.length ? <Section title="Last errors">{b.client_logs.map((l, i) => <P key={i} quiet>{`${when(l.at)} ${l.kind}${l.status ? ` ${l.status}` : ''}: ${l.msg}`}</P>)}</Section> : null}
        {b.context && Object.keys(b.context).length ? <Section title="App or browser"><P quiet>{Object.entries(b.context).map(([k, v]) => `${k}: ${String(v)}`).join('\n')}</P></Section> : null}
        {admin ? <Triage b={b} onDone={reload} /> : b.fixed_in ? <P quiet>{`Fixed in ${b.fixed_in}.`}</P> : null}
      </>)}
    </Page>
  );
}

/** A private picture, fetched with the team token. */
function Shot({ id, n, alt }: { id: string; n: number; alt: string }) {
  const [uri, setUri] = useState<string | null>(null), [err, setErr] = useState('');
  useEffect(() => { let on = true; void staffApi.bugPicture(id, n).then((r) => { if (!on) return; if (r.ok) setUri(`data:${r.data.type};base64,${r.data.base64}`); else setErr(r.error); }); return () => { on = false; }; }, [id, n]);
  return err ? <Note kind="bad">{err}</Note> : uri ? <Picture uri={uri} alt={alt} height={320} /> : <Skeleton rows={1} height={200} />;
}

function Triage({ b, onDone }: { b: Bug; onDone: () => void }) {
  const [v, setV] = useState({ status: b.status as string, note: b.admin_notes ?? '', fixed_in: b.fixed_in ?? '' });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const save = async () => {
    setBusy(true); setMsg(null);
    const r = await staffApi.bugSave({ id: b.id, ...v });
    setBusy(false);
    if (r.ok) { success(); setMsg({ kind: 'ok', text: 'Saved.' }); onDone(); } else setMsg({ kind: 'bad', text: r.error });
  };
  return (
    <Section title="Status" hint="The person who sent it sees the status. The notes are for Admins.">
      <Choice label="Status" value={v.status} options={Object.entries(STATUS)} onChange={(status) => setV((o) => ({ ...o, status }))} />
      <Field label="Notes" value={v.note} onChangeText={(note) => setV((o) => ({ ...o, note }))} multiline maxLength={8000} style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <Field label="Fixed in" value={v.fixed_in} onChangeText={(fixed_in) => setV((o) => ({ ...o, fixed_in }))} maxLength={40} />
      <Button title="Save" busy={busy} onPress={save} />
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </Section>
  );
}
