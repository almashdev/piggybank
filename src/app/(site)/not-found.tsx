import Link from 'next/link';
import { Shell } from '@/components/site';

export const metadata = { title: 'Page not found', robots: { index: false, follow: false } };
const GO = [['/fees', 'Fees'], ['/tiers', 'Tiers'], ['/spend', 'Coins and networks'], ['/faq', 'Questions'], ['/guides', 'Guides'], ['/contact', 'Contact']] as const;
/** A missing page of the public site: the same header and footer as every page, a search box and the pages people look for. */
export default function NotFound() {
  return (
    <Shell path="/">
      <div className="wrap narrow page nf" data-testid="site-404">
        <h1>That page is not here</h1>
        <p className="lead">The address may be old or mistyped. Search for it, or start from one of these.</p>
        <form action="/search" method="get" role="search" className="sform"><label className="sr" htmlFor="nf-q">Search for</label><input className="input" id="nf-q" name="q" type="search" enterKeyHint="search" minLength={2} maxLength={80} required placeholder="Fees, a coin, a country" /><button className="btn btn--primary" type="submit">Search</button></form>
        <ul className="chips">{GO.map(([href, label]) => <li key={href}><Link href={href}>{label}</Link></li>)}</ul>
        <p><Link href="/">Go to the home page</Link></p>
      </div>
    </Shell>
  );
}
