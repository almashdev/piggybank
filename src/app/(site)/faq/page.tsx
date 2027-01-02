import Link from 'next/link';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { meta } from '@/features/site/content';
import { faqAll, faqGroups } from '@/features/site/faq';
import { siteData } from '@/server/site-data';

const path = '/faq';
export const metadata = meta({ title: 'PiggyBank card questions and answers', path, description: 'Plain answers about the PiggyBank crypto card: how to get it, what it costs, coins and networks, declined payments, refunds, a lost card and points.' });

export default async function Page() {
  const d = await siteData(), groups = faqGroups(d);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Questions']]} faq={faqAll(d)}>
      <div className="wrap narrow page">
        <h1>Questions, with plain answers</h1>
        {groups.length > 1 && <nav aria-label="On this page"><ul className="chips">{groups.map((g) => <li key={g.id}><a href={`#${g.id}`}>{g.title}</a></li>)}</ul></nav>}
        {groups.map((g) => <section key={g.id} id={g.id} className="faq-g"><h2>{g.title}</h2><Faq items={g.items} /></section>)}
        <h2>Something else?</h2><p>Choosing a card? Read the <Link href="/answers">ten answers</Link> people look for. The <Link href="/guides">guides</Link> go deeper, and our team replies in the bot. You can ask for a person at any time.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
