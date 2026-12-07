import { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { radius, space, type, useTheme } from '@almash/kit/native-app/theme';
import type { ChatLine } from '../../blocks';

// The home hero of the site: the logo that draws itself, the pink card that floats, and the chat that plays line by line
// (0.5 s, then 0.75 s a line). Reduced motion shows everything at once.
function Logo() {
  const { c, reduce } = useTheme();
  const a = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => { if (!reduce) Animated.timing(a, { toValue: 1, duration: 720, delay: 150, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: true }).start(); }, [a, reduce]);
  const st = { opacity: a, transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] };
  return (
    <Animated.View accessibilityElementsHidden style={[{ width: 56, height: 56 }, st]}>
      <View style={{ position: 'absolute', left: 6, top: 14, width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: c.ink }} />
      <View style={{ position: 'absolute', left: 32, top: 2, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: c.accent }} />
      <View style={{ position: 'absolute', left: 18, top: 32, width: 12, height: 8, borderRadius: 6, borderWidth: 2, borderColor: c.ink2 }} />
    </Animated.View>
  );
}

function Msg({ m, i }: { m: ChatLine; i: number }) {
  const { c, reduce } = useTheme();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => { if (!reduce) Animated.spring(v, { toValue: 1, delay: 500 + i * 750, friction: 7, tension: 70, useNativeDriver: true }).start(); }, [i, reduce, v]);
  const me = m.who === 'me', person = m.who === 'person';
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }], alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
      <View style={{ backgroundColor: me ? c.ink : person ? 'rgba(255,210,63,0.14)' : c.surface, borderWidth: person ? 1 : 0, borderColor: 'rgba(255,210,63,0.4)', paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16, borderBottomRightRadius: me ? 4 : 16, borderBottomLeftRadius: me ? 16 : 4 }}>
        <Text style={{ color: me ? c.onInk : c.text, fontSize: type.body, fontWeight: me ? '600' : '400' }}>{person ? <Text style={{ color: c.accentInk, fontWeight: '700' }}>A person </Text> : null}{person ? m.text.replace(/^A person /, '') : m.text}</Text>
      </View>
    </Animated.View>
  );
}

export function Hero({ chat }: { chat: ChatLine[] }) {
  const { c, reduce } = useTheme();
  const float = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const l = Animated.loop(Animated.sequence([Animated.timing(float, { toValue: 1, duration: 3500, easing: Easing.inOut(Easing.ease), useNativeDriver: true }), Animated.timing(float, { toValue: 0, duration: 3500, easing: Easing.inOut(Easing.ease), useNativeDriver: true })]));
    l.start();
    return () => l.stop();
  }, [float, reduce]);
  return (
    <View style={{ gap: space.l }}>
      <Logo />
      <View style={{ height: 150, alignItems: 'flex-end' }} accessibilityElementsHidden>
        <Animated.View style={{ width: 220, aspectRatio: 1.586, borderRadius: 18, padding: 14, justifyContent: 'space-between', backgroundColor: '#D81B78', borderWidth: 1, borderColor: c.ink, transform: [{ rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['7deg', '3deg'] }) }, { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }) }] }}>
          <View style={{ width: 34, height: 25, borderRadius: 6, backgroundColor: c.accent }} />
          <View style={{ position: 'absolute', right: 16, top: 14, width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: 'rgba(255,255,255,0.85)' }} />
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 17 }}>PiggyBank</Text>
        </Animated.View>
      </View>
      <View style={{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.outer + 6, padding: space.l, gap: 10 }} accessibilityLabel="A sample chat with the PiggyBank bot">
        {chat.map((m, i) => <Msg key={i} m={m} i={i} />)}
      </View>
    </View>
  );
}
