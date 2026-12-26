import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { CardArt, CardBack, Frost } from '../../ui/CardArt';
import { Card, P } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { space, type, useTheme } from '../../ui/theme';
import type { CardLook } from '../../blocks';
import { pad3 } from '../../shared/sums';
import { Choice, SwitchLine } from '../account/parts';

/** The card as a picture, at the site's width. */
export const Still = ({ card }: { card: CardLook }) => <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: '100%', maxWidth: 360 }}><CardArt tier={card.key} name={card.name} serial={card.serial} /></View>;

/** The card of the home page: choose one of the three, tap it to turn it over. With reduced motion it changes at once. */
export function CardStage({ cards }: { cards: CardLook[] }) {
  const { c, reduce } = useTheme();
  const [key, setKey] = useState(''), [back, setBack] = useState(false), turn = useRef(new Animated.Value(0)).current;
  const k = cards.find((x) => x.key === key) ?? cards[0]!, facts = k.facts ?? [];
  useEffect(() => { if (reduce) turn.setValue(back ? 1 : 0); else Animated.spring(turn, { toValue: back ? 1 : 0, friction: 8, tension: 60, useNativeDriver: true }).start(); }, [back, reduce, turn]);
  const side = (from: string, to: string) => ({ backfaceVisibility: 'hidden' as const, transform: [{ perspective: 1100 }, { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] }) }] });
  return (
    <View style={{ gap: space.m, alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={back ? `The back of the ${k.name} card. ${facts.map((f) => f.join(': ')).join(', ')}. Turn it over.` : `The ${k.name} card. Turn it over for its details.`} disabled={!facts.length} onPress={() => setBack((b) => !b)} style={{ width: '100%', maxWidth: 416 }}>
        <Animated.View style={side('0deg', '180deg')}><CardArt tier={k.key} name={k.name} serial={k.serial} /></Animated.View>
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, side('180deg', '360deg')]}><CardBack tier={k.key} facts={facts} /></Animated.View>
      </Pressable>
      {cards.length > 1 ? <Choice value={k.key} options={cards.map((x) => [x.key, x.name] as [string, string])} onChange={(v) => { setKey(v); setBack(false); }} /> : null}
      {k.line ? <Text accessibilityLiveRegion="polite" style={{ color: c.text2, fontSize: type.small, textAlign: 'center' }}>{k.line}</Text> : null}
    </View>
  );
}
/** "You hold the switches": the controls to try. Nothing is sent; the card answers. */
export function Controls() {
  const { c, reduce } = useTheme();
  const [on, set] = useState({ freeze: false, online: true, atm: false, abroad: true });
  const row = (k: keyof typeof on, title: string, detail: string) => <View style={{ borderTopWidth: k === 'freeze' ? 0 : 1, borderColor: c.line, paddingVertical: space.s, opacity: on.freeze && k !== 'freeze' ? 0.55 : 1 }}><SwitchLine title={title} detail={detail} on={on[k]} set={(v) => set((o) => ({ ...o, [k]: v }))} /></View>;
  return (
    <Card>
      <CardArt tier="piglet" name="Piglet"><Frost word={on.freeze ? 'Frozen' : null} reduce={reduce} /></CardArt>
      <View>{row('freeze', 'Freeze the card', 'New payments stop at once')}{row('online', 'Online payments', 'Shops, apps and subscriptions')}{row('atm', 'Cash machines', 'Withdrawals')}{row('abroad', 'Foreign shops', 'Payments outside the United States')}</View>
      <Text accessibilityLiveRegion="polite" style={{ color: on.freeze ? '#A9D4F5' : c.ok, fontSize: type.body, fontWeight: '600' }}>{on.freeze ? 'Frozen. Your balance is safe.' : 'Ready to pay'}</Text>
    </Card>
  );
}
/** The numbered card with the number you pick on it. Only numbers that are open today can be picked. */
export function Numbers({ name, free, total }: { name: string; free: number[]; total: number }) {
  const [n, setN] = useState(''), now = n || String(free[Math.floor(free.length / 2)] ?? '');
  return (
    <View style={{ gap: space.m }}>
      <Still card={{ key: 'vault', name, serial: now ? pad3(Number(now)) : null }} />
      {free.length ? <><P quiet>{`${free.length} of ${total} numbers are open. Pick one to see it on the card.`}</P><PickField label="Your number" value={now} options={free.map((x) => [String(x), pad3(x)] as [string, string])} onChange={setN} /></> : <P quiet>Every number has an owner</P>}
    </View>
  );
}
