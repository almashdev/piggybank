import Link from 'next/link';
import '@/styles/key-pages.css';
import type { SiteData } from './figures';
import { offerItems } from './key-pages';

export function OfferBar({ d }: { d: SiteData }) {
  return <section className="gets" aria-labelledby="gets-h"><div className="wrap"><h2 id="gets-h">What you get</h2>
    <ul>{offerItems(d).map((o) => <li key={o.href}><Link href={o.href}><b>{o.label}</b><span>{o.value}</span></Link></li>)}</ul></div></section>;
}
