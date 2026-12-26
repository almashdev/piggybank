import { Head } from '@/features/portal/ui';
import { Campaigns, type CampaignData } from '@/features/growth/campaigns';
import { read } from '@/lib/server/session';

export default async function Page() {
  return (<>
    <Head title="Campaigns" purpose="News by email to people who ticked the news box on a form." more="Anyone who unsubscribed, bounced or complained is left out, each address gets a campaign once, and every email carries an unsubscribe link. The daily ceiling is in Settings, Usage." />
    <Campaigns d={await read<CampaignData>('admin', 'campaigns')} path="/admin/campaigns" admin />
  </>);
}
