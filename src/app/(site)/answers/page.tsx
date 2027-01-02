import Link from 'next/link';
import { AnswerList } from '@almash/kit/answers/view';
import '@almash/kit/answers/answers.css';
import { Shell, TelegramButton } from '@/components/site';
import { ANSWERS, answerPages } from '@/features/site/answers';
import { meta } from '@/features/site/content';
import { siteData } from '@/server/site-data';

const path = '/answers';
export const metadata = meta({ title: ANSWERS.title, path, description: ANSWERS.description });
export const dynamic = 'force-dynamic';
export default async function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Answers']]}>
      <div className="wrap narrow page ans-list">
        <h1>{ANSWERS.h1}</h1>
        <p className="lead">{ANSWERS.lead}</p>
        <AnswerList all={answerPages(await siteData())} />
        <p className="after">Something else? The <Link href="/faq">questions page</Link> has more short answers, and the <Link href="/guides">guides</Link> go deeper.</p>
        <TelegramButton from={path} label="Ask a person in the bot" />
      </div>
    </Shell>
  );
}
