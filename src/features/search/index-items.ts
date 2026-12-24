// Site search over what the site already publishes. ported in shape from carmacars f/search/index-items.ts: a small
// list of items (server/search-list.ts) is built on the server and
// matched in memory. Every word of the query must match; a word in the title counts
// three times a word in the text, and one of the item's own search words counts half. Equal items keep the order of KINDS.
export interface SearchItem { path: string; title: string; text: string; /** more words it answers to, not shown */ words?: string; kind: 'Page' | 'Question' | 'Article' | 'Guide' | 'Place' | 'Role' }
export interface SearchHit { path: string; title: string; snippet: string; kind: SearchItem['kind'] }

const KINDS: ReadonlyArray<SearchItem['kind']> = ['Page', 'Question', 'Article', 'Guide', 'Place', 'Role'];

export const tokens = (q: string): string[] => [...new Set((q.toLowerCase().match(/[a-z0-9]{2,}/g) ?? []))].slice(0, 8);

export function searchItems(items: readonly SearchItem[], q: string, limit = 20): SearchHit[] {
  const t = tokens(q);
  if (!t.length) return [];
  const scored: Array<{ i: SearchItem; s: number }> = [];
  for (const i of items) {
    const title = i.title.toLowerCase(), text = i.text.toLowerCase();
    let s = 0;
    for (const w of t) {
      const inTitle = title.includes(w), inText = text.includes(w), inWords = (i.words ?? '').includes(w);
      if (!inTitle && !inText && !inWords) { s = 0; break; }
      s += (inTitle ? 3 : 0) + (inText ? 1 : inWords ? 0.5 : 0);
    }
    if (s > 0) scored.push({ i, s });
  }
  return scored.sort((a, b) => b.s - a.s || KINDS.indexOf(a.i.kind) - KINDS.indexOf(b.i.kind) || a.i.title.localeCompare(b.i.title)).slice(0, limit).map(({ i }) => ({ path: i.path, title: i.title, kind: i.kind, snippet: snippet(i.text, t[0]!) }));
}
/** About 160 characters of the text around the first match, cut on word edges. */
export function snippet(text: string, word: string): string {
  if (text.length <= 160) return text;
  const at = Math.max(0, text.toLowerCase().indexOf(word)), from = Math.max(0, text.lastIndexOf(' ', Math.max(0, at - 60)));
  const cut = text.slice(from, from + 160);
  return `${from > 0 ? '... ' : ''}${cut.slice(0, cut.lastIndexOf(' ') > 100 ? cut.lastIndexOf(' ') : cut.length).trim()}${from + 160 < text.length ? ' ...' : ''}`;
}
