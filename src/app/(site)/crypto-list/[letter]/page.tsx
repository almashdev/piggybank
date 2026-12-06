import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { LETTERS, coinsByLetter } from '@/lib/seo-grid/crypto';

// Coins by first letter (REQ-080): one link to every coin page that passes the gate.
type Props = { params: Promise<{ letter: string }> };
export const dynamic = 'force-dynamic';
const label = (l: string) => (l === '0' ? '0 to 9' : l.toUpperCase());
export async function generateMetadata({ params }: Props) {
  const l = (await params).letter;
  if (!LETTERS.includes(l)) return { title: 'Page not found', robots: { index: false, follow: true } };
  return meta({ title: `Crypto Coins Starting With ${label(l)}`, description: `Every coin and token starting with ${label(l)} that has a PiggyBank page on planning a card top-up, with a page for each reason people want a crypto card.`, path: `/crypto-list/${l}` });
}
export default async function Page({ params }: Props) {
  const l = (await params).letter; if (!LETTERS.includes(l)) notFound();
  return (
    <Shell path={`/crypto-list/${l}`} trail={[['Home', '/'], ['Crypto', '/crypto'], [label(l)]]}>
      <div className="wrap narrow page">
        <p className="kicker">Crypto</p><h1>Coins starting with {label(l)}</h1>
        <ul className="chips">{coinsByLetter(l).map((c) => <li key={c.slug}><Link href={`/crypto/${c.slug}`}>{c.name}</Link></li>)}</ul>
      </div>
    </Shell>
  );
}
