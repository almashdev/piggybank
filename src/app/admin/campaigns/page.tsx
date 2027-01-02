import { Head, Tabs } from '@/features/portal/ui';
import { Campaigns, type CampaignData } from '@/features/growth/campaigns';
import { Greetings, type GreetingData } from '@/features/growth/greetings';
import { read } from '@/lib/server/session';

const P = '/admin/campaigns';
export default async function Page({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = (await searchParams).view === 'greetings' ? 'greetings' : 'campaigns';
  return (<>
    <Head title="Campaigns" purpose={view === 'greetings' ? 'One short email on each holiday, with a small gift of points in the countries you allow.' : 'News by email to people who ticked the news box on a form.'} more={view === 'greetings' ? 'It goes to cardholders who ticked the news box, from 10:00 to 18:00 Toronto time, never late, and not on a day a campaign goes.' : 'Anyone who unsubscribed, bounced or complained is left out, each address gets a campaign once, and every email carries an unsubscribe link. The daily ceiling is in Settings, Usage.'} />
    <Tabs base={P} name="view" value={view} options={[['campaigns', 'Campaigns'], ['greetings', 'Holiday greetings']]} />
    {view === 'greetings' ? <Greetings d={await read<GreetingData>('staff', 'growth_greetings')} admin /> : <Campaigns d={await read<CampaignData>('admin', 'campaigns')} path={P} admin />}
  </>);
}
