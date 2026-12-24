import { useEffect, useRef, useState, type ReactNode } from 'react';
import QRCode from 'qrcode-generator';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { PullActionsList } from '../../ui/PullActions';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import type { Answer } from '@almash/kit/native-app/api-core';
import { Badge, Button, Card, Empty, Field, H1, H2, Note, P, Pressy, Reveal, Screen, Sheet, Skeleton, success } from '../../ui/ui';
import { FIXED_TEXT, radius, space, type, useTheme } from '../../ui/theme';
import { Saved, useFocused, useLoad } from '../../load';
import { Chip, ActionBar } from '../../ui/PullActions';
import { Icon } from '../../icons';
import { useAuth } from '../../auth';
import { acct } from '../../account-api';
import { at, share, label, type CardJson } from '../../account';

/** A screen that loads one answer: skeleton, the error with a retry, and pull down to refresh or open the action tray. */
export function Page<T>({ title, load, deps, actions, onAction, keep, stamp, none, children }: { none?: ReactNode; title: string; load: () => Promise<Answer<T>>; deps?: unknown[]; actions?: PullAction[]; onAction?: (id: string) => void; keep?: string; stamp?: boolean; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { data, error, busy, reload, at } = useLoad(load, deps, keep);
  if (data === null && busy) return <Screen><H1>{title}</H1><Skeleton rows={4} height={72} /></Screen>;
  return (
    <PullActionsList data={[]} keyExtractor={() => 'x'} renderItem={() => null} onRefresh={reload} actions={actions} onAction={onAction ?? (() => {})} bar={false} contentContainerStyle={{ padding: space.l }}
      header={<View style={{ gap: space.m }}><H1>{title}</H1>
        <Saved at={at} error={error} reload={reload} always={stamp} />
        {actions ? <ActionBar actions={actions} onAction={onAction ?? (() => {})} /> : null}
        {data !== null ? children(data, reload) : busy || error ? null : none ?? <Empty title="Nothing to show" body="Pull down to ask again." />}</View>} />
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: space.s, marginTop: space.m }}><H2>{title}</H2>{children}</View>;
}
/** Facts as label and value lines (the site's definition lists). `total` makes the last line the one that counts. */
export function Kv({ rows, total }: { rows: Array<[string, ReactNode]>; total?: boolean }) {
  const { c } = useTheme();
  return <View style={{ gap: space.s }}>{rows.map(([k, v], i) => { const last = total && i === rows.length - 1; return <View key={k} accessible style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space.l, rowGap: 1, borderTopWidth: last ? 1 : 0, borderColor: c.line, paddingTop: last ? space.s : 0 }}><Text style={{ color: c.text2, fontSize: 14, lineHeight: 22 }}>{k}</Text><Text style={{ flexShrink: 1, color: c.text, fontSize: last ? type.h3 : type.body, lineHeight: 22, fontWeight: last ? '800' : '500' }}>{v}</Text></View>; })}</View>;
}
export function Hint({ children }: { children: ReactNode }) { return <P quiet>{children}</P>; }
export function Bar({ value, max, text }: { value: number; max: number; text: string }) {
  const { c } = useTheme();
  return <View accessibilityRole="progressbar" accessibilityLabel={text} style={{ gap: space.xs }}>
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface, overflow: 'hidden' }}><View style={{ height: 8, width: `${share(value, max)}%`, backgroundColor: c.accent }} /></View>
    <Text style={{ color: c.text2, fontSize: type.small }}>{text}</Text></View>;
}
/** The card as the site draws it: the gold chip, the masked number only, and a frost that sweeps over it when it is frozen. */
export function CardFace({ c: k, width }: { c: Pick<CardJson, 'design' | 'colour' | 'nickname' | 'last4' | 'exp' | 'status' | 'kind' | 'vault_number'>; width?: number }) {
  // the site's .cardface gradients (src/app/globals.css), as hex: 135 degrees, from the top left to the bottom right
  const stops: [string, string, ...string[]] = k.design === 'vault' ? ['#303338', '#13161B', '#303338'] : ({ pink: ['#F85AB0', '#AD36A7'], black: ['#111116', '#25222C'], grey: ['#85858C', '#54555B'], white: ['#F5F5F8', '#F5F5F8'] } as Record<string, [string, string]>)[k.colour] ?? ['#111116', '#25222C'];
  const fg = k.colour === 'white' && k.design !== 'vault' ? '#111116' : '#FFFFFF';
  const { c, reduce } = useTheme();
  const veil = k.status === 'frozen' ? 'Frozen' : k.status === 'pending_ship' || (k.status === 'pending_issue' && k.kind === 'physical') ? 'On its way to you' : k.status === 'pending_issue' ? 'Being made' : null;
  const v = useRef(new Animated.Value(veil ? 1 : 0)).current;
  useEffect(() => { if (reduce) v.setValue(veil ? 1 : 0); else Animated.timing(v, { toValue: veil ? 1 : 0, duration: 520, useNativeDriver: true }).start(); }, [veil, reduce, v]);
  const t = { color: fg, fontSize: 14 } as const, fix = { maxFontSizeMultiplier: FIXED_TEXT, numberOfLines: 1 };
  return (
    <LinearGradient colors={stops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} accessible accessibilityLabel={`${k.nickname}, ${k.kind} card ending ${k.last4 ?? 'not made yet'}, ${veil ?? label(k.status)}`} style={{ width: width ?? '100%', maxWidth: 380, alignSelf: 'center', aspectRatio: 1.586, borderRadius: radius.outer, borderWidth: 1, borderColor: c.line, padding: space.l, justifyContent: 'space-between', overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s }}><Text {...fix} style={{ ...t, fontWeight: '800', fontSize: 17 }}>PiggyBank</Text><Text {...fix} style={t}>{k.vault_number ? `No. ${String(k.vault_number).padStart(3, '0')}` : label(k.kind)}</Text></View>
      <LinearGradient colors={['#E8CD7A', '#BE9640']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: 40, height: 30, borderRadius: 7 }} />
      <Text {...fix} adjustsFontSizeToFit style={{ color: fg, fontSize: 20, letterSpacing: 2, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{`•••• •••• •••• ${k.last4 ?? '••••'}`}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s }}><Text {...fix} style={{ ...t, flexShrink: 1 }}>{k.nickname}</Text><Text {...fix} style={t}>{k.exp ?? ''}</Text></View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: v, backgroundColor: 'rgba(24,38,62,0.78)', alignItems: 'center', justifyContent: 'center', gap: 6, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] }) }] }]}>
        {veil === 'Frozen' ? <Icon name="snow" size={34} color="#DCEBFF" /> : null}<Text maxFontSizeMultiplier={FIXED_TEXT} style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: 1 }}>{veil ?? ''}</Text></Animated.View>
    </LinearGradient>
  );
}
export const firm = () => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); };
/** One of a few choices, as chips. The chosen one is spoken as chosen, not only coloured. */
export function Choice<V extends string>({ value, options, onChange }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void }) {
  return <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{options.map(([v, l]) => <Chip key={v} role="radio" selected={v === value} label={l} onPress={() => onChange(v)} />)}</View>;
}
export const PinField = (p: { value: string; onChange: (v: string) => void; label?: string }) =>
  <Field label={p.label ?? 'Your 6-digit PIN'} value={p.value} onChangeText={(t) => p.onChange(t.replace(/\D/g, '').slice(0, 6))} secureTextEntry keyboardType="number-pad" maxLength={6} autoComplete="off" textContentType="none" importantForAutofill="no" />;
