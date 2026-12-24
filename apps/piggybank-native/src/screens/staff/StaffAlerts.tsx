import { useState } from 'react';
import { Button, Note } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { StaffList, useGo } from './kit';
import { setBadges } from '../../badges';
import { useSound } from './sound';

interface A { id: string; code: string; tier: string; title: string; body: string | null; url: string; created_at: string; seen: boolean }

// What the site noticed: hot leads, waiting chats, failed jobs. Newest first. The phone taps and shows a banner for a new
// alert while the app is open; the switch below turns that off.
export function StaffAlerts() {
  const go = useGo();
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('');
  const [on, setOn] = useSound();
  const seen = async () => { const r = await door.do('staff', 'alerts_seen', {}); setMsg(r.ok ? 'All alerts are marked as seen.' : r.error); if (r.ok) setBadges({ 'team.today': 0 }); setTick((n) => n + 1); };
  return (
    <StaffList title="Alerts" purpose="What the site noticed: hot leads, waiting chats, failed jobs. Newest first." topics={['alerts']} deps={[tick]} load={() => door.read<A[]>('staff', 'alerts')} empty="No alerts."
      actions={[{ id: 'seen', label: 'Mark all as seen' }]} onAction={(id) => { if (id === 'seen') void seen(); }}
      extra={<><Button title={on ? 'Banner on this phone: on' : 'Banner on this phone: off'} icon="bell" kind="quiet" onPress={() => setOn(!on)} />{msg ? <Note kind="ok">{msg}</Note> : null}</>}
      rows={(rows) => rows.map((a) => ({ id: a.id, title: `${a.seen ? '' : 'New: '}${a.title}`, detail: a.body ?? undefined, trailing: `${a.tier} · ${when(a.created_at)}`, onPress: () => { go(a.url); } }))} />
  );
}
