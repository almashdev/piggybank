import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Animated, AppState, Pressable, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as SecureStore from 'expo-secure-store';
import { Bullet, Button, H2, P, Pressy, success } from '../../ui/ui';
import { radius, space, type, useTheme } from '../../ui/theme';
import { LIVES, RULES, START, fallMs, labelOf, sample, step, type Game, type Move, type Route } from '../../shared/lanes';
import { CoinDot } from './Coin';

// "Right network", the free game of /play, with the site's rules (shared/lanes.ts): a coin falls with its network on it, and it must land in the
// lane of that network. Tap a lane; tap the lane it is already in to drop it. With reduced motion nothing falls: picking a lane is the move.
const KEEP = 'piggybank.lanes', TALL = 420, GATE = 58, COIN = 96;
/** A coin that lands: it sinks into its gate with its points, or bounces off the wrong one. */
function Landed({ symbol, ok, gain }: { symbol: string; ok: boolean; gain: number }) {
  const { c } = useTheme(), t = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.timing(t, { toValue: 1, duration: ok ? 600 : 480, useNativeDriver: true }); a.start(); return () => a.stop(); }, [t, ok]);
  const move = ok ? t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 66, 66] }) : t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, -34, 20] });
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, width: '100%', bottom: GATE + 4, alignItems: 'center' }}>
    {ok ? <Animated.Text style={{ position: 'absolute', bottom: 58, color: c.accent, fontSize: 22, fontWeight: '800', opacity: t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0] }), transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [24, -26] }) }] }}>{`+${gain}`}</Animated.Text> : null}
    <Animated.View style={{ opacity: ok ? 1 : t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 1, 0] }), transform: [{ translateY: move }] }}><CoinDot symbol={symbol} size={58} /></Animated.View></View>;
}
export function RightNetwork({ routes }: { routes: Route[] }) {
  const { c, reduce: calm } = useTheme();
  const label = (n: string) => labelOf(routes, n);
  const [s, go] = useReducer(useCallback((g: Game, a: Move): Game => step(routes, g, a, Math.random), [routes]), START);
  const [best, setBest] = useState(0), [w, setW] = useState(0), y = useRef(new Animated.Value(0)).current, at = useRef(0), rush = useRef(false);
  useEffect(() => { void SecureStore.getItemAsync(KEEP).then((v) => setBest(Number(v) || 0)).catch(() => undefined); }, []);
  useEffect(() => { const l = AppState.addEventListener('change', (v) => { if (v !== 'active') go({ t: 'pause' }); }); return () => l.remove(); }, []);
  const last = s.hit?.n;
  useEffect(() => { if (!s.hit) return; if (s.hit.ok) success(); else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}); }, [last]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (s.phase === 'over' && s.score > best) { setBest(s.score); void SecureStore.setItemAsync(KEEP, String(s.score)).catch(() => undefined); } }, [s.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = s.coin?.n, ms = fallMs(s.saved), on = s.phase === 'on';
  useEffect(() => { at.current = 0; rush.current = false; y.setValue(0); }, [n, y]);   // a new coin starts at the top
  useEffect(() => {
    if (!on || calm || n === undefined) return;
    let raf = 0, t = performance.now();
    const frame = (now: number) => {
      at.current = Math.min(1, at.current + (Math.min(50, now - t) / ms) * (rush.current ? 7 : 1)); t = now;
      y.setValue(at.current * (TALL - COIN - GATE - 16));
      if (at.current >= 1) go({ t: 'land' }); else raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [on, n, ms, calm, y]);
  const before = s.phase === 'ready' ? sample(routes) : [], show = s.lanes.length ? s.lanes : sample(routes).map((r) => r.network);
  const lane = (i: number) => { if (!on) return; if (calm) { go({ t: 'lane', at: i }); go({ t: 'land' }); } else if (i === s.at) rush.current = true; else { Haptics.selectionAsync().catch(() => {}); go({ t: 'lane', at: i }); } };
  const gate = (i: number) => (s.hit?.lane === i && !s.hit.moved && s.phase !== 'ready' ? (s.hit.ok ? '#1D6B3C' : '#8A2433') : c.surface);
  return (
    <View style={{ gap: space.s, width: '100%', maxWidth: 416 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.m, minHeight: 56 }}>
        <Text style={{ color: c.text2, fontSize: type.body }}><Text style={{ color: c.text, fontWeight: '700' }}>{s.score}</Text> points</Text>
        <Text style={{ color: c.text2, fontSize: type.body }}>Record <Text style={{ color: c.text, fontWeight: '700' }}>{Math.max(best, s.score)}</Text></Text>
        <View accessible accessibilityLabel={`${s.lives} ${s.lives === 1 ? 'life' : 'lives'} left`} style={{ flexDirection: 'row', gap: 5, marginLeft: 'auto' }}>{Array.from({ length: LIVES }, (_, i) => <View key={i} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: i < s.lives ? c.ink : c.line }} />)}</View>
        {on || s.phase === 'paused' ? <Pressy label={on ? 'Pause' : 'Go on'} onPress={() => go({ t: on ? 'pause' : 'resume' })}><Text style={{ color: c.ink, fontSize: type.body, fontWeight: '600' }}>{on ? 'Pause' : 'Go on'}</Text></Pressy> : null}
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height: TALL, flexDirection: 'row', borderWidth: 1, borderColor: c.line, borderRadius: radius.outer, backgroundColor: c.card, overflow: 'hidden' }}>
        {show.map((x, i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Lane ${i + 1}: ${label(x)}`} disabled={!on} onPress={() => lane(i)} style={{ flex: 1, justifyContent: 'flex-end', padding: 6, overflow: 'hidden', borderLeftWidth: i ? 1 : 0, borderColor: c.line, backgroundColor: on && !calm && s.at === i ? 'rgba(255,255,255,0.05)' : 'transparent' }}>
            {before[i] ? <View style={{ position: 'absolute', top: [34, 84, 52][i], left: 0, right: 0, alignItems: 'center' }}><CoinDot symbol={before[i].symbol} size={58} /></View> : null}
            {s.hit?.lane === i && !s.hit.moved && !calm ? <Landed key={s.hit.n} symbol={s.hit.symbol} ok={s.hit.ok} gain={s.hit.gain} /> : null}
            <View style={{ minHeight: GATE - 8, alignItems: 'center', justifyContent: 'center', padding: 4, borderRadius: radius.inner, borderTopWidth: 4, borderColor: '#050507', backgroundColor: gate(i) }}><Text maxFontSizeMultiplier={1.25} style={{ color: c.text, fontSize: 14, fontWeight: '600', textAlign: 'center' }}>{label(x)}</Text></View>
          </Pressable>
        ))}
        {s.coin && s.phase !== 'over' ? <Animated.View pointerEvents="none" style={{ position: 'absolute', top: calm ? TALL * 0.3 : 8, left: ((calm ? 1 : s.at) * w) / 3, width: w / 3, height: COIN, alignItems: 'center', gap: 4, transform: [{ translateY: y }] }}><CoinDot symbol={s.coin.symbol} size={58} /><Text maxFontSizeMultiplier={1.25} numberOfLines={2} style={{ paddingHorizontal: space.s, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(11,11,16,0.85)', color: c.text, fontSize: 13, textAlign: 'center' }}><Text style={{ fontWeight: '800' }}>{s.coin.symbol}</Text>{` on ${label(s.coin.network)}`}</Text></Animated.View> : null}
        {on ? null : <View style={{ position: 'absolute', top: s.phase === 'ready' ? undefined : 0, left: 0, width: '100%', bottom: s.phase === 'ready' ? GATE + 8 : 0, alignItems: 'center', justifyContent: 'center', gap: space.m, padding: space.xl, backgroundColor: s.phase === 'ready' ? 'transparent' : 'rgba(11,11,16,0.86)' }}>
          {s.phase === 'over' ? <Text style={{ color: c.accent, fontSize: 64, fontWeight: '800' }}>{s.score}</Text> : null}
          <Text style={{ color: c.text, fontSize: type.h3, lineHeight: 24, textAlign: 'center', maxWidth: 272 }}>{s.phase === 'over' ? `${s.saved} ${s.saved === 1 ? 'coin' : 'coins'} on the right network.` : s.phase === 'paused' ? 'Paused' : 'Every coin travels on one network. Send it into the right lane.'}</Text>
          <Button title={s.phase === 'over' ? 'Play again' : s.phase === 'paused' ? 'Go on' : 'Play'} onPress={() => go({ t: s.phase === 'paused' ? 'resume' : 'start' })} />
        </View>}
      </View>
      <View accessibilityLiveRegion="polite" style={{ minHeight: 46 }}><P quiet>{s.phase === 'ready' ? 'Tap a lane. Tap the same lane again to drop the coin.' : s.say}</P></View>
      <H2>How it goes</H2>
      {RULES.map((r) => <Bullet key={r} mark={'\u2713'}>{r}</Bullet>)}
    </View>
  );
}
