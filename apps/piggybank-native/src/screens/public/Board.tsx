import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Text, View, useWindowDimensions } from 'react-native';
import { HIT, motion, radius, space, type, useTheme } from '../../ui/theme';
import { Card, H2, P, Pressy } from '../../ui/ui';
import { columnWidths, type BoardSection, type BoardStat } from '../../blocks';
import { Icon } from '../../icons';
import { Inline } from './Inline';
import { CoinDot } from './Coin';
import { useOpen } from './store';

// The site's SEO board (kit seo-viz) in native parts: an icon tile, the heading, the first paragraph with Read more,
// figure tiles with meters, a gauge, a bar chart, a timeline, a table and link chips. The icons are the site's line icons (src/icons.tsx).
export function Glyph({ name, size = 32 }: { name?: string; size?: number }) {
  const { c } = useTheme();
  return <View accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}><Icon name={name} size={Math.round(size * 0.6)} /></View>;
}

/** A thin bar that fills from empty when it shows, like the site's meters. */
export function Meter({ value, color }: { value: number; color?: string }) {
  const { c, reduce } = useTheme();
  const w = useRef(new Animated.Value(reduce ? value : 0)).current;
  useEffect(() => { if (!reduce) Animated.timing(w, { toValue: value, duration: motion.t3 * 2, easing: Easing.bezier(0.4, 0, 0.2, 1), useNativeDriver: false }).start(); }, [reduce, value, w]);
  return <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface, overflow: 'hidden' }}><Animated.View style={{ height: 6, borderRadius: 3, backgroundColor: color ?? c.ink, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} /></View>;
}

function Stat({ s }: { s: BoardStat }) {
  const { c } = useTheme();
  return (
    <View style={{ flexGrow: 1, flexBasis: '45%', backgroundColor: c.surface, borderRadius: radius.inner, padding: space.m, gap: space.xs }}>
      <Glyph name={s.icon} size={28} />
      <Text style={{ color: s.key ? c.ink : c.text, fontSize: type.h2, fontWeight: '800' }}>{s.value}{s.unit ? ` ${s.unit}` : ''}</Text>
      <Text style={{ color: c.text2, fontSize: type.small }}>{s.label}</Text>
      {typeof s.meter === 'number' ? <Meter value={Math.max(0, Math.min(1, s.meter))} /> : null}
    </View>
  );
}

export function BoardCard({ s }: { s: BoardSection }) {
  const { c } = useTheme();
  const open = useOpen();
  const [more, setMore] = useState(false);
  const [first, ...rest] = s.paras;
  const max = s.chart ? s.chart.max ?? Math.max(...s.chart.bars.map((b) => b.value), 1) : 1;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}><Glyph name={s.icon} /><View style={{ flex: 1 }}><H2>{s.heading}</H2></View></View>
      {first ? <P><Inline text={first} /></P> : null}
      {more ? rest.map((p, i) => <P key={i}><Inline text={p} /></P>) : null}
      {rest.length > 0 ? <Pressy onPress={() => setMore(!more)} label={more ? 'Show less' : 'Read more'}><Text style={{ color: c.ink, fontWeight: '600', fontSize: type.body }}>{more ? 'Show less' : 'Read more'}</Text></Pressy> : null}
      {s.stats?.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{s.stats.map((x, i) => <Stat key={i} s={x} />)}</View> : null}
      {s.gauge ? <View style={{ gap: space.xs }}><Text style={{ color: c.text2, fontSize: type.small }}>{s.gauge.label}</Text><Meter value={Math.min(1, s.gauge.value / Math.max(1, s.gauge.max))} /></View> : null}
      {s.chart ? (
        <View style={{ gap: space.s }} accessibilityLabel={s.chart.caption}>
          <Text style={{ color: c.text2, fontSize: type.small }}>{s.chart.caption}</Text>
          {s.chart.bars.map((b, i) => <View key={i} style={{ gap: 2 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: c.text, fontSize: type.small }}>{b.label}</Text><Text style={{ color: c.text2, fontSize: type.small }}>{b.text}</Text></View><Meter value={b.value / max} /></View>)}
        </View>
      ) : null}
      {s.timeline?.length ? (
        <View style={{ gap: space.m }}>
          {s.timeline.map((t, i) => (
            <Pressy key={i} onPress={t.href ? () => open(t.href!) : undefined} disabled={!t.href}>
              <View style={{ flexDirection: 'row', gap: space.m }}>
                <View style={{ alignItems: 'center' }}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.ink }} />{i < s.timeline!.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: c.line }} /> : null}</View>
                <View style={{ flex: 1, gap: 2 }}><Text style={{ color: c.accentInk, fontSize: type.small, fontWeight: '700' }}>{t.when}</Text><Text style={{ color: c.text, fontSize: type.body }}>{t.title}</Text>{t.sub ? <Text style={{ color: c.text2, fontSize: type.small }}>{t.sub}</Text> : null}</View>
              </View>
            </Pressy>
          ))}
        </View>
      ) : null}
      {s.table ? <Table head={s.table.head} rows={s.table.rows} /> : null}
      {s.links?.length ? <LinkChips items={s.links.map((l) => ({ label: l.label, path: l.href }))} /> : null}
    </Card>
  );
}

