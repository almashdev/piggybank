'use client';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { BEAT_MS } from '@almash/kit/live-map';
import { send } from './track';

// The scripts of the public site. This file is small on purpose: search, chat, the cookie bar and the bot panel are fetched the
// first time they are needed, so a page of text carries as little code as it can.
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** One page view, a sign of life every 45 seconds while the page is on screen (the team's live map), clicks on anything marked data-track, and the phone menu closing on Escape, a tap outside or a chosen link. */
export function SiteScripts({ path, bot, fee }: { path: string; bot: boolean; fee: string | null }) {
  const [left, setLeft] = useState(false);
  const [Extra, setExtra] = useState<{ Leave?: ComponentType<{ fee: string; path: string; onClose: () => void }>; BotPanel?: ComponentType<{ href: string; onClose: () => void }>; Cookie?: ComponentType }>({}), [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    send(path === '/fees' ? 'fees_view' : 'page_view', path);
    const on = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>('[data-track]') ?? null;
      const menu = document.querySelector<HTMLDetailsElement>('.nav-phone[open]');
      if (menu && (!menu.contains(e.target as Node) || (e.target as HTMLElement).closest('a'))) menu.open = false;
      if (!el) return;
      if (el.dataset.track === 'telegram_click') {   // counted by /go/telegram itself
        // on a computer the bot is on another device: show a code to scan, with the plain link beside it
        if (bot && !el.dataset.direct && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && matchMedia('(hover: hover) and (pointer: fine) and (min-width: 64rem)').matches) {
          e.preventDefault(); const to = (el as HTMLAnchorElement).href;
          void import('./bot-panel').then((m) => { setExtra((x) => ({ ...x, BotPanel: m.BotPanel })); setHref(to); }).catch(() => location.assign(to));
        }
        return;
      }
      if (el.tagName !== 'DETAILS' || !(el as HTMLDetailsElement).open) send(el.dataset.track!, path);
    };
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; const m = document.querySelector<HTMLDetailsElement>('.nav-phone[open]'); if (m) { m.open = false; m.querySelector('summary')?.focus(); } };
    const beat = () => { if (document.visibilityState === 'visible') send('beat', path); };
    const back = (e: PageTransitionEvent) => { if (e.persisted) beat(); }, leave = () => send('end', path), beats = window.setInterval(beat, BEAT_MS);
    const page: Array<[string, (e: never) => void]> = [['pageshow', back], ['pagehide', leave]];
    document.addEventListener('click', on); document.addEventListener('keydown', key); document.addEventListener('visibilitychange', beat);
    for (const [n, f] of page) window.addEventListener(n, f as EventListener);
    return () => {
      window.clearInterval(beats); document.removeEventListener('click', on); document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', beat);
      for (const [n, f] of page) window.removeEventListener(n, f as EventListener);
    };
  }, [path, bot]);
  useEffect(() => {
    const load = () => void import('./cookie-notice').then((m) => setExtra((x) => ({ ...x, Cookie: m.CookieNotice }))).catch(() => undefined);
    const undecided = !/(?:^|; )pb_c=/.test(document.cookie), t = undecided ? window.setTimeout(load, 1200) : 0;
    const again = () => { if (!document.querySelector('.ckbar')) { load(); window.setTimeout(() => window.dispatchEvent(new Event('pb:cookies-open')), 400); } };
    window.addEventListener('pb:cookies', again);
    return () => { window.clearTimeout(t); window.removeEventListener('pb:cookies', again); };
  }, []);
  // the pointer goes up and out of the page on a computer, after a while of reading, once in 30 days: never on a phone, never over the
  // cookie notice, the chat or a panel, and never on a page where a form is being filled in
  useEffect(() => {
    if (!fee || !matchMedia('(hover: hover) and (pointer: fine) and (min-width: 64rem)').matches || ['/fees', '/play', '/contact'].includes(path)) return;
    const from = Date.now(), last = () => { try { return Number(localStorage.getItem('pb.leave')) || 0; } catch { return Date.now(); } };
    const on = (e: MouseEvent) => {
      if (e.relatedTarget || e.clientY > 8 || Date.now() - from < 12_000 || Date.now() - last() < 30 * 86_400_000) return;
      if (document.querySelector('.ckbar, .chat, dialog[open]') || document.activeElement?.matches('input, textarea, select')) return;
      try { localStorage.setItem('pb.leave', String(Date.now())); } catch { return; }
      void import('./leave-panel').then((m) => { setExtra((x) => ({ ...x, Leave: m.LeavePanel })); setLeft(true); }).catch(() => undefined);
    };
    document.addEventListener('mouseout', on); return () => document.removeEventListener('mouseout', on);
  }, [path, fee]);
  const { BotPanel, Cookie, Leave } = Extra;
  return <>{Cookie && <Cookie />}{Leave && left && fee && <Leave fee={fee} path={path} onClose={() => setLeft(false)} />}{BotPanel && href && <BotPanel href={href} onClose={() => setHref(null)} />}</>;
}

