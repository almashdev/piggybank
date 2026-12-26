import Link from 'next/link';
import { Head, Table, Tiles } from '@/features/portal/ui';
import { longDate } from '@/lib/dates';
import { read } from '@/lib/server/session';

interface U { today: Record<string, { units: number; refused: number }>; caps: Record<string, number>; days: Array<{ day: string; meter: string; units: number; refused: number }> }
const NAMES: Record<string, string> = { ai: 'AI replies', chat: 'Chat messages from visitors', campaign: 'Campaign emails', push: 'Push notices', email: 'All emails sent' };
export default async function Page() {
  const u = await read<U>('admin', 'usage');
  const meters = Object.keys(NAMES);
  return (<>
    <Head title="Usage" purpose="What the site used today against each daily ceiling. Days are UTC." more="At 80 percent the team gets an alert. At the ceiling more is refused until tomorrow, except emails, which only raise an alert. Change a ceiling in Settings, Usage." topics={['alerts']} />
    <Tiles items={meters.map((m) => { const t = u.today[m]?.units ?? 0, cap = u.caps[m]; return { k: `${NAMES[m]} today${cap !== undefined ? ` (ceiling ${cap})` : ''}`, v: t, warn: cap !== undefined && cap > 0 && t >= cap * 0.8 }; })} />
    <p><Link href="/admin/settings?group=usage">Open Settings</Link></p>
    <h2>Last 30 days</h2>
    <Table rows={u.days} rowKey={(d) => d.day + d.meter} empty="Nothing metered yet." cols={[{ label: 'Day', cell: (d) => longDate(d.day) }, { label: 'What', cell: (d) => NAMES[d.meter] ?? d.meter }, { label: 'Used', cell: (d) => d.units }, { label: 'Refused at the ceiling', cell: (d) => d.refused || '' }]} />
  </>);
}
