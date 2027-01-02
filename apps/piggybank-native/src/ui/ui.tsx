import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type HostInstance, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance, type TextInputProps } from 'react-native';
import * as Haptics from 'expo-haptics';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { NavigationContext, useScrollToTop } from '@react-navigation/native';
import { ScrollOff, useBarScroll } from '@almash/kit/src/native-app/rn/bar-head.ts';
import { BarTitle, GlideScroll } from '@almash/kit/src/native-app/rn/bar-title.tsx';
import { Done } from '@almash/kit/native-app/Done';
import { pointed } from '../shared/sums';
import { emailHint } from '@almash/kit/src/forms/email-hint.ts';
import { labelKeys, typingFor } from '@almash/kit/native-app/typing';
import { voice } from '@almash/kit/native-app/voice-slot';
import { HIT, motion, radius, space, type, useLayout, useTheme } from './theme';
import { Icon, type IconName } from '../icons';
import { Cover } from './cover';
import { useReadOnly } from './readonly';
import { usePullHold } from './hold';

// The app's component set: every screen uses these and nothing else. It began as a copy of the kit's native-app/rn/ui.tsx and
// fixes what the kit still has: safe areas, the keyboard, sheets that scroll, a spoken selected state, pill buttons as on the site.
const ease = Easing.bezier(0.4, 0, 0.2, 1);
const tick = () => { Haptics.selectionAsync().catch(() => {}); };
export const success = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

/** True inside a tab: a tab bar at the bottom already keeps the content clear of the home indicator. */
export const InTabs = createContext(false);
/** The title in the bar above this screen: a page title that says the same is not drawn twice. */
export const HeaderTitle = createContext<string | null>(null);
export function useBottomPad(): number { const { edges, tabs } = useLayout(); return useContext(InTabs) && tabs === 'bar' ? 0 : edges.bottom; }

/** How much of this view the keyboard covers, in points. Works with Android edge to edge, where the window no longer shrinks. */
export function useKeyboardPad(ref: RefObject<HostInstance | null>): number {
  const [pad, setPad] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      ref.current?.measureInWindow((_x, y, _w, h) => setPad(Math.max(0, Math.round(y + h - e.endCoordinates.screenY))));
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setPad(0));
    return () => { show.remove(); hide.remove(); };
  }, [ref]);
  return pad;
}
// React Native takes 0 for the top, and under an iPhone's own bar the top is above 0: half the large title stayed hidden. The system stops at the real top.
const TOP = Platform.OS === 'ios' ? -10_000 : 0;
const ScrollTop = ({ target }: { target: RefObject<any> }) => {
  const top = useRef({ get current() { const t = target.current; return t ? { scrollToTop: () => (t.scrollTo ? t.scrollTo({ y: TOP, animated: true }) : t.scrollToOffset({ offset: TOP, animated: true })) } : null; } });
  useScrollToTop(top.current); return null;
};
/** Tapping the open tab again scrolls its list to the top. Draws nothing, and does nothing on a screen outside the tabs. */
export function ToTop({ target }: { target: RefObject<any> }) { return useContext(NavigationContext) ? <ScrollTop target={target} /> : null; }

/** Fades and lifts children in, staggered by index. Skipped under reduced motion. */
export function Reveal({ i = 0, children }: { i?: number; children: ReactNode }) {
  const { reduce } = useTheme();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    Animated.timing(v, { toValue: 1, duration: motion.t3, delay: Math.min(i, 8) * motion.stagger, easing: ease, useNativeDriver: true }).start();
  }, [i, reduce, v]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>{children}</Animated.View>;
}