export function Status({ s }: { s: string }) {
  return <Badge kind={s === 'declined' || s === 'failed' ? 'bad' : s === 'settled' || s === 'active' || s === 'paid' || s === 'done' ? 'ok' : s === 'pending' || s === 'frozen' ? 'warn' : 'accent'}>{label(s)}</Badge>;
}
export function Bubble({ out, body, meta }: { out: boolean; body: string; meta: string }) {
  const { c } = useTheme();
  return <Reveal><View style={{ alignSelf: out ? 'flex-start' : 'flex-end', maxWidth: '88%', backgroundColor: out ? c.surface : c.card, borderColor: c.line, borderWidth: 1, borderRadius: 14, padding: space.m, gap: 2 }}><Text style={{ color: c.text, fontSize: type.body }}>{body}</Text><Text style={{ color: c.text2, fontSize: type.small }}>{meta}</Text></View></Reveal>;
}
export const Safety = () => <Hint>PiggyBank will never ask for your PIN, CVV or Telegram code. Support never messages you first.</Hint>;

/** Runs one write and shows its answer: the busy state, the sentence from the server, a tick on success. */
export function useRun(after?: () => void | Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const run = async (fn: () => Promise<Answer<{ say?: string }>>, ok?: string) => {
    setBusy(true); setMsg(null);
    let r: Answer<{ say?: string }>;
    try { r = await fn(); } catch { r = { ok: false, code: 'refused', error: 'Something went wrong. Try again.' }; }
    setBusy(false);
    if (r.ok) { success(); setMsg({ kind: 'ok', text: ok ?? r.data.say ?? 'Done.' }); await after?.(); } else setMsg({ kind: 'bad', text: r.error });
    return r.ok;
  };
  const note = msg?.text ? <Note kind={msg.kind}>{msg.text}</Note> : null;
  return { busy, run, note, setMsg };
}
/** A panel with its own fields and one send button: the site's ActionForm. */
export function Form({ title, children, submit, onSubmit, busy, note }: { title?: string; children: ReactNode; submit: string; onSubmit: () => void; busy?: boolean; note?: ReactNode }) {
  return <Card>{title ? <H2>{title}</H2> : null}{children}<Button title={submit} onPress={onSubmit} busy={busy} />{note}</Card>;
}

