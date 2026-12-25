import { Button } from '../../ui/ui';
import { investorApi } from '../../admin-api';
import { useNav } from '../../nav';
import { Page, Section } from '../admin/kit';
import { FeedRows, OpenDoc, ReadHere, type Feed, type Library, type Me, type Reading } from './docs';
import { Gate, inv, investorSignedIn } from './state';

// The investor dashboard: the latest documents and what each release added, then sign out.
function Home() {
  const { push } = useNav();
  return <Page load={() => inv<{ me: Me; library: Library; reading?: Reading[]; feed: Feed[] }>('/investor/home')} empty={{ title: 'Nothing yet' }} blocks={({ me, library, reading, feed }) => {
    const latest = library.kinds.flatMap((k) => k.items.filter((i) => !i.archived)).sort((a, b) => b.updated_on.localeCompare(a.updated_on)).slice(0, 4);
    return [
      { id: 'hi', node: <Section title={`Hello ${me.name.split(/\s+/)[0]}`} hint="Your PiggyBank documents and what each release added." /> },
      ...(latest.length ? [{ id: 'docs', node: <Section title="Latest documents">{latest.map((i) => <OpenDoc key={i.id} item={i} />)}<Button title="Every document" kind="quiet" onPress={() => push('InvestorDocuments')} /></Section> }] : []),
      { id: 'read', node: <ReadHere reading={reading} /> },
      { id: 'feed', node: <Section title="What's new"><FeedRows feed={feed.slice(0, 3)} /><Button title="All updates" kind="quiet" onPress={() => push('InvestorUpdates')} /></Section> },
      { id: 'out', node: <Button title="Sign out" kind="quiet" onPress={async () => { await investorApi.post('/investor/sign-out'); await investorSignedIn(null); }} /> }];
  }} />;
}
export function Investor() { return <Gate><Home /></Gate>; }