/** Press squash shared by every tappable thing. A second tap while the first is still working is ignored. */
export function Pressy({ onPress, children, label, disabled, style, role = 'button', selected, expanded, hint }: { onPress?: () => void | Promise<unknown>; children: ReactNode; label?: string; disabled?: boolean; style?: object; role?: 'button' | 'link' | 'tab' | 'radio' | 'checkbox'; selected?: boolean; expanded?: boolean; hint?: string }) {
  const { reduce } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const busy = useRef(false);
  const to = (x: number) => (reduce ? scale.setValue(1) : Animated.timing(scale, { toValue: x, duration: motion.t1, easing: ease, useNativeDriver: true }).start());
  const press = async () => {
    if (busy.current) return;
    busy.current = true; tick();
    try { await onPress?.(); } finally { busy.current = false; }
  };
  const state = role === 'radio' || role === 'checkbox' ? { checked: !!selected, disabled: !!disabled } : { ...(selected === undefined ? {} : { selected }), ...(expanded === undefined ? {} : { expanded }), disabled: !!disabled };
  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable accessible accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint} accessibilityState={state} disabled={disabled} onPressIn={() => to(0.97)} onPressOut={() => to(1)} onPress={press} style={{ minHeight: HIT, justifyContent: 'center' }}>
        {children}
      </Pressable>
    </Animated.View>
  );
}

export type Confirm = { title: string; body?: string; yes: string };
/** Ask before something that is hard to undo. */
export const askFirst = (q: Confirm): Promise<boolean> => new Promise((res) => Alert.alert(q.title, q.body, [{ text: 'Cancel', style: 'cancel', onPress: () => res(false) }, { text: q.yes, style: 'destructive', onPress: () => res(true) }], { onDismiss: () => res(false) }));

export function Button({ title, onPress, kind = 'primary', busy, disabled = false, icon, confirm, reads = false }: { title: string; onPress: () => void | Promise<unknown>; kind?: 'primary' | 'accent' | 'quiet'; busy?: boolean; disabled?: boolean; icon?: IconName; confirm?: Confirm; /** it only fetches something: it stays in a read-only view, where a button that works (`busy`) is not drawn */ reads?: boolean }) {
  const { c } = useTheme();
  const off = useReadOnly() && busy !== undefined && !reads;
  const bg = kind === 'primary' ? c.ink : kind === 'accent' ? c.accent : 'transparent';
  const fg = kind === 'quiet' ? c.ink : c.onInk;
  const go = async () => { if (confirm && !(await askFirst(confirm))) return; await onPress(); };
  if (off) return null;
  return (
    <Pressy onPress={go} disabled={disabled || !!busy} label={busy ? `${title}, working` : title} style={{ maxWidth: '100%' }}>
      <View style={[s.btn, { backgroundColor: bg, borderColor: kind === 'quiet' ? c.line : bg, opacity: disabled ? 0.5 : 1 }]}>
        {busy ? <ActivityIndicator color={fg} /> : <>{icon ? <Icon name={icon} size={18} color={fg} /> : null}<Text style={[s.btnText, { color: fg }]}>{title}</Text></>}
      </View>
    </Pressy>
  );
}

export function Field(p: TextInputProps & { label: string; error?: string }) {
  const Speak = voice.parts?.Speak;
  const { c } = useTheme();
  const [on, setOn] = useState(false), [raw, setRaw] = useState<string | null>(null), [left, setLeft] = useState(false);
  // "sam@gmailcom" is told under the field once the person leaves it
  const hint = p.error ?? (left && !on && p.keyboardType === 'email-address' ? emailHint(p.value ?? '') : null);
  if (useReadOnly() && p.returnKeyType !== 'search') return null;
  const amount = p.keyboardType === 'decimal-pad' || p.keyboardType === 'numeric' || p.keyboardType === 'numbers-and-punctuation';
  // A phone that writes 12,50 has a comma key and no point, and a person here writes 1,250. The box shows what was typed; the page gets
  // 12.50 and 1250. A comma cannot be judged at the key itself: after "1," both are still possible.
  const shown = amount && raw !== null && pointed(raw) === p.value ? raw : p.value;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={[s.label, { color: c.text2 }]}>{p.label}</Text>
      <TextInput placeholderTextColor="#8D8A9C" selectionColor={c.ink} accessibilityLabel={p.label} keyboardAppearance="dark" {...typingFor(p.label)} {...p} {...labelKeys(p)} value={shown} onChangeText={amount && p.onChangeText ? (t) => { setRaw(t); p.onChangeText!(pointed(t)); } : p.onChangeText} onFocus={(e) => { setOn(true); p.onFocus?.(e); }} onBlur={(e) => { setOn(false); setLeft(true); p.onBlur?.(e); }}
        style={[s.input, { color: c.text, borderColor: hint ? c.bad : on ? c.ink : c.line, backgroundColor: c.card }, p.style]} />
      {Speak && p.multiline && p.value !== undefined && p.onChangeText && p.editable !== false ? <Speak value={p.value} onText={p.onChangeText} max={p.maxLength} /> : null}
      {hint ? <Text accessibilityLiveRegion="polite" style={{ color: c.bad, fontSize: type.small }}>{hint}</Text> : null}
    </View>
  );
}

