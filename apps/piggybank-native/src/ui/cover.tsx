import { createContext, useContext } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FIXED_TEXT, space, useLayout, useTheme } from './theme';
import { Button } from './ui';

// What stands over the app while another app is in front (the app switcher takes its picture then) and while it is locked, so
// no balance or payment shows. A sheet is its own window on the phone, so each sheet draws the same cover.
export type CoverState = { on: boolean; locked: boolean; unlock: () => void; out: () => Promise<void> };
export const CoverCtx = createContext<CoverState>({ on: false, locked: false, unlock: () => {}, out: async () => {} });
export function Cover() {
  const { c } = useTheme();
  const { on, locked, unlock, out } = useContext(CoverCtx);
  const { half, width, edges } = useLayout();
  if (!on && !locked) return null;
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 50, elevation: 50, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', gap: space.l, paddingVertical: space.xl, paddingLeft: half ? width / 2 : edges.left + space.xl, paddingRight: edges.right + (half ? 0 : space.xl) }]}>
      <Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: c.text, fontSize: 30, fontWeight: '800' }}><Text style={{ color: c.ink }}>Piggy</Text>Bank</Text>
      {locked ? <><Text style={{ color: c.text2, fontSize: 16, textAlign: 'center' }}>Locked. Unlock to see your money.</Text><View style={{ width: '100%', maxWidth: 320 }}><View style={{ gap: space.m }}><Button title="Unlock" onPress={unlock} /><Button title="Sign out on this phone" kind="quiet" onPress={out} /></View></View></> : null}
    </View>
  );
}
