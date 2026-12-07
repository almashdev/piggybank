import { Image, Text, View } from 'react-native';
import { P } from '@almash/kit/native-app/ui';
import { radius, space, type, useTheme } from '@almash/kit/native-app/theme';
import { htmlBlocks, type Span } from '../../html';
import { siteBase, type Scene, type Visual } from './api';

/** Text with bold and italic runs. */
export function Rich({ spans, quiet }: { spans: Span[]; quiet?: boolean }) {
  const { c } = useTheme();
  return <Text style={{ color: quiet ? c.text2 : c.text, fontSize: type.body, lineHeight: 22 }}>{spans.map((s, i) => <Text key={i} style={{ fontWeight: s.b ? '700' : '400', fontStyle: s.i ? 'italic' : 'normal' }}>{s.t}</Text>)}</Text>;
}
const pic = (src: string) => (/^https?:/.test(src) ? src : `${siteBase}${src.startsWith('/') ? '' : '/'}${src}`);

/** A guide section's HTML as native text, lists, boxes, tables and pictures. */
export function GuideBody({ html }: { html: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.s }}>
      {htmlBlocks(html).map((b, i) => {
        if (b.k === 'h') return <Text key={i} accessibilityRole="header" style={{ color: c.text, fontSize: b.level === 2 ? type.h2 : type.h3, fontWeight: '700' }}>{b.spans.map((s) => s.t).join('')}</Text>;
        if (b.k === 'p') return <Rich key={i} spans={b.spans} />;
        if (b.k === 'li') return <View key={i} style={{ flexDirection: 'row', gap: space.s }}><Text style={{ color: c.text2, fontSize: type.body }}>{b.n === null ? '•' : `${b.n}.`}</Text><View style={{ flex: 1 }}><Rich spans={b.spans} /></View></View>;
        if (b.k === 'box') return <View key={i} style={{ padding: space.m, gap: 2, borderRadius: radius.inner, borderLeftWidth: 4, borderColor: b.warn ? c.warn : c.ink, backgroundColor: c.surface }}>{b.label ? <Text style={{ color: b.warn ? c.warn : c.ink, fontWeight: '700', fontSize: type.small }}>{b.label}</Text> : null}<Rich spans={b.spans} /></View>;
        if (b.k === 'row') return <View key={i} style={{ flexDirection: 'row', gap: space.s }}>{b.cells.map((t, j) => <Text key={j} style={{ flex: 1, color: c.text, fontSize: type.small, fontWeight: b.head ? '700' : '400' }}>{t}</Text>)}</View>;
        return <Image key={i} source={{ uri: pic(b.src) }} accessibilityLabel={b.alt} resizeMode="contain" style={{ width: '100%', height: 220 }} />;
      })}
    </View>
  );
}

/** The "See it" pictures of an academy lesson: a flow, do and do not pairs, an icon list or an annotated screen. */
function VisualView({ v }: { v: Visual }) {
  const { c } = useTheme();
  return (
    <View accessibilityLabel={v.alt} style={{ gap: space.s, padding: space.m, borderRadius: radius.inner, backgroundColor: c.surface }}>
      <Text style={{ color: c.text, fontWeight: '700', fontSize: type.body }}>{v.heading}</Text>
      {v.kind === 'flow' ? v.steps.map((s, i) => <Text key={i} style={{ color: c.text, fontSize: type.body }}>{`${i + 1}. ${s.label}`}</Text>) : null}
      {v.kind === 'dodont' ? v.pairs.map((p, i) => <View key={i} style={{ gap: 2 }}><Text style={{ color: c.ok, fontSize: type.body }}>{`Do: ${p.do}`}</Text><Text style={{ color: c.bad, fontSize: type.body }}>{`Do not: ${p.dont}`}</Text></View>) : null}
      {v.kind === 'icons' ? v.items.map((p, i) => <Text key={i} style={{ color: c.text, fontSize: type.body }}>{`• ${p.text}`}</Text>) : null}
      {v.kind === 'pic' ? <>
        <Image source={{ uri: pic(v.src) }} accessibilityLabel={v.alt} resizeMode="contain" style={{ width: '100%', aspectRatio: v.w / v.h }} />
        {(v.pins ?? []).map((p) => <Text key={p.n} style={{ color: c.text, fontSize: type.small }}>{`${p.n}. ${p.label}`}</Text>)}
        {v.text ? <Text style={{ color: c.text2, fontSize: type.small }}>{v.text}</Text> : null}
      </> : null}
    </View>
  );
}

/** One scene of a lesson: the caption, what is said, its points, its picture. */
export function SceneView({ s }: { s: Scene }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.s }}>
      <Text style={{ color: c.text, fontSize: type.body, fontWeight: '700' }}>{s.caption}</Text>
      {s.say && s.say !== s.caption ? <P quiet>{s.say}</P> : null}
      {s.points?.map((p, k) => <Text key={k} style={{ color: c.text, fontSize: type.body }}>{`• ${p}`}</Text>)}
      {s.image ? <Image source={{ uri: pic(s.image.src) }} accessibilityLabel={s.image.alt} resizeMode="contain" style={{ width: '100%', height: 200 }} /> : null}
      {s.visual ? <VisualView v={s.visual} /> : null}
    </View>
  );
}
