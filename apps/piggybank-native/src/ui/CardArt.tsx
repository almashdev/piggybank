import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Ellipse, G, Circle, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { PIG } from '../shared/pig';
import { Icon } from '../icons';
import { FIXED_TEXT } from './theme';

// The card as the website draws it (features/site/hero/CardArt.tsx and .pc in public.css): the pig pressed into the surface, the coin slot
// on its head, the chip. One drawing with no picture file: the box is 100 units wide, so a number here is a percent of the card's width.
// The colours are the website's oklch gradients worked out as hex. Grey and white are colours a virtual card can have in an account.
type Look = { from: [number, number]; to: [number, number]; stops: Array<[number, string]>; back: [string, string]; hi: string; lo: string; ink: string; steel?: boolean };
const WAY = { from: [3.7, -4.7], to: [96.3, 67.7] } as const, ACROSS = { from: [-3.9, 9.7], to: [103.9, 53.3] } as const;
const LOOKS: Record<string, Look> = {
  piglet: { ...pair(WAY), stops: [[0, '#FFA3D0'], [0.21, '#FF7EBD'], [0.42, '#FE53AA'], [0.71, '#DD348B'], [1, '#BC076D']], back: ['#C62B7A', '#970056'], hi: 'rgba(255,255,255,0.5)', lo: 'rgba(120,8,62,0.55)', ink: '#FFFFFF' },
  truffle: { ...pair(WAY), stops: [[0, '#2F2C34'], [1, '#0B0A0F']], back: ['#2F2C34', '#0B0A0F'], hi: 'rgba(255,255,255,0.2)', lo: 'rgba(0,0,0,0.75)', ink: '#FFFFFF' },
  vault: { ...pair(ACROSS), stops: [[0, '#5F636A'], [0.24, '#2A2E34'], [0.46, '#70757C'], [0.7, '#23272C'], [1, '#4F5359']], back: ['#393D44', '#21242A'], hi: 'rgba(255,255,255,0.55)', lo: 'rgba(0,0,0,0.6)', ink: '#F6F7FA', steel: true },
  grey: { ...pair(WAY), stops: [[0, '#85858C'], [1, '#54555B']], back: ['#54555B', '#3A3B40'], hi: 'rgba(255,255,255,0.4)', lo: 'rgba(0,0,0,0.4)', ink: '#FFFFFF' },
  white: { ...pair(WAY), stops: [[0, '#FFFFFF'], [1, '#DCDCE3']], back: ['#DCDCE3', '#C4C4CC'], hi: 'rgba(255,255,255,0.95)', lo: 'rgba(60,60,75,0.28)', ink: '#111116' }
};
function pair(w: { from: readonly [number, number]; to: readonly [number, number] }): Pick<Look, 'from' | 'to'> { return { from: [...w.from], to: [...w.to] }; }
const look = (tier: string): Look => LOOKS[tier] ?? LOOKS.truffle!;
const H = 100 / 1.586;
const BRUSH = Array.from({ length: 80 }, (_, i) => `M${(i * 1.25 + 0.4).toFixed(2)} 0V${H.toFixed(1)}`).join('');   // the brushed steel of the Vault

