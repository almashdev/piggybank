// The small part of Telegram's web app protocol this site uses, written here so that no script from elsewhere runs beside
// an account. Events out: a native object on phones, a notify function on desktops, a message to the frame on the web.
// Events in: Telegram calls the receivers below. Launch data arrives in the address after the # sign.
type W = Window & { TelegramWebviewProxy?: { postEvent: (t: string, d: string) => void }; external?: { notify?: (d: string) => void }; Telegram?: { WebView?: Record<string, unknown> }; TelegramGameProxy?: Record<string, unknown>; TelegramGameProxy_receiveEvent?: unknown };
type Handler = (data: unknown) => void;
const w = () => window as unknown as W, KEY = 'pb_tg_app';
const handlers = new Map<string, Set<Handler>>();
export interface Launch { data: string; platform: string; theme: Record<string, string> }

export const inFrame = (): boolean => { try { return window.self !== window.top; } catch { return true; } };
export function post(type: string, data: Record<string, unknown> = {}): void {
  try {
    if (w().TelegramWebviewProxy) w().TelegramWebviewProxy!.postEvent(type, JSON.stringify(data));
    else if (typeof w().external?.notify === 'function') w().external!.notify!(JSON.stringify({ eventType: type, eventData: data }));
    else if (inFrame()) window.parent.postMessage(JSON.stringify({ eventType: type, eventData: data }), 'https://web.telegram.org');
  } catch { /* an old Telegram app without this event */ }
}
export function on(type: string, fn: Handler): () => void {
  listen();
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type)!.add(fn);
  return () => { handlers.get(type)?.delete(fn); };
}
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  const receive = (type: unknown, data: unknown) => handlers.get(String(type))?.forEach((f) => f(data));
  w().Telegram = { ...w().Telegram, WebView: { ...w().Telegram?.WebView, receiveEvent: receive } };
  w().TelegramGameProxy = { ...w().TelegramGameProxy, receiveEvent: receive };
  w().TelegramGameProxy_receiveEvent = receive;
  window.addEventListener('message', (e) => {
    if (e.origin !== 'https://web.telegram.org' || typeof e.data !== 'string') return;
    try { const m = JSON.parse(e.data) as { eventType?: string; eventData?: unknown }; if (m.eventType) receive(m.eventType, m.eventData); } catch { /* not ours */ }
  });
}
/** Reads the address after the # sign, keeps the platform and colours for this tab, and forgets the signed part. */
export function readLaunch(hash: string): Launch | null {
  const q = new URLSearchParams(hash.replace(/^#/, '')), data = q.get('tgWebAppData') ?? '';
  if (!data) return null;
  return { data, platform: q.get('tgWebAppPlatform') ?? '', theme: colours(q.get('tgWebAppThemeParams')) };
}
function colours(raw: string | null): Record<string, string> {
  try { return Object.fromEntries(Object.entries(JSON.parse(raw ?? '{}') as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && /^#[0-9a-f]{6}$/i.test(e[1]))); } catch { return {}; }
}
export const keep = (l: Launch): void => { try { sessionStorage.setItem(KEY, JSON.stringify({ platform: l.platform, theme: l.theme })); } catch { /* private window */ } };
export function kept(): { platform: string; theme: Record<string, string> } | null { try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { platform: string; theme: Record<string, string> } | null; } catch { return null; } }

const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number]; return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** Telegram's colours as this site's own variables. A pair that would be hard to read is left out, so our colour stays. */
export function themeVars(t: Record<string, string>): { light: boolean; vars: Record<string, string> } | null {
  const bg = t.bg_color, text = t.text_color;
  if (!bg || !text || contrast(bg, text) < 7) return null;
  const panel = t.secondary_bg_color && contrast(t.secondary_bg_color, text) >= 7 ? t.secondary_bg_color : bg, soft = t.hint_color && contrast(t.hint_color, bg) >= 4.5 && contrast(t.hint_color, panel) >= 4.5 ? t.hint_color : null;
  return { light: lum(bg) > 0.4, vars: { '--ink': bg, '--ink-2': panel, '--bg': bg, '--surface': panel, '--text': text, ...(soft ? { '--text-2': soft } : {}) } };
}
export function applyTheme(t: Record<string, string>): void {
  const v = themeVars(t), el = document.documentElement;
  el.classList.add('tg-app');
  if (!v) return;
  el.classList.toggle('tg-app--light', v.light);
  for (const [k, x] of Object.entries(v.vars)) el.style.setProperty(k, x);
  post('web_app_set_header_color', { color: v.vars['--bg'] }); post('web_app_set_background_color', { color: v.vars['--bg'] });
}
