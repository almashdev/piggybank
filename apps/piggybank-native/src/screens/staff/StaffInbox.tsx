import { useState } from 'react';
import { door } from '../../session';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { when } from '../../staff';
import { asideWords, CHANNELS, clip, deskScreen, waited, type Thread } from '../../desk';
import { StaffList } from './kit';

const SHOW: Array<[string, string]> = [['waiting', 'Waiting'], ['mine', 'Mine'], ['all', 'All'], ['aside', 'Set aside']];

// The one inbox: every channel, the longest wait first, as on the website. A row opens the screen that answers it.
export function StaffInbox({ show: s, channel: c, title = 'Inbox', purpose = 'Telegram, email, website chat, support, cases and social. The longest wait is first.' }: { show?: string; channel?: string; title?: string; purpose?: string }) {
  const [show, setShow] = useState(SHOW.some(([k]) => k === s) ? s! : 'waiting');
  const [channel, setChannel] = useState(c && Object.hasOwn(CHANNELS, c) ? c : '');
  const [social, setSocial] = useState(false);
  const { staff } = useAuth();
  const { push } = useNav();
  const all = social || channel === 'social' || staff?.role === 'admin' || staff?.role === 'super_admin';
  return (
    <StaffList title={title} purpose={purpose} topics={['inbox', 'chat', 'support', 'cases', 'social']} deps={[show, channel]}
      load={async () => { const r = await door.read<Thread[]>('staff', 'inbox_all', { show, channel }); if (r.ok && r.data.some((t) => t.channel === 'social')) setSocial(true); return r; }}
      empty={show === 'waiting' ? 'Nobody is waiting. Every message is answered.' : show === 'mine' ? 'You have no conversations yet. A chat becomes yours when you answer it.' : show === 'aside' ? 'Nothing was set aside. Emails that no person wrote wait here, each with the reason.' : 'No conversations yet.'}
      filter={{ value: show, options: SHOW, onChange: setShow }}
      more={show === 'aside' ? undefined : { title: 'Channel', value: channel, options: [['', 'Every channel'], ...Object.entries(CHANNELS).filter(([k]) => k !== 'social' || all)], onChange: setChannel }}
      rows={(rows) => rows.map((r) => ({
        id: r.channel + r.ref, title: r.who, detail: `${clip(r.line?.replace(/\s+/g, ' ') ?? 'No text')}\n${CHANNELS[r.channel]}${r.status === 'aside' ? ` · ${asideWords(r.why)}` : r.since ? '' : ' · answered'}${r.owner ? ` · ${r.owner}` : ''}`,
        ...(r.due && Date.parse(r.due) < Date.now() ? { state: 'Late', tone: 'bad' as const } : { trailing: r.since ? waited(r.since) : when(r.last_at) }),
        onPress: () => { const to = deskScreen(r.channel, r.ref); push(to.name, { ...to.params, from: { show, channel } }); } }))} />
  );
}
