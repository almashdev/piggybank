import { ListScreen } from '../../load';
import { api } from '../../session';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { setBadges } from '../../badges';
import { placeOf } from '../../links';
import { at, day } from '../../account';
import { Button, Dot, H2, P } from '../../ui/ui';
import { Hint, Page } from './parts';
import type { Update } from '../../api';

// Everything we sent you about your card, concierge orders and support, newest first. Opening the list marks them read. A tap
// opens the whole update, with a button to the page it is about.
export function Updates() {
  const nav = useNav();
  return (
    <ListScreen keep="updates"
      load={async () => { const r = await api.updates(true); if (r.ok) setBadges({ 'card.updates': 0 }); return r; }}
      rows={(d) => (d.rows ?? []).map((r) => ({ id: r.id, group: day(r.at), title: r.title, detail: r.body, state: r.read ? undefined : 'New', tone: 'ok' as const, lead: <Dot icon={r.urgent ? 'shield' : 'bell'} />, onPress: () => nav.push('UpdatesItem', { id: r.id }) }))}
      empty={{ title: 'All caught up', body: 'Card news, concierge orders and support replies show here as they happen.' }}
      actions={[{ id: 'settings', label: 'Alert settings' }, { id: 'support', label: 'Support' }]}
      onAction={(id) => nav.push(id === 'settings' ? 'Settings' : 'Support')} />
  );
}
export function UpdatesItem({ id }: { id: number }) {
  return <Page title="Update" keep="updates" load={() => api.updates()}>{(d) => { const u = (d.rows ?? []).find((x) => x.id === id); return u ? <One u={u} /> : <Hint>That update is no longer kept.</Hint>; }}</Page>;
}
function One({ u }: { u: Update }) {
  const { go } = useAuth();
  const p = placeOf(u.link);
  return <><H2>{u.title}</H2><Hint>{at(u.at)}</Hint><P>{u.body}</P>{p && !(p.k === 'go' && p.name === 'Updates') ? <Button title="Open what it is about" onPress={() => go(p)} /> : null}</>;
}