function Pig({ stroke, x = 0, y = 0, w = 2.6 }: { stroke: string; x?: number; y?: number; w?: number }) {
  return <G transform={`translate(${x} ${y})`} fill="none" stroke={stroke} strokeWidth={w} strokeLinejoin="round"><Path d={PIG.ears} /><Path d={PIG.head} /><Path d={PIG.snout} /><Ellipse cx="88" cy="129" rx="5" ry="9" /><Ellipse cx="112" cy="129" rx="5" ry="9" /><Circle cx="66" cy="93" r="6" /><Circle cx="134" cy="93" r="6" /></G>;
}
const Frame = ({ children }: { children: ReactNode }) => <View style={{ width: '100%', aspectRatio: 1.586, borderRadius: 17, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>{children}</View>;

/** The front. With `name` it is the card on the site: PiggyBank and the tier's name, and a number on a Vault. In an account `quiet` keeps the
 *  pig behind the words, and the words are the children. */
export function CardArt({ tier, name, serial, quiet, children }: { tier: string; name?: string; serial?: string | null; quiet?: boolean; children?: ReactNode }) {
  const k = look(tier), id = useId().replace(/[^A-Za-z0-9]/g, ''), url = (n: string) => `url(#${id}${n})`;
  return (
    <Frame>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Defs>
          <LinearGradient id={`${id}s`} gradientUnits="userSpaceOnUse" x1={k.from[0]} y1={k.from[1]} x2={k.to[0]} y2={k.to[1]}>{k.stops.map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}</LinearGradient>
          <LinearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">{(k.steel ? ['#EEF0F4', '#A9AFBA', '#DFE2E8'] : ['#F7E2A0', '#D2A73C', '#F3D987']).map((c, i) => <Stop key={i} offset={[0, 0.55, 1][i]} stopColor={c} />)}</LinearGradient>
          <RadialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx="50" cy="12" r="50"><Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.12} /><Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} /></RadialGradient>
          {tier === 'truffle' ? <RadialGradient id={`${id}w`} gradientUnits="userSpaceOnUse" cx="85" cy="0" r="66"><Stop offset="0" stopColor="#513241" stopOpacity={1} /><Stop offset="1" stopColor="#513241" stopOpacity={0} /></RadialGradient> : null}
        </Defs>
        <Rect width="100" height={H} fill={url('s')} />
        {tier === 'truffle' ? <Rect width="100" height={H} fill={url('w')} /> : null}
        {k.steel ? <Path d={BRUSH} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={0.4} /> : null}
        <G transform="translate(43 -1) scale(0.33)" opacity={quiet ? 0.45 : 1}><Pig stroke={k.lo} x={1.6} y={1.9} /><Pig stroke={k.hi} x={-1.1} y={-1.3} /><Pig stroke="rgba(255,255,255,0.1)" w={1.4} /></G>
        <Rect x="68.8" y="17.9" width="14" height="2.2" rx="1.1" fill={k.hi} /><Rect x="68.8" y="17.6" width="14" height="2.2" rx="1.1" fill="#08060A" />
        <G transform="translate(7 21)"><Rect width="12" height="9.27" rx="1.8" fill={url('c')} /><Path transform="scale(0.2727)" d="M0 11h15M0 23h15M29 11h15M29 23h15M15 0v34M29 0v34M15 17h14" fill="none" stroke="rgba(70,45,0,0.5)" strokeWidth={1.4} /></G>
        <Path transform="translate(21 22.6) scale(0.25)" d="M6 8.5a7 7 0 0 1 0 7M10 6a11 11 0 0 1 0 12M14 3.5a15 15 0 0 1 0 17" fill="none" stroke={k.ink} strokeOpacity={0.75} strokeWidth={1.8} strokeLinecap="round" />
        <Rect width="100" height={H} fill={url('g')} />
        <SvgText x="7" y="11.4" fontSize="6.4" fontWeight="800" letterSpacing={-0.15} fill={k.ink}>PiggyBank</SvgText>
        {name ? <SvgText x="7" y={H - 7} fontSize="4.4" fontWeight="600" fill={k.ink}>{serial ? `${name} ${serial}` : name}</SvgText> : null}
      </Svg>
      {children}
    </Frame>
  );
}
/** The back: the stripe and four facts of the tier. */
export function CardBack({ tier, facts }: { tier: string; facts: Array<[string, string]> }) {
  const k = look(tier), id = useId().replace(/[^A-Za-z0-9]/g, '');
  return (
    <Frame>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none">
        <Defs><LinearGradient id={id} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={k.back[0]} /><Stop offset="1" stopColor={k.back[1]} /></LinearGradient></Defs>
        <Rect width="100" height={H} fill={`url(#${id})`} /><Rect y={H * 0.09} width="100" height={H * 0.17} fill="#0A090D" />
      </Svg>
      <View style={{ position: 'absolute', left: '7%', right: '7%', top: '32%', bottom: '6%', flexDirection: 'row', flexWrap: 'wrap', alignContent: 'space-around' }}>
        {facts.map(([a, b]) => <View key={a} style={{ width: '50%' }}><Text maxFontSizeMultiplier={1} style={{ color: k.ink, opacity: 0.88, fontSize: 13 }}>{a}</Text><Text maxFontSizeMultiplier={1} numberOfLines={1} adjustsFontSizeToFit style={{ color: k.ink, fontSize: 20, fontWeight: '700' }}>{b}</Text></View>)}
      </View>
    </Frame>
  );
}
export const cardInk = (tier: string): string => look(tier).ink;
/** What stands over a card that cannot pay: a frost with one word, which slides in. */
export function Frost({ word, reduce }: { word: string | null; reduce: boolean }) {
  const v = useRef(new Animated.Value(word ? 1 : 0)).current;
  useEffect(() => { if (reduce) v.setValue(word ? 1 : 0); else Animated.timing(v, { toValue: word ? 1 : 0, duration: 520, useNativeDriver: true }).start(); }, [word, reduce, v]);
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: v, backgroundColor: 'rgba(24,38,62,0.78)', alignItems: 'center', justifyContent: 'center', gap: 6, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }] }]}>
      {word === 'Frozen' ? <Icon name="snow" size={34} color="#DCEBFF" /> : null}<Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: 1 }}>{word ?? ''}</Text></Animated.View>
  );
}
