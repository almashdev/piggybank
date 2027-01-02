// Reads the list of things on the screen that AXe gives (pure, tested in src/sim.test.ts): where to put the finger for a name, and
// whether the page shows an error.
const flat = (nodes) => nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);
const size = (tree) => tree[0]?.frame ?? { width: 0, height: 0 };
const names = (n, want, more = false) => { const l = n.AXLabel ?? ''; return l === want || l.startsWith(more ? want : `${want}, `) || l.startsWith(`${want}. `); };   // "Inbox, 3 new"

/** The middle of the thing called `want`, or null. `field`: a box to type in, not its label; an empty one can be called its label with its hint behind it. `tab`: the one nearest the left or the
 *  bottom edge, where the tabs stand, not a title with the same word. */
export function spot(tree, want, { field = false, tab = false } = {}) {
  const { width, height } = size(tree);
  const mid = (n) => ({ x: Math.round(n.frame.x + n.frame.width / 2), y: Math.round(n.frame.y + n.frame.height / 2) });
  const on = flat(tree).filter((n) => n.frame && n.frame.width > 0 && n.type !== 'Application' && n.enabled !== false && names(n, want, field)).filter((n) => { const m = mid(n); return m.x > 0 && m.y > 0 && m.x < width && m.y < height; });
  const isField = (n) => /Text(Field|Area|View)|SecureText/i.test(`${n.type} ${n.role}`), words = (n) => /StaticText|Heading/i.test(`${n.type} ${n.role}`);
  if (field) { const f = on.filter(isField).at(-1); return f ? { ...mid(f), value: typeof f.AXValue === 'string' ? f.AXValue : '', bottom: Math.round(f.frame.y + f.frame.height) } : null; }
  if (tab) { const edge = (n) => { const m = mid(n); return Math.min(m.x, height - m.y); }; const t = on.sort((a, b) => edge(a) - edge(b))[0]; return t ? mid(t) : null; }
  const t = on.filter((n) => !words(n)).at(-1) ?? on.at(-1);
  return t ? mid(t) : null;
}
const BAD = /did not open|not in the app yet|Page not found|No connection|Something went wrong(?!\?)|Too many tries|Sign in again|session on this phone has ended|undefined|NaN|\[object/;
/** The first words of an error on this page, or null. The team's list of website faults quotes errors ("TypeError: x is undefined"): that is data. */
export const trouble = (tree) => { for (const n of flat(tree)) for (const t of [n.AXLabel, n.AXValue]) if (typeof t === 'string' && BAD.test(t.replace(/\w+Error: .*/s, ''))) return t.slice(0, 120); return null; };
/** Everything the screen says, one line for each thing. */
export const words = (tree) => flat(tree).flatMap((n) => [n.AXLabel, n.AXValue]).filter((t) => typeof t === 'string').join('\n');
/** The middle of the page, a drag of half its height: a finger that moves the list up. */
export const drag = (tree) => { const { width, height } = size(tree); return [Math.round(width * 0.6), Math.round(height * 0.7), Math.round(width * 0.6), Math.round(height * 0.3)]; };
/** The iPhone Duo's list of things with its real size: AXe can still give the other screen's after a fold (Jan 2: 466 wide on the open phone, so nothing in the right half was
 *  found and the finger moved the left list). `shape`: how it was last folded and turned. */
export const sized = (tree, shape) => {
  const how = shape.find(([h]) => h !== 'rotate')?.[0]; if (!how || !tree[0]?.frame) return tree;
  const [width, height] = how === 'close' ? [466, 678] : shape.some(([h, to]) => h === 'rotate' && to === 'portrait') ? [669, 951] : [951, 669];
  return [{ ...tree[0], frame: { ...tree[0].frame, width, height } }, ...tree.slice(1)];
};
/** Where a tab of the iPhone Duo stands, in points: along the bottom when folded (466 by 678, 84 free at the right), down the left side
 *  when open (951 by 669). The app gives each tab the same room (src/shell.tsx). */
export const tabSpot = (open, i, n) => (open ? { x: 46, y: 47 + i * 62 } : { x: Math.round(((466 - 84) / n) * (i + 0.5)), y: 618 });
/** The number of the iPhone Duo's inner screen in the list that simctl prints, or null. */
export const innerScreen = (said) => said.match(/--display=(\d+)[^\n]*\(primary-1\)/)?.[1] ?? null;
