import { useEffect, useState } from 'react';
import { AppState, Linking, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { NotifyPrefs } from '../../api';
import { at, label, type SignInSettings } from '../../account';
import { api, biometricOn, setBiometric } from '../../session';
import { alertsState, turnOffAlerts, turnOnAlerts } from '../../push';
import { Button, Card, Field, H2, Note, P, Screen, Skeleton } from '../../ui/ui';
import { Chip } from '../../ui/PullActions';
import { HourField } from '../../ui/pickers';
import { acct } from '../../account-api';
import { useAuth } from '../../auth';
import { useNav } from '../../nav';
import { Choice, Hint, SwitchLine, useProof, useRun } from './parts';
import { WIDGET_BALANCE } from './Card';
import { hasWidget, telegramSignIn } from '../../flags';
import { useLoad } from '../../load';
import { updateWidget } from '../../widget';
import { space, useTheme } from '../../ui/theme';
import { APPLE_RELAY_NOTE, isAppleRelay } from '@almash/kit/forms/apple-relay';

const LABEL: Record<string, string> = { card: 'Your cards (frozen, new, shipped, payment checks)', transactions: 'Payments, declines and refunds', funding: 'Top-ups', rewards: 'Points and tiers', cases: 'Cases and disputes', concierge: 'Concierge orders', support: 'Support replies', account: 'Your account and security', news: 'News from PiggyBank (off until you switch it on)' };
const CHANNEL = { email: 'Email', push: 'Alert', telegram: 'Telegram' } as const;
type Msg = { kind: 'ok' | 'bad'; text: string } | null;
export function Settings() {
  return (
    <Screen>
      <AlertsBox />
      <LockBox />
      {hasWidget ? <WidgetBox /> : null}
      <TopicsBox />
      <SignInBox />
      <DataBox />
    </Screen>
  );
}
/** The way to the account's own data, and out. */
function DataBox() {
  const nav = useNav();
  const { signOutCustomer } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const { data: d } = useLoad(() => acct.deleteState());
  return (
    <Card>
      <H2>Your data</H2>
      {d?.due_at ? <Note kind="warn">{`This account will be deleted on ${at(d.due_at)}.`}</Note> : <Hint>{`Delete this account and what we hold about you. It is erased ${d?.days ?? 30} days after you ask, and you can stop it until then.`}</Hint>}
      <Button title={d?.due_at ? 'See it, or stop it' : 'Delete account'} kind="quiet" onPress={() => nav.push('AccountDelete')} />
      <Button title="Sign out" kind="quiet" busy={leaving} onPress={async () => { setLeaving(true); await signOutCustomer(); }} />
    </Card>
  );
}
/** Alerts on this phone: what is true now, and the one button that changes it. */
function AlertsBox() {
  const [state, setState] = useState<'on' | 'off' | 'blocked' | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const look = () => { void alertsState().then(setState); };
    look();
    const s = AppState.addEventListener('change', (a) => { if (a === 'active') look(); });   // back from the phone's settings
    return () => s.remove();
  }, []);
  const on = async () => { setBusy(true); const r = await turnOnAlerts(); setBusy(false); setMsg({ kind: r.ok ? 'ok' : 'bad', text: r.message }); setState(await alertsState()); };
  const off = async () => { setBusy(true); const ok = await turnOffAlerts(); setBusy(false); setMsg(ok ? { kind: 'ok', text: 'Alerts are off for this phone.' } : { kind: 'bad', text: 'This phone is quiet now. The server did not answer, so an alert may still come: try again when you are online.' }); setState(await alertsState()); };
  return (
    <Card>
      <H2>Alerts on this phone</H2>
      {state === null ? <Skeleton lines={2} /> : state === 'on' ? <><P quiet>On. A payment, a top-up or a reply shows here as it happens.</P><Button kind="quiet" title="Stop alerts on this phone" busy={busy} onPress={off} /></>
        : state === 'blocked' ? <><P quiet>Your phone blocks alerts from PiggyBank. Allow them in the phone settings.</P><Button title="Open the phone settings" onPress={() => { Linking.openSettings().catch(() => {}); }} /></>
          : <><P quiet>Hear about each payment, top-up and reply as it happens.</P><Button title="Turn alerts on" busy={busy} onPress={on} /></>}
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </Card>
  );
}
function LockBox() {
  const [on, setOn] = useState(false), [err, setErr] = useState('');
  useEffect(() => { void biometricOn().then(setOn); }, []);
  return <Card><SwitchLine title="Unlock with Face ID or fingerprint" on={on} set={async (v) => { const bad = await setBiometric(v); setErr(bad ?? ''); if (!bad) setOn(v); }} />{err ? <Note kind="bad">{err}</Note> : null}</Card>;
}
function WidgetBox() {
  const [on, setOn] = useState(false);
  useEffect(() => { void SecureStore.getItemAsync(WIDGET_BALANCE).then((v) => setOn(v === '1')).catch(() => {}); }, []);
  return <Card><SwitchLine title="Show my balance on the home screen widget" on={on} set={async (v) => { setOn(v); await SecureStore.setItemAsync(WIDGET_BALANCE, v ? '1' : '0').catch(() => {}); const r = await acct.home(); if (r.ok && r.data) updateWidget(r.data, v); }} /></Card>;
}
function TopicsBox() {
  const { c } = useTheme();
  const { data, error, busy: asking, reload } = useLoad(() => api.notifications());
  const [edit, setEdit] = useState<NotifyPrefs | null>(null);
  const { busy, run, note } = useRun();
  const p = edit ?? data;
  if (!p) return <Card><H2>What we send you</H2>{error || !asking ? <><Note kind="bad">{error ?? 'Something went wrong. Try again.'}</Note><Button title="Try again" kind="quiet" onPress={reload} /></> : <Skeleton lines={4} />}</Card>;
  const flip = (topic: string, ch: keyof typeof CHANNEL) => setEdit({ ...p, topics: p.topics.map((t) => (t.topic === topic ? { ...t, [ch]: !t[ch] } : t)) });
  const save = () => {
    const prefs: Record<string, boolean> = {};
    for (const t of p.topics) for (const ch of Object.keys(CHANNEL) as Array<keyof typeof CHANNEL>) prefs[`${t.topic}.${ch}`] = t[ch];
    return run(async () => { const r = await api.saveNotifications({ frequency: p.frequency, quiet_from: p.quiet_from === null ? '' : String(p.quiet_from), quiet_to: p.quiet_to === null ? '' : String(p.quiet_to), prefs }); return r.ok ? { ok: true as const, data: { say: 'Saved.' } } : r; });
  };
  const hour = (v: string) => (v === '' ? null : Number(v));
  return (
    <Card>
      <H2>What we send you</H2>
      <Hint>{p.topics.find((t) => t.locked_note)?.locked_note ?? 'Security, price and payment notices always come at once.'}</Hint>
      {p.topics.map((t) => (
        <View key={t.topic} style={{ gap: space.s, borderTopWidth: 1, borderColor: c.line, paddingTop: space.m }}>
          <Text style={{ fontSize: 16, lineHeight: 22, fontWeight: '600', color: c.text }}>{LABEL[t.topic] ?? label(t.topic)}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
            {(Object.keys(CHANNEL) as Array<keyof typeof CHANNEL>).map((ch) => <Chip key={ch} role="checkbox" icon={t[ch] ? 'check' : undefined} label={CHANNEL[ch]} selected={t[ch]} onPress={() => flip(t.topic, ch)} />)}
          </View>
        </View>
      ))}
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '600', color: c.text, borderTopWidth: 1, borderColor: c.line, paddingTop: space.m }}>How often</Text>
      <Choice value={p.frequency} options={[['instant', 'Straight away'], ['daily', 'Daily'], ['weekly', 'Weekly']]} onChange={(f) => setEdit({ ...p, frequency: f as NotifyPrefs['frequency'] })} />
      <HourField label="Quiet from (Toronto time)" value={p.quiet_from === null ? '' : String(p.quiet_from)} onChange={(v) => setEdit({ ...p, quiet_from: hour(v) })} none="No quiet hours" />
      <HourField label="Quiet until" value={p.quiet_to === null ? '' : String(p.quiet_to)} onChange={(v) => setEdit({ ...p, quiet_to: hour(v) })} none="No quiet hours" />
      <Button title="Save choices" onPress={save} busy={busy} />
      {note}
    </Card>
  );
}

