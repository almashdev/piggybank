import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { noSwipeBack } from '@almash/kit/native-app/hold-page';
import { HIT, useTheme } from './theme';
import { usePullHold } from './hold';

/** A value between two ends, moved with a finger. A screen reader moves it by a twentieth with its own swipe up and down. */
export function Slider({ label, text, min, max, value, onChange }: { label: string; text: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const [w, setW] = useState(0), [on, setOn] = useState(false);
  usePullHold(on);
  const nav = useContext(NavigationContext);
  useEffect(() => noSwipeBack(nav), [nav]);   // an iPhone goes back on a sideways drag anywhere on the page
  const now = useRef({ w, min, max, onChange, from: 0 });
  now.current = { ...now.current, w, min, max, onChange };
  const put = (v: number) => onChange(Math.max(min, Math.min(max, Math.round(v))));
  const pan = useMemo(() => {
    const to = (x: number) => { const n = now.current, room = Math.max(1, n.w - HIT); n.onChange(Math.round(n.min + Math.max(0, Math.min(1, (x - HIT / 2) / room)) * (n.max - n.min))); };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => { setOn(true); now.current.from = e.nativeEvent.locationX; to(e.nativeEvent.locationX); },
      onPanResponderMove: (_, g) => to(now.current.from + g.dx), onPanResponderRelease: () => setOn(false), onPanResponderTerminate: () => setOn(false)
    });
  }, []);
  const at = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 1, step = Math.max(1, Math.round((max - min) / 20));
  return (
    <View {...pan.panHandlers} onLayout={(e) => setW(e.nativeEvent.layout.width)} accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min, max, now: value, text }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(e) => put(value + (e.nativeEvent.actionName === 'increment' ? step : -step))} style={{ height: HIT, justifyContent: 'center' }}>
      <View pointerEvents="none" style={{ height: 8, marginHorizontal: HIT / 2 - 14, borderRadius: 4, backgroundColor: c.surface, overflow: 'hidden' }}><View style={{ height: 8, width: `${at * 100}%`, backgroundColor: c.ink }} /></View>
      <View pointerEvents="none" style={{ position: 'absolute', left: HIT / 2 - 14 + at * Math.max(0, w - HIT), width: 28, height: 28, borderRadius: 14, backgroundColor: c.text, borderWidth: 3, borderColor: c.ink }} />
    </View>
  );
}
