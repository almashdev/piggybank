import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { seoHub } from '@/server/seo';

const path = '/spend';
const rows = async () => (await seoHub()).filter((h) => h.family !== 'compare' && h.family !== 'alternatives');
// an empty hub is a thin page: it stays out of the index until it lists at least one page
export async function generateMetadata() { return meta({ title: 'Coins and networks for the card', path, noindex: (await rows()).length === 0, description: 'Every coin and network that tops up the PiggyBank card today, each with its own page of fees, limits and steps. Only accepted routes are listed.' }); }

export default async function Page() {
  const list = await rows();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Coins and networks']]}>
      <div className="wrap narrow page">
        <p className="kicker">Coins and networks</p><h1>Coins and networks</h1>
        {list.length > 0 ? <><p className="lead">Each page below covers one coin or one exact coin and network route, with the numbers that apply to it.</p><ul className="chips">{list.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>
          : <div className="card"><h2>Being confirmed</h2><p>We list a coin or network here only once the card issuer has confirmed it. Until then, ask in the bot which coins the card takes today.</p></div>}
        <p style={{ marginTop: 24 }}>Read <Link href="/how-it-works">how the card works</Link> or the <Link href="/fees">fees and limits</Link>.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
