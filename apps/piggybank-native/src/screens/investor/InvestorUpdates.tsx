import { Page, Section } from '../admin/kit';
import { FeedRows, longDate, OpenDoc, type Feed, type Library, type Me } from './docs';
import { Gate, inv } from './state';

// Updates: new document versions, then what each release added. Opening the page marks the notices as read.
function Updates() {
  return <Page load={async () => {
    const [u, h] = await Promise.all([inv<{ me: Me; feed: Feed[] }>('/investor/updates'), inv<{ library: Library }>('/investor/home')]);
    if (!u.ok) return u; if (!h.ok) return h;
    return { ok: true as const, data: { me: u.data.me, feed: u.data.feed, library: h.data.library } };
  }} empty={{ title: 'No updates yet' }} blocks={({ me, feed, library }) => {
    const items = new Map(library.kinds.flatMap((k) => k.items).map((i) => [i.id, i]));
    return [
      ...(me.notices.length ? [{ id: 'notices', node: <Section title="Document notices">{me.notices.map((n) => { const i = items.get(n.item); return i ? <OpenDoc key={`${n.item}-${n.version}`} item={{ ...i, title: `${n.read ? '' : 'New: '}${n.title}` }} /> : null; })}</Section> }] : []),
      { id: 'feed-h', node: <Section title="What's new" hint="Written from the release notes, newest first." /> },
      { id: 'feed', find: feed.map((f) => `${f.title} ${f.points.join(' ')}`).join(' '), node: <FeedRows feed={feed} /> },
      ...(me.notices.length ? [{ id: 'dates', node: <Section title="Notice dates" hint={me.notices.map((n) => `${n.title}, version ${n.version}: ${longDate(n.at)}`).join('\n')} /> }] : [])];
  }} />;
}
export function InvestorUpdates() { return <Gate><Updates /></Gate>; }
