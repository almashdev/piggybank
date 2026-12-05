import { checkItems, type Item } from '../../../packages/kit/src/search/rank.ts';
import type { SearchItem } from './index-items.ts';

export const GROUPS = { pages: 'Pages', questions: 'Questions', guides: 'Coins and comparisons', roles: 'Open roles' } as const;
const KEY: Record<SearchItem['kind'], keyof typeof GROUPS> = { Page: 'pages', Question: 'questions', Guide: 'guides', Role: 'roles' };

/** The header search dialog's list: the same items the /search page matches, in the kit's shape. A question links to the
 *  FAQ page with its own title; the first line of its answer is what the dialog shows. */
export function dialogItems(items: readonly SearchItem[]): Item[] {
  const out: Item[] = items.map((i) => ({ t: i.title, s: i.text.slice(0, 90), h: i.path, g: KEY[i.kind] }));
  const seen = new Set<string>();
  const unique = out.filter((i) => { const k = `${i.h} ${i.t}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const bad = checkItems(unique, GROUPS);
  if (bad.length) throw new Error(`search list: ${bad.join('; ')}`);
  return unique;
}
