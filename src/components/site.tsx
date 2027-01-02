import '@/styles/public.css';
import { SiteMenu } from '@almash/kit/site-menu';
import { CARD_KINDS, COMPANY, LEGAL_LINKS, MENU } from './menu';
import Link from 'next/link';
import { headers } from 'next/headers';
import { graph, jsonLdScript, organization, website, breadcrumbs, faq as faqLd, type Node, type Trail } from '@almash/kit/src/seo/jsonld.ts';
import { SITE } from '@/lib/site';
import { GROUPS } from '@/features/search/dialog-items';
import { pct } from '@/features/site/figures';
import { OFFER_FAMILIES } from '@/features/site/key-pages';
import { OfferBar } from '@/features/site/OfferBar';
import { publicSettings } from '@/server/public';
import { siteData } from '@/server/site-data';
import { ChatDock, CookieChoices, SearchButton, SiteScripts } from './site-client';
import { MotionButton } from './motion';
import { PigMark } from './pig';
import { display } from './site-font';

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

const Logo = () => <Link className="logo" href="/" aria-label="PiggyBank home"><PigMark size={30} /><span><b>Piggy</b>Bank</span></Link>;

export async function Shell({ children, path, trail, ld = [], faq, wide, offers = true }: { children: React.ReactNode; path: string; trail?: Trail; ld?: Array<Node | null>; faq?: ReadonlyArray<{ question: string; answer: string }>; /** the page draws its own full-width sections */ wide?: boolean; /** false on a page that offers no card */ offers?: boolean }) {
  const [s, d] = await Promise.all([publicSettings(), siteData()]);
  const nodes = [...ld, trail ? breadcrumbs(SITE, trail, path) : null, faq?.length ? faqLd(faq) : null];
  const groups = MENU.filter((m) => m.children), single = MENU.filter((m) => !m.children);
  return (
    <div className={`site ${display.variable}${wide ? ' site--wide' : ''}`}>
      <a className="skip" href="#main">Skip to the content</a>
      <header className="site-head"><div className="wrap">
        <Logo />
        <div className="nav"><SiteMenu items={MENU} /></div>
        <div className="head-end">
          <SearchButton groups={GROUPS} />
          <Link className="head-in" href="/account/sign-in" prefetch={false}>Sign in</Link>
          <span className="head-cta"><TelegramButton from={path} label="Get the card" /></span>
          <details className="nav-phone"><summary aria-label="Menu"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path className="nav-open" d="M4 8h16M4 16h16" /><path className="nav-shut" d="M6 6l12 12M18 6 6 18" /></svg></summary>
            <div className="nav-phone__panel"><SiteMenu items={MENU} variant="stack" label="Menu" /><div className="nav-phone__cta"><TelegramButton from={path} label="Get the card" /><Link className="btn" href="/account/sign-in" prefetch={false}>Sign in</Link></div></div></details>
        </div>
      </div></header>
      {trail && <Crumbs trail={trail} />}
      <main id="main">{children}{offers && d && OFFER_FAMILIES.test(path) && <OfferBar d={d} />}</main>
      <footer className="site-foot"><div className="wrap">
        <div className="foot-top">
          <div className="foot-brand"><Logo /><p>A crypto card you get and manage in Telegram.</p><TelegramButton from={path} label="Open the bot" /></div>
          {groups.map((g) => <nav key={g.label} aria-label={g.label}><h2>{g.label}</h2><ul>{[...g.children!, ...(g.label === 'Card' ? CARD_KINDS : [])].map((c) => <li key={c.href}><Link href={c.href}>{c.label}</Link></li>)}{single.filter((c) => c.href === (g.label === 'Card' ? '/fees' : g.label === 'Coins' ? '/compare' : '')).map((c) => <li key={c.href}><Link href={c.href}>{c.label === 'Compare' ? 'Compare cards' : c.label}</Link></li>)}</ul></nav>)}
          <nav aria-label="Company"><h2>Company</h2><ul>{COMPANY.map((c) => <li key={c.href}><Link href={c.href}>{c.label}</Link></li>)}<li><Link href="/play">Games</Link></li></ul></nav>
        </div>
        <div className="foot-legal">
          <ul>{LEGAL_LINKS.map((c) => <li key={c.href}><Link href={c.href}>{c.label}</Link></li>)}<li><CookieChoices /></li><li><MotionButton /></li></ul>
          <p>{s.legal_entity || 'PiggyBank'}{s.postal_address ? `, ${s.postal_address}` : ''}.{s.support_email ? <> Email <a href={`mailto:${s.support_email}`}>{s.support_email}</a>.</> : null} Crypto prices move. Nothing on this site is investment advice.</p>
        </div>
      </div></footer>
      <JsonLd nodes={nodes} />
      <ChatDock greeting={s.chat_greeting || 'Hi. Ask us anything about the card.'} path={path} chat={!!s.chat_on} />
      <SiteScripts path={path} bot={!!s.telegram_bot} fee={d ? pct(d.fee_bps) : null} />
    </div>
  );
}
