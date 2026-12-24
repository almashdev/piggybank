import Link from 'next/link';
import { CoinDot } from '@/components/coin';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { pct } from '@/features/site/figures';
import { seoHub } from '@/server/seo';
import { siteData } from '@/server/site-data';

const path = '/spend';
export async function generateMetadata() { return meta({ title: 'Coins and networks for the card', path, noindex: !(await siteData())?.assets.length, description: 'Every coin and network that tops up the PiggyBank card today, with the smallest top-up, the usual time and the confirmations for each one.' }); }

export default async function Page() {
  const [d, hub] = await Promise.all([siteData(), seoHub()]), pages = hub.filter((h) => h.family === 'spend_coin' || h.family === 'spend_pair');
  const symbols = [...new Set(d?.assets.map((a) => a.symbol) ?? [])], coinPage = (s: string) => pages.find((h) => h.family === 'spend_coin' && h.a === s.toLowerCase())?.path;
  return (
    <Shell path={path} trail={[['Home', '/'], ['Coins and networks']]}>
      <div className="wrap mid page">
        <h1>What tops up the card</h1>
        <p className="lead">{symbols.length > 0 && d ? `${symbols.length} coins, each on the networks listed under it. The fee is ${pct(d.fee_bps)} on every one.` : 'The bot shows the coins and networks that are open today.'} Match the coin and the network in your wallet before you send.</p>
        <div className="coins">{symbols.map((s) => <section key={s}><h2 className="h3"><CoinDot symbol={s} />{coinPage(s) ? <Link href={coinPage(s)!}>{s}</Link> : s}</h2>
          <ul>{d!.assets.filter((a) => a.symbol === s).map((a) => { const page = pages.find((h) => h.family === 'spend_pair' && h.a === s.toLowerCase() && h.b === a.network.toLowerCase()); return <li key={a.network}><b>{page ? <Link href={page.path}>{a.label}</Link> : a.label}</b><span>{a.eta}</span><span>From {a.min} {s}</span></li>; })}</ul></section>)}</div>
        <h2>Hold something else?</h2><p>Swap it into one of these in your wallet or exchange first. <Link href="/crypto">Find your coin</Link> to see how, or read <Link href="/guides/which-network-to-use">which network to use</Link>.</p>
        {pages.length > 0 && <><h2>More about each route</h2><p>One page for each coin and each exact route, with ideas for using it.</p><ul className="chips">{pages.map((h) => <li key={h.path}><Link href={h.path}>{h.label}</Link></li>)}</ul></>}
        <p><Link href="/compare">Compare two networks or two coins</Link></p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
