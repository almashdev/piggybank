/** How many characters of a tile's figure stand on one line at the least: its longest word. The style sheet sizes the figure
 *  from it (--n, src/app/globals.css), so an amount of any length fits its tile and is never cut or broken. */
export function longestWord(v: unknown): number {
  return typeof v === 'string' || typeof v === 'number' ? Math.max(1, ...String(v).split(/\s+/).map((w) => w.length)) : 4;
}
