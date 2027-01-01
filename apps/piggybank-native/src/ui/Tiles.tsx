import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { Pressy } from './ui';
import { radius, space, type, useTheme } from './theme';

export interface Tile { k: string; v: string | number; warn?: boolean; onPress?: () => void }

/** The site's Tiles: a number and what it counts; a tile with onPress opens that page. Tiles of a row have one height and stand in columns. */
export function Tiles({ items }: { items: Tile[] }) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();   // an amount keeps its line: with large text the tiles stand one under another
  const [room, setRoom] = useState(0);
  // a width in points: a share of the room (flexBasis) keeps its first value when the phone unfolds
  const cols = room >= 900 ? 4 : room >= 560 ? 3 : 2;
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {items.map((t) => {
        const money = /^\S+ [A-Z]{3,4}$/.test(String(t.v)), long = (money && String(t.v).length > 8) || /^\S{10,}$/.test(String(t.v));   // a long amount is set smaller, so it is never cut, and its currency stays beside it
        const box = { width: room ? Math.floor((room - space.s * (cols - 1)) / cols) : '48%', flexGrow: 1, minWidth: Math.min(140 * fontScale, 300), borderRadius: radius.outer, borderWidth: 1, borderColor: t.warn ? c.warn : c.line, backgroundColor: c.card } as const;
        const body = (
          <View style={{ padding: space.l, gap: 2 }}>
            <Text numberOfLines={!money && /\s/.test(String(t.v)) ? undefined : 1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ fontSize: long ? type.h2 : type.h1, fontWeight: '700', color: t.warn ? c.warn : c.text }}>{String(t.v)}</Text>
            <Text style={{ fontSize: type.small, color: c.text2 }}>{t.k}</Text>
          </View>
        );
        return t.onPress ? <Pressy key={t.k} onPress={t.onPress} label={`${t.k}: ${t.v}`} role="link" style={box}>{body}</Pressy> : <View key={t.k} style={box}>{body}</View>;
      })}
    </View>
  );
}
