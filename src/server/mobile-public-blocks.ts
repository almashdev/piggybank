// The content blocks of the app's public pages (REQ-094). Pure: no server-only import, so a unit test covers it. The server
// builds a page as a list of these blocks from the same data modules the website pages read; the app draws them with one
// BlockRenderer (apps/piggybank-native/src/screens/public/BlockRenderer.tsx keeps a copy of these types).
//
// Text may hold inline links as [label](/site/path) or [label](https://example.com): a site path opens the native screen for it.

export interface BoardStat { value: string; unit?: string; label: string; icon?: string; key?: boolean; meter?: number }
export interface BoardSection {
  id: string; heading: string; icon?: string; paras: string[];
  stats?: BoardStat[]; gauge?: { value: number; max: number; label: string };
  chart?: { caption: string; bars: Array<{ label: string; value: number; text: string }>; max?: number };
  timeline?: Array<{ when: string; title: string; sub?: string; href?: string }>;
  table?: { head: string[]; rows: string[][] }; links?: Array<{ href: string; label: string }>;
}
export type ChatLine = { who: 'me' | 'bot' | 'person'; text: string };
/** A card as the site draws it, with what its back says. */
export interface CardLook { key: string; name: string; serial?: string | null; line?: string; facts?: Array<[string, string]> }
/** What the live calculators work from. The sums are in apps/piggybank-native/src/shared/sums.ts, one copy for both. */
export interface TopUpIn { fee_bps: number; lock_min: number; assets: Array<{ symbol: string; network: string; label: string; min: string; eta: string }>; cta?: string }
export interface TierIn { key: string; name: string; rate: number; cap_pts: number | null; referral_bps: number; month_cents: number }
// An app draws nothing for a block it does not know, so what is new either carries its own heading or is an extra on a block
// that an older app still draws in its plain form.
/** A call about the licence: the available times, and the call itself once it is booked. */
export interface CallBlock { t: 'call'; minutes: number; slots: string[]; call?: { token: string; at: string; tz: string; status: 'planned' | 'cancelled'; over: boolean; link: string | null } }
export type Block =
  | { t: 'hero'; kicker: string; title: string; em: string; lead: string; chat: ChatLine[]; cards?: CardLook[]; quote?: { fee_bps: number; lock_min: number } }
  | { t: 'heading'; level: 1 | 2 | 3; text: string; kicker?: string; coin?: string; yes?: boolean }
  | { t: 'text'; text: string; lead?: boolean; muted?: boolean }
  | { t: 'list'; items: string[]; ordered?: boolean }
  | { t: 'facts'; rows: Array<{ label: string; value: string; note?: string; coin?: string }>; calc?: TopUpIn }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'cards'; items: Array<{ title: string; body?: string; meta?: string; path?: string; n?: number; card?: CardLook; ticks?: string[] }> }
  | { t: 'links'; title?: string; items: Array<{ label: string; path: string; coin?: string }> }
  | { t: 'faq'; title?: string; items: Array<{ question: string; answer: string }> }
  | { t: 'board'; sections: BoardSection[] }
  | { t: 'status'; name: string; state: string; word: string; uptime: number | null; days: number[] }
  | { t: 'review'; rating: number; body: string; meta: string; reply: string | null }
  | { t: 'cta'; kind: 'telegram' | 'go'; label: string; path?: string }
  | { t: 'form'; form: 'lead' | 'contact' | 'apply'; slug?: string; as?: string }
  | CallBlock
  | { t: 'note'; kind: 'ok' | 'warn' | 'bad'; text: string }
  | { t: 'mono'; text: string }
  | { t: 'game'; title: string; prizes: string[] }
  | { t: 'search' }
  | { t: 'card'; card: CardLook }
  | { t: 'controls' }
  | { t: 'rewards'; title: string; text: string; tiers: TierIn[]; point_cents: number; fee_bps: number }
  | { t: 'share'; title: string; tiers: TierIn[] }
  | { t: 'numbers'; name: string; free: number[]; total: number }
  | { t: 'coin_search' }
  | { t: 'lanes'; title: string; text: string; routes: Array<{ symbol: string; network: string; label: string }> }
  | { t: 'status_updates'; title: string; text: string };
export interface Crumb { label: string; path?: string }
export interface PageOut { status: 'ok' | 'not_found' | 'redirect'; path: string; title: string; trail: Crumb[]; blocks: Block[]; redirect?: string; noindex?: boolean }

/** An inline link, the one spelling both sides use. */
export const link = (label: string, path: string): string => `[${label}](${path})`;
export const crumbs = (trail: ReadonlyArray<readonly [string, string?]>): Crumb[] => trail.map(([label, path]) => (path ? { label, path } : { label }));

/** A paragraph block per paragraph. */
export const texts = (paras: readonly string[], lead = false): Block[] => paras.filter(Boolean).map((text, i) => ({ t: 'text', text, ...(lead && i === 0 ? { lead: true } : {}) }));

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'", mdash: ',', ndash: '-', hellip: '...' };
const plain = (s: string): string => s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => (/^(\/|https:\/\/)/.test(href) ? `[${inner.replace(/<[^>]+>/g, '')}](${href})` : inner.replace(/<[^>]+>/g, '')))
  .replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => ENT[e.toLowerCase()] ?? (/^#\d+$/.test(e) ? String.fromCharCode(Number(e.slice(1))) : m)).replace(/[ \t]+/g, ' ').trim();

/** The rendered guide HTML (headings, paragraphs, lists, quotes, code, tables) as blocks. Anything else becomes plain text. */
export function htmlBlocks(html: string): Block[] {
  const out: Block[] = [];
  const re = /<(h[1-6]|p|ul|ol|blockquote|pre|table)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1]!.toLowerCase(), inner = m[2]!;
    if (tag[0] === 'h') { const text = plain(inner); if (text) out.push({ t: 'heading', level: tag === 'h1' || tag === 'h2' ? 2 : 3, text }); }
    else if (tag === 'p' || tag === 'blockquote') { const text = plain(inner); if (text) out.push({ t: 'text', text, ...(tag === 'blockquote' ? { muted: true } : {}) }); }
    else if (tag === 'pre') { const text = plain(inner); if (text) out.push({ t: 'mono', text }); }
    else if (tag === 'ul' || tag === 'ol') { const items = [...inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((x) => plain(x[1]!.replace(/<span class="gd-n"[^>]*>[\s\S]*?<\/span>/g, ''))).filter(Boolean); if (items.length) out.push({ t: 'list', items, ...(tag === 'ol' ? { ordered: true } : {}) }); }
    else if (tag === 'table') {
      const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) => [...r[1]!.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => plain(c[1]!)));
      if (rows.length) out.push({ t: 'table', head: rows[0]!, rows: rows.slice(1) });
    }
  }
  return out;
}

/** The text segments of a string with inline links: [{ text }, { text, path }, ...]. */
export function inline(s: string): Array<{ text: string; path?: string }> {
  const out: Array<{ text: string; path?: string }> = [];
  let at = 0;
  for (const m of s.matchAll(/\[([^\]]+)\]\(((?:\/|https:\/\/)[^)\s]*)\)/g)) {
    if (m.index! > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: m[1]!, path: m[2]! });
    at = m.index! + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}
