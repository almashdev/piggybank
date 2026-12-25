import { useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { shortScale, wheelSlices, wheelStop, type PrizeWord } from '@almash/kit/games/play';
import { Badge, Button, Card, Field, H2, Note, P, success } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { Check } from './Forms';
import { CopyLine } from '../account/parts';
import { pub, visitorId } from './store';
import { APPLE_RELAY_NOTE, isAppleRelay } from '@almash/kit/forms/apple-relay';

// The welcome prize game of /play as a native wheel. The prize is drawn on the server (POST /public/play) before the wheel
// moves; the wheel only shows it, exactly as the site's game does (kit games/play lays out the slices and the stop).
const SIZE = 280, R = SIZE / 2, SLICES = 8;
const word = (p: string): PrizeWord => ({ key: p, label: p, short: p.length > 12 ? `${p.slice(0, 11)}.` : p });

function Wheel({ slices, turn }: { slices: PrizeWord[]; turn: Animated.Value }) {
  const { c } = useTheme();
  const size = 360 / slices.length;
  return (
    <View style={{ alignItems: 'center', paddingTop: 14 }}>
      <View accessibilityElementsHidden style={{ position: 'absolute', top: 0, zIndex: 2, width: 0, height: 0, borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 22, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: c.accent }} />
      <Animated.View accessibilityLabel="Prize wheel" style={{ width: SIZE, height: SIZE, borderRadius: R, overflow: 'hidden', borderWidth: 3, borderColor: c.ink, backgroundColor: c.card, transform: [{ rotate: turn.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }] }}>
        {slices.map((s, i) => {
          const rot = `${i * size + size / 2 - 90}deg`;
          const dark = i % 2 === 0;
          return (
            <View key={i} pointerEvents="none">
              <View style={{ position: 'absolute', left: R, top: R - (R * 2 * Math.tan(Math.PI / slices.length)) / 2, width: 0, height: 0, borderTopWidth: R * Math.tan(Math.PI / slices.length), borderBottomWidth: R * Math.tan(Math.PI / slices.length), borderRightWidth: R, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderRightColor: dark ? c.ink : c.surface, transformOrigin: '0% 50%', transform: [{ rotate: rot }] }} />
              <View style={{ position: 'absolute', left: R, top: R - 10, width: R, height: 20, justifyContent: 'center', transformOrigin: '0% 50%', transform: [{ rotate: rot }] }}>
                <Text numberOfLines={1} allowFontScaling={false} style={{ textAlign: 'right', paddingLeft: 22, paddingRight: 10, color: dark ? c.onInk : c.text, fontWeight: '800', fontSize: Math.max(12, Math.round(16 * shortScale(s.short))) }}>{s.short}</Text>
              </View>
            </View>
          );
        })}
        <View style={{ position: 'absolute', left: R - 18, top: R - 18, width: 36, height: 36, borderRadius: 18, backgroundColor: c.accent, borderWidth: 3, borderColor: c.ink }} />
      </Animated.View>
    </View>
  );
}

export function Game({ title, prizes }: { title: string; prizes: string[] }) {
  const slices = useMemo(() => wheelSlices(prizes.map(word), Math.max(SLICES, prizes.length)), [prizes]);
  const turn = useRef(new Animated.Value(0)).current;
  const { c, reduce } = useTheme();
  const [email, setEmail] = useState(''); const [news, setNews] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [won, setWon] = useState<{ again: boolean; prize: string; code: string; message: string } | null>(null);
  const spin = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Check: Email.');
    setBusy(true); setErr('');
    const r = await pub.play({ email: email.trim(), consent_marketing: news, vid: await visitorId() });
    if (!r.ok) { setBusy(false); return setErr(r.error); }
    const stop = wheelStop(slices, r.data.prize, Math.random, 5, true);
    turn.setValue(0);
    const done = () => { setWon(r.data); setBusy(false); success(); };
    if (reduce) { turn.setValue(stop.degrees % 360); done(); } else Animated.timing(turn, { toValue: stop.degrees, duration: 4800, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(done);
  };
  return (
    <View style={{ gap: space.l }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }} accessibilityLabel="Prizes">{prizes.map((p) => <Badge key={p}>{p}</Badge>)}</View>
      <Wheel slices={slices} turn={turn} />
      {won ? (
        <Card><H2>{won.again ? 'You already played' : 'You won'}</H2><Text style={{ fontSize: type.h1, fontWeight: '800', color: c.accent }}>{won.prize}</Text><P>{won.message}</P><CopyLine name="Your prize code" text={won.code} /></Card>
      ) : (
        <Card>
          <Field label="Email, for your prize code" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
          {isAppleRelay(email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
          <Check on={news} set={setNews} label="Also send me PiggyBank news by email. Optional." />
          {err ? <Note kind="bad">{err}</Note> : null}
          <Button title={busy ? 'Spinning' : 'Spin'} onPress={spin} busy={busy} />
          <P quiet>{title}</P>
        </Card>
      )}
      {Platform.OS === 'ios' ? <P quiet>PiggyBank runs this game. Apple is not a sponsor and is not involved in it in any way.</P> : null}
    </View>
  );
}