/** "Your data": delete the account (typed confirm), see the day and what is in the way, stop it, and sign out (the site's /account/delete). */
export function DataBox({ onAsked }: { onAsked?: () => void }) {
  const { signOutCustomer } = useAuth();
  const [sure, setSure] = useState(false);
  const [word, setWord] = useState('');
  const [leaving, setLeaving] = useState(false);
  const { data: d, reload } = useLoad(() => acct.deleteState());
  const { busy, run, note } = useRun(async () => { await reload(); onAsked?.(); });
  const blockers = d?.blockers.length ? <><Hint>{d.due_at ? 'Settle this before the day. Nothing is erased while one is open:' : 'In the way today:'}</Hint>{d.blockers.map((b) => <P key={b}>{b}</P>)}</> : null;
  return (
    <Section title="Your data">
      {d?.due_at ? <>
        <Note kind="warn">{`This account will be deleted on ${at(d.due_at)}. Until then everything works as before.`}</Note>{blockers}
        <Button title="Stop the deletion" busy={busy} onPress={() => run(() => acct.deleteCancel())} /></> : <>
        <Hint>{`Delete this account and what we hold about you. It is erased ${d?.days ?? 30} days after you ask, and you can stop it until then.`}</Hint>
        <Button title="Delete account" kind="quiet" onPress={() => setSure(true)} /></>}
      {note}
      <Button title="Sign out" kind="quiet" busy={leaving} onPress={async () => { setLeaving(true); await signOutCustomer(); }} />
      <Sheet open={sure} onClose={() => setSure(false)} title="Delete this account?">
        <P>Your cards end, your points are lost and everything personal is erased. Money records stay, without your name.</P>
        {blockers}
        <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoComplete="off" maxLength={10} />
        <Button title="Delete my account" busy={busy} disabled={word.trim().toUpperCase() !== 'DELETE'} onPress={async () => { await run(() => acct.deleteAccount()); setWord(''); setSure(false); }} />
      </Sheet>
    </Section>
  );
}

/** The current time, ticking each second while the screen is open (for countdowns). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  const on = useFocused();
  useEffect(() => { if (!on) return; const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms, on]);
  return now;
}
/** Copy to the clipboard, with a visible "Copied". */
export function CopyButton({ text, title = 'Copy' }: { text: string; title?: string }) {
  const [done, setDone] = useState(false);
  return <Button icon={done ? 'check' : 'copy'} title={done ? 'Copied' : title} kind="quiet" onPress={async () => { await Clipboard.setStringAsync(text); success(); setDone(true); setTimeout(() => setDone(false), 1500); }} />;
}
/** A value a person may need elsewhere (an address, a number): tap the line to copy it. */
export function CopyLine({ name, text }: { name: string; text: string }) {
  const { c } = useTheme();
  const [done, setDone] = useState(false);
  return (
    <Pressy label={`Copy ${name}`} onPress={async () => { await Clipboard.setStringAsync(text); success(); setDone(true); setTimeout(() => setDone(false), 1500); }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.m, padding: space.m, borderRadius: radius.inner, backgroundColor: c.surface }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text style={{ color: c.text2, fontSize: type.small }}>{done ? 'Copied' : name}</Text><Text style={{ color: c.text, fontSize: 15, lineHeight: 21 }}>{text}</Text></View><Icon name={done ? 'check' : 'copy'} size={20} color={done ? c.ok : c.ink} />
      </View>
    </Pressy>
  );
}
/** A QR code of text, drawn with react-native-svg from its modules (made here from the address or key, never from what a person typed). */
export function Qr({ text, label = 'QR code of the deposit address' }: { text: string; label?: string }) {
  const q = QRCode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (q.isDark(r, c)) { const s = c; while (c < n && q.isDark(r, c)) c++; d += `M${s} ${r}h${c - s}v1h${-(c - s)}z`; } else c++; } }
  return (
    <View accessible accessibilityLabel={label} style={{ alignSelf: 'center', backgroundColor: '#fff', padding: 12, borderRadius: 12 }}>
      <Svg width={n * 5} height={n * 5} viewBox={`0 0 ${n} ${n}`}><Path d={d} fill="#000" /></Svg>
    </View>
  );
}

/** A block inside a screen that loads its own answer (no pull gesture of its own). */
export function Embed<T>({ load, deps, children }: { load: () => Promise<Answer<T>>; deps?: unknown[]; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { data, error, busy, reload } = useLoad(load, deps);
  if (data === null && busy) return <Skeleton lines={3} />;
  return <><Saved at={null} error={error} reload={reload} />{data !== null ? children(data, reload) : null}</>;
}
