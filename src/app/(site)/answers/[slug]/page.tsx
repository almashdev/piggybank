import { notFound } from 'next/navigation';
import { answerBySlug, answerFaq } from '@almash/kit/answers';
import { AnswerBody } from '@almash/kit/answers/view';
import '@almash/kit/answers/answers.css';
import { Shell, TelegramButton } from '@/components/site';
import { answerPages } from '@/features/site/answers';
import { meta } from '@/features/site/content';
import { siteData } from '@/server/site-data';

type P = { params: Promise<{ slug: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) {
  const a = answerBySlug(answerPages(null), (await params).slug);
  return a ? meta({ title: a.title, description: a.description, path: `/answers/${a.slug}` }) : { title: 'Page not found', robots: { index: false, follow: false } };
}
export default async function Page({ params }: P) {
  const all = answerPages(await siteData()), a = answerBySlug(all, (await params).slug);
  if (!a) notFound();
  const path = `/answers/${a.slug}`;
  return (
    <Shell path={path} trail={[['Home', '/'], ['Answers', '/answers'], [a.question]]} faq={answerFaq([a])}>
      <article className="wrap narrow page">
        <h1>{a.question}</h1>
        <AnswerBody page={a} all={all} button="btn" />
        <p className="after">Still unsure? A person answers in the bot.</p>
        <TelegramButton from={path} label="Ask a person in the bot" />
      </article>
    </Shell>
  );
}
