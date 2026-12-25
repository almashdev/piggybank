import { useEffect, useRef } from 'react';
import { Animated, Easing, Text, View } from 'react-native';
import { radius, space, type, useTheme } from '../../ui/theme';
import type { ChatLine } from '../../blocks';
import { CardFace } from '../account/parts';

const SAMPLE = { design: 'standard', colour: 'pink', nickname: 'Your card', last4: null, exp: null, status: 'active', kind: 'virtual', vault_number: null } as const;

// The home hero of the site: the pink card that floats, and the chat that plays line by line
// (0.5 s, then 0.75 s a line). Reduced motion shows everything at once.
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
    <View style={{ gap: space.xl }}>
      <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: '78%', maxWidth: 320, alignSelf: 'center', marginVertical: space.l, transform: [{ rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-5deg', '-2deg'] }) }, { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }] }}>
        <CardFace c={SAMPLE} />
      </Animated.View>
      <View style={{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.outer + 6, padding: space.l, gap: 10 }} accessibilityLabel="A sample chat with the PiggyBank bot">
        {chat.map((m, i) => <Msg key={i} m={m} i={i} />)}
      </View>
    </View>
  );
}
