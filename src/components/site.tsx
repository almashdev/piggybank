import { SiteMenu } from '@almash/kit/site-menu';
import { MENU } from './menu';
import Link from 'next/link';
import { headers } from 'next/headers';
import { graph, jsonLdScript, organization, website, breadcrumbs, faq as faqLd, type Node, type Trail } from '@almash/kit/src/seo/jsonld.ts';
import { SiteSearch } from '@almash/kit/src/search/SiteSearch.tsx';
import { SITE } from '@/lib/site';
import { publicSettings } from '@/server/public';
import { Beacon, CookieNotice, Reveal } from './client';
import { ChatWidget } from './chat';

/** Organization and WebSite on every page, plus the page's own nodes, in one script with the response's nonce. */
export async function JsonLd({ nodes = [] }: { nodes?: Array<Node | null> }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const s = await publicSettings();
  const g = graph([organization(SITE, { email: s.support_email || undefined, description: 'PiggyBank is a crypto card you get and manage through a Telegram bot.' }), website(SITE), ...nodes]);
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdScript(g) }} />;
}

/** The main call to action on every page: a tracked link that makes the deep-link token, then opens the bot. */
export function TelegramButton({ from, label = 'Open the Telegram bot', small }: { from: string; label?: string; small?: boolean }) {
  return <a className={`btn btn--primary btn--tg${small ? ' btn--sm' : ''}`} href={`/go/telegram?from=${encodeURIComponent(from)}`} rel="nofollow" data-track="telegram_click">{label}</a>;
}

export function Crumbs({ trail }: { trail: Trail }) {
  return (
    <nav className="crumbs wrap" aria-label="Breadcrumb"><ol>
      {trail.map(([name, path], i) => <li key={i}>{path ? <Link href={path}>{name}</Link> : <span aria-current="page">{name}</span>}</li>)}
    </ol></nav>
  );
}

export function Faq({ items }: { items: ReadonlyArray<{ question: string; answer: string }> }) {
  return <div className="faq">{items.map((q) => <details key={q.question} data-track="faq_open"><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div>;
}

export async function Shell({ children, path, trail, ld = [], faq }: { children: React.ReactNode; path: string; trail?: Trail; ld?: Array<Node | null>; faq?: ReadonlyArray<{ question: string; answer: string }> }) {
  const s = await publicSettings();
  const nodes = [...ld, trail ? breadcrumbs(SITE, trail, path) : null, faq?.length ? faqLd(faq) : null];
  return (
    <>
      <a className="skip" href="#main">Skip to the content</a>
      <header className="site-head"><div className="wrap">
        <Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link>
        <div className="nav"><SiteMenu items={MENU} /></div>
        <SiteSearch brand="PiggyBank" groups={{ pages: 'Pages', questions: 'Questions', guides: 'Coins and comparisons', roles: 'Open roles' }} placeholder="Fees, a coin, how to top up" />
        <span className="head-cta"><TelegramButton from={path} label="Open the bot" small /></span>
        <details className="nav-phone"><summary aria-label="Menu">Menu</summary><div className="nav-phone__panel"><SiteMenu items={MENU} variant="stack" label="Menu" /><div className="nav-phone__cta"><TelegramButton from={path} label="Open the bot" /></div></div></details>
      </div></header>
      {trail && <Crumbs trail={trail} />}
      <main id="main">{children}</main>
      <footer className="site-foot"><div className="wrap grid">
        <div><p className="logo"><b>Piggy</b>Bank<i /></p><p>A crypto card you get and manage in Telegram.</p><TelegramButton from={path} small /></div>
        <ul><li><Link href="/how-it-works">How it works</Link></li><li><Link href="/fees">Fees and limits</Link></li><li><Link href="/spend">Coins and networks</Link></li><li><Link href="/compare">Compare cards</Link></li><li><Link href="/in">Countries</Link></li><li><Link href="/faq">Questions</Link></li><li><Link href="/guide">Cardholder guide</Link></li><li><Link href="/about">About</Link></li><li><Link href="/reviews">Reviews</Link></li><li><Link href="/search">Search</Link></li></ul>
        <ul><li><Link href="/contact">Contact</Link></li><li><Link href="/support">Support</Link></li><li><Link href="/careers">Careers</Link></li>{s.games_on && <li><Link href="/play">Prize game</Link></li>}<li><Link href="/legal/privacy">Privacy</Link></li><li><Link href="/legal/terms">Terms</Link></li><li><Link href="/cardholder-terms">Cardholder terms</Link></li><li><Link href="/rewards-terms">Points terms</Link></li><li><Link href="/freeze-policy">Account actions</Link></li><li><Link href="/delete-account">Delete your account</Link></li><li><Link href="/legal/cancellation">Cancellation</Link></li><li><Link href="/legal/cookies">Cookies</Link></li></ul>
        <p>{s.legal_entity || 'PiggyBank'}{s.postal_address ? `, ${s.postal_address}` : ''}.{s.support_email ? <> Email <a href={`mailto:${s.support_email}`}>{s.support_email}</a>.</> : null} Crypto prices move. Nothing on this site is investment advice.</p>
      </div></footer>
      <JsonLd nodes={nodes} />
      {s.chat_on && <ChatWidget greeting={s.chat_greeting || 'Hi. Ask us anything about the card.'} path={path} />}
      <CookieNotice />
      <Beacon path={path} />
      <Reveal />
    </>
  );
}
