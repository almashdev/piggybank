import Link from 'next/link';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface G { prizes: Array<{ id: string; label: string; detail: string | null; weight: number; active: boolean }>; plays: Array<{ id: string; at: string; code: string; redeemed_at: string | null; lead_id: string; prize: string }> }
const P = '/admin/games';
export default async function Page() {
  const g = await read<G>('admin', 'games');
  const total = g.prizes.filter((p) => p.active).reduce((n, p) => n + p.weight, 0);
  return (<>
    <Head title="Prize game" purpose="The welcome prize game on /play. It opens once a prize is active." more="A visitor leaves an email, the server draws a prize by its chance, and the code is emailed. Switch the game on in Settings, Games." />
    <section className="panel"><h2>Add a prize</h2><p className="hint">Write only prizes you will honour. Chance is this prize&apos;s weight divided by the total of all active weights.</p>
      <Do tier="admin" name="game_prize_save" path={P} submit="Add prize"><label className="fl"><span>Prize</span><input className="input" name="label" required maxLength={80} /></label><label className="fl"><span>How to use it</span><input className="input" name="detail" maxLength={300} /></label><label className="fl"><span>Weight</span><input className="input" name="n:weight" type="number" min={1} max={1000} defaultValue={1} required /></label></Do></section>
    <Table rows={g.prizes} rowKey={(p) => p.id} empty="No prizes yet, so the game is closed." cols={[{ label: 'Prize', cell: (p) => p.label }, { label: 'Detail', cell: (p) => p.detail ?? '' },
      { label: 'Chance', cell: (p) => (p.active && total ? `${Math.round((p.weight / total) * 1000) / 10}%` : '') }, { label: 'Status', cell: (p) => <Badge status={p.active ? 'active' : 'off'} /> },
      { label: '', cell: (p) => <Do tier="admin" name="game_prize_save" path={P} set={{ id: p.id, detail: p.detail ?? '', active: !p.active }} submit={p.active ? 'Switch off' : 'Switch on'} /> }]} />
    <section className="panel"><h2>Redeem a code</h2><Do name="game_redeem" path={P} submit="Mark as used" done="Marked as used."><label className="fl"><span>Prize code</span><input className="input mono" name="code" placeholder="PB-XXXXXXXXXX" required /></label></Do></section>
    <h2>Plays</h2>
    <Table rows={g.plays} rowKey={(p) => p.id} empty="Nobody has played yet." cols={[{ label: 'When', cell: (p) => when(p.at) }, { label: 'Prize', cell: (p) => p.prize }, { label: 'Code', cell: (p) => <span className="mono">{p.code}</span> },
      { label: 'Used', cell: (p) => when(p.redeemed_at) }, { label: 'Lead', cell: (p) => <Link href={`/staff/leads/${p.lead_id}`}>Open</Link> }]} />
  </>);
}
