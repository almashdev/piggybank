// How the app lays itself out in a window of any size (pure, tested). It reads only the window and the parts of it the phone
// keeps for itself (a camera strip, a home bar): never the kind of device or which way it is held, so a folding iPhone, an iPad
// beside another app and a phone on its side all follow the same rules. The website has the same breaks.
export type Edges = { left: number; right: number; top: number; bottom: number };
export type Frame = {
  /** Where the tabs stand: a bar at the bottom, a narrow column of icons, or a side bar with names. */
  tabs: 'bar' | 'rail' | 'side';
  /** How wide the tabs at the left are (0 with a bar), without the edge the phone keeps free. */
  nav: number;
  /** What is left for pages, side by side, without the edges the phone keeps free. */
  room: number;
  /** Two halves: a list and what was chosen in it. */
  two: boolean;
  /** How wide the left half is. */
  list: number;
  /** How wide the part at the right of it is, with the edge the phone keeps free at the window's side: it reaches to that side. */
  side: number;
  /** The middle of the window may be a fold: dialogs stand in the right half, so no button lies in it. */
  half: boolean;
};
export const RAIL = 84, SIDE = 232, WIDE = 768;
export function frameOf(width: number, height: number, e: Edges): Frame {
  const free = width - e.left - e.right;
  const low = height < 500 && free >= 560;   // a phone on its side: a bar at the bottom would take a fifth of the page
  const tabs = free >= 1180 && !low ? 'side' : free >= WIDE || low ? 'rail' : 'bar';
  const nav = tabs === 'side' ? SIDE : tabs === 'rail' ? RAIL : 0;
  const room = free - nav, two = room >= 740, list = Math.min(400, Math.round(room / 2));
  // on an open iPhone Duo the two halves meet in the middle of the window, which is where it folds
  return { tabs, nav, room, two, list, side: room - list + e.right, half: two && width > height && free < 1100 };
}