// Sign-in settings, as the site's settings page: email address, password, Telegram.
function SignInBox() {
  const { data: st, error, busy: asking, reload: load } = useLoad(() => acct.settings());
  if (!st) return error || !asking ? <Card><Note kind="bad">{error ?? 'Something went wrong. Try again.'}</Note><Button title="Try again" kind="quiet" onPress={load} /></Card> : <Skeleton lines={3} />;
  return <SignInForms key={st.proof} st={st} load={load} />;
}
function SignInForms({ st, load }: { st: SignInSettings; load: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  // one proof for each card: what is typed for one change is never sent with another
  const emProof = useProof(st.proof), pwProof = useProof(st.proof), tgProof = useProof(st.proof);
  const em = useRun(() => setEmail('')); const pass = useRun(async () => { setPw(''); setAgain(''); await load(); }); const tg = useRun(load);
  const linkBot = async () => {
    const r = await acct.settingsAct({ action: 'tg_link', ...tgProof.send });
    tgProof.clear();
    if (r.ok && r.data.url) await Linking.openURL(r.data.url).catch(() => tg.setMsg({ kind: 'bad', text: 'Telegram did not open. Install it, then try again.' })); else if (!r.ok) tg.setMsg({ kind: 'bad', text: r.error });
  };
  return (
    <>
      <Card>
        <H2>Email address</H2>
        {st.email ? <P>{st.email}</P> : null}
        <Field label="New email address" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" maxLength={254} />
        {isAppleRelay(email) ? <Note kind="warn">{APPLE_RELAY_NOTE}</Note> : null}
        {emProof.field}
        <Hint>We send a link to the new address. After you confirm it, the change waits a day and your old address can stop it. Money actions wait too. Your cards stay on this account.</Hint>
        <Button title="Send the confirmation link" busy={em.busy} disabled={!email.trim() || !emProof.ready} onPress={() => em.run(() => acct.settingsAct({ action: 'email', email: email.trim(), ...emProof.send }).finally(emProof.clear))} />
        {em.note}
      </Card>
      {st.options.password ? (
        <Card>
          <H2>Password</H2>
          <Hint>{st.has_password ? 'A password is set. The email link keeps working too.' : 'Optional. The email link always signs you in, and it is how you get back in if you forget the password.'}</Hint>
          <Field label="New password (12 characters or more)" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoComplete="new-password" maxLength={200} />
          <Field label="The same password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoComplete="new-password" maxLength={200} />
          {pwProof.field}
          <Button title={st.has_password ? 'Change password' : 'Set password'} busy={pass.busy} disabled={!pwProof.ready} onPress={() => pass.run(() => acct.settingsAct({ action: 'password', password: pw, confirm: again, ...pwProof.send }).finally(pwProof.clear))} />
          {st.has_password ? <Button title="Remove password" kind="quiet" busy={pass.busy} disabled={!pwProof.ready} confirm={{ title: 'Remove your password?', body: 'You keep signing in with the email link.', yes: 'Remove' }} onPress={() => pass.run(() => acct.settingsAct({ action: 'password_remove', ...pwProof.send }).finally(pwProof.clear))} /> : null}
          {pass.note}
        </Card>
      ) : null}
      {st.options.telegram && telegramSignIn ? (
        <Card>
          <H2>Telegram</H2>
          {st.telegram ? <><Note kind="ok">Telegram is connected. You can sign in through the bot.</Note>{!st.email ? <Hint>Add an email address first if you want to disconnect it. Telegram is your only way to sign in now.</Hint> : <>{tgProof.field}<Button title="Disconnect Telegram" kind="quiet" busy={tg.busy} disabled={!tgProof.ready} confirm={{ title: 'Disconnect Telegram?', body: 'The bot stops answering about this card.', yes: 'Disconnect' }} onPress={() => tg.run(() => acct.settingsAct({ action: 'tg_unlink', ...tgProof.send }).finally(tgProof.clear))} /></>}</>
            : <><Hint>Connect your Telegram account to sign in through our bot. The bot opens: press Start there, then come back.</Hint>
              {tgProof.field}
              <Button title="Connect Telegram" disabled={!tgProof.ready} onPress={linkBot} /></>}
          {tg.note}
        </Card>
      ) : null}
    </>
  );
}