/**
 * Keeps a conversation at its newest message: it opens there, and follows a new message only while the person is at the end.
 * Someone reading older ones stays where they are.
 */
export function useNewest(list: RefObject<ScrollViewInstance | null>, on: boolean) {
  const at = useRef({ end: true, y: 0, view: 0, all: 0 }).current;
  const settle = () => { if (on && at.end) list.current?.scrollToEnd({ animated: false }); };
  return on ? {
    scrollEventThrottle: 32,
    onScroll: (e: { nativeEvent: { contentOffset: { y: number }; contentSize: { height: number }; layoutMeasurement: { height: number } } }) => {
      const { contentOffset: o, contentSize: z, layoutMeasurement: m } = e.nativeEvent;
      // only a move of the finger changes the answer: a turned, folded or resized window keeps what it was
      if (Math.abs(z.height - at.all) < 2 && Math.abs(m.height - at.view) < 2) at.end = o.y + m.height >= z.height - 60;
      at.all = z.height; at.view = m.height;
    },
    onContentSizeChange: (_w: number, h: number) => { at.all = h; settle(); },
    onLayout: (e: LayoutChangeEvent) => { at.view = e.nativeEvent.layout.height; settle(); }
  } : {};
}

/** `talk`: a conversation, which opens at its newest message and never moves someone who reads older ones. */
export function Screen({ children, scroll = true, pad = true, talk = false }: { children: ReactNode; scroll?: boolean; pad?: boolean; talk?: boolean }) {
  const { c } = useTheme();
  const box = useRef<HostInstance>(null), list = useRef<ScrollViewInstance>(null);
  const kb = useKeyboardPad(box), bottom = useBottomPad();
  const newest = useNewest(list, talk);
  // the page starts with the large title, and the bar follows it (src/bar.tsx). Under an iPhone's own bar the system keeps both ends clear
  const { head, under, onY } = useBarScroll(scroll), still = useRef(new Animated.Value(0)).current;
  const inner = { padding: pad ? space.l : 0, paddingBottom: (pad ? space.xl : 0) + (under ? 0 : bottom), gap: space.m, width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const };
  const pane = { automaticallyAdjustKeyboardInsets: true, keyboardDismissMode: 'interactive' as const, style: { flex: 1 }, keyboardShouldPersistTaps: 'handled' as const, scrollEventThrottle: 16, ...newest, onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { newest.onScroll?.(e); onY(e.nativeEvent.contentOffset.y); } };
  const body = <ScrollOff.Provider value>{head ? <View style={{ width: '100%', maxWidth: 760, alignSelf: 'center' }}><BarTitle /></View> : null}<View style={inner}>{children}</View></ScrollOff.Provider>;
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, backgroundColor: c.bg, paddingBottom: Platform.OS === 'android' ? kb : 0 }}>
      {!scroll ? <View style={[{ flex: 1 }, inner]}>{children}</View> : under ? <GlideScroll {...{ ref: list }} {...pane} contentInsetAdjustmentBehavior="automatic" bounces={false} shift={still}>{body}</GlideScroll> : <ScrollView ref={list} {...pane}>{body}</ScrollView>}
      <ToTop target={list} />
    </View>
  );
}
export function Card({ children, onPress, label }: { children: ReactNode; onPress?: () => void; label?: string }) {
  const { c } = useTheme();
  const body = <View style={[s.card, { backgroundColor: c.card, borderColor: c.line }]}>{children}</View>;
  return onPress ? <Pressy onPress={onPress} label={label}>{body}</Pressy> : body;
}
/** Lets a long address, a file name or an email go to the next line after a slash, a line or an at sign, never inside a word. */
export const soft = (t: ReactNode): ReactNode => (typeof t === 'string' ? t.replace(/\S{16,}/g, (w) => w.replace(/([/_@]+)(?=\w)/g, '$1\u200b')) : Array.isArray(t) ? t.map(soft) : t);
export function H1({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const bar = useContext(HeaderTitle);
  if (typeof children === 'string' && children === bar && children.length <= 18) return null;   // a longer one is cut short in the bar
  return <Text accessibilityRole="header" style={{ fontSize: type.h1, fontWeight: '800', color: c.text }}>{soft(children)}</Text>;
}
export function H2({ children }: { children: ReactNode }) { const { c } = useTheme(); return <Text accessibilityRole="header" style={{ fontSize: type.h2, fontWeight: '700', color: c.text }}>{soft(children)}</Text>; }
export function P({ children, quiet }: { children: ReactNode; quiet?: boolean }) { const { c } = useTheme(); return <Text style={{ fontSize: type.body, lineHeight: 23, color: quiet ? c.text2 : c.text }}>{soft(children)}</Text>; }
/** One line of a list, behind its point or its number. */
export function Bullet({ mark = '\u2022', children }: { mark?: string; children: ReactNode }) { const { c } = useTheme(); return <View style={{ flexDirection: 'row', gap: space.s }}><Text style={{ color: c.ink, fontWeight: '700', width: 22 }}>{mark}</Text><Text style={{ flex: 1, color: c.text, fontSize: type.body, lineHeight: 22 }}>{children}</Text></View>; }
/** The small word over a title, as on the site. */
export function Kicker({ children }: { children: string }) { const { c } = useTheme(); return <Text style={{ color: c.accentInk, fontWeight: '700', fontSize: type.small, letterSpacing: 1.5 }}>{children.toUpperCase()}</Text>; }
/** How a job ended: a tick with the words, or what went wrong. */
export const Said = ({ ok, children }: { ok: boolean; children: string }) => (ok ? <Done tap={false}>{children}</Done> : <Note kind="bad">{children}</Note>);
export function Note({ kind, children, onClose }: { kind: 'ok' | 'warn' | 'bad'; children: ReactNode; onClose?: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, backgroundColor: c.surface, borderLeftWidth: 4, borderColor: c[kind], borderRadius: radius.inner, paddingLeft: space.m }}>
      <Text accessibilityLiveRegion="polite" accessibilityRole={kind === 'bad' ? 'alert' : undefined} style={{ flex: 1, fontSize: type.body, lineHeight: 22, color: c.text, paddingVertical: space.m, paddingRight: onClose ? 0 : space.m }}>{children}</Text>
      {onClose ? <Pressy label="Close this note" onPress={onClose}><View style={{ width: HIT, alignItems: 'center' }}><Icon name="close" size={18} color={c.text2} /></View></Pressy> : null}
    </View>
  );
}
export function Badge({ children, kind = 'accent' }: { children: ReactNode; kind?: 'accent' | 'ok' | 'warn' | 'bad' | 'quiet' }) {
  const { c } = useTheme();
  const fg = kind === 'accent' ? c.accentInk : kind === 'quiet' ? c.text2 : c[kind];
  return <View style={[s.badge, { borderColor: fg }]}><Text style={{ color: fg, fontSize: type.small, fontWeight: '600' }}>{children}</Text></View>;
}

