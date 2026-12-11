import { useState } from 'react';
import { Button, Note } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { StaffList, useGo } from './kit';
import { useSound } from './sound';

interface A { id: string; code: string; tier: string; title: string; body: string | null; url: string; created_at: string; seen: boolean }

// What the site noticed: hot leads, waiting chats, failed jobs. Newest first. The phone taps and shows a banner for a new
// alert while the app is open; the switch below turns that off.
export function StaffAlerts() {
  const go = useGo();
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('');
  const [on, setOn] = useSound();
  const seen = async () => { const r = await door.do('staff', 'alerts_seen', {}); setMsg(r.ok ? 'Marked as seen.' : r.error); setTick((n) => n + 1); };
  return (
    <StaffList title="Alerts" purpose="What the site noticed: hot leads, waiting chats, failed jobs. Newest first." topics={['alerts']} deps={[tick]} load={() => door.read<A[]>('staff', 'alerts')} empty="No alerts."
      actions={[{ id: 'seen', label: 'Mark seen' }]} onAction={(id) => { if (id === 'seen') void seen(); }}
      extra={<><Button title="Mark all as seen" kind="quiet" onPress={seen} /><Button title={on ? 'Sound on: tap to mute' : 'Sound off: tap to turn on'} kind="quiet" onPress={() => setOn(!on)} />{msg ? <Note kind="ok">{msg}</Note> : null}</>}
      rows={(rows) => rows.map((a) => ({ id: a.id, title: `${a.seen ? '' : 'New: '}${a.title}`, detail: a.body ?? undefined, trailing: `${a.tier} · ${when(a.created_at)}`, onPress: () => { go(a.url); } }))} />
  );
}
