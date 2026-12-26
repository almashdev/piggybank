import { H2, P, Row } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { pageName } from '../../desk';
import { Head, Page, Tiles } from './kit';

interface L { visitors: Array<{ id: string; path: string | null; device: string | null; views: number; last_seen_at: string }>; chats: Array<{ id: string; path: string | null; ai: boolean; last_in_at: string | null }> }

export function StaffLiveNow() {
  const { push } = useNav();
  return (
    <Page<L> load={() => door.read<L>('staff', 'live_now')} topics={['alerts', 'visitors']}>
      {(l) => (<>
        <Head title="Live now" purpose="Who is on the site right now and which chats are open. Visitors show a short code, never a name." />
        <Tiles items={[{ k: 'On the site now', v: l.visitors.length }, { k: 'Open chats', v: l.chats.length }]} />
        <H2>Visitors</H2>
        {l.visitors.length ? l.visitors.map((v) => <Row key={v.id} title={`${v.id.slice(0, 8)} on ${pageName(v.path, 'the site')}`} detail={`${v.device ?? ''} · ${v.views} views`} trailing={when(v.last_seen_at)} />) : <P quiet>Nobody is on the site right now.</P>}
        <H2>Open chats</H2>
        {l.chats.length ? l.chats.map((c) => <Row key={c.id} title={pageName(c.path, 'Chat')} detail={c.ai ? 'AI first' : 'A person'} trailing={c.last_in_at ? when(c.last_in_at) : ''} onPress={() => push('StaffChatItem', { id: c.id, from: { show: 'all', channel: '' } })} />) : <P quiet>No open chats.</P>}
      </>)}
    </Page>
  );
}
