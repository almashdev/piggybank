// Plain names for the browser and the rough place of a sign-in, for the session list and the "new sign-in" alert.
const OS: Array<[RegExp, string]> = [[/iPad/, 'iPad'], [/iPhone|iPod/, 'iPhone'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Mac OS X|Macintosh|Darwin/, 'Mac'], [/Linux/, 'Linux']];
const BROWSER: Array<[RegExp, string]> = [[/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];
const pick = (list: Array<[RegExp, string]>, ua: string) => list.find(([re]) => re.test(ua))?.[1];

/** "Safari on iPhone"; "The app on Android" for the PiggyBank app. */
export function deviceName(ua: string | null | undefined, app = false): string {
  const u = ua ?? '';
  const os = app && /CFNetwork|Darwin/.test(u) ? 'iPhone' : app && /okhttp/i.test(u) ? 'Android' : pick(OS, u);
  const b = app ? 'The app' : pick(BROWSER, u) ?? 'A browser';
  return os ? `${b} on ${os}` : b === 'A browser' ? 'An unknown browser' : b;
}
/** The country of a CF-IPCountry header in words, or null (unknown, Tor or not behind the proxy). */
export function placeName(code: string | null | undefined): string | null {
  if (!code || !/^[A-Z]{2}$/.test(code) || code === 'XX') return null;
  try { const n = new Intl.DisplayNames(['en'], { type: 'region' }).of(code); return n && n !== code ? n : null; } catch { return null; }
}
/** The network an address belongs to: a home or phone line gets a whole /64 of IPv6, so limits count that, not one of its many addresses. */
export function ipNetwork(ip: string): string {
  const v = ip.trim().toLowerCase();
  const four = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(v)?.[1];
  if (four) return four;
  if (!v.includes(':')) return v;
  const [head = '', tail = ''] = v.split('%')[0]!.split('::');
  const a = head ? head.split(':') : [], b = v.includes('::') && tail ? tail.split(':') : [];
  const full = v.includes('::') ? [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b] : a;
  return `${full.slice(0, 4).map((x) => (parseInt(x, 16) || 0).toString(16)).join(':')}::/64`;
}
