import { createContext, useCallback, useContext, useState, type ComponentType, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { HIT, space, type, useTheme } from '@almash/kit/native-app/theme';
import { Pressy } from '@almash/kit/native-app/ui';

// A small stack inside each tab: any screen calls push('Name', params) and the Back bar returns. Screens register by name
// in src/screens/<area>/index.ts, so one screen is one file and no screen imports another's file to open it.
type Entry = { name: string; params: Record<string, unknown> };
type Nav = { push: (name: string, params?: Record<string, unknown>) => void; pop: () => void; reset: () => void };
const Ctx = createContext<Nav>({ push: () => {}, pop: () => {}, reset: () => {} });
export const useNav = () => useContext(Ctx);
export type ScreenMap = Record<string, ComponentType<any>>;
let registry: ScreenMap = {};
export const registerScreens = (m: ScreenMap) => { registry = { ...registry, ...m }; };

/** A tab's content: the root screen, with pushed screens over it. */
export function Stack({ root }: { root: ReactNode }) {
  const { c } = useTheme();
  const [stack, setStack] = useState<Entry[]>([]);
  const push = useCallback((name: string, params: Record<string, unknown> = {}) => setStack((s) => [...s, { name, params }]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const reset = useCallback(() => setStack([]), []);
  const top = stack[stack.length - 1];
  const Screen = top ? registry[top.name] : null;
  return (
    <Ctx.Provider value={{ push, pop, reset }}>
      <View style={{ flex: 1 }}>
        {top ? (
          <Pressy label="Back" onPress={pop}>
            <View style={{ minHeight: HIT, justifyContent: 'center', paddingHorizontal: space.l, borderBottomWidth: 1, borderColor: c.line }}>
              <Text style={{ color: c.ink, fontSize: type.body, fontWeight: '600' }}>{'‹ Back'}</Text>
            </View>
          </Pressy>
        ) : null}
        <View style={{ flex: 1 }}>{Screen ? <Screen key={stack.length} {...top!.params} /> : root}</View>
      </View>
    </Ctx.Provider>
  );
}
