import { Button } from '@almash/kit/native-app/ui';
import { investorApi } from '../../admin-api';
import { useNav } from '../../nav';
import { Page, Section } from '../admin/kit';
import { FeedRows, OpenDoc, type Feed, type Library, type Me } from './docs';
import { Gate, inv, investorSignedIn } from './state';

// The investor dashboard: the latest documents and what each release added, then sign out.
function Home() {
  const { push } = useNav();
  return <Page load={() => inv<{ me: Me; library: Library; feed: Feed[] }>('/investor/home')} empty={{ title: 'Nothing yet' }} blocks={({ me, library, feed }) => {
    const latest = library.kinds.flatMap((k) => k.items.filter((i) => !i.archived)).sort((a, b) => b.updated_on.localeCompare(a.updated_on)).slice(0, 4);
    return [
      { id: 'hi', node: <Section title={`Hello ${me.name.split(/\s+/)[0]}`} hint="Your PiggyBank documents and what each release added." /> },
      { id: 'docs', node: <Section title="Latest documents">{latest.length ? latest.map((i) => <OpenDoc key={i.id} item={i} />) : null}<Button title="Every document" kind="quiet" onPress={() => push('InvestorDocuments')} /></Section> },
      { id: 'feed', node: <Section title="What's new"><FeedRows feed={feed.slice(0, 3)} /><Button title="All updates" kind="quiet" onPress={() => push('InvestorUpdates')} /></Section> },
      { id: 'out', node: <Button title="Sign out" kind="quiet" onPress={async () => { await investorApi.post('/investor/sign-out'); await investorSignedIn(null); }} /> }];
  }} />;
}
export function Investor() { return <Gate><Home /></Gate>; }
