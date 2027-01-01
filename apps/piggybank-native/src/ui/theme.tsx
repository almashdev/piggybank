import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeProvider as KitTheme, type BrandTheme } from '@almash/kit/native-app/theme';
import { colors, type Colors } from '../theme';
import { frameOf, type Edges, type Frame } from './frame';

// The app's own copy of the kit theme (native-app/rn/theme.tsx): dark only, as the site, and with the width classes the
// tablet layout needs. Same names and sizes as the kit's, so a screen reads the same in both.
export const motion = { t1: 120, t2: 200, t3: 240, stagger: 40 } as const;
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 40 } as const;
export const radius = { outer: 20, pad: 6, inner: 12 } as const;
export const HIT = 44;
/** Text sizes; inputs are 16 or more so iOS never zooms. */
export const type = { small: 13, body: 16, input: 16, h3: 17, h2: 20, h1: 26, display: 34 } as const;
/** Text that sits in a fixed bar (tabs, the card face) grows only this much. Everything else follows the phone's text size. */
export const FIXED_TEXT = 1.25;

// The kit's own parts (the upload tray, the photo picker, the live map) read the kit's theme and stop without one: they get the same colours and corners.
const kit: BrandTheme = { name: 'PiggyBank', light: colors, dark: colors, look: { corner: radius.outer, inner: radius.inner } };
const Ctx = createContext<{ c: Colors; reduce: boolean }>({ c: colors, reduce: false });
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const s = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => s.remove();
  }, []);
  return <Ctx.Provider value={{ c: colors, reduce }}><KitTheme theme={kit}>{children}</KitTheme></Ctx.Provider>;
}
export const useTheme = () => useContext(Ctx);

/** How wide the page around this part is, when it is one half of the window (src/nav.tsx). */
export const PaneWidth = createContext<number | null>(null);
/** The window's layout (src/ui/frame.ts), read again whenever the window changes. `column`: how wide this page is; `columns`: it has room for two. */
export function useLayout(): Frame & { width: number; height: number; edges: Edges; columns: boolean; column: number } {
  const { width, height } = useWindowDimensions();
  const edges = useSafeAreaInsets(), pane = useContext(PaneWidth);
  const f = frameOf(width, height, edges), column = pane ?? f.room;
  return { ...f, width, height, edges, column, columns: column >= 740 };
}
