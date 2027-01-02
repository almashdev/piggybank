import { useState } from 'react';
import { Button, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { useLoad } from '../../load';
import { when } from '../../staff';
import { asideWords, CHANNELS, type Channel } from '../../desk';
import { Bubble } from './kit';

interface Line { at: string; channel: Channel | 'call' | 'notice'; ref: string | null; out: boolean; by: string | null; body: string; /** an email from their address that nobody linked */ unsure: boolean; /** set aside, and why */ why: string | null }
const NAMES: Record<Line['channel'], string> = { ...CHANNELS, case: 'Case', lead: 'Contact form', call: 'Call', notice: 'Update in the account' };
/** Everything one person wrote and got, over every channel, newest first (the website's Messages and history). */
export function History({ of }: { of: { holder: string } | { lead: string } }) {
  const [more, setMore] = useState<Line[]>([]), [busy, setBusy] = useState(false), [end, setEnd] = useState(false), [bad, setBad] = useState<string | null>(null);
  const { data, error } = useLoad(() => door.read<Line[]>('staff', 'person_history', of), [JSON.stringify(of)]);
  const rows = [...(data ?? []), ...more], last = rows.at(-1);
  const earlier = async () => {
    setBusy(true); setBad(null);
    const r = await door.read<Line[]>('staff', 'person_history', { ...of, before: last!.at });
    setBusy(false);
    if (!r.ok) return setBad(r.error);
    setMore((o) => [...o, ...r.data]); setEnd(r.data.length < 60);
  };
  return (<>
    {error || bad ? <Note kind="bad">{error ?? bad}</Note> : null}
    {data && !rows.length ? <P quiet>Nothing yet.</P> : null}
    {rows.map((r, i) => <Bubble key={i} out={r.out} body={r.body} meta={[r.by, NAMES[r.channel], r.why ? `set aside: ${asideWords(r.why)}` : r.unsure ? 'address not verified' : null, when(r.at)].filter(Boolean).join(' · ')} />)}
    {data && data.length === 60 && !end ? <Button title="Show earlier" kind="quiet" busy={busy} onPress={earlier} /> : null}
  </>);
}
