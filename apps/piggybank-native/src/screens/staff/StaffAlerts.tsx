import { useState } from 'react';
import { TIER_LABEL, TONE_WORDS, ago, groupPerson, hotOf, type AlertTier, type FeedAlert } from '@almash/kit/alerts';
import { Button, Note } from '../../ui/ui';
import { door } from '../../session';
import { StaffList, useGo } from './kit';
import { setBadges } from '../../badges';
import { useSound } from './sound';

const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Toronto' });

// What the site noticed: hot leads, waiting chats, failed jobs. Newest first, and the alerts about one person that come in a row are one
// card (the kit's groupPerson, as on the website). The phone buzzes for a new alert while the app is open; the switch turns that off.
export function StaffAlerts() {
  const go = useGo();
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [on, setOn] = useSound();
  const seen = async () => { const r = await door.do('staff', 'alerts_seen', {}); setMsg({ ok: r.ok, text: r.ok ? 'All alerts are marked as seen.' : r.error }); if (r.ok) setBadges({ 'team.today': 0 }); setTick((n) => n + 1); };
  return (
    <StaffList title="Alerts" purpose="What the site noticed: hot leads, waiting chats, failed jobs. Newest first." topics={['alerts']} deps={[tick]} load={() => door.read<FeedAlert[]>('staff', 'alerts')} empty="No alerts."
      extra={<><Button title="Mark all as seen" kind="quiet" onPress={seen} />{msg ? <Note kind={msg.ok ? 'ok' : 'bad'}>{msg.text}</Note> : null}<Button title={on ? 'Buzz for a new alert: on' : 'Buzz for a new alert: off'} icon="bell" kind="quiet" onPress={() => setOn(!on)} /></>}
      rows={(rows) => groupPerson(rows).map((g) => {
        const many = g.lines.length > 1, hot = g.lines.map(hotOf).filter((h) => h !== null).at(-1);
        const detail = [many ? `${g.lines.length} alerts in a row` : '', hot ? `${hot.score}/100 ${TONE_WORDS[hot.tone]}${hot.reasons.length ? `: ${hot.reasons.join(', ')}` : ''}` : '',
          ...(many ? g.lines.map((l) => `${clock(l.created_at)} ${[l.title !== g.title || !l.body ? l.title : '', hotOf(l) ? '' : l.body].filter(Boolean).join(' ')}`) : [hot ? '' : g.body ?? ''])].filter(Boolean).join('\n');
        return { id: g.id, title: `${g.unread ? 'New: ' : ''}${g.title}`, detail, lines: many ? g.lines.length * 2 + 2 : undefined, state: `${TIER_LABEL[g.tier as AlertTier] ?? 'Alert'} · ${ago(g.created_at)}`, tone: g.tier === 'urgent' ? 'bad' as const : undefined, onPress: () => go(g.url) };
      })} />
  );
}