export function CookieChoices() { return <button type="button" className="linklike" onClick={() => window.dispatchEvent(new Event('pb:cookies'))}>Cookie choices</button>; }

type Search = ComponentType<{ brand: string; groups: Record<string, string>; placeholder?: string; hint?: string }>;
/** The search button of the header. The kit's dialog is fetched on the first use together with its list, so it opens ready to answer; "/" and Ctrl+K work from the start. */
export function SearchButton({ groups }: { groups: Record<string, string> }) {
  const router = useRouter(), [Box, setBox] = useState<Search | null>(null), host = useRef<HTMLSpanElement>(null);
  const open = () => { void Promise.all([import('./search-box'), fetch('/api/search/index', { credentials: 'omit' }).then((r) => r.text()).catch(() => '')]).then(([m]) => setBox(() => m.default as Search)).catch(() => router.push('/search')); };
  useEffect(() => { if (Box) host.current?.querySelector<HTMLButtonElement>('[data-testid="site-search"]')?.click(); }, [Box]);
  useEffect(() => {
    if (Box) return;
    const on = (e: KeyboardEvent) => { const k = (e.key ?? '').toLowerCase(); if (((e.metaKey || e.ctrlKey) && !e.altKey && k === 'k') || (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !typing(e.target))) { e.preventDefault(); open(); } };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [Box]); // eslint-disable-line react-hooks/exhaustive-deps -- open only starts a download; the listener goes once the dialog is here
  return (
    <span className="head-search" ref={host}>
      {Box ? <Box brand="PiggyBank" groups={groups} placeholder="Fees, a coin, a country" hint="Pages, questions, guides, coins and countries." />
        : <button type="button" className="aksr-btn" onClick={open} aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="/ Control+K Meta+K" data-testid="site-search"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><path d="M8.5 3a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM12.5 12.5 17 17" /></svg><span className="aksr-btn__label">Search</span><kbd className="aksr-btn__kbd" aria-hidden="true">/</kbd></button>}
    </span>
  );
}

// the chat's own first line comes after 45 seconds, so its code comes after the page
const ChatNudge = dynamic(() => import('./chat-nudge').then((m) => m.PiggyNudge), { ssr: false });
type Panel = ComponentType<{ greeting: string; path: string; onClose: () => void }>;
/** The way to the chat: a button in the corner on a computer; on a phone, a bar at the foot with "Get the card" beside it. */
export function ChatDock({ greeting, path, chat }: { greeting: string; path: string; chat: boolean }) {
  const router = useRouter(), [Chat, setChat] = useState<Panel | null>(null), [open, setOpen] = useState(false), [docked, setDocked] = useState(path !== '/'), [said, setSaid] = useState(''), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (path !== '/') return;
    const on = () => setDocked(window.scrollY > 520 || window.innerWidth >= 768); on();   // on the home page the bar waits until the first screen's own button has gone
    window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on);
  }, [path]);
  useEffect(() => { document.body.classList.toggle('chat-is-open', open); return () => document.body.classList.remove('chat-is-open'); }, [open]);
  const show = () => { setOpen(true); if (!Chat) void import('./chat').then((m) => setChat(() => m.ChatPanel)).catch(() => { setOpen(false); router.push('/contact'); }); };
  // the email with our answer opens the chat itself (/#chat)
  useEffect(() => { if (window.location.hash === '#chat') requestAnimationFrame(() => btn.current?.click()); }, []);
  return (
    <div className={`dock${docked ? ' is-on' : ''}`} data-ak-kind="chat">
      {chat && docked && <ChatNudge path={path} open={open} onChat={(line) => { setSaid(line); show(); }} />}
      {!open && <a className="btn btn--primary btn--tg dock-cta" href={`/go/telegram?from=${encodeURIComponent(path)}`} rel="nofollow" data-track="telegram_click">Get the card</a>}
      {chat && !open && <button type="button" ref={btn} data-ak-launch className="btn chat-open" onClick={show} aria-haspopup="dialog"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M3 4.5h14v9H9.5L6 16.5v-3H3z" /></svg><span>Chat with us</span></button>}
      {open && Chat && <Chat greeting={said || greeting} path={path} onClose={() => { setOpen(false); requestAnimationFrame(() => btn.current?.focus()); }} />}
    </div>
  );
}
