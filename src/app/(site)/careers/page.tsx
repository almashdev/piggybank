import Link from 'next/link';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { careers } from '@/server/seo';

const path = '/careers';
export const metadata = meta({ title: 'Careers at PiggyBank', path, description: 'Open roles at PiggyBank, the crypto card you manage in Telegram. Read what each role does and apply in a few minutes with one short form.' });

export default async function Page() {
  const jobs = await careers();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Careers']]}>
      <div className="wrap narrow page">
        <p className="kicker">Careers</p><h1>Work with PiggyBank</h1>
        <p className="lead">We are a small remote team. Our customers reach us in Telegram, and we answer like people.</p>
        {jobs.length === 0 ? <div className="card"><h2>No open roles today</h2><p>New roles are posted on this page first.</p></div>
          : <div className="stack">{jobs.map((j) => <article className="card" key={j.slug}><h2><Link href={`/careers/${j.slug}`}>{j.title}</Link></h2><p className="muted">{[j.team, j.location, j.kind].filter(Boolean).join(' · ')}</p><p>{j.summary}</p></article>)}</div>}
      </div>
    </Shell>
  );
}
