import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path } from 'react-native-svg';
import { jarCookies, jarRound, jarVerdict } from '@almash/kit/games/play';
import { Bullet, Button, Card, Field, H2, Note, P, success } from '../../ui/ui';
import { space, type, useTheme } from '../../ui/theme';
import { PIG } from '../../shared/pig';
import { Check } from './Forms';
import { CopyLine } from '../account/parts';
import { pub, visitorId } from './store';
import { APPLE_RELAY_NOTE, isAppleRelay } from '@almash/kit/forms/apple-relay';

// The welcome prize game of /play: a glass pig full of cookies, as on the site (features/play/PigJar.tsx). The server draws the prize first
// (POST /public/play); then the person guesses the cookies and they are counted. Every guess wins that same prize.
interface Won { again: boolean; prize: string; code: string; message: string }
function PigJar({ prize, onEnd }: { prize: string; onEnd: () => void }) {
  const { c, reduce } = useTheme();
  const round = useMemo(() => jarRound(Math.random), []), cookies = useMemo(() => jarCookies(round.count, Math.random), [round.count]);
  const [guess, setGuess] = useState<number | null>(null), [shown, setShown] = useState(0), timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  useEffect(() => { const all = timers.current; return () => all.forEach(clearTimeout); }, []);
  const pick = (g: number) => {
    if (guess !== null) return;
    setGuess(g);
    const later = (ms: number, f: () => void) => { timers.current.push(setTimeout(f, ms)); };
    if (reduce) { setShown(round.count); later(1800, onEnd); return; }
    const by = Math.max(1, Math.ceil(round.count / 26));
    let at = 450;
    for (let n = by; ; n += by, at += 55) { const v = Math.min(n, round.count); later(at, () => setShown(v)); if (v >= round.count) break; }
    later(at + 1300, onEnd);
  };
  const counting = guess !== null, v = counting && shown >= round.count ? jarVerdict(guess, round.count) : null, line = 'rgba(255,255,255,0.55)';
  return (
    <Card>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: '100%', maxWidth: 260, alignSelf: 'center', alignItems: 'center' }}>
        <View style={{ width: '100%', aspectRatio: 1 }}><Svg width="100%" height="100%" viewBox="0 0 200 200">
          <Defs><ClipPath id="pj"><Path d={PIG.head} /></ClipPath></Defs>
          <G fill="rgba(255,79,163,0.16)" stroke="rgba(255,79,163,0.75)" strokeWidth={2.5}><Path d={PIG.ears} /><Path d={PIG.head} /></G>
          <G clipPath="url(#pj)">{cookies.map((k, i) => { const on = counting && i < shown; return <G key={i} transform={`translate(${30 + k.x * 1.4} ${174 - k.y * 1.18})`} opacity={counting && !on ? 0.4 : 1}><Circle r="8.6" fill={on ? '#E6AB68' : '#C98A4B'} stroke="#7B4A1E" strokeWidth={1.4} /><Path d="M-3 -3h.01M3.4 -1h.01M-1 3.6h.01" stroke="#3A2210" strokeWidth={3} strokeLinecap="round" transform={`rotate(${k.turn})`} /></G>; })}</G>
          <G fill="none" stroke={line} strokeWidth={3}><Path d={PIG.snout} /><Ellipse cx="88" cy="129" rx="5" ry="9" /><Ellipse cx="112" cy="129" rx="5" ry="9" /></G>
          <G fill={c.onInk} stroke="rgba(255,255,255,0.4)" strokeWidth={1.5}><Circle cx="66" cy="93" r="6" /><Circle cx="134" cy="93" r="6" /></G>
          <Path d="M42 92 C46 72 62 56 82 50" fill="none" stroke={line} strokeWidth={6} strokeLinecap="round" /><Path d={PIG.slot} stroke="#08060A" strokeWidth={9} strokeLinecap="round" />
        </Svg></View>
        {counting ? <Text style={{ position: 'absolute', bottom: -8, minWidth: 72, paddingHorizontal: 14, paddingVertical: 4, borderRadius: 16, overflow: 'hidden', backgroundColor: '#FFFFFF', color: c.onInk, textAlign: 'center', fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{shown}</Text> : null}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: c.text, fontSize: type.body, lineHeight: 23, fontWeight: '600', textAlign: 'center', minHeight: 46, marginTop: space.s }}>{v ? `${v === 'spot' ? 'Spot on! ' : v === 'close' ? 'So close! ' : 'Not quite, but '}there were ${round.count} cookies. You win ${prize}` : counting ? 'Counting the cookies' : 'How many cookies are in the pig? Every guess wins a prize.'}</Text>
      <View style={{ flexDirection: 'row', gap: space.s }}>{round.choices.map((g) => <View key={g} style={{ flex: 1, borderRadius: 999, borderWidth: 3, borderColor: guess === g ? c.accent : 'transparent' }}><Button title={String(g)} disabled={counting} onPress={() => pick(g)} /></View>)}</View>
    </Card>
  );
}
export function Game({ prizes }: { prizes: string[] }) {
  const { c } = useTheme();
  const [email, setEmail] = useState(''), [news, setNews] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [won, setWon] = useState<Won | null>(null), [open, setOpen] = useState(false);
  const show = () => { setOpen(true); success(); };
  const play = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Check: Email.');
    setBusy(true); setErr('');
    const r = await pub.play({ email: email.trim(), consent_marketing: news, vid: await visitorId() });
    setBusy(false);
    if (!r.ok) return setErr(r.error);
    setWon(r.data); if (r.data.again) show();
  };
  return (
    <View style={{ gap: space.l }}>
      <View accessibilityLabel="Prizes" style={{ gap: space.s }}>{prizes.map((p) => <Bullet key={p} mark={'\u2713'}>{p}</Bullet>)}</View>
      {won && open ? <Card><H2>{won.again ? 'You already played' : 'You won'}</H2><Text style={{ fontSize: type.h1, fontWeight: '800', color: c.accent }}>{won.prize}</Text><P>{won.message}</P><CopyLine name="Your prize code" text={won.code} /></Card>
        : won ? <PigJar prize={won.prize} onEnd={show} />
        : <Card>
          <Field label="Email (we send your prize code here)" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
          {isAppleRelay(email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
          <Check on={news} set={setNews} label="Also send me PiggyBank news by email. Optional." />
          {err ? <Note kind="bad">{err}</Note> : null}
          <Button title="Play" onPress={play} busy={busy} />
        </Card>}
      {Platform.OS === 'ios' ? <P quiet>PiggyBank runs this game. Apple is not a sponsor and is not involved in it in any way.</P> : null}
    </View>
  );
}
