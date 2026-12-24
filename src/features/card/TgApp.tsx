'use client';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { applyTheme, inFrame, keep, kept, on, post, readLaunch } from './tg-bridge';

/** /tg: signs in with Telegram's launch data and opens the page. */
export function TgOpen({ to, bot }: { to: string; bot: string }) {
  const [s, set] = useState<{ error?: string; open?: string } | null>(null);
  useEffect(() => {
    const l = readLaunch(location.hash), frame = inFrame();
    post('web_app_ready'); post('web_app_expand');
    if (l) { applyTheme(l.theme); keep(l); history.replaceState(null, '', location.pathname + location.search); }
    void fetch('/tg/session', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ init: l?.data ?? '', to, frame }) })
      .then(async (r) => (await r.json()) as { to?: string; open?: string; error?: string })
      .then((r) => { if (r.to) location.replace(r.to); else set(r.open ? { open: r.open } : { error: r.error ?? 'That did not work. Close this and open it again from the bot.' }); })
      .catch(() => set({ error: 'The connection was lost. Close this and open it again from the bot.' }));
  }, [to]);
  if (!s) return <p role="status">Opening your account…</p>;
  if (s.open) return (<><p>Telegram on the web opens your account in a tab of its own.</p><p><a className="btn btn--primary" href={s.open} target="_blank" rel="noopener">Open my account</a></p><p className="hint">This link works once, for 10 minutes.</p></>);
  return (<><p className="alert" role="alert">{s.error}</p>{bot && <p><a className="btn btn--primary" href={`https://t.me/${encodeURIComponent(bot)}`}>Go to the bot</a></p>}</>);
}

/** On every account page, only when it was opened inside Telegram: Telegram's colours, its back button, a main button for
 *  topping up, and links and downloads that leave the account opened outside. */
export function TgShell() {
  const path = usePathname() ?? '', router = useRouter();
  useEffect(() => {
    const k = kept();
    if (!k) return;
    applyTheme(k.theme);
    const home = path === '/account', top = ['/account', '/account/cards', '/account/transactions'].includes(path);
    post('web_app_ready');
    post('web_app_setup_back_button', { is_visible: !home });
    post('web_app_setup_main_button', { is_visible: top, is_active: true, text: 'Top up', color: '#ff4fa3', text_color: '#14060d', is_progress_visible: false });
    const offs = [
      on('back_button_pressed', () => { if (history.length > 1) router.back(); else router.push('/account'); }),
      on('main_button_pressed', () => { if (top) router.push('/account/topup'); }),
      on('theme_changed', (d) => { const t = (d as { theme_params?: Record<string, string> } | null)?.theme_params; if (t) { keep({ data: '', platform: k.platform, theme: t }); applyTheme(t); } })
    ];
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a) return;
      const u = new URL(a.href, location.href);
      if (u.hostname === 't.me') { e.preventDefault(); post('web_app_open_tg_link', { path_full: u.pathname + u.search }); }
      else if (u.origin !== location.origin && u.protocol === 'https:') { e.preventDefault(); post('web_app_open_link', { url: u.href }); }
      else if (u.pathname === '/account/statement') {
        e.preventDefault();
        void fetch('/tg/link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: u.pathname + u.search }) }).then((r) => r.json()).then((r: { open?: string }) => { if (r.open) post('web_app_open_link', { url: r.open }); }).catch(() => undefined);
      }
    };
    document.addEventListener('click', click, true);
    return () => { offs.forEach((f) => f()); document.removeEventListener('click', click, true); };
  }, [path, router]);
  return null;
}
