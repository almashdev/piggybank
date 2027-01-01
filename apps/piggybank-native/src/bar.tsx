import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { BarFrame, BarProvider, type BarConfig, type BarItem } from '@almash/kit/native-app/bar';
import type { BarAt } from '@almash/kit/native-app/bar-map';
// the kit's own part of a page under its bar: the same module the bar itself uses
import { HeadCtx, ScrollOff } from '@almash/kit/src/native-app/rn/bar-head.ts';
import { mapFor } from './bar-map';
import { useLayout } from './ui/theme';

// The bar at the top of every screen (kit native-app/bar, REQ-112): the system's own on an iPhone, drawn on Android. bar-map.ts says
// which buttons a screen has, the frame of the app (shell.tsx) what they do, and nav.tsx puts every page in one.
export type Push = (name: string, params?: Record<string, unknown>) => void;
/** What the buttons of a screen do. `push` opens a page where a row of that screen would. */
export type Buttons = (at: BarAt, push: Push) => Record<string, BarItem | null>;
export const ButtonsCtx = createContext<Buttons>(() => ({}));

/** One screen under its bar. Each has a way back of its own, as two pages can stand side by side. */
export function ScreenBar({ at, title, back, deep, push, children }: { at: BarAt; title: string; back: () => void; /** there is something to go back to */ deep: boolean; push: Push; children: ReactNode }) {
  const make = useContext(ButtonsCtx);
  const buttons = useCallback((where: BarAt) => make(where, push), [make, push]);
  const own = buttons(at), lead = 'tab' in at ? !!own.portals : deep, map = mapFor(useLayout().column, lead, !!own.alerts?.badge);
  const bar = useMemo<BarConfig>(() => ({ map, buttons, back, canGoBack: () => deep, clear: true }), [map, buttons, back, deep]);
  return <BarProvider bar={bar}><BarFrame at={at} title={title}>{children}</BarFrame></BarProvider>;
}
/** True for the one list or page the bar follows: its search and its buttons stand in the bar. */
export function useUnderBar(): boolean { return !!useContext(HeadCtx) && !useContext(ScrollOff); }