export function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [w, setW] = useState(0);
  const line = (i: number) => ({ borderTopWidth: i ? 1 : 0, borderColor: c.line });
  // every column is at least as wide as its longest word. When they do not fit side by side (a narrow screen, large text) each row becomes a short list
  const need = columnWidths([head, ...rows], type.small * fontScale, space.s);
  const list = w > 0 && (w / head.length / fontScale < 70 || need.reduce((a, b) => a + b, 0) > w);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.inner, overflow: 'hidden' }}>
      {list ? rows.map((r, i) => (
        <View key={i} style={{ padding: space.s, gap: 2, ...line(i) }}>
          <Text style={{ color: c.text, fontSize: type.small, fontWeight: '700' }}>{r[0]}</Text>
          {r.slice(1).map((cell, j) => <Text key={j} style={{ color: c.text, fontSize: type.small }}><Text style={{ color: c.text2 }}>{`${head[j + 1] ?? ''}: `}</Text>{cell}</Text>)}
        </View>
      )) : [head, ...rows].map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', backgroundColor: i === 0 ? c.surface : 'transparent', ...line(i) }}>
          {r.map((cell, j) => <Text key={j} style={{ flexBasis: need[j], flexGrow: 1, flexShrink: 1, padding: space.s, color: i === 0 ? c.text2 : c.text, fontSize: type.small, fontWeight: i === 0 || j === 0 ? '700' : '400' }}>{cell}</Text>)}
        </View>
      ))}
    </View>
  );
}

const PAGE = 60;
/** Link chips; a long list shows the first 60 and a button for the rest, so a coin list stays fast. */
export function LinkChips({ items }: { items: Array<{ label: string; path: string; coin?: string }> }) {
  const { c } = useTheme();
  const open = useOpen();
  const [n, setN] = useState(PAGE);
  return (
    <View style={{ gap: space.s }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
        {items.slice(0, n).map((l, i) => (
          <Pressy key={`${l.path}${i}`} role="link" label={l.label} onPress={() => open(l.path)} style={{ maxWidth: '100%' }}>
            <View style={{ minHeight: HIT, minWidth: HIT, flexDirection: 'row', gap: space.s, alignItems: 'center', paddingLeft: l.coin ? 6 : space.m, paddingRight: space.m, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}>{l.coin ? <CoinDot symbol={l.coin} size={32} /> : null}<Text style={{ flexShrink: 1, color: c.ink, fontSize: type.small, fontWeight: '600' }}>{l.label}</Text></View>
          </Pressy>
        ))}
      </View>
      {n < items.length ? <Pressy onPress={() => setN(n + PAGE)} label="Show more"><Text style={{ color: c.ink, fontWeight: '600' }}>{`Show more (${items.length - n} left)`}</Text></Pressy> : null}
    </View>
  );
}
