import { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View, type LayoutChangeEvent } from 'react-native';
import { Pressy } from '@almash/kit/native-app/ui';
import { radius, space, type, useTheme } from '@almash/kit/native-app/theme';
import { signatureDataUrl, SIG_H, SIG_W, type Pt } from '../../png';

/** The site's signature pad: draw with a finger. The strokes become a PNG in plain code (src/png.ts), as the site's `drawn` field. */
export function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const { c } = useTheme();
  const [strokes, setStrokes] = useState<Pt[][]>([]);
  const size = useRef({ w: 300, h: 144 });
  const live = useRef<Pt[][]>([]);
  const finish = (s: Pt[][]) => {
    const k = SIG_W / size.current.w;
    onChange(signatureDataUrl(s.map((st) => st.map((p) => ({ x: p.x * k, y: p.y * (SIG_H / size.current.h) })))));
  };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { live.current = [...live.current, [{ x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }]]; setStrokes(live.current); },
    onPanResponderMove: (e) => {
      const cur = live.current[live.current.length - 1]; if (!cur) return;
      live.current = [...live.current.slice(0, -1), [...cur, { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }]]; setStrokes(live.current);
    },
    onPanResponderRelease: () => finish(live.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const clear = () => { live.current = []; setStrokes([]); onChange(null); };
  return (
    <View style={{ gap: space.s }}>
      <Text style={{ color: c.text2, fontSize: type.small, fontWeight: '600' }}>Draw your signature</Text>
      <View accessibilityLabel="Signature box. Draw with your finger." onLayout={(e: LayoutChangeEvent) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }} {...pan.panHandlers}
        style={{ height: 144, backgroundColor: '#FFFFFF', borderRadius: radius.inner, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
        {strokes.map((st, i) => st.map((p, j) => {
          const a = st[j - 1] ?? p, len = Math.hypot(p.x - a.x, p.y - a.y), ang = Math.atan2(p.y - a.y, p.x - a.x);
          return <View key={`${i}-${j}`} pointerEvents="none" style={{ position: 'absolute', left: (p.x + a.x) / 2 - len / 2 - 1.5, top: (p.y + a.y) / 2 - 1.5, width: len + 3, height: 3, borderRadius: 1.5, backgroundColor: '#111111', transform: [{ rotate: `${ang}rad` }] }} />;
        }))}
      </View>
      <Pressy onPress={clear} label="Draw again"><Text style={{ color: c.ink, fontSize: type.small, fontWeight: '600' }}>{strokes.length ? 'Signature drawn. Draw again' : 'Sign in the box above.'}</Text></Pressy>
    </View>
  );
}
