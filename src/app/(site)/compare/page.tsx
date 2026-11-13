import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { seoHub } from '@/server/seo';

const path = '/compare';
const rows = async () => (await seoHub()).filter((h) => h.family === 'compare' || h.family === 'alternatives');
// an empty hub is a thin page: it stays out of the index until it lists at least one page
export async function generateMetadata() { return meta({ title: 'Compare the PiggyBank card', path, noindex: (await rows()).length === 0, description: 'The PiggyBank card beside other crypto cards: our own fees and limits with their sources, so you can set them next to any other card you are considering.' }); }

export default async function Page() {
  const list = await rows();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Compare cards']]}>
      <div className="wrap narrow page">
        <p className="kicker">Compare cards</p><h1>Compare cards</h1>
        {list.length > 0 ? <><p className="lead">Each page gives the PiggyBank side of the comparison: our own numbers, with sources. We make no claims about other cards.</p><ul className="chips">{list.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>
          : <div className="card"><h2>Being confirmed</h2><p>Comparison pages are published once our own fee schedule is confirmed. Until then, see how the card works or ask in the bot.</p></div>}
        <p style={{ marginTop: 24 }}>Read <Link href="/how-it-works">how the card works</Link> or the <Link href="/fees">fees and limits</Link>.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
