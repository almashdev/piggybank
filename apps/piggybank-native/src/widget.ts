import { hasWidget } from './flags';
import { snapshot, type Snap } from './widget-data';
import type { Home } from './account';

// Hands the home screen widget its snapshot. The widget is in the build only with PB_WIDGET=1 (app.config.js), because its shared
// storage can be proved only with a signed build. The snapshot never holds the sign-in token or a card number.
type Store = { set: (json: string) => void };
let store: Store | null | undefined;
function open(): Store | null {
  if (!hasWidget) return null;
  if (store !== undefined) return store;
  try {
    store = (require('expo-modules-core') as { requireNativeModule: (n: string) => Store }).requireNativeModule('CardWidget');
  } catch { store = null; }
  return store;
}
const put = (s: Snap) => { try { open()?.set(JSON.stringify(s)); } catch { /* the widget keeps its last words */ } };
export const updateWidget = (h: Home, showBalance: boolean): void => put(snapshot(h, showBalance));
export const clearWidget = (): void => put(snapshot(null, false));
