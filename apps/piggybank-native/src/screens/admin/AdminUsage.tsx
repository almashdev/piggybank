import { Row } from '@almash/kit/native-app/ui';
import { useNav } from '../../nav';
import { Page, Section, Tiles, rd } from './kit';

interface U { today: Record<string, { units: number; refused: number }>; caps: Record<string, number>; days: Array<{ day: string; meter: string; units: number; refused: number }> }
const NAMES: Record<string, string> = { ai: 'AI replies', chat: 'Chat messages from visitors', campaign: 'Campaign emails', push: 'Push notices', email: 'All emails sent' };
export function AdminUsage() {
  const { push } = useNav();
  return <Page load={() => rd<U>('usage')} empty={{ title: 'Nothing metered yet.' }} blocks={(u) => [
    { id: 'tiles', node: <Tiles items={Object.keys(NAMES).map((m) => { const t = u.today[m]?.units ?? 0, cap = u.caps[m]; return { k: `${NAMES[m]} today${cap !== undefined ? ` (ceiling ${cap})` : ''}`, v: t, warn: cap !== undefined && cap > 0 && t >= cap * 0.8 }; })} /> },
    { id: 'note', node: <Section title="Daily ceilings" hint="Days are UTC. At 80 percent the team gets an alert; at the ceiling more is refused until tomorrow, except emails, which only raise an alert. Change a ceiling in Settings, Usage."><Row title="Open Settings" onPress={() => push('AdminSettings')} /></Section> },
    ...u.days.map((d) => ({ id: d.day + d.meter, find: `${d.day} ${NAMES[d.meter] ?? d.meter}`, node: <Row title={`${d.day}: ${NAMES[d.meter] ?? d.meter}`} detail={d.refused ? `${d.refused} refused at the ceiling` : undefined} trailing={String(d.units)} /> }))]} />;
}