/** A row in a list: title, optional detail and trailing text; the whole row is one tap target. An amount stands apart from its state. */
export function Row({ title, detail, trailing, state, tone, lead, onPress, badge, lines = 3 }: { title: string; detail?: string; trailing?: string; state?: string; tone?: 'ok' | 'bad' | 'warn'; lead?: ReactNode; onPress?: () => void; badge?: number; lines?: number }) {
  const { c } = useTheme();
  // with large text the right side goes under the words, so neither is squeezed into broken words
  const under = useWindowDimensions().fontScale >= 1.3 && !!(trailing || state);
  const right = (textAlign: 'left' | 'right') => <>
    {trailing ? <Text style={{ color: state ? (tone === 'bad' ? c.text2 : c.text) : c.text2, fontSize: state ? type.body : type.small, fontWeight: state ? '700' : '400', textAlign, textDecorationLine: state && tone === 'bad' ? 'line-through' : 'none' }}>{trailing}</Text> : null}
    {state ? <Text style={{ color: tone ? c[tone] : c.text2, fontSize: type.small, fontWeight: tone ? '700' : '400', textAlign }}>{state}</Text> : null}
  </>;
  const body = (
    <View style={[s.row, { borderColor: c.line }]}>
      {lead}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={onPress ? lines : undefined} style={{ color: c.text, fontSize: type.body, fontWeight: '600' }}>{soft(title)}</Text>
        {detail ? <Text numberOfLines={onPress ? lines + 1 : undefined} style={{ color: c.text2, fontSize: type.small, lineHeight: 18 }}>{soft(detail)}</Text> : null}
        {under ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m }}>{right('left')}</View> : null}
      </View>
      {(trailing || state) && !under ? <View style={{ maxWidth: '42%', alignItems: 'flex-end', gap: 2 }}>{right('right')}</View> : null}
      {badge ? <Count n={badge} /> : null}
      {onPress ? <Icon name="next" size={16} color={c.text2} /> : null}
    </View>
  );
  return onPress ? <Pressy onPress={onPress} role="link" label={[title, trailing, state, detail].filter(Boolean).join(', ')}>{body}</Pressy> : body;
}
export function Count({ n }: { n: number }) {
  const { c } = useTheme();
  return <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><Text allowFontScaling={false} style={{ color: c.onInk, fontSize: 12, fontWeight: '800' }}>{n > 99 ? '99+' : n}</Text></View>;
}
/** A round tile with an icon or a first letter, before a row's title. */
export function Dot({ icon, letter, tone }: { icon?: IconName; letter?: string; tone?: string }) {
  const { c } = useTheme();
  return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>{icon ? <Icon name={icon} size={20} color={tone ?? c.ink} /> : <Text allowFontScaling={false} style={{ color: tone ?? c.ink, fontWeight: '800', fontSize: 16 }}>{(letter ?? '?').slice(0, 1).toUpperCase()}</Text>}</View>;
}

