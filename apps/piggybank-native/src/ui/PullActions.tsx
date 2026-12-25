import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Animated, FlatList, PanResponder, Platform, Text, View, type FlatListProps, type HostInstance, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { defaultPull, onRelease, pullPhase, resist, trayIndex, type PullAction, type PullPhase } from '@almash/kit/native-app/pull-actions';
import { pullHeld } from './hold';
import { HIT, radius, space, type, useTheme } from './theme';
import { Pressy, ToTop, useBottomPad, useKeyboardPad } from './ui';
import { Icon, type IconName } from '../icons';

// A list with pull-down actions (kit native-app/pull-actions holds the rules): a short pull searches, a longer one refreshes,
// a long pull and hold opens the tray. The kit's list kept the first refresh function it was given, so a filtered list
// refreshed without its filter: here the gesture always reads the newest one. A pull counts only for a touch that began with
// the list at its top, and never while a sheet is open (React hands a sheet's touches on to the page behind it). The same actions also stand in a row of
// buttons above the list, so nobody has to know the gesture (VoiceOver, TalkBack and a keyboard reach them too).
type Props<T> = Omit<FlatListProps<T>, 'refreshControl' | 'onScroll'> & {
  actions?: PullAction[]; onAction: (id: string) => void; onRefresh: () => Promise<unknown> | void; hasSearch?: boolean; onSearch?: () => void;
  header?: ReactNode; listRef?: Ref<FlatList<T>>;
  /** Draw the row of buttons (off for a page whose own content holds the same buttons). */
  bar?: boolean;
};
const ICONS: Record<string, IconName> = { filter: 'filter', new: 'plus', statement: 'receipt', topup: 'coin', support: 'chat', settings: 'gear', bot: 'chat', search: 'search', contact: 'phone', seen: 'check', cards: 'card' };

