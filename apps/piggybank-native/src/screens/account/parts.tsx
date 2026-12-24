import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode-generator';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { Text, View } from 'react-native';
import { PullActionsList } from '@almash/kit/native-app/PullActions';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import type { Answer } from '@almash/kit/native-app/api-core';
import { Badge, Button, Card, Field, H1, H2, Note, P, Reveal, Screen, Sheet, Skeleton, success } from '@almash/kit/native-app/ui';
import { space, type, useTheme } from '@almash/kit/native-app/theme';
import { useLoad } from '../../load';
import { useAuth } from '../../auth';
import { api } from '../../session';
import { acct } from '../../account-api';
import { at, share, label, type CardJson } from '../../account';

/** A screen that loads one answer: skeleton, the error with a retry, and pull down to refresh or open the action tray. */
export function Page<T>({ title, load, deps, actions, onAction, children }: { title: string; load: () => Promise<Answer<T>>; deps?: unknown[]; actions?: PullAction[]; onAction?: (id: string) => void; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { c } = useTheme();
  const { data, error, busy, reload } = useLoad(load, deps);
  if (data === null && busy) return <Screen><H1>{title}</H1><Skeleton lines={6} /></Screen>;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <PullActionsList data={[]} keyExtractor={() => 'x'} renderItem={() => null} onRefresh={reload} actions={actions} onAction={onAction ?? (() => {})} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.l, gap: space.m }}
        header={<View style={{ gap: space.m }}><H1>{title}</H1>
          {error ? <><Note kind="bad">{error}</Note><Button title="Try again" kind="quiet" onPress={reload} /></> : null}
          {data !== null ? children(data, reload) : null}</View>} />
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: space.s, marginTop: space.m }}><H2>{title}</H2>{children}</View>;
}
/** Facts as label and value lines (the site's definition lists). */
export function Kv({ rows }: { rows: Array<[string, ReactNode]> }) {
  const { c } = useTheme();
  return <View style={{ gap: space.xs }}>{rows.map(([k, v]) => <View key={k} style={{ gap: 1 }}><Text style={{ color: c.text2, fontSize: type.small }}>{k}</Text><Text style={{ color: c.text, fontSize: type.body }}>{v}</Text></View>)}</View>;
}
export function Hint({ children }: { children: ReactNode }) { return <P quiet>{children}</P>; }
export function Bar({ value, max, text }: { value: number; max: number; text: string }) {
  const { c } = useTheme();
  return <View accessibilityRole="progressbar" accessibilityLabel={text} style={{ gap: space.xs }}>
    <View style={{ height: 8, borderRadius: 4, backgroundColor: c.surface, overflow: 'hidden' }}><View style={{ height: 8, width: `${share(value, max)}%`, backgroundColor: c.accent }} /></View>
    <Text style={{ color: c.text2, fontSize: type.small }}>{text}</Text></View>;
}
/** The card as the site draws it: masked number only. */
export function CardFace({ c: k }: { c: Pick<CardJson, 'design' | 'colour' | 'nickname' | 'last4' | 'exp' | 'status' | 'kind' | 'vault_number'> }) {
  // the site's .cardface gradients (src/app/globals.css), as hex: 135 degrees, from the top left to the bottom right
  const stops: [string, string, ...string[]] = k.design === 'vault' ? ['#303338', '#13161B', '#303338'] : ({ pink: ['#F85AB0', '#AD36A7'], black: ['#111116', '#25222C'], grey: ['#85858C', '#54555B'], white: ['#F5F5F8', '#F5F5F8'] } as Record<string, [string, string]>)[k.colour] ?? ['#111116', '#25222C'];
  const fg = k.colour === 'white' && k.design !== 'vault' ? '#111116' : '#F5F5F8';
  return (
    <LinearGradient colors={stops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} accessible accessibilityLabel={`${k.nickname}, ${k.kind} card ending ${k.last4 ?? 'pending'}, ${k.status}`} style={{ aspectRatio: 1.586, borderRadius: 16, padding: space.l, justifyContent: 'space-between', overflow: 'hidden', opacity: k.status === 'frozen' ? 0.55 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: fg, fontWeight: '700' }}>PiggyBank</Text><Text style={{ color: fg }}>{k.vault_number ? `No. ${String(k.vault_number).padStart(3, '0')}` : label(k.kind)}</Text></View>
      <Text style={{ color: fg, fontSize: 20, letterSpacing: 2 }}>{`•••• ${k.last4 ?? '····'}`}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={{ color: fg }}>{k.nickname}</Text><Text style={{ color: fg }}>{k.status === 'pending_issue' ? 'Being made' : k.status === 'frozen' ? 'Frozen' : k.exp ?? ''}</Text></View>
    </LinearGradient>
  );
}
/** One of a few choices, as buttons. */
export function Choice<V extends string>({ value, options, onChange }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{options.map(([v, l]) => <Button key={v} kind={v === value ? 'primary' : 'quiet'} title={l} onPress={() => onChange(v)} />)}</View>;
}
export const PinField = (p: { value: string; onChange: (v: string) => void; label?: string }) =>
  <Field label={p.label ?? 'Your 6-digit PIN'} value={p.value} onChangeText={(t) => p.onChange(t.replace(/\D/g, '').slice(0, 6))} secureTextEntry keyboardType="number-pad" maxLength={6} autoComplete="off" textContentType="oneTimeCode" />;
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
    const r = await fn();
    setBusy(false);
    if (r.ok) { success(); setMsg({ kind: 'ok', text: ok ?? r.data.say ?? 'Done.' }); await after?.(); } else setMsg({ kind: 'bad', text: r.error });
    return r.ok;
  };
  const note = msg ? <Note kind={msg.kind}>{msg.text}</Note> : null;
  return { busy, run, note, setMsg };
}
/** A panel with its own fields and one send button: the site's ActionForm. */
export function Form({ title, children, submit, onSubmit, busy, note }: { title?: string; children: ReactNode; submit: string; onSubmit: () => void; busy?: boolean; note?: ReactNode }) {
  return <Card>{title ? <H2>{title}</H2> : null}{children}<Button title={submit} onPress={onSubmit} busy={busy} />{note}</Card>;
}
export const num = (s: string) => (s.trim() === '' ? undefined : Number(s));