export function Skeleton({ lines, rows, height = 16 }: { lines?: number; rows?: number; height?: number }) {
  const { c, reduce } = useTheme();
  const n = rows ?? lines ?? 3;
  const v = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(v, { toValue: 1, duration: 700, easing: ease, useNativeDriver: true }), Animated.timing(v, { toValue: 0.6, duration: 700, easing: ease, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [reduce, v]);
  const tall = height > 24;
  return <Animated.View accessible accessibilityLabel="Loading" style={{ opacity: v, gap: tall ? space.m : space.s }}>{Array.from({ length: n }, (_, i) => <View key={i} style={{ height, width: !tall && i === n - 1 && n > 1 ? '60%' : '100%', borderRadius: tall ? radius.outer : 6, backgroundColor: c.surface }} />)}</Animated.View>;
}
export function Empty({ title, body }: { title: string; body?: string }) {
  const { c } = useTheme();
  return <View style={{ paddingVertical: space.xl, gap: space.s, alignItems: 'center' }}><Text style={{ color: c.text, fontSize: type.h3, fontWeight: '700', textAlign: 'center' }}>{title}</Text>{body ? <Text style={{ color: c.text2, fontSize: type.body, lineHeight: 22, textAlign: 'center' }}>{body}</Text> : null}</View>;
}

/**
 * A bottom sheet for pickers, filters and confirmations. On a wide window it is a panel, in the right half where the middle may
 * be a fold. It scrolls and stays above the keyboard; `foot` stays in view under what scrolls, `talk` is a conversation.
 */
export function Sheet({ open, onClose, title, children, foot, talk }: { open: boolean; onClose: () => void; title: string; children: ReactNode; foot?: ReactNode; talk?: boolean }) {
  usePullHold(open);
  return (
    <Modal visible={open} transparent statusBarTranslucent navigationBarTranslucent animationType="slide" onRequestClose={onClose} supportedOrientations={['portrait', 'portrait-upside-down', 'landscape-left', 'landscape-right']}>
      {open ? <ScrollOff.Provider value><SheetBody onClose={onClose} title={title} foot={foot} talk={talk}>{children}</SheetBody></ScrollOff.Provider> : null}
    </Modal>
  );
}
function SheetBody({ onClose, title, children, foot, talk = false }: { onClose: () => void; title: string; children: ReactNode; foot?: ReactNode; talk?: boolean }) {
  const { c } = useTheme();
  const { tabs, half, width, height, edges } = useLayout();
  const box = useRef<HostInstance>(null), list = useRef<ScrollViewInstance>(null);
  const kb = useKeyboardPad(box);
  const newest = useNewest(list, talk);
  // the strip of a read-only view takes the phone's lower edge for itself; a sheet covers the strip
  const low = useReadOnly() ? initialWindowMetrics?.insets.bottom ?? 0 : edges.bottom;
  const panel = tabs !== 'bar', end = kb || panel ? 0 : low;
  const around = panel ? { paddingLeft: half ? width / 2 : edges.left + space.l, paddingRight: edges.right + (half ? 0 : space.l), paddingTop: edges.top, paddingBottom: kb || edges.bottom } : { paddingBottom: kb };
  const side = panel ? null : { paddingLeft: edges.left, paddingRight: edges.right };   // the sheet reaches the sides, its words do not
  return (
    <View ref={box} collapsable={false} accessibilityViewIsModal style={[{ flex: 1, justifyContent: panel ? 'center' : 'flex-end', alignItems: 'center' }, around]}>
      <Pressable accessibilityLabel="Close" accessibilityRole="button" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)' }]} onPress={onClose} />
      <View style={{ width: '100%', maxWidth: panel ? 560 : undefined, maxHeight: Math.max(220, (height - kb - edges.top - (panel ? edges.bottom : 0)) * (panel ? 0.96 : 0.92)), flexShrink: 1, backgroundColor: c.card, borderTopLeftRadius: radius.outer, borderTopRightRadius: radius.outer, borderBottomLeftRadius: panel ? radius.outer : 0, borderBottomRightRadius: panel ? radius.outer : 0, overflow: 'hidden' }}>
        <View style={[{ borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingVertical: space.s }, side]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: space.l, paddingRight: space.s }}>
            <Text accessibilityRole="header" style={{ flex: 1, fontSize: type.h2, fontWeight: '700', color: c.text }}>{title}</Text>
            <Pressy label="Close" onPress={onClose}><View style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={22} color={c.text} /></View></Pressy>
          </View>
        </View>
        <ScrollView ref={list} style={[{ flexGrow: 0, flexShrink: 1 }, side]} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.l, paddingBottom: space.l + (foot ? 0 : end), gap: space.m }} {...newest}>{children}</ScrollView>
        {foot ? <View style={[{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }, side]}><View style={{ padding: space.l, paddingTop: space.m, paddingBottom: space.l + end, gap: space.m }}>{foot}</View></View> : null}
      </View>
      <Cover />
    </View>
  );
}

export function Picture({ uri, alt, height }: { uri: string; alt: string; height: number }) { return <Image source={{ uri }} accessibilityLabel={alt} resizeMode="contain" style={{ width: '100%', height }} />; }

const s = StyleSheet.create({
  btn: { minHeight: 48, flexDirection: 'row', gap: space.s, paddingHorizontal: space.xl, paddingVertical: space.m, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  btnText: { flexShrink: 1, fontSize: type.body, fontWeight: '700', textAlign: 'center' },
  label: { fontSize: type.small, fontWeight: '600' },
  input: { minHeight: 48, fontSize: type.input, paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: radius.inner, borderWidth: 1 },
  card: { borderRadius: radius.outer, borderWidth: 1, padding: space.l, gap: space.m },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: space.m, paddingVertical: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.m, borderBottomWidth: StyleSheet.hairlineWidth }
});
