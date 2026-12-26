import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Text, View } from 'react-native';
import { radius, space, type, useTheme } from '../../ui/theme';
import { P } from '../../ui/ui';
import type { Block, CardLook } from '../../blocks';
import { pct, topUp, usd } from '../../shared/sums';
import { Choice, Kv } from '../account/parts';
import { CardStage } from './Cards';

// The home page's first screen, in the site's order: the words, the card, the buttons, then the chat that plays a top-up line by line
// (0.5 s, then 0.75 s a line). An amount plays it again. Reduced motion shows everything at once.
type Line = { me?: boolean; body: ReactNode };
const NONE: CardLook[] = [{ key: 'piglet', name: 'Piglet' }];
const AMOUNTS: Array<[string, string]> = ['10000', '50000', '100000'].map((a) => [a, usd(Number(a))]);
function Msg({ m, i }: { m: Line; i: number }) {
  const { c, reduce } = useTheme();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => { if (!reduce) Animated.spring(v, { toValue: 1, delay: 500 + i * 750, friction: 7, tension: 70, useNativeDriver: true }).start(); }, [i, reduce, v]);
  return (
    <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }], alignSelf: m.me ? 'flex-end' : 'flex-start', maxWidth: '85%' }}>
      <View style={{ backgroundColor: m.me ? c.ink : c.surface, paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16, borderBottomRightRadius: m.me ? 4 : 16, borderBottomLeftRadius: m.me ? 16 : 4 }}>
        {typeof m.body === 'string' ? <Text style={{ color: m.me ? c.onInk : c.text, fontSize: type.body, fontWeight: m.me ? '600' : '400' }}>{m.body}</Text> : m.body}
      </View>
    </Animated.View>
  );
}
function ChatDemo({ b }: { b: Extract<Block, { t: 'hero' }> }) {
  const { c } = useTheme();
  const [cents, setCents] = useState('100000'), k = b.quote, q = k ? topUp('target', Number(cents), k.fee_bps) : null;
  const lines: Line[] = !k || !q ? b.chat.map((m) => ({ me: m.who === 'me', body: m.text })) : [{ me: true, body: `I want ${usd(Number(cents))} on my card` },
    { body: <View style={{ gap: space.s, minWidth: 220 }}><Kv rows={[['You send', usd(q.send, true)], [`Fee, ${pct(k.fee_bps)}`, usd(q.fee, true)], ['On your card', usd(q.net, true)]]} /><Text style={{ color: c.text2, fontSize: type.small }}>{`Rate held for ${k.lock_min} minutes`}</Text></View> },
    { me: true, body: 'Sent' }, { body: `${usd(q.net, true)} is on your card.` }];
  return (
    <View style={{ backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.outer, padding: space.l, gap: space.m }}>
      <View><Text style={{ color: c.text, fontSize: type.body, fontWeight: '700' }}>PiggyBank</Text><Text style={{ color: c.text2, fontSize: type.small }}>A top-up, as the bot shows it</Text></View>
      <View key={cents} style={{ gap: 10 }}>{lines.map((m, i) => <Msg key={i} m={m} i={i} />)}</View>
      {k ? <Choice value={cents} options={AMOUNTS} onChange={setCents} /> : null}
    </View>
  );
}
export function Hero({ b, acts }: { b: Extract<Block, { t: 'hero' }>; acts: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.l }}>
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: type.display, fontWeight: '800' }}>{b.title} <Text style={{ color: c.ink }}>{b.em}</Text></Text>
      <CardStage cards={b.cards?.length ? b.cards : NONE} />
      <P quiet>{b.lead}</P>
      {acts}
      <ChatDemo b={b} />
    </View>
  );
}