/** "Your data": delete the account (typed confirm), see the day and what is in the way, stop it, and sign out (the site's /account/delete). */
export function DataBox({ onAsked }: { asked?: boolean; onAsked?: () => void }) {
  const { signOutCustomer } = useAuth();
  const [sure, setSure] = useState(false);
  const [word, setWord] = useState('');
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
      <Button title="Sign out" kind="quiet" onPress={async () => { await acct_signOut(); await signOutCustomer(); }} />
      <Sheet open={sure} onClose={() => setSure(false)} title="Delete this account?">
        <P>Your cards end, your points are lost and everything personal is erased. Money records stay, without your name.</P>
        {blockers}
        <Field label="Type DELETE to confirm" value={word} onChangeText={setWord} autoCapitalize="characters" autoComplete="off" maxLength={10} />
        <Button title="Delete my account" busy={busy} disabled={word.trim().toUpperCase() !== 'DELETE'} onPress={async () => { await run(() => acct.deleteAccount()); setWord(''); setSure(false); }} />
      </Sheet>
    </Section>
  );
}
const acct_signOut = () => api.signOut().catch(() => null);

/** The current time, ticking each second (for countdowns). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
/** Copy to the clipboard, with a visible "Copied". */
export function CopyButton({ text, title = 'Copy' }: { text: string; title?: string }) {
  const [done, setDone] = useState(false);
  return <Button title={done ? 'Copied' : title} kind="quiet" onPress={async () => { await Clipboard.setStringAsync(text); setDone(true); setTimeout(() => setDone(false), 1500); }} />;
}
/** A QR code of text, drawn with react-native-svg from its modules (made here from the address or key, never from what a person typed). */
export function Qr({ text, label = 'QR code of the deposit address' }: { text: string; label?: string }) {
  const q = QRCode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) { let c = 0; while (c < n) { if (q.isDark(r, c)) { const s = c; while (c < n && q.isDark(r, c)) c++; d += `M${s} ${r}h${c - s}v1h${-(c - s)}z`; } else c++; } }
  return (
    <View accessible accessibilityLabel={label} style={{ alignSelf: 'flex-start', backgroundColor: '#fff', padding: 8, borderRadius: 12 }}>
      <Svg width={n * 5} height={n * 5} viewBox={`0 0 ${n} ${n}`}><Path d={d} fill="#000" /></Svg>
    </View>
  );
}

/** A block inside a screen that loads its own answer (no pull gesture of its own). */
export function Embed<T>({ load, deps, children }: { load: () => Promise<Answer<T>>; deps?: unknown[]; children: (d: T, reload: () => Promise<void>) => ReactNode }) {
  const { data, error, busy, reload } = useLoad(load, deps);
  if (data === null && busy) return <Skeleton lines={3} />;
  return <>{error ? <><Note kind="bad">{error}</Note><Button title="Try again" kind="quiet" onPress={reload} /></> : null}{data !== null ? children(data, reload) : null}</>;
}