export function PullActionsList<T>({ actions = [], onAction, onRefresh, hasSearch = false, onSearch, header, listRef, bar = true, ...list }: Props<T>) {
  const { c, reduce } = useTheme();
  const box = useRef<HostInstance>(null), own = useRef<FlatList<T>>(null);
  const kb = useKeyboardPad(box), bottom = useBottomPad();
  const top = useRef(true), began = useRef(false), heldSince = useRef<number | null>(null), width = useRef(360), left = useRef(0);
  const y = useRef(new Animated.Value(0)).current;
  const [phase, setPhase] = useState<PullPhase>('idle');
  const [slot, setSlot] = useState(-1);
  const now = useRef({ actions, onAction, onRefresh, onSearch, hasSearch, reduce });
  useEffect(() => { now.current = { actions, onAction, onRefresh, onSearch, hasSearch, reduce }; });
  const pan = useMemo(() => {
    const cfg = () => ({ ...defaultPull, hasSearch: now.current.hasSearch, actions: now.current.actions });
    const back = () => { heldSince.current = null; setPhase('idle'); setSlot(-1); Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start(); };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => { began.current = top.current && !pullHeld(); return false; },
      onMoveShouldSetPanResponder: (_e, g) => began.current && top.current && !pullHeld() && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (e, g) => {
        const k = cfg();
        if (g.dy >= k.trayAt && heldSince.current === null) heldSince.current = Date.now();
        if (g.dy < k.trayAt) heldSince.current = null;
        const next = pullPhase(k, g.dy, heldSince.current === null ? 0 : Date.now() - heldSince.current, { atTop: top.current, modal: false });
        setPhase((p) => { if (p !== next && next !== 'idle' && next !== 'pulling') Haptics.selectionAsync().catch(() => {}); return next; });
        if (next === 'tray') setSlot(trayIndex(e.nativeEvent.pageX - left.current, width.current, k.actions.length));
        y.setValue(now.current.reduce ? 0 : resist(g.dy));
      },
      onPanResponderRelease: (e, g) => {
        const k = cfg(), held = heldSince.current === null ? 0 : Date.now() - heldSince.current;
        const r = onRelease(k, pullPhase(k, g.dy, held, { atTop: top.current, modal: false }), g.dy, e.nativeEvent.pageX - left.current, width.current);
        back();
        if (r.kind === 'refresh') Promise.resolve(now.current.onRefresh()).catch(() => {});
        else if (r.kind === 'search') now.current.onSearch?.();
        else if (r.kind === 'action') now.current.onAction(r.id);
      },
      onPanResponderTerminate: back
    });
  }, [y]);
  const ref = listRef ?? own;
  return (
    <View ref={box} collapsable={false} style={{ flex: 1, backgroundColor: c.bg, paddingBottom: Platform.OS === 'android' ? kb : 0 }} onLayout={(e: LayoutChangeEvent) => { width.current = e.nativeEvent.layout.width; box.current?.measureInWindow((x) => { left.current = x || 0; }); }} {...pan.panHandlers}>
      {phase === 'tray' ? (
        <View accessibilityLiveRegion="polite" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, flexDirection: 'row', gap: space.s, padding: space.m }}>
          {actions.map((a, i) => (
            <View key={a.id} style={{ flex: 1, minHeight: HIT, alignItems: 'center', justifyContent: 'center', borderRadius: radius.inner, backgroundColor: i === slot ? c.ink : c.surface }}>
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: i === slot ? c.onInk : c.text, fontSize: type.small, fontWeight: '600' }}>{a.label}</Text>
            </View>
          ))}
        </View>
      ) : phase === 'refresh' ? <Text style={{ position: 'absolute', top: space.s, alignSelf: 'center', color: c.text2, fontSize: type.small }}>Release to refresh</Text> : null}
      <Animated.View style={{ flex: 1, transform: [{ translateY: y }] }}>
        <FlatList<T> ref={ref} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" {...list} contentContainerStyle={[{ width: '100%', maxWidth: 860, alignSelf: 'center' }, list.contentContainerStyle, { paddingBottom: space.xl + bottom }]}
          ListHeaderComponent={!bar && !header ? undefined : <View style={{ gap: space.m }}>{bar ? <ActionBar actions={actions} onAction={onAction} onRefresh={onRefresh} onSearch={hasSearch ? onSearch : undefined} /> : null}{header}</View>} onScroll={(e) => { top.current = e.nativeEvent.contentOffset.y <= 0; }} scrollEventThrottle={16} />
      </Animated.View>
      {listRef ? null : <ToTop target={own} />}
    </View>
  );
}

/** The list's actions as small buttons: search, refresh, then the list's own. */
export function ActionBar({ actions, onAction, onRefresh, onSearch }: { actions: PullAction[]; onAction: (id: string) => void; onRefresh?: () => unknown; onSearch?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {onSearch ? <Chip icon="search" label="Search" onPress={onSearch} /> : null}
      {actions.map((a) => <Chip key={a.id} icon={ICONS[a.id]} label={a.label} onPress={() => onAction(a.id)} />)}
      {onRefresh ? <Chip icon="refresh" label="Refresh" onPress={async () => { await onRefresh(); }} /> : null}
    </View>
  );
}
export function Chip({ icon, label, onPress, selected, role }: { icon?: IconName; label: string; onPress: () => void | Promise<unknown>; selected?: boolean; role?: 'button' | 'tab' | 'radio' | 'checkbox' }) {
  const { c } = useTheme();
  return (
    <Pressy label={label} onPress={onPress} selected={selected} role={role} style={{ maxWidth: '100%' }}>
      <View style={{ minHeight: HIT, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: 999, borderWidth: 1, borderColor: selected ? c.ink : c.line, backgroundColor: selected ? c.ink : c.card }}>
        {icon ? <Icon name={icon} size={16} color={selected ? c.onInk : c.ink} /> : null}
        <Text style={{ flexShrink: 1, color: selected ? c.onInk : c.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
      </View>
    </Pressy>
  );
}
