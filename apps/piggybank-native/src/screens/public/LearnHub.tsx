import { ListScreen } from '../../load';
import { Dot } from '../../ui/ui';
import type { IconName } from '../../icons';
import { useOpen, useTelegram } from './store';

// The Learn tab: the pages that teach (guide, questions, how it works, fees), with the site's one-line note for each.
const ROWS: Array<[string, IconName, string, string]> = [['/guide', 'key', 'Cardholder guide', 'Get the card, top it up and get help, step by step'], ['/faq', 'chat', 'Questions', 'Common questions with plain answers'], ['/how-it-works', 'sparkle', 'How it works', 'From the Telegram bot to your first payment'], ['/fees', 'coin', 'Fees and limits', 'The published fee schedule'], ['/transparency', 'chart', 'Transparency', 'Fees, custody, account actions and support times, in numbers'], ['/spend', 'globe', 'Coins and networks', 'Which coins and networks top up the card']];
export const LEARN_PATHS = ROWS.map((r) => r[0]);
export function LearnHub() {
  const open = useOpen();
  const bot = useTelegram('/');
  return <ListScreen refresh={false} load={async () => ({ ok: true as const, data: ROWS })} rows={(d) => d.map(([p, icon, title, detail]) => ({ id: p, title, detail, lead: <Dot icon={icon} />, onPress: () => open(p) }))} empty={{ title: 'Nothing here yet' }}
    actions={[{ id: 'bot', label: 'Open the bot' }, { id: 'search', label: 'Search the site' }]} onAction={(id) => (id === 'bot' ? bot() : open('/search'))} />;
}
