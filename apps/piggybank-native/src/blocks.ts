// The content blocks the site's public pages come as (GET /page/...). Pure TypeScript. The server's copy of these types is
// src/server/mobile-public-blocks.ts in the site; keep the two in step.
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
export interface Shell {
  menu: Array<{ label: string; href: string; hint?: string; allLabel?: string; children?: Array<{ label: string; href: string }> }>;
  pages: Array<{ path: string; name: string; note: string }>;
  footer: Array<{ title: string; links: Array<{ path: string; label: string }> }>;
  games_on: boolean; game_title: string; chat_on: boolean; chat_greeting: string; support_email: string; legal_line: string; disclaimer: string;
}

/** The text segments of a string with inline links: [label](/site/path) or [label](https://...). */
export function inline(s: string): Array<{ text: string; path?: string }> {
  const out: Array<{ text: string; path?: string }> = [];
  let at = 0;
  for (const m of s.matchAll(/\[([^\]]+)\]\(((?:\/|https:\/\/|mailto:)[^)\s]*)\)/g)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ text: m[1]!, path: m[2]! });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
}

/** The blocks that match a search word: lists lose the items that do not match, other blocks stay only when they match. */
export function filterBlocks(blocks: Block[], q: string): Block[] {
  const n = q.trim().toLowerCase();
  if (!n) return blocks;
  const has = (s?: string) => !!s && s.toLowerCase().includes(n);
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.t === 'links') { const items = b.items.filter((i) => has(i.label)); if (items.length) out.push({ ...b, items }); }
    else if (b.t === 'cards') { const items = b.items.filter((i) => has(`${i.title} ${i.body ?? ''} ${i.meta ?? ''}`)); if (items.length) out.push({ ...b, items }); }
    else if (b.t === 'faq') { const items = b.items.filter((i) => has(`${i.question} ${i.answer}`)); if (items.length) out.push({ ...b, items }); }
    else if (b.t === 'list') { const items = b.items.filter((i) => has(i)); if (items.length) out.push({ ...b, items }); }
    else if (b.t === 'board') {
      const sections = b.sections.flatMap((s) => { const links = s.links?.filter((l) => has(l.label)); return has(`${s.heading} ${s.paras.join(' ')}`) ? [s] : links?.length ? [{ ...s, links }] : []; });
      if (sections.length) out.push({ ...b, sections });
    } else if (has(JSON.stringify(b))) out.push(b);
  }
  return out;
}
/** The least width of each column of a table: its longest word at this size (the first column is bold), and the room at both sides. */
export const columnWidths = (rows: string[][], size: number, pad: number): number[] => (rows[0] ?? []).map((_, j) => Math.ceil(Math.max(0, ...rows.flatMap((r) => (r[j] ?? '').split(/\s+/).map((x) => x.length))) * size * (j ? 0.55 : 0.6)) + pad * 2);

/** Where the prize game may not be shown (an iPhone): the games page has only the free game and what follows it, and a button to it does not promise a prize. */
export const playable = (path: string, blocks: Block[], prize: boolean): Block[] => {
  if (prize) return blocks;
  const page = path.split('?')[0] === '/play' && blocks.some((b) => b.t === 'game') ? blocks.slice(Math.max(0, blocks.findIndex((b) => b.t === 'lanes' || b.t === 'cta'))) : blocks;
  return page.map((b) => (b.t === 'cta' && b.path?.split('?')[0] === '/play' ? { ...b, label: 'Play the free game' } : b));
};
